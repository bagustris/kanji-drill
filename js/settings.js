// User preferences (as opposed to js/progress.js, which tracks learning
// history), saved to their own localStorage entry so resetting progress
// never wipes a user's configured preferences and vice versa.

const SettingsManager = (() => {
  const STORAGE_KEY = 'kanji-drill-settings';
  // playAudio defaults to false (spoken readings off); turning it on in
  // Settings speaks the reading via the browser's speech synthesis. It stays a
  // real boolean here (the audioEnabled() helper in app.js still handles a
  // legacy `null` from earlier versions as "never chosen").
  // autoAdvance defaults to true: after answering, the quiz moves on after a
  // short timed pause. Turning it off makes it wait for a manual continue
  // (tap / → / Enter) so there's unlimited time to read the revealed answer.
  // showExamples defaults to true: reveals a few examples alongside the
  // answer — example words for kanji and reverse mode, an example sentence
  // for word mode (see renderExamples in app.js).
  // strokeAnimation defaults to true: kanji mode shows an animated
  // stroke-order diagram instead of the plain character (see
  // renderKanjiStrokeOrder in app.js). Turning it off skips *that* fetch and
  // always shows the plain character — but showComposition (below) fetches
  // the same KanjiVG file independently, so turning strokeAnimation off alone
  // no longer eliminates the network request for a kanji's SVG.
  // showComposition defaults to true: kanji mode shows a "made of" hint
  // (e.g. 林 -> 木 + 木) parsed from the same KanjiVG file stroke order
  // already fetches — see parseKanjiComposition/renderKanjiComposition in
  // app.js. Kanji with no useful top-level decomposition show nothing.
  // recallFirst defaults to true: the four choices stay hidden until the
  // learner taps 見る, so the reading is recalled before it can be recognised.
  // studyMode defaults to 'quiz': grade buttons and cumulative review launch
  // the MCQ quiz. Switching to 'learn' in Settings makes those same buttons
  // launch flashcard sessions instead — a single global switch rather than a
  // second button cluttering every grade tile. 'recall' launches cards whose
  // answer stays hidden until revealed (see RecallCard). The meaning
  // modes are always recall cards, whatever this says.
  const DEFAULTS = { showMeaning: true, roundSize: 10, playAudio: false, autoAdvance: true, showExamples: true, strokeAnimation: true, showComposition: true, studyMode: 'quiz', recallFirst: true };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function save(settings) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // localStorage unavailable (private mode, quota, etc.) — fail silently
    }
  }

  function get(key) {
    const settings = load();
    return settings[key];
  }

  function set(key, value) {
    const settings = load();
    settings[key] = value;
    save(settings);
  }

  // Whether a backup's record can be loaded safely (js/backup.js). A setting may
  // be missing (it gets its default) or unknown (from another version).
  function isValidRecord(record) {
    return Backup.isRecord(record) && Object.keys(DEFAULTS).every((key) => {
      const value = record[key];
      if (value === undefined) return true;
      if (key === 'roundSize') return value === 'all' || (Number.isInteger(value) && value > 0);
      if (key === 'studyMode') return ['quiz', 'learn', 'recall'].includes(value);
      return typeof value === 'boolean' || (key === 'playAudio' && value === null);
    });
  }

  const backup = {
    key: STORAGE_KEY,
    read: load,
    isValid: isValidRecord,
    write: (record) => Backup.replaceRecord(STORAGE_KEY, record),
  };

  return { get, set, backup };
})();
