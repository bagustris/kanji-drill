// The daily plan on the home screen (きょう): review, a few new kanji, then reading.
// Pure, like RecommendationEngine: takes the numbers it needs and touches neither
// ProgressManager nor the DOM.

const DailyPlan = (() => {
  const MINUTE = 60 * 1000;
  const GOALS = { reviewMs: 6 * MINUTE, newKanji: 5, newMs: 5 * MINUTE, readMs: 4 * MINUTE };
  const TOTAL_MS = GOALS.reviewMs + GOALS.newMs + GOALS.readMs;

  // `due`: reviews due today of kanji met before today. `newToday`: kanji met for
  // the first time today. `newLeft`: whether any grade still has unseen kanji.
  // `known`: whether any kanji was studied and there are words to read with them.
  //
  // Review and reading also end by time: a backlog after a break must not block
  // the rest of the day.
  function steps({ due, reviewMs, newToday, newLeft, readMs, known }) {
    return [
      { id: 'review', done: due === 0 || reviewMs >= GOALS.reviewMs, available: due > 0 },
      { id: 'new', done: newToday >= GOALS.newKanji || !newLeft, available: newLeft },
      { id: 'read', done: readMs >= GOALS.readMs, available: known },
    ];
  }

  // What ends a step by time, or null: new kanji are counted, not timed.
  function goalMs(step) {
    return { review: GOALS.reviewMs, read: GOALS.readMs }[step] ?? null;
  }

  // The step to do now, or null when the day is done.
  function next(list) {
    return list.find((step) => !step.done && step.available) || null;
  }

  // Kanji for the next "new" round: what is left of today's five, or five more
  // once they are done.
  function newRoundSize(newToday) {
    return newToday < GOALS.newKanji ? GOALS.newKanji - newToday : GOALS.newKanji;
  }

  // Words to read, best first: those with a kanji met today, then those written
  // only with known kanji, then any with a known one. Within a group, words with
  // an example sentence lead. Words already read today come back only when there
  // is nothing else.
  function wordsToRead(words, { today, known, readToday }, count) {
    const group = (entry) => {
      const kanji = entry.word.match(/\p{Script=Han}/gu) || [];
      if (!kanji.some((k) => known.has(k))) return null;
      const familiar = kanji.every((k) => known.has(k) || k === '々');
      const rank = (kanji.some((k) => today.has(k)) ? 0 : 2) + (familiar ? 0 : 1);
      return (readToday(entry) ? 8 : 0) + rank * 2 + (entry.examples?.length > 0 ? 0 : 1);
    };
    return words.map((entry) => ({ entry, rank: group(entry) }))
      .filter(({ rank }) => rank !== null)
      .sort((a, b) => a.rank - b.rank)
      .slice(0, count)
      .map(({ entry }) => entry);
  }

  return { GOALS, TOTAL_MS, steps, goalMs, next, newRoundSize, wordsToRead };
})();
