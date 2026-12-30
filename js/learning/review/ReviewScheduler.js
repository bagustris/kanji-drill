// Spaced-repetition scheduling: given how a question was just answered,
// decides how many days until it should come back.
//
// Pure and deterministic, in the same spirit as the selection strategies: it
// never reads the system clock, never touches ProgressManager/localStorage,
// and never mutates its arguments. It returns an *interval*, not a due date —
// stamping `dueAt = Date.now() + interval` is the caller's job (see
// ProgressManager.recordAnswer), which is what keeps this independently
// testable.
//
// The model is SM-2 minus the per-item ease adjustment: a correct answer
// multiplies the interval, a wrong answer resets it, and a slow-but-correct
// answer multiplies it by much less. Dropping per-item ease keeps the stored
// stat shape small; latency carries the "how well do you know this" signal
// that ease would otherwise carry.

const ReviewScheduler = (() => {
  // The next interval after a right answer. One given before the question was
  // due (`stats.earlyDays`: days since the last answer) only proves it was
  // remembered for that long, so repeats on one day leave the interval as it is.
  function grow(stats, ease, cfg) {
    const next = typeof stats.earlyDays === 'number'
      ? Math.max(stats.interval, stats.earlyDays * ease)
      : stats.interval * ease;
    return Math.min(cfg.maxIntervalDays, next);
  }

  // Days until this question should be shown again.
  //
  // @param {Object} stats - the question's stats *before* this answer:
  //   `interval` (missing/legacy rows are treated as un-scheduled) and, only
  //   when it is answered before its due date, `earlyDays` (see grow()).
  // @param {boolean} isCorrect
  // @param {number|null} latencyMs - how long the answer took, or null when
  //   it wasn't measured (treated as fluent — never punish missing data).
  // @param {Object} [config=ReviewSchedulerConfig]
  // @returns {number} interval in days (0 means "due immediately").
  function nextIntervalDays(stats, isCorrect, latencyMs, config) {
    const cfg = config || ReviewSchedulerConfig;

    if (!isCorrect) return cfg.lapseIntervalDays;

    const previous = stats && typeof stats.interval === 'number' ? stats.interval : 0;

    // First correct answer (or the first after a lapse reset it to 0) starts
    // the ladder at the graduating interval rather than multiplying zero.
    if (previous <= 0) return cfg.graduatingIntervalDays;

    const hesitant = typeof latencyMs === 'number' && latencyMs > cfg.slowAnswerMs;
    const ease = hesitant ? cfg.hesitantEaseFactor : cfg.easeFactor;

    return grow(stats, ease, cfg);
  }

  // Same ladder as nextIntervalDays, but driven by a self-reported quality
  // grade (Learn/flashcard mode) instead of a binary correct/incorrect plus
  // latency. Kept as a separate function rather than folding a `quality`
  // param into nextIntervalDays — the two answer shapes (MCQ vs. self-graded
  // recall) aren't interchangeable, and this keeps the quiz path's tested
  // behavior untouched.
  //
  // @param {Object} stats - `interval` and `earlyDays`, as above.
  // @param {'again'|'hard'|'good'|'easy'|'hinted'} quality - 'hinted' is a
  //   recall card answered with the help of a hint.
  // @param {Object} [config=ReviewSchedulerConfig]
  // @returns {number} interval in days.
  function nextIntervalDaysForGrade(stats, quality, config) {
    const cfg = config || ReviewSchedulerConfig;

    if (quality === 'again') return cfg.lapseIntervalDays;

    const previous = stats && typeof stats.interval === 'number' ? stats.interval : 0;

    // Graduating interval starts the ladder the same way regardless of which
    // non-"again" grade was picked — the grade's ease only matters once
    // there's a previous interval to multiply.
    if (previous <= 0) return cfg.graduatingIntervalDays;

    if (quality === 'hinted') return Math.max(cfg.graduatingIntervalDays, previous * cfg.hintedIntervalFactor);

    const ease = quality === 'hard' ? cfg.hardEaseFactor
      : quality === 'easy' ? cfg.easeFactor * cfg.easyBonus
      : cfg.easeFactor;

    return grow(stats, ease, cfg);
  }

  return { nextIntervalDays, nextIntervalDaysForGrade };
})();
