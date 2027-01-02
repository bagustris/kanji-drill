// Counts study time from what the learner does, without polling: time runs while
// a step is set (a round is on screen) and stops IDLE_MS after the last tap, key
// or scroll, so a phone left on the table doesn't count as study. Pure: the
// caller passes the clock in and saves what take() returns.

const StudyTimer = (() => {
  const IDLE_MS = 60 * 1000;

  function create(idleMs = IDLE_MS) {
    let step = null;
    let countedTo = 0;
    let lastInput = 0;
    let pending = {};

    function settle(now) {
      const end = Math.min(now, lastInput + idleMs);
      if (step !== null && end > countedTo) pending[step] = (pending[step] || 0) + end - countedTo;
      countedTo = now;
    }

    return {
      // The learner did something.
      input(now) {
        settle(now);
        lastInput = now;
      },
      // What is on screen now; null while nothing is being studied.
      setStep(next, now) {
        settle(now);
        if (step === null) lastInput = now; // opening a round is an action too
        step = next;
      },
      pendingMs: () => Object.values(pending).reduce((sum, ms) => sum + ms, 0),
      // { [step]: ms } counted since the last call.
      take(now) {
        settle(now);
        const taken = pending;
        pending = {};
        return taken;
      },
    };
  }

  return { IDLE_MS, create };
})();
