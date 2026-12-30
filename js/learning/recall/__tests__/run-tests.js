// Dependency-free tests for recall cards, in the style of
// js/learning/review/__tests__/run-tests.js. Loads the files the way
// index.html does, with a stub localStorage and a fixed clock, and checks the
// prompts against the real grade files.
//
// Run with: node js/learning/recall/__tests__/run-tests.js

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const DAY = 24 * 60 * 60 * 1000;

let now = new Date(2026, 0, 1, 12).getTime();
class FakeDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const store = {};
let onStorage = null;
const context = vm.createContext({
  Date: FakeDate,
  addEventListener: (type, listener) => { onStorage = listener; },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
});
const FILES = [
  'js/progress.js',
  'js/learning/review/ReviewSchedulerConfig.js',
  'js/learning/review/ReviewScheduler.js',
  'js/learning/recall/RecallCard.js',
  'js/learning/recall/RecallPrompt.js',
];
vm.runInContext(FILES.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n')
  + '\nObject.assign(globalThis, { ProgressManager, RecallCard, RecallPrompt });', context, { filename: 'recall-bundle.js' });
const { ProgressManager: P, RecallCard: C, RecallPrompt: Q } = context;

// Values made inside the vm have that realm's prototypes; compare by content.
const same = (actual, expected, message) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), message);
const stats = (mode, grade, text) => P.getQuestionStats(P.getQuestionId(mode, grade, text));
const RECALL = { recall: true };

let failures = 0;
function test(name, fn) {
  P.resetAll();
  try { fn(); console.log(`  ok  ${name}`); } catch (err) { failures += 1; console.log(`FAIL  ${name}\n      ${err.message}`); }
}

console.log('RecallCard: prompt, reveal, grade');

test('nothing can be graded before the reveal', () => {
  const card = C.create(0);
  C.QUALITIES.forEach((quality) => assert.equal(C.grade(card, quality, 5000), card));
  assert.equal(C.isRevealed(card), false);
});

test('a reveal then one grade is one result', () => {
  const revealed = C.reveal(C.create(0), 1000);
  assert.equal(C.isRevealed(revealed), true);
  const graded = C.grade(revealed, 'good', 2000);
  assert.equal(graded.quality, 'good');
  assert.equal(C.isUnaided(graded), true);
  assert.equal(C.grade(graded, 'easy', 3000), graded, 'a second grade is ignored');
  assert.equal(C.reveal(graded, 3000), graded);
});

test('the second half of a double tap neither reveals nor grades', () => {
  const card = C.create(0);
  assert.equal(C.reveal(card, C.SETTLE_MS - 1), card);
  const revealed = C.reveal(card, C.SETTLE_MS);
  assert.equal(C.grade(revealed, 'good', C.SETTLE_MS + 1), revealed);
});

test('a hint rules out Good and Easy, and is never unaided recall', () => {
  const hinted = C.reveal(C.takeHint(C.create(0)), 1000);
  same(C.allowedQualities(hinted), ['again', 'hard']);
  assert.equal(C.grade(hinted, 'good', 2000), hinted);
  const graded = C.grade(hinted, 'hard', 2000);
  assert.equal(graded.phase, 'graded');
  assert.equal(C.isUnaided(graded), false);
});

test('a hint taken after the reveal changes nothing', () => {
  const revealed = C.reveal(C.create(0), 1000);
  assert.equal(C.takeHint(revealed), revealed);
});

console.log('RecallPrompt: what shows before the reveal');

test('the answer of every mode is hidden until the reveal', () => {
  const answer = {
    kanji: 'readings', word: 'readings', sentence: 'readings', reverse: 'glyph',
    meaning: 'meaning', wordMeaning: 'meaning',
  };
  Object.entries(answer).forEach(([mode, part]) => {
    assert.equal(Q.shows(mode, part, false), false, `${mode} hides ${part}`);
    assert.equal(Q.shows(mode, part, true), true, `${mode} reveals ${part}`);
    assert.equal(Q.shows(mode, 'examples', false), false, `${mode} hides examples`);
  });
  ['kanji', 'word', 'sentence'].forEach((mode) => assert.equal(Q.shows(mode, 'meaning', false), false, `${mode} hides the meaning`));
});

test('glosses: several meanings, and none', () => {
  same(Q.glosses('mind; idea'), ['mind', 'idea']);
  same(Q.glosses('go home, go back [v.i.]'), ['go home', 'go back [v.i.]']);
  same(Q.glosses('rainy season (in Japan, early June; July)'), ['rainy season (in Japan, early June; July)']);
  [undefined, null, '', ' ; ', '(as in 昆虫)', '[v.i.]'].forEach((bad) => same(Q.glosses(bad), []));
});

test('mask blanks every form it is given, longest first', () => {
  assert.equal(Q.mask('insect (as in 昆虫)', '昆'), 'insect (as in 〇虫)');
  assert.equal(Q.mask('Go home, then go', ['go', 'go home']), '〇, then 〇');
  assert.equal(Q.mask(undefined, 'x'), '');
});

test('contexts: the kanji alone is no context, and a telling word comes first', () => {
  const examples = [{ word: '川', reading: 'かわ' }, { word: '川べり', reading: 'かわべり' }, { word: '川上', reading: 'かわかみ', gloss: 'upstream' }];
  same(Q.contexts('川', examples), [{ word: '〇上', reading: 'かわかみ', gloss: 'upstream' }]);
  same(Q.contexts('川', undefined), []);
});

test('alternatives need the same reading and a shared meaning', () => {
  const entries = [
    { kanji: '聞', reading: 'き.く', meaning: 'hear; listen' },
    { kanji: '聴', reading: 'き.く', meaning: 'listen' },
    { kanji: '効', reading: 'き.く', meaning: 'be effective' },
  ];
  same(Q.alternatives(entries[0], entries), ['聴']);
  same(Q.alternatives(entries[2], entries), []);
});

const DATA = path.join(ROOT, 'vendor', 'kanji-data');
if (fs.existsSync(path.join(DATA, 'kanji', 'kyoiku-grade1.json'))) {
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const kanji = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((g) => read(path.join(DATA, 'kanji', `kyoiku-grade${g}.json`)));
  const examples = read(path.join(ROOT, 'data', 'reading-examples.json'));

  test('no reverse prompt in the real data contains its own kanji', () => {
    kanji.forEach((entry) => {
      const words = [...Object.values(examples[entry.kanji] || {}).flat(), ...(entry.examples || [])];
      const shown = JSON.stringify([Q.mask(entry.meaning, entry.kanji), Q.contexts(entry.kanji, words, words.length)]);
      assert.ok(!shown.includes(entry.kanji), `${entry.kanji}: ${shown}`);
    });
  });

  test('meaning practice skips only the kanji that have a usage note and no meaning', () => {
    const words = [1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((g) => read(path.join(DATA, 'words', `kyoiku-words${g}.json`)));
    const skipped = [...kanji, ...words].filter((entry) => Q.glosses(entry.meaning).length === 0);
    same(skipped.map((entry) => entry.kanji || entry.word), ['第', '奈']);
  });
} else {
  console.log('  --  real-data checks skipped (vendor/kanji-data is not checked out)');
}

console.log('Recording a recall grade');

test('again lapses: due now, and counted as a miss', () => {
  P.recordLearnAnswer('kanji', 1, '山', 'good', RECALL);
  P.recordLearnAnswer('kanji', 1, '山', 'again', RECALL);
  const s = stats('kanji', 1, '山');
  assert.equal(s.interval, 0);
  assert.equal(s.dueAt, now);
  same([s.seen, s.correct, s.wrong], [2, 1, 1]);
});

test('hard, good and easy each move the schedule once', () => {
  const next = (quality) => {
    P.resetAll();
    P.recordLearnAnswer('kanji', 1, '山', 'good', RECALL);
    now += DAY;
    return P.recordLearnAnswer('kanji', 1, '山', quality, RECALL).interval;
  };
  assert.equal(next('hard'), 1.2);
  assert.equal(next('good'), 2.5);
  assert.equal(next('easy'), 3.25);
  assert.equal(stats('kanji', 1, '山').dueAt, now + 3.25 * DAY);
});

test('recall has its own totals; quiz accuracy and history do not move', () => {
  P.recordAnswer('kanji', 1, '山', true, null, 1000);
  const quiz = P.getGradeStats('kanji', 1);
  P.recordLearnAnswer('kanji', 1, '川', 'again', RECALL);
  P.recordLearnAnswer('kanji', 1, '木', 'good', RECALL);
  const s = P.getGradeStats('kanji', 1);
  same([s.answered, s.correct, s.accuracy], [quiz.answered, quiz.correct, 100]);
  same([s.recallAnswered, s.recallCorrect, s.recallAccuracy], [2, 1, 50]);
  same([s.practised, s.practisedAccuracy], [3, 66.7]);
  same(P.getRecentHistory(), [true]);
  same(stats('kanji', 1, '木').recall, { seen: 1, recalled: 1, hinted: 0 });
});

test('a pass with a hint is not recall, does not grow the interval, is not a miss', () => {
  [0, 1, 3].forEach((days) => { now += days * DAY; P.recordLearnAnswer('kanji', 1, '山', 'good', RECALL); });
  assert.equal(stats('kanji', 1, '山').interval, 6.25);
  P.recordLearnAnswer('kanji', 1, '山', 'hard', { recall: true, hinted: true });
  const s = stats('kanji', 1, '山');
  assert.equal(s.interval, 3.125);
  same([s.seen, s.correct, s.wrong], [4, 3, 0]);
  same(s.recall, { seen: 4, recalled: 3, hinted: 1 });
});

test('a pass with a hint before the due day never puts the review off', () => {
  [0, 1, 3].forEach((days) => { now += days * DAY; P.recordLearnAnswer('kanji', 1, '山', 'good', RECALL); });
  const { dueAt } = stats('kanji', 1, '山');
  now += 5 * DAY; // due in 1.25 days, half the interval is 3.125
  P.recordLearnAnswer('kanji', 1, '山', 'hard', { recall: true, hinted: true });
  same([stats('kanji', 1, '山').interval, stats('kanji', 1, '山').dueAt], [3.125, dueAt]);
});

test('a first pass with a hint comes back in a day', () => {
  assert.equal(P.recordLearnAnswer('kanji', 1, '山', 'hard', { recall: true, hinted: true }).interval, 1);
});

test('hints cannot clear a weak spot', () => {
  for (let i = 0; i < 3; i++) P.recordLearnAnswer('kanji', 1, '山', 'again', RECALL);
  const id = P.getQuestionId('kanji', 1, '山');
  assert.equal(P.isLeech(id), true);
  for (let i = 0; i < 4; i++) { now += DAY; P.recordLearnAnswer('kanji', 1, '山', 'hard', { recall: true, hinted: true }); }
  assert.equal(P.isLeech(id), true);
  for (let i = 0; i < 3; i++) { now += DAY; P.recordLearnAnswer('kanji', 1, '山', 'good', RECALL); }
  assert.equal(P.isLeech(id), false);
});

test('Learn mode is recorded as before', () => {
  P.recordLearnAnswer('kanji', 1, '山', 'good');
  const s = P.getGradeStats('kanji', 1);
  same([s.answered, s.correct, s.recallAnswered], [1, 1, 0]);
  same(P.getRecentHistory(), [true]);
});

console.log('Meaning is a skill of its own');

test('they never touch the reading or reverse records of the same kanji', () => {
  P.recordAnswer('kanji', 1, '山', true, null, 1000);
  P.recordAnswer('reverse', 1, '山', false, '川', 1000);
  P.recordAnswer('word', 1, '山', true, null, 1000);
  const before = JSON.parse(store['kanji-drill-progress']);
  ['meaning', 'wordMeaning'].forEach((mode) => P.recordLearnAnswer(mode, 1, '山', 'again', RECALL));
  const after = JSON.parse(store['kanji-drill-progress']);
  Object.keys(before.questions).forEach((id) => same(after.questions[id], before.questions[id], id));
  Object.keys(before.grades).forEach((key) => same(after.grades[key], before.grades[key], key));
  same(after.history, before.history);
  same(Object.keys(after.questions).slice(3), ['meaning1:山', 'wordmeaning1:山']);
});

test('each skill reports, schedules and resets only itself', () => {
  P.recordLearnAnswer('meaning', 1, '山', 'good', RECALL);
  P.recordLearnAnswer('wordMeaning', 1, '山', 'again', RECALL);
  P.recordAnswer('word', 1, '山', true, null, 1000);
  assert.equal(P.getOverallStatsByMode('meaning').recallAnswered, 1);
  assert.equal(P.getOverallStatsByMode('wordMeaning').recallAccuracy, 0);
  assert.equal(P.getOverallStatsByMode('word').practised, 1);
  assert.equal(P.getOverallStats().answered, 1);
  P.reset('meaning', 1);
  same([stats('meaning', 1, '山').seen, stats('wordMeaning', 1, '山').seen, stats('word', 1, '山').seen], [0, 1, 1]);
});

test('progress saved before recall existed loads unchanged', () => {
  const old = {
    version: 1,
    lastUpdated: '2026-12-01T00:00:00.000Z',
    grades: { grade1: { answered: 10, correct: 9 }, reverse1: { answered: 4, correct: 2 } },
    questions: { 'grade1:山': { seen: 5, correct: 5, wrong: 0, lastSeen: 1, lastCorrect: true, interval: 15.625, dueAt: 2 } },
    history: [true, false],
  };
  store['kanji-drill-progress'] = JSON.stringify(old);
  onStorage({ key: 'kanji-drill-progress' });
  const s = P.getGradeStats('kanji', 1);
  same([s.answered, s.correct, s.accuracy, s.recallAnswered, s.practised], [10, 9, 90, 0, 10]);
  assert.equal(P.getGradeStatus('meaning', 1), 'new');
  P.recordLearnAnswer('meaning', 1, '山', 'good', RECALL);
  const saved = JSON.parse(store['kanji-drill-progress']);
  same(saved.grades.grade1, old.grades.grade1);
  same(saved.questions['grade1:山'], old.questions['grade1:山']);
});

console.log(failures === 0 ? '\nAll tests passed.\n' : `\n${failures} test(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
