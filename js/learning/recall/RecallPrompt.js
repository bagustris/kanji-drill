// What a recall card shows before the answer is revealed, and the text it
// needs for that: accepted meanings, a word with the kanji blanked out, and
// other kanji that would be just as right. Pure: no DOM, storage or clock.

const RecallPrompt = (() => {
  const BLANK = '〇';

  // The parts of a card visible before the reveal. A part that isn't listed
  // stays hidden until then, so a new part is hidden unless added here.
  //   glyph    the kanji, word or sentence itself
  //   readings the reading (and speaking it)
  //   meaning  the meaning or translation
  //   context  a word with the kanji blanked out
  const PROMPT_PARTS = {
    kanji: ['glyph'],
    word: ['glyph'],
    sentence: ['glyph'],
    reverse: ['readings', 'meaning', 'context'],
    meaning: ['glyph'],
    wordMeaning: ['glyph'],
    writing: ['readings', 'meaning', 'context'],
  };

  function shows(mode, part, revealed) {
    return revealed || (PROMPT_PARTS[mode] || []).includes(part);
  }

  function normalizeGloss(gloss) {
    return gloss.toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // "go home, go back [v.i.]" -> ["go home", "go back [v.i.]"]. Commas inside
  // brackets don't split. A gloss that is only a note in brackets says nothing
  // on its own, so it is dropped; no usable gloss means no meaning question.
  function glosses(meaning) {
    if (typeof meaning !== 'string') return [];
    const parts = [];
    let depth = 0;
    let current = '';
    [...meaning].forEach((ch) => {
      if (ch === '(' || ch === '[') depth += 1;
      if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
      if (depth === 0 && (ch === ',' || ch === ';')) { parts.push(current); current = ''; } else current += ch;
    });
    parts.push(current);
    return parts.map((part) => part.trim()).filter((part) => normalizeGloss(part) !== '');
  }

  // Blanks every secret out of a text: the kanji in "insect (as in 昆虫)", or
  // the answer in the learner's own memory hook. Case-insensitive.
  function mask(text, secrets) {
    return (Array.isArray(secrets) ? secrets : [secrets])
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .reduce((masked, secret) => {
        const escaped = secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return masked.replace(new RegExp(escaped, 'gi'), BLANK);
      }, String(text || ''));
  }

  // Example words with the kanji blanked out, so kanji that share a reading
  // can be told apart. A word that is only the kanji says nothing. Words with
  // another kanji come first: 〇上 narrows it down, 〇く hardly does.
  function contexts(kanji, examples, limit = 1) {
    if (!Array.isArray(examples)) return [];
    const usable = examples
      .filter((ex) => ex && typeof ex.word === 'string' && ex.word.includes(kanji) && ex.word !== kanji)
      .map((ex) => ({ word: mask(ex.word, kanji), reading: ex.reading || '', gloss: mask(ex.gloss, kanji) }));
    const telling = (ex) => /[\u3400-\u9FFF々]/.test(ex.word);
    return [...usable.filter(telling), ...usable.filter((ex) => !telling(ex))].slice(0, limit);
  }

  // Other kanji the same prompt could mean (聞く / 聴く, both きく "listen").
  // `entries` are { kanji, reading, meaning }, with readings already folded to
  // one kana script. Shown at the reveal as also correct.
  function alternatives(target, entries) {
    const wanted = new Set(glosses(target.meaning).map(normalizeGloss));
    return entries
      .filter((e) => e.kanji !== target.kanji && e.reading === target.reading
        && glosses(e.meaning).some((g) => wanted.has(normalizeGloss(g))))
      .map((e) => e.kanji);
  }

  return { BLANK, shows, glosses, normalizeGloss, mask, contexts, alternatives };
})();
