// Persistent learning progress, saved as a single localStorage entry so it
// survives reloads, browser restarts, and GitHub Pages redeploys (data lives
// in the browser, not the deployment).
// Shape: { version, lastUpdated,
//          grades: { [gradeKey]: {answered, correct, recallAnswered, recallCorrect} },
//          questions: { [questionId]: {seen, correct, wrong, lastSeen, lastCorrect,
//                                      confusions, interval, dueAt, latencies,
//                                      firstDay, weak, cleared, missDay, goodDays,
//                                      recall: {seen, recalled, hinted}, gone} },
//          hooks: { [kanji or word]: learner's own memory story },
//          history: [isCorrect, ...] } (most recent last, capped length)
// Study time has its own entry, which versions from before it existed can't drop:
//        { days: { 'YYYY-MM-DD': { [step]: study time in ms } },
//          resets: { all or [gradeKey]: time of the last restore or reset },
//          done: ids of the last operations saved from an UNSAVED_PREFIX entry }
// load() and the backup file give both as one record, with `days` in it.
//
// Saving: see "Saving" below. Never write these entries any other way.

const ProgressManager = (() => {
  const STORAGE_KEY = 'kanji-drill-progress';
  const DAYS_KEY = 'kanji-drill-days';
  const UNSAVED_PREFIX = 'kanji-drill-unsaved:';
  const LOG_KEY = 'kanji-drill-recent';
  const LOG_LIMIT = 200;
  const DONE_LIMIT = 200;
  const VERSION = 1;
  const HISTORY_LIMIT = 30;
  const DAYS_LIMIT = 366;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  // Answer-latency samples kept per question, newest last. A short window
  // rather than a running average, so improving fluency shows up quickly
  // instead of being anchored by how slow you were a month ago.
  const LATENCY_SAMPLE_LIMIT = 5;

  // Latencies above this are discarded rather than clamped: past ~30s the
  // learner almost certainly walked away or switched tabs, and that isn't a
  // measurement of anything. Clamping would silently record a fake 30s
  // "answer"; dropping keeps the median honest.
  const MAX_LATENCY_MS = 30000;
  // Reverse mode drills the same kanji as `kanji` mode but is a distinct
  // skill (recall the kanji from its reading, vs. recall the reading from the
  // kanji), so it gets its own namespace here — otherwise gradeKey() would
  // fall back to 'grade' and merge the two modes' schedules and grade totals
  // into one corrupted record. This is the progress-key namespace, separate
  // from app.js's MODE_FILE (which maps reverse -> the 'kanji' data, same
  // file as kanji mode). Meaning is a separate skill for the same
  // reason. No prefix may start with another one: sumGrades() matches on it.
  const MODE_PREFIX = {
    kanji: 'grade', word: 'words', sentence: 'sentences', reverse: 'reverse',
    meaning: 'meaning', wordMeaning: 'wordmeaning',
  };

  // Reuses the existing per-mode/grade key naming (kanjidrill:gradeN /
  // kanjidrill:wordsN / kanjidrill:sentencesN) as the namespace for a
  // question's stable ID, so we don't invent a new identifier scheme — the
  // kanji/word/sentence text itself (see itemText() in app.js) is still the
  // identifying key.
  function gradeKey(mode, grade) {
    return `${MODE_PREFIX[mode] || 'grade'}${grade}`;
  }

  function questionId(mode, grade, text) {
    return `${gradeKey(mode, grade)}:${text}`;
  }

  function emptyProgress() {
    return { version: VERSION, lastUpdated: null, grades: {}, questions: {}, hooks: {}, history: [], days: {} };
  }

  // Defensive shaping: older stored blobs may predate any of these keys, so
  // every one is defaulted rather than assumed. Keep this pattern when
  // extending the shape — there's no migration step, old data must just load.
  function normalize(parsed) {
    return {
      version: parsed.version || VERSION,
      lastUpdated: parsed.lastUpdated || null,
      grades: parsed.grades || {},
      questions: parsed.questions || {},
      hooks: parsed.hooks || {},
      history: parsed.history || [],
      days: parsed.days || {},
    };
  }

  const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

  // Only what would make every reader fail. Anything else is left to the defaults
  // above, because setting a record aside takes the learner's progress off the screen.
  const isMap = (value) => !value || (isObject(value) && Object.values(value).every(isObject));
  const isUsableProgress = ({ questions, grades, days, hooks, history }) => [questions, grades, days].every(isMap)
    && (!hooks || isObject(hooks)) && (!history || Array.isArray(history));
  const isUsableDays = ({ days, resets, done }) => isMap(days) && (!resets || isObject(resets)) && (!done || Array.isArray(done));

  // One stored entry: { record }, or { record: null } when there is none, or
  // { record: null, damaged: text } when it isn't what this app writes. Throws when
  // storage can't be read, which must never be mistaken for "nothing saved yet".
  function readEntry(key, isUsable) {
    const raw = localStorage.getItem(key);
    if (!raw) return { record: null };
    try {
      const record = JSON.parse(raw);
      if (isObject(record) && isUsable(record)) return { record };
    } catch {
      // Not JSON: damaged, like JSON of the wrong kind.
    }
    return { record: null, damaged: raw };
  }

  function addDays(days, more) {
    Object.entries(more).forEach(([date, steps]) => {
      days[date] = { ...days[date] };
      Object.entries(steps).forEach(([step, ms]) => { days[date][step] = (days[date][step] || 0) + ms; });
    });
  }

  // What is in storage, as one record. Days inside the progress entry come from a
  // version that kept them there; commit() moves them, so they are added only once.
  function readStored() {
    const main = readEntry(STORAGE_KEY, isUsableProgress);
    const side = readEntry(DAYS_KEY, isUsableDays);
    const record = normalize(main.record || {});
    const oldDays = record.days;
    record.days = {};
    addDays(record.days, side.record?.days || {});
    addDays(record.days, oldDays);
    record.resets = { ...side.record?.resets };
    record.done = side.record?.done || [];
    return { record, log: readLog(record), hasOldDays: Object.keys(oldDays).length > 0, damaged: { [STORAGE_KEY]: main.damaged, [DAYS_KEY]: side.damaged } };
  }

  // ---- Saving --------------------------------------------------------------
  // Another tab can write between this tab's read and write, and a write can fail.
  // So a change is never "read, edit, write" at the call site. It is an operation
  // (an entry of OPERATIONS with its arguments and time) that change():
  //   1. applies to the snapshot, so every getter shows it at once;
  //   2. keeps in `pending` until commit() has applied it to the newest stored
  //      record and written that. commit() runs under a lock shared by all tabs.
  // If the write fails, `pending` stays and the next commit() tries again.

  const TAB = Math.random().toString(36).slice(2);
  let pending = [];
  let handedOver = {}; // those of `pending` that are also in storage: { [key]: operations }
  let failing = false;
  let operationCount = 0;
  let onUpdate = () => {};

  // The time of the operation being applied, which may be tried again later.
  let operationTime = null;
  const now = () => operationTime ?? Date.now();

  // A restore or reset notes its time in `resets`. An operation made before it, in any
  // tab, is dropped instead of bringing data back. A time still to come means that the
  // device clock was ahead then, and says nothing.
  const isSuperseded = ({ resets }, { at, scope }) => [resets.all, resets[scope]]
    .some((time) => time > at && time <= Date.now());

  function applyOperation(record, { type, args, at }) {
    operationTime = at;
    try {
      OPERATIONS[type](record, args);
    } finally {
      operationTime = null;
    }
  }

  function change(type, args, scope = null) {
    const record = readSnapshot();
    operationCount += 1;
    const operation = { type, args, scope, at: Date.now(), id: `${TAB}-${operationCount}` };
    pending.push(operation);
    applyInOrder(record, snapshotLog, operation);
    seenByGrade = null;
    requestCommit();
  }

  // Runs `task` while no other tab is saving. Without Web Locks (old browsers, the
  // Node tests) it runs at once.
  async function exclusively(task) {
    const locks = typeof navigator === 'undefined' ? null : navigator.locks;
    if (!locks) return task();
    let started = false;
    try {
      return await locks.request(STORAGE_KEY, () => { started = true; return task(); });
    } catch (err) {
      if (started) throw err;
      return task(); // locks are blocked here
    }
  }

  let commitRequested = false;
  function requestCommit() {
    if (commitRequested) return;
    commitRequested = true;
    exclusively(() => { commitRequested = false; commit(); });
  }

  // Operations other tabs left behind when they were closed: { [key]: { operations,
  // damaged } }. Throws when one can't be read, because then it must stay.
  function readLeftBehind(record) {
    const keys = [];
    for (let i = 0; i < (localStorage.length || 0); i++) keys.push(localStorage.key(i));
    const left = {};
    keys.filter((key) => key?.startsWith(UNSAVED_PREFIX) && !(key in handedOver)).forEach((key) => {
      const text = localStorage.getItem(key);
      if (text === null) return;
      let list = null;
      try {
        list = JSON.parse(text);
      } catch {
        // Damaged, like a list that isn't one.
      }
      // One that can't be applied must not stop every later save.
      const operations = Array.isArray(list) ? list.filter((operation) => canApply(record, operation)) : [];
      left[key] = { operations, damaged: operations.length === list?.length ? null : text };
    });
    return left;
  }

  function canApply(record, operation) {
    try {
      if (!(operation.type in OPERATIONS) || !Number.isFinite(operation.at) || typeof operation.id !== 'string') return false;
      applyOperation(JSON.parse(JSON.stringify(record)), operation);
      return true;
    } catch {
      return false;
    }
  }

  // ---- Late operations -----------------------------------------------------
  // A tab whose save failed tries again later, when other tabs may have saved newer
  // answers. Its operation belongs before those. So the last LOG_LIMIT answers are
  // kept in LOG_KEY, each with what it changed: they are taken back, the late
  // operation is applied, and they are applied again.
  //   { mark, since, notes, entries: [{ operation, undo }] }
  // `mark` ties the log to the progress entry it was written with: an older version
  // that saves doesn't know the log, which then no longer fits. `since` is the time
  // from which the log is complete. `notes` has the time of each memory note.
  // Losing the log loses no progress, only this exactness: see applyUnlogged().

  const emptyLog = (since) => ({ since, notes: {}, entries: [] });
  const logMark = (record, text) => [record.lastUpdated, text?.length, record.resets.all].join();

  function readLog(record) {
    const text = localStorage.getItem(STORAGE_KEY);
    const none = emptyLog(Date.parse(record.lastUpdated) || 0);
    try {
      const log = JSON.parse(localStorage.getItem(LOG_KEY));
      if (log?.mark === logMark(record, text)) return log;
      return { ...none, notes: isObject(log?.notes) ? log.notes : {} }; // these times stay true
    } catch {
      return none;
    }
  }

  // Operations of one tab are numbered; the tab's id settles a tie between two.
  function isBefore(a, b) {
    if (a.at !== b.at) return a.at < b.at;
    const [[tabA, countA], [tabB, countB]] = [a.id.split('-'), b.id.split('-')];
    return tabA === tabB ? Number(countA) < Number(countB) : tabA < tabB;
  }

  const isAnswer = ({ type }) => type === 'answer' || type === 'learnAnswer';
  const answeredId = ({ args }) => questionId(args.mode, args.grade, args.text);

  // Applies an answer and logs how to take it back.
  function applyAnswerLogged(record, log, operation) {
    const qId = answeredId(operation);
    const question = record.questions[qId] ? JSON.parse(JSON.stringify(record.questions[qId])) : null;
    const before = { ...record.grades[operation.scope] };
    const history = record.history.map(Number).join('');
    applyOperation(record, operation);
    const grade = {};
    Object.entries(record.grades[operation.scope]).forEach(([field, count]) => { grade[field] = count - (before[field] || 0); });
    log.entries.push({ operation, undo: { question, grade, history } });
    if (log.entries.length > LOG_LIMIT) log.since = Math.max(log.since, log.entries.shift().operation.at);
  }

  function takeBack(record, { operation, undo }) {
    const qId = answeredId(operation);
    const gone = record.questions[qId]?.gone;
    if (undo.question) record.questions[qId] = { ...undo.question, ...(gone && { gone }) };
    else delete record.questions[qId];
    const total = record.grades[operation.scope];
    Object.entries(undo.grade).forEach(([field, count]) => { total[field] -= count; });
    record.history = [...undo.history].map((digit) => digit === '1');
  }

  function applyInOrder(record, log, operation) {
    const { type, args, at, scope } = operation;
    if (isSuperseded(record, operation)) return;
    if (type === 'hook') {
      if (log.notes[args.text] > at && log.notes[args.text] <= Date.now()) return;
      log.notes[args.text] = at;
    }
    if (!isAnswer(operation) && type !== 'reset') {
      applyOperation(record, operation);
      if (type === 'resetAll') Object.assign(log, emptyLog(at));
      return;
    }
    if (at < log.since && applyUnlogged(record, log, operation)) return;

    // A time still to come was given by a clock that was ahead: not really later.
    const first = log.entries.findIndex((entry) => isBefore(operation, entry.operation) && entry.operation.at <= Date.now());
    const later = first < 0 ? [] : log.entries.splice(first);
    [...later].reverse().forEach((entry) => takeBack(record, entry));
    if (type === 'reset') {
      applyOperation(record, operation);
      log.entries = log.entries.filter((entry) => entry.operation.scope !== scope && entry.operation.scope !== args.gKey);
    } else {
      applyAnswerLogged(record, log, operation);
    }
    later.forEach((entry) => applyAnswerLogged(record, log, entry.operation));
  }

  // For an operation from before the log begins, when something newer is stored: the
  // newer work wins. An old answer is counted but doesn't move the schedule; an old
  // reset leaves the questions answered since. Returns false when nothing is newer.
  function applyUnlogged(record, log, operation) {
    const { type, args, at } = operation;
    const isNewer = (question) => question?.lastSeen > at && question.lastSeen <= Date.now();
    if (type === 'reset') {
      const kept = Object.entries(record.questions).filter(([id, question]) => id.startsWith(`${args.gKey}:`) && isNewer(question));
      if (kept.length === 0) return false;
      applyOperation(record, operation);
      const total = { answered: 0, correct: 0, recallAnswered: 0, recallCorrect: 0 };
      kept.forEach(([id, question]) => {
        const { seen = 0, recalled = 0 } = question.recall || {};
        record.questions[id] = question;
        total.answered += question.seen - seen;
        total.correct += question.correct - recalled;
        total.recallAnswered += seen;
        total.recallCorrect += recalled;
      });
      record.grades[args.gKey] = total;
    } else {
      const qId = answeredId(operation);
      const newer = record.questions[qId];
      if (!isNewer(newer)) return false;
      const { history } = record;
      record.questions[qId] = JSON.parse(JSON.stringify(newer));
      record.history = [...history];
      applyOperation(record, operation);
      const { seen, correct, wrong, confusions, recall } = record.questions[qId];
      record.questions[qId] = { ...newer, seen, correct, wrong, confusions, ...(recall && { recall }) };
      record.history = history;
    }
    // What the log would restore no longer fits.
    Object.assign(log, { since: Date.now(), entries: [] });
    return true;
  }

  // Writes all entries, or none.
  function writeEntries(entries) {
    const old = entries.map(([key]) => localStorage.getItem(key));
    let written = 0;
    try {
      entries.forEach(([key, record]) => { localStorage.setItem(key, JSON.stringify(record)); written += 1; });
    } catch (err) {
      for (let i = written - 1; i >= 0; i--) {
        if (old[i] === null) localStorage.removeItem(entries[i][0]);
        else localStorage.setItem(entries[i][0], old[i]);
      }
      throw err;
    }
  }

  const progressEntry = ({ days, resets, done, unread, ...record }) => record;
  const daysEntry = ({ days, resets, done }) => ({ days, resets, done });

  // Another tab has already saved what this one handed over.
  function forgetTaken() {
    Object.entries(handedOver).forEach(([key, operations]) => {
      if (localStorage.getItem(key) !== null) return;
      pending = pending.filter((operation) => !operations.includes(operation));
      delete handedOver[key];
    });
  }

  // The newest stored record with everything not saved yet, from closed tabs and this
  // one. Changes nothing in storage. Throws when storage can't be read.
  function compose() {
    const { record, log, hasOldDays, damaged } = readStored();
    const left = readLeftBehind(record);
    forgetTaken();
    const operations = [...Object.values(left).flatMap((entry) => entry.operations), ...pending]
      .filter(({ id }) => !record.done.includes(id))
      .sort((a, b) => (isBefore(a, b) ? -1 : 1));
    operations.forEach((operation) => applyInOrder(record, log, operation));
    return { record, log, operations, left, hasOldDays, damaged };
  }

  // Only through exclusively(). Must stay synchronous.
  function commit() {
    try {
      const { record, log, operations, left, hasOldDays, damaged } = compose();
      const handed = [...Object.values(left).flatMap((entry) => entry.operations), ...Object.values(handedOver).flat()];
      // Should the browser stop before their entries are removed below, they aren't
      // counted again.
      record.done = [...record.done, ...handed.map(({ id }) => id)].slice(-Math.max(DONE_LIMIT, handed.length));
      const touches = (types) => hasOldDays || operations.some(({ type }) => types(type));
      const entries = [];
      if (touches((type) => type !== 'time')) {
        record.lastUpdated = new Date().toISOString();
        entries.push([STORAGE_KEY, progressEntry(record)]);
      }
      if (handed.length > 0 || touches((type) => ['time', 'reset', 'resetAll'].includes(type))) entries.push([DAYS_KEY, daysEntry(record)]);
      // A damaged entry is set aside, not lost, before it is replaced.
      entries.forEach(([key]) => { if (damaged[key]) localStorage.setItem(`${key}.damaged`, damaged[key]); });
      Object.values(left).forEach((entry) => { if (entry.damaged) localStorage.setItem('kanji-drill-unsaved.damaged', entry.damaged); });
      if (entries.length > 0) {
        const text = entries[0][0] === STORAGE_KEY ? JSON.stringify(entries[0][1]) : localStorage.getItem(STORAGE_KEY);
        try {
          writeEntries([...entries, [LOG_KEY, { ...log, mark: logMark(record, text) }]]);
        } catch {
          // The log is the first to go when there is little room. Emptied, not removed:
          // when nothing at all can be written, this fails too and the log stays. If it
          // doesn't help, the log still fits what is stored, so it comes back.
          const old = localStorage.getItem(LOG_KEY);
          localStorage.setItem(LOG_KEY, '');
          try {
            writeEntries(entries);
          } catch (err) {
            if (old !== null) localStorage.setItem(LOG_KEY, old);
            throw err;
          }
        }
      }

      [...Object.keys(left), ...Object.keys(handedOver)].forEach((key) => localStorage.removeItem(key));
      pending = [];
      handedOver = {};
      snapshot = record;
      snapshotLog = log;
      seenByGrade = null;
      const news = failing || Object.keys(left).length > 0;
      failing = false;
      if (news) onUpdate();
    } catch {
      // Storage is full or blocked. Everything stays in `pending`.
      const news = !failing && pending.length > 0;
      failing = failing || pending.length > 0;
      if (news) onUpdate();
    }
  }

  // A page being closed may not get the lock in time. What is still pending goes to
  // a new entry, which needs no lock; the next commit(), here or in any other tab,
  // takes it from there. An entry never changes, because another tab may have read it
  // and be about to remove it. Returns false when closing now would lose something.
  function handOver() {
    if (pending.length === 0) return true;
    try {
      forgetTaken();
      const held = Object.values(handedOver).flat();
      const operations = pending.filter((operation) => !held.includes(operation));
      if (operations.length === 0) return true;
      const key = UNSAVED_PREFIX + operations[0].id;
      localStorage.setItem(key, JSON.stringify(operations));
      handedOver[key] = operations;
      return true;
    } catch {
      return false; // full or blocked
    }
  }

  // Everything known now, saved or not, as a copy that is safe to change.
  function load() {
    const { resets, done, unread, ...record } = readSnapshot();
    return JSON.parse(JSON.stringify(record));
  }

  let snapshot = null;
  let snapshotLog = null;
  let seenByGrade = null;

  // Read-only view of progress, saved or still pending, parsed once and kept until
  // another tab writes.
  //
  // Why this exists: every getter below used to re-parse the entire blob, and
  // QuestionSelector asks for stats once per candidate per question. That's
  // fine for a 200-kanji grade, but a cumulative round over grades 1-9 (2,136
  // candidates × 10 questions against a ~250KB blob) took ~34 seconds — the
  // parsing, not the scoring, was the whole cost.
  //
  // Comparing the raw string on every call isn't cheap either once it reaches
  // a megabyte, so storage isn't touched at all: change() and commit() keep the
  // snapshot up to date, and a write from another tab (`storage` event) drops it.
  //
  // The returned object is SHARED. Only change() may alter it. Every getter
  // below hands back a copy (`{...stat}`, `.slice()`, or a derived number).
  function readSnapshot() {
    if (!snapshot) {
      try {
        ({ record: snapshot, log: snapshotLog } = compose());
      } catch {
        snapshot = { ...emptyProgress(), resets: {}, done: [], unread: true };
        snapshotLog = emptyLog(0);
        pending.forEach((operation) => applyInOrder(snapshot, snapshotLog, operation));
      }
    }
    return snapshot;
  }

  function forgetSnapshot() {
    snapshot = null;
    seenByGrade = null;
  }

  // Not there in the Node tests, which load this file on its own.
  if (typeof addEventListener === 'function') {
    addEventListener('storage', (e) => {
      if (e.key !== null && e.key !== STORAGE_KEY && e.key !== DAYS_KEY) return;
      forgetSnapshot();
      onUpdate();
    });
  }

  // Shared by recordAnswer and recordLearnAnswer: bumps the seen/correct/wrong
  // counters and, on a wrong quiz answer only, the confusions map (Learn mode
  // has no "which wrong option did you pick" to record, so selectedReading is
  // simply omitted there). `hinted` is a recall card passed with a hint: it was
  // seen, but it is neither a right answer nor a miss.
  function bumpCounters(qStat, isCorrect, selectedReading, hinted = false) {
    // Judged before the counters move, so older data keeps its weak spots.
    const wasWeak = isWeakStat(qStat);
    const today = dayKey();
    if (qStat.seen === 0) qStat.firstDay = today;
    qStat.seen += 1;
    if (hinted) {
      qStat.lastSeen = now();
      qStat.weak = wasWeak || (!qStat.cleared && meetsLeechRule(qStat));
      return;
    }
    if (isCorrect) {
      qStat.correct += 1;
    } else {
      qStat.wrong += 1;
      if (selectedReading) {
        qStat.confusions = qStat.confusions || {};
        qStat.confusions[selectedReading] = (qStat.confusions[selectedReading] || 0) + 1;
      }
    }
    qStat.lastSeen = now();
    qStat.lastCorrect = isCorrect;
    updateWeak(qStat, wasWeak, isCorrect, today);
  }

  // Calendar day in the learner's own time zone.
  function dayKey() {
    return new Date(now()).toDateString();
  }

  // A weak spot (にがて / leech) starts when a question has been seen often
  // enough to be a pattern yet is right less than half the time. It ends only
  // after a correct first answer on WEAK_EXIT_DAYS different days with no miss
  // between them — accuracy alone would let one good sitting clear it.
  const LEECH_MIN_SEEN = 3;
  const LEECH_MAX_ACCURACY = 0.5;
  const WEAK_EXIT_DAYS = 3;

  function meetsLeechRule(stats) {
    return stats.seen >= LEECH_MIN_SEEN && stats.correct / stats.seen < LEECH_MAX_ACCURACY;
  }

  // `weak` is absent in data saved before it existed; fall back to accuracy.
  function isWeakStat(stats) {
    return typeof stats.weak === 'boolean' ? stats.weak : meetsLeechRule(stats);
  }

  // Called after the counters are bumped. A day that had a miss never counts.
  function updateWeak(qStat, wasWeak, isCorrect, today) {
    let weak = wasWeak;
    const goodDays = Array.isArray(qStat.goodDays) ? qStat.goodDays : [];
    if (!isCorrect) {
      qStat.missDay = today;
      qStat.goodDays = [];
      qStat.cleared = false;
    } else if (weak && qStat.missDay !== today && !goodDays.includes(today)) {
      qStat.goodDays = [...goodDays, today];
      weak = qStat.goodDays.length < WEAK_EXIT_DAYS;
      qStat.cleared = !weak;
    }
    // Entry is judged after every answer (a third, correct try can still leave
    // accuracy under half). A cleared spot needs a new miss to come back.
    qStat.weak = weak || (!qStat.cleared && meetsLeechRule(qStat));
  }

  // Reviews are due by calendar day (local time), not to the minute: a word
  // learned at 20:00 with a 1-day interval is due the whole next day. Progress
  // saved before scheduling existed has no dueAt and is due now.
  function isDue(stats, endOfToday = new Date(now()).setHours(24, 0, 0, 0)) {
    return stats.seen > 0 && (stats.dueAt || 0) < endOfToday;
  }

  // What ReviewScheduler needs, read before the answer is counted: the interval
  // going into it and, when the question wasn't due yet, how long ago it was
  // last answered.
  function scheduleBefore(qStat) {
    const interval = typeof qStat.interval === 'number' ? qStat.interval : 0;
    if (interval <= 0 || isDue(qStat)) return { interval };
    return { interval, earlyDays: Math.max(0, (now() - qStat.lastSeen) / MS_PER_DAY) };
  }

  // Stamps the scheduler's chosen interval and the due date it implies. An early
  // answer that earned no longer interval (a repeat, or a pass with a hint)
  // doesn't put the review off either.
  // Guarded because the standalone test harnesses load progress.js without
  // the learning modules; without a scheduler the app still works, it just
  // stops spacing reviews (every answered question stays due immediately,
  // which is the pre-scheduling behavior).
  function applyInterval(qStat, before, intervalDays) {
    if (typeof ReviewScheduler === 'undefined') return;
    const dueAt = qStat.lastSeen + intervalDays * MS_PER_DAY;
    const keep = before.earlyDays !== undefined && intervalDays <= before.interval;
    qStat.dueAt = keep ? Math.min(qStat.dueAt, dueAt) : dueAt;
    qStat.interval = intervalDays;
  }

  function bumpGradeAndHistory(progress, mode, grade, isCorrect) {
    const gKey = gradeKey(mode, grade);
    const gStat = progress.grades[gKey] || { answered: 0, correct: 0 };
    gStat.answered += 1;
    if (isCorrect) gStat.correct += 1;
    progress.grades[gKey] = gStat;

    progress.history.push(isCorrect);
    if (progress.history.length > HISTORY_LIMIT) progress.history.shift();
  }

  // Recall answers have their own totals and stay out of `answered`/`correct`
  // and the recent-answers history, which describe quiz and Learn answers.
  const EMPTY_RECALL = { seen: 0, recalled: 0, hinted: 0 };

  function bumpGradeRecall(progress, mode, grade, recalled) {
    const gKey = gradeKey(mode, grade);
    const gStat = progress.grades[gKey] || { answered: 0, correct: 0 };
    gStat.recallAnswered = (gStat.recallAnswered || 0) + 1;
    gStat.recallCorrect = (gStat.recallCorrect || 0) + (recalled ? 1 : 0);
    progress.grades[gKey] = gStat;
  }

  // `selectedReading` is the wrong answer the learner actually clicked
  // (omitted/ignored when isCorrect is true). Recorded per-question as
  // `confusions: { [reading]: timesPicked }` so DistractorGenerator can
  // prioritize resurfacing the specific wrong answers a learner keeps
  // falling for — see js/learning/distractors/DistractorGenerator.js.
  // `latencyMs` is how long the learner took to answer (null when not
  // measured). It feeds two things: the stored `latencies` window, and
  // ReviewScheduler's decision about how much to grow the interval — a
  // correct-but-slow answer is treated as weaker evidence than a fluent one.
  function recordAnswer(mode, grade, text, isCorrect, selectedReading, latencyMs) {
    change('answer', { mode, grade, text, isCorrect, selectedReading, latencyMs }, gradeKey(mode, grade));
    return getQuestionStats(questionId(mode, grade, text));
  }

  function applyAnswer(progress, { mode, grade, text, isCorrect, selectedReading, latencyMs }) {
    const qId = questionId(mode, grade, text);
    const qStat = progress.questions[qId] || { seen: 0, correct: 0, wrong: 0, lastSeen: null, lastCorrect: null, confusions: {} };

    const before = scheduleBefore(qStat);
    bumpCounters(qStat, isCorrect, selectedReading);

    const validLatency = typeof latencyMs === 'number' && latencyMs > 0 && latencyMs <= MAX_LATENCY_MS
      ? Math.round(latencyMs)
      : null;
    if (validLatency !== null) {
      qStat.latencies = Array.isArray(qStat.latencies) ? qStat.latencies : [];
      qStat.latencies.push(validLatency);
      while (qStat.latencies.length > LATENCY_SAMPLE_LIMIT) qStat.latencies.shift();
    }

    if (typeof ReviewScheduler !== 'undefined') {
      applyInterval(qStat, before, ReviewScheduler.nextIntervalDays(before, isCorrect, validLatency));
    }

    progress.questions[qId] = qStat;
    bumpGradeAndHistory(progress, mode, grade, isCorrect);
  }

  // Learn mode's counterpart to recordAnswer: instead of an MCQ right/wrong
  // plus latency, the learner self-grades their recall directly (see
  // ReviewScheduler.nextIntervalDaysForGrade). "again" counts as wrong for
  // the seen/correct/wrong and grade-total counters (same as a missed quiz
  // answer); hard/good/easy all count as correct, differing only in how much
  // the interval grows. No latency or confusions data — there's no timer or
  // wrong-option pick in a flashcard flip.
  //
  // `recall`: the answer was hidden until the learner had tried (RecallCard),
  // so the grade is a report of unaided recall. It moves the question's
  // schedule and counters like any other answer, but is totalled separately:
  // self-reported recall and picking from four choices are not one accuracy.
  // `hinted`: passed, but only after opening a hint. Not counted as recalled.
  function recordLearnAnswer(mode, grade, text, quality, { recall = false, hinted = false } = {}) {
    change('learnAnswer', { mode, grade, text, quality, recall, hinted }, gradeKey(mode, grade));
    return getQuestionStats(questionId(mode, grade, text));
  }

  function applyLearnAnswer(progress, { mode, grade, text, quality, recall, hinted }) {
    const qId = questionId(mode, grade, text);
    const qStat = progress.questions[qId] || { seen: 0, correct: 0, wrong: 0, lastSeen: null, lastCorrect: null, confusions: {} };

    const before = scheduleBefore(qStat);
    const isCorrect = quality !== 'again';
    const passedWithHint = isCorrect && hinted;

    bumpCounters(qStat, isCorrect, null, passedWithHint);

    if (typeof ReviewScheduler !== 'undefined') {
      applyInterval(qStat, before, ReviewScheduler.nextIntervalDaysForGrade(before, passedWithHint ? 'hinted' : quality));
    }

    if (recall) {
      const recalled = isCorrect && !hinted;
      const tally = { ...EMPTY_RECALL, ...qStat.recall };
      tally.seen += 1;
      if (recalled) tally.recalled += 1;
      if (hinted) tally.hinted += 1;
      qStat.recall = tally;
      bumpGradeRecall(progress, mode, grade, recalled);
    } else {
      bumpGradeAndHistory(progress, mode, grade, isCorrect);
    }
    progress.questions[qId] = qStat;
  }

  // The learner's own memory story for a kanji or word, shared by every mode.
  // Kept when one grade's stats are reset (they wrote it); resetAll clears it.
  function getHook(text) {
    return readSnapshot().hooks[text] || '';
  }

  function setHook(text, value) {
    change('hook', { text, value });
  }

  function reset(mode, grade) {
    change('reset', { gKey: gradeKey(mode, grade) }, gradeKey(mode, grade));
  }

  function resetAll() {
    change('resetAll', {});
  }

  function applyReset(progress, { gKey }) {
    delete progress.grades[gKey];
    Object.keys(progress.questions).forEach((qId) => {
      if (qId.startsWith(`${gKey}:`)) delete progress.questions[qId];
    });
    progress.resets[gKey] = now();
  }

  // Words and sentences are sometimes removed from the data. Their history is
  // kept but marked `gone`, so they stop counting as a weak spot, as due or as
  // progress: no round can ask them. `texts` is everything the grade has now.
  function markRemoved(mode, grade, texts) {
    const gKey = gradeKey(mode, grade);
    const inData = new Set(texts);
    const { questions } = readSnapshot();
    const changed = Object.keys(questions).filter((id) => id.startsWith(`${gKey}:`)
      && inData.has(id.slice(gKey.length + 1)) === Boolean(questions[id].gone));
    if (changed.length === 0) return;
    change('gone', { ids: Object.fromEntries(changed.map((id) => [id, !questions[id].gone])) }, gKey);
  }

  const OPERATIONS = {
    answer: applyAnswer,
    learnAnswer: applyLearnAnswer,
    hook(progress, { text, value }) {
      if (value.trim()) progress.hooks[text] = value;
      else delete progress.hooks[text];
    },
    gone(progress, { ids }) {
      Object.entries(ids).forEach(([id, gone]) => {
        if (!progress.questions[id]) return;
        if (gone) progress.questions[id].gone = true;
        else delete progress.questions[id].gone;
      });
    },
    reset: applyReset,
    resetAll(progress) {
      Object.assign(progress, emptyProgress(), { resets: { all: now() } });
    },
    time(progress, { date, times }) {
      addDays(progress.days, { [date]: times });
      Object.keys(progress.days).sort().slice(0, -DAYS_LIMIT).forEach((old) => delete progress.days[old]);
    },
  };

  // 'new' -> never seen, 'learning' -> shaky, 'familiar' -> decent, 'mastered' -> solid
  function mastery(stat) {
    if (!stat || stat.seen === 0) return 'new';
    const accuracy = stat.correct / stat.seen;
    if (accuracy < 0.5) return 'learning';
    if (stat.seen >= 3 && accuracy >= 0.9) return 'mastered';
    return 'familiar';
  }

  // `interval` is in days and `dueAt` is an epoch-ms timestamp, both written
  // by ReviewScheduler via recordAnswer. Defaults leave a never-seen question
  // un-scheduled (dueAt null), which QuestionSelector reads as "no due date
  // to measure against" rather than "overdue".
  const DEFAULT_QUESTION_STAT = {
    seen: 0, correct: 0, wrong: 0, lastSeen: null, lastCorrect: null,
    interval: 0, dueAt: null, latencies: [], recall: EMPTY_RECALL,
  };

  // Stable per-question identifier, exposed so callers outside this module
  // (e.g. QuestionSelector) can look up stats without duplicating the
  // gradeKey/questionId naming scheme.
  function getQuestionId(mode, grade, text) {
    return questionId(mode, grade, text);
  }

  // Raw per-question stats, never null — defaults to a zeroed, never-seen
  // record. The returned object is a fresh copy so callers can't mutate
  // stored progress by accident.
  //
  // The nested `latencies`/`confusions`/`recall` are copied explicitly, not left to the
  // spread: a spread is shallow, and since readSnapshot() hands back a shared
  // memoized object, aliasing them would let a caller silently corrupt the
  // cache (and, for `latencies`, the single array literal on
  // DEFAULT_QUESTION_STAT shared by every never-seen question).
  function getQuestionStats(id) {
    const progress = readSnapshot();
    const stored = progress.questions[id];
    const stat = { ...DEFAULT_QUESTION_STAT, ...stored };
    stat.latencies = Array.isArray(stat.latencies) ? [...stat.latencies] : [];
    stat.confusions = { ...(stat.confusions || {}) };
    stat.recall = { ...EMPTY_RECALL, ...stat.recall };
    return stat;
  }

  function isSeen(id) {
    return getQuestionStats(id).seen > 0;
  }

  function getSeenCount(id) {
    return getQuestionStats(id).seen;
  }

  function getCorrectCount(id) {
    return getQuestionStats(id).correct;
  }

  function getWrongCount(id) {
    return getQuestionStats(id).wrong;
  }

  function getLastSeen(id) {
    return getQuestionStats(id).lastSeen;
  }

  // { [wrongReadingPicked]: timesPicked }, {} when the question has never
  // been answered incorrectly (or never seen at all). Fresh object each
  // call — safe for callers to read without risk of mutating stored progress.
  function getConfusions(id) {
    const progress = readSnapshot();
    return { ...(progress.questions[id]?.confusions || {}) };
  }

  // wrong / seen, 0 when never seen. Range 0–1.
  function getErrorRate(id) {
    const stats = getQuestionStats(id);
    return stats.seen === 0 ? 0 : stats.wrong / stats.seen;
  }

  // correct / seen, 0 when never seen. Range 0–1. This is the numeric
  // mastery ratio used by scoring strategies — distinct from the qualitative
  // new/learning/familiar/mastered bucket returned by mastery() above, which
  // the Progress Dashboard uses.
  function getMastery(id) {
    const stats = getQuestionStats(id);
    return stats.seen === 0 ? 0 : stats.correct / stats.seen;
  }

  // A "leech" — see the weak-spot rule above. Callers use it to give the item
  // extra scaffolding (e.g. always show its meaning) the way a teacher spends
  // more time on a stubborn kanji.
  function isLeech(id) {
    const stats = getQuestionStats(id);
    return !stats.gone && isWeakStat(stats);
  }

  // The kanji (or words) this mode met for the first time today, in any grade.
  function getFirstSeenToday(mode) {
    const today = dayKey();
    const idPrefix = new RegExp(`^${MODE_PREFIX[mode] || 'grade'}\\d+:`);
    return Object.entries(readSnapshot().questions)
      .filter(([id, stat]) => stat.firstDay === today && idPrefix.test(id))
      .map(([id]) => id.slice(id.indexOf(':') + 1));
  }

  // { days, needed }: progress towards clearing a weak spot.
  function getWeakProgress(id) {
    const { goodDays } = getQuestionStats(id);
    return { days: Array.isArray(goodDays) ? goodDays.length : 0, needed: WEAK_EXIT_DAYS };
  }

  // How many of this mode's questions are currently leeches — used to gate
  // and label the にがて (weak-spot review) button the same way
  // studiedGrades() gates ふくしゅう. Answered purely from stored question
  // IDs (they already encode mode+grade, e.g. "grade2:山" — see questionId())
  // rather than needing the kanji/word/sentence data loaded, so this stays a
  // cheap, synchronous check the home screen can call on every render.
  // Delegates the actual leech test to isLeech() itself rather than
  // re-implementing the seen/accuracy predicate inline — otherwise this
  // count (and the button it gates) could silently drift out of sync with
  // what leechPickPool() (app.js) actually selects, if isLeech's rule ever
  // changes in only one place.
  function getLeechCount(mode) {
    const progress = readSnapshot();
    const idPrefix = new RegExp(`^${MODE_PREFIX[mode] || 'grade'}\\d+:`);
    return Object.keys(progress.questions)
      .filter((id) => idPrefix.test(id) && isLeech(id))
      .length;
  }

  // Study time. Days are keyed by the learner's own calendar, and sort as text.
  function studyDayKey(date = new Date()) {
    const two = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  }

  // `times`: { [step]: ms }, studied on the day of `at` (StudyTimer.take()).
  function addStudyTime(times, at = Date.now()) {
    const added = Object.entries(times).filter(([, ms]) => ms > 0).map(([step, ms]) => [step, Math.round(ms)]);
    if (added.length > 0) change('time', { date: studyDayKey(new Date(at)), times: Object.fromEntries(added) });
  }

  // The last `count` days, oldest first and today last:
  // { date, ms (the whole day), steps: { [step]: ms } }.
  function getStudyDays(count) {
    const { days } = readSnapshot();
    return Array.from({ length: count }, (_, i) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0); // noon: never skips or repeats a day when clocks change
      date.setDate(date.getDate() - (count - 1 - i));
      const steps = { ...days[studyDayKey(date)] };
      return { date, steps, ms: Object.values(steps).reduce((sum, ms) => sum + ms, 0) };
    });
  }

  // Everything this mode has answered at least once, in any grade.
  function getSeenTexts(mode) {
    const idPrefix = new RegExp(`^${MODE_PREFIX[mode] || 'grade'}\\d+:`);
    return Object.entries(readSnapshot().questions)
      .filter(([id, stat]) => stat.seen > 0 && idPrefix.test(id))
      .map(([id]) => id.slice(id.indexOf(':') + 1));
  }

  function wasSeenToday(id) {
    const lastSeen = getLastSeen(id);
    return Boolean(lastSeen) && new Date(lastSeen).toDateString() === dayKey();
  }

  // How many different items were answered today in any of these modes, in any
  // grade. A word practised for both its reading and its meaning counts once.
  function getSeenTodayCount(...modes) {
    const idPrefix = new RegExp(`^(?:${modes.map((mode) => MODE_PREFIX[mode]).join('|')})(?=\\d+:)`);
    return new Set(Object.keys(readSnapshot().questions)
      .filter((id) => idPrefix.test(id) && wasSeenToday(id))
      .map((id) => id.replace(idPrefix, ''))).size;
  }

  // Due today, not counting what was met for the first time today: a new kanji
  // just missed is still being learned.
  function isOldDue(id) {
    const stats = readSnapshot().questions[id];
    return Boolean(stats) && !stats.gone && stats.firstDay !== dayKey() && isDue(stats);
  }

  function getOldDueCount(mode) {
    const idPrefix = new RegExp(`^${MODE_PREFIX[mode] || 'grade'}\\d+:`);
    return Object.keys(readSnapshot().questions).filter((id) => idPrefix.test(id) && isOldDue(id)).length;
  }

  // The grade to take new questions from: the one where something new was met most
  // recently (most seen on a tie), else the next unfinished one, else any. null
  // when everything has been seen. Needs setTotalQuestions().
  function getNextNewGrade(mode) {
    const grades = Object.keys(totalQuestionsByGradeKey)
      .filter((key) => key.replace(/\d+$/, '') === (MODE_PREFIX[mode] || 'grade'))
      .map((key) => Number(key.match(/\d+$/)[0])).sort((a, b) => a - b);
    const newest = {};
    Object.entries(readSnapshot().questions).forEach(([id, stat]) => {
      const key = id.slice(0, id.indexOf(':'));
      if (stat.seen > 0) newest[key] = Math.max(newest[key] || 0, Date.parse(stat.firstDay) || 0);
    });
    const at = (grade) => newest[gradeKey(mode, grade)];
    const current = grades.filter((grade) => at(grade) !== undefined)
      .sort((a, b) => at(b) - at(a) || getSeenTotal(mode, b) - getSeenTotal(mode, a))[0] ?? 0;
    const unfinished = grades.filter((grade) => getSeenTotal(mode, grade) < getTotalQuestions(mode, grade));
    return unfinished.find((grade) => grade >= current) ?? unfinished[0] ?? null;
  }

  // How many of this mode's questions are due today, in any grade.
  function getDueCount(mode) {
    const endOfToday = new Date().setHours(24, 0, 0, 0);
    const idPrefix = new RegExp(`^${MODE_PREFIX[mode] || 'grade'}\\d+:`);
    return Object.entries(readSnapshot().questions)
      .filter(([id, stats]) => idPrefix.test(id) && !stats.gone && isDue(stats, endOfToday))
      .length;
  }

  // One-decimal accuracy percentage (e.g. 89.6), 0 when nothing answered yet.
  function getAccuracy(stats) {
    if (!stats || stats.answered === 0) return 0;
    return Math.round((stats.correct / stats.answered) * 1000) / 10;
  }

  function getAnswered(stats) {
    return stats ? stats.answered : 0;
  }

  // `answered`/`correct`/`accuracy` are quiz and Learn answers, the `recall…`
  // fields are recall cards, and `practised`/`practisedAccuracy` are both: what
  // counts as having worked on a grade, however it was drilled.
  function describeTotals({ answered = 0, correct = 0, recallAnswered = 0, recallCorrect = 0 }) {
    const practised = answered + recallAnswered;
    return {
      answered,
      correct,
      accuracy: getAccuracy({ answered, correct }),
      recallAnswered,
      recallCorrect,
      recallAccuracy: getAccuracy({ answered: recallAnswered, correct: recallCorrect }),
      practised,
      practisedAccuracy: getAccuracy({ answered: practised, correct: correct + recallCorrect }),
    };
  }

  function getGradeStats(mode, grade) {
    return describeTotals(readSnapshot().grades[gradeKey(mode, grade)] || {});
  }

  function sumGrades(progress, keyPrefix) {
    const total = { answered: 0, correct: 0, recallAnswered: 0, recallCorrect: 0 };
    Object.entries(progress.grades)
      .filter(([key]) => !keyPrefix || key.startsWith(keyPrefix))
      .forEach(([, stats]) => Object.keys(total).forEach((key) => { total[key] += stats[key] || 0; }));
    return describeTotals(total);
  }

  // Aggregate stats across every grade/mode, for the home-screen summary.
  function getOverallStats() {
    return sumGrades(readSnapshot());
  }

  // Same as getOverallStats(), scoped to a single quiz mode (kanji or word).
  function getOverallStatsByMode(mode) {
    return sumGrades(readSnapshot(), MODE_PREFIX[mode]);
  }

  // Total question counts per grade/mode aren't tracked in localStorage —
  // they come from the static dataset (already known to the DOM via the
  // grade buttons' data-kanji-count / data-word-count attributes). Callers
  // register them once so the dashboard can compute a completion percentage
  // without ProgressManager needing to know about the DOM or fetch data.
  const totalQuestionsByGradeKey = {};

  function setTotalQuestions(mode, grade, total) {
    totalQuestionsByGradeKey[gradeKey(mode, grade)] = total;
  }

  function getTotalQuestions(mode, grade) {
    return totalQuestionsByGradeKey[gradeKey(mode, grade)] ?? null;
  }

  // How many different questions of a grade have been answered at least once.
  // All grades are counted in one go, once per snapshot.
  function getSeenTotal(mode, grade) {
    if (!seenByGrade) {
      seenByGrade = {};
      Object.entries(readSnapshot().questions).forEach(([id, stats]) => {
        if (!(stats.seen > 0) || stats.gone) return;
        const gKey = id.slice(0, id.indexOf(':'));
        seenByGrade[gKey] = (seenByGrade[gKey] || 0) + 1;
      });
    }
    return seenByGrade[gradeKey(mode, grade)] || 0;
  }

  // Percentage of a grade's question pool answered at least once so far, or
  // null when the total is unknown (caller should hide the percentage then).
  function getGradeProgressPercent(mode, grade) {
    const total = getTotalQuestions(mode, grade);
    if (!total) return null;
    return Math.min(100, Math.round((getSeenTotal(mode, grade) / total) * 100));
  }

  // Grade-level status, analogous to mastery() above but computed from the
  // grade's aggregate answered/correct counts rather than a single
  // question's history. Powers the home-screen per-grade breakdown so a
  // learner can see which grades are weak without opening each one.
  function getGradeStatus(mode, grade) {
    const stats = getGradeStats(mode, grade);
    if (stats.practised === 0) return 'new';
    if (stats.practisedAccuracy < 50) return 'learning';
    const percent = getGradeProgressPercent(mode, grade);
    if (stats.practisedAccuracy >= 90 && percent !== null && percent >= 90) return 'mastered';
    return 'familiar';
  }

  // Most recent quiz and Learn answers (oldest first), correct/incorrect,
  // across every mode/grade — used for the "recent performance" sparkline.
  function getRecentHistory(limit = 20) {
    const progress = readSnapshot();
    return progress.history.slice(-limit);
  }

  // Whether a backup's record can be loaded safely (js/backup.js). Fields that
  // may be missing are the ones every reader above already defaults.
  const isCount = (value) => Number.isFinite(value) && value >= 0;
  const optional = (test) => (value) => value === undefined || value === null || test(value);
  const isBoolean = (value) => typeof value === 'boolean';
  const isString = (value) => typeof value === 'string';
  const listOf = (test) => (value) => Array.isArray(value) && value.every(test);
  const mapOf = (test) => (value) => Backup.isRecord(value) && Object.values(value).every(test);
  const shapeOf = (shape) => (value) => Backup.isRecord(value)
    && Object.entries(shape).every(([field, test]) => test(value[field]));

  // A real date, so not 2027-02-31. Steps this version doesn't know are fine: they
  // are kept and count towards the day's total.
  const isDate = (text) => {
    const parts = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text);
    return Boolean(parts) && studyDayKey(new Date(Number(parts[1]), parts[2] - 1, Number(parts[3]))) === text;
  };
  const isDays = (value) => mapOf(mapOf(isCount))(value) && Object.keys(value).every(isDate);

  const isValidRecord = shapeOf({
    version: optional((version) => version === VERSION),
    grades: optional(mapOf(shapeOf({
      answered: isCount, correct: isCount, recallAnswered: optional(isCount), recallCorrect: optional(isCount),
    }))),
    questions: mapOf(shapeOf({
      seen: isCount, correct: isCount, wrong: isCount,
      lastSeen: optional(isCount), lastCorrect: optional(isBoolean),
      interval: optional(isCount), dueAt: optional(isCount),
      latencies: optional(listOf(isCount)), confusions: optional(mapOf(isCount)), recall: optional(mapOf(isCount)),
      weak: optional(isBoolean), cleared: optional(isBoolean), gone: optional(isBoolean),
      firstDay: optional(isString), missDay: optional(isString), goodDays: optional(listOf(isString)),
    })),
    hooks: optional(mapOf(isString)),
    history: optional(listOf(isBoolean)),
    days: optional(isDays),
  });

  const backup = {
    key: STORAGE_KEY,
    // Read again, because another tab may have saved a moment ago, or left changes when
    // it was closed. Best through exclusively(), so that no tab is halfway. Throws rather than
    // giving out a record without the part that can't be read.
    read() {
      const [known, knownLog] = [snapshot, snapshotLog];
      forgetSnapshot();
      if (readSnapshot().unread) {
        if (!known || known.unread) throw new Error('保存した記録を読めません — The saved progress can\'t be read');
        [snapshot, snapshotLog] = [known, knownLog];
      }
      return load();
    },
    isValid: isValidRecord,
    count: (record) => Object.values(record.questions).filter((stats) => stats.seen > 0).length,
    // Only through exclusively(), so that no tab is halfway through saving.
    write(record) {
      const { days, ...progress } = normalize(record);
      const undoProgress = Backup.replaceRecord(STORAGE_KEY, progress);
      let undoDays;
      try {
        undoDays = Backup.replaceRecord(DAYS_KEY, { days, resets: { all: Date.now() } });
      } catch (err) {
        undoProgress();
        throw err;
      }
      const before = { pending, handedOver, failing };
      pending = [];
      handedOver = {};
      failing = false;
      forgetSnapshot();
      return () => { undoDays(); undoProgress(); ({ pending, handedOver, failing } = before); forgetSnapshot(); };
    },
  };

  // Takes over what closed tabs left behind, and days from an older version. Again
  // when the page returns from the back/forward cache, where it hears of no changes.
  function start(listener) {
    onUpdate = listener;
    if (typeof addEventListener === 'function') {
      addEventListener('pageshow', (e) => { if (e.persisted) { forgetSnapshot(); requestCommit(); } });
    }
    requestCommit();
  }

  return {
    load,
    backup,
    start,
    exclusively,
    handOver,
    retry: requestCommit,
    isUnsaved: () => failing,
    isUnreadable: () => Boolean(readSnapshot().unread),
    recordAnswer,
    recordLearnAnswer,
    reset,
    resetAll,
    markRemoved,
    mastery,
    getQuestionId,
    getQuestionStats,
    isSeen,
    getSeenCount,
    getCorrectCount,
    getWrongCount,
    getLastSeen,
    getConfusions,
    getErrorRate,
    getMastery,
    isLeech,
    getWeakProgress,
    getFirstSeenToday,
    getHook,
    setHook,
    getLeechCount,
    isDue: (stats) => isDue(stats),
    getDueCount,
    isOldDue,
    getOldDueCount,
    getSeenTexts,
    wasSeenToday,
    getSeenTodayCount,
    getNextNewGrade,
    addStudyTime,
    getStudyDays,
    getGradeStats,
    getGradeStatus,
    getOverallStats,
    getOverallStatsByMode,
    getAccuracy,
    getAnswered,
    setTotalQuestions,
    getTotalQuestions,
    getGradeProgressPercent,
    getRecentHistory,
  };
})();

