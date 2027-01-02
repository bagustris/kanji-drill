// Counts study time from what the learner does, without polling: time runs while
// a step is set (a round is on screen) and stops IDLE_MS after the last tap, key
// or scroll, so a phone left on the table doesn't count as study. Pure: the
// caller passes the clock in (Date.now()) and saves what take() returns. Time is
// split at local midnight, so each part can be saved under its own day.

const StudyTimer = (() => {
  const IDLE_MS = 60 * 1000;

  function create(idleMs = IDLE_MS) {
    let step = null;
    let countedTo = 0;
    let lastInput = 0;
    let pending = []; // one { at, times } per day, oldest first

    function add(from, to) {
      const midnight = new Date(from).setHours(24, 0, 0, 0);
      const day = new Date(from).setHours(0, 0, 0, 0);
      let part = pending.find(({ at }) => at === day);
      if (!part) pending.push(part = { at: day, times: {} });
      part.times[step] = (part.times[step] || 0) + Math.min(to, midnight) - from;
      if (to > midnight) add(midnight, to);
    }

    function settle(now) {
      // The device clock was set back: don't count up to the old time.
      lastInput = Math.min(lastInput, now);
      const end = Math.min(now, lastInput + idleMs);
      if (step !== null && end > countedTo) add(countedTo, end);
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
      pendingMs: () => pending.flatMap(({ times }) => Object.values(times)).reduce((sum, ms) => sum + ms, 0),
      // Counted since the last call: [{ at: start of a day, times: { [step]: ms } }].
      take(now) {
        settle(now);
        const taken = pending;
        pending = [];
        return taken;
      },
    };
  }

  return { IDLE_MS, create };
})();
