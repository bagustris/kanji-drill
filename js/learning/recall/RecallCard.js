// One recall card's life: prompt -> (optional hint) -> reveal -> one grade.
//
// Pure: every function takes a card and returns a new one, and the caller
// passes the time in. app.js only draws the state this returns, so what can be
// graded, and when, is decided here and nowhere else.

const RecallCard = (() => {
  // The buttons of the next step appear where the last ones were. Presses this
  // soon after a change are the second half of a double tap, not an answer.
  const SETTLE_MS = 300;

  const QUALITIES = ['again', 'hard', 'good', 'easy'];
  // With a hint the best possible grade is "hard": it was not unaided recall.
  const HINTED_QUALITIES = ['again', 'hard'];

  // phase: 'prompt' (answer hidden) -> 'revealed' -> 'graded'.
  function create(now) {
    return { phase: 'prompt', hinted: false, changedAt: now };
  }

  function settled(card, now) {
    return now - card.changedAt >= SETTLE_MS;
  }

  function takeHint(card) {
    return card.phase === 'prompt' ? { ...card, hinted: true } : card;
  }

  function reveal(card, now) {
    if (card.phase !== 'prompt' || !settled(card, now)) return card;
    return { ...card, phase: 'revealed', changedAt: now };
  }

  function isRevealed(card) {
    return card.phase !== 'prompt';
  }

  function allowedQualities(card) {
    return card.hinted ? HINTED_QUALITIES : QUALITIES;
  }

  // Returns the graded card, or the same card when the press doesn't count:
  // before the reveal, right after it, a second time, or a grade that a hint
  // has ruled out.
  function grade(card, quality, now) {
    if (card.phase !== 'revealed' || !settled(card, now)) return card;
    if (!allowedQualities(card).includes(quality)) return card;
    return { ...card, phase: 'graded', quality, changedAt: now };
  }

  // Recalled before the reveal and without a hint.
  function isUnaided(card) {
    return card.phase === 'graded' && !card.hinted && card.quality !== 'again';
  }

  return { SETTLE_MS, QUALITIES, create, takeHint, reveal, isRevealed, allowedQualities, grade, isUnaided };
})();
