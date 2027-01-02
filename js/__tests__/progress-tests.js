// Run: node js/__tests__/progress-tests.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

let now = new Date(2026, 0, 1, 12).getTime();
class FakeDate extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const store = {};
let onStorage = null;
let reads = 0;
const context = {
  Date: FakeDate,
  addEventListener: (type, listener) => { onStorage = listener; },
  localStorage: {
    getItem: (k) => { reads += 1; return k in store ? store[k] : null; },
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
};
vm.createContext(context);
const source = ['progress.js', 'learning/review/ReviewSchedulerConfig.js', 'learning/review/ReviewScheduler.js']
  .map((file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).join('\n');
const P = vm.runInContext(`${source}\nProgressManager;`, context);

// Another tab (or an older version of the app) wrote this.
const storeFromOutside = (progress) => {
  store['kanji-drill-progress'] = JSON.stringify(progress);
  onStorage({ key: 'kanji-drill-progress' });
};

const nextDay = () => { now += 24 * 60 * 60 * 1000; };
const answer = (text, ok) => P.recordAnswer('kanji', 1, text, ok);
const weak = (text) => P.isLeech(P.getQuestionId('kanji', 1, text));

[false, false, false].forEach((ok) => answer('木', ok));
assert.equal(weak('木'), true, 'three misses make a weak spot');
[true, true, true, true].forEach((ok) => answer('木', ok));
assert.equal(weak('木'), true, 'same-day answers after a miss do not clear it');
nextDay(); answer('木', true); answer('木', true);
nextDay(); answer('木', true);
assert.equal(weak('木'), true, 'two good days are not enough');
nextDay(); answer('木', true);
assert.equal(weak('木'), false, 'third good day clears it');

[false, false, false].forEach((ok) => answer('火', ok));
nextDay(); answer('火', true);
nextDay(); answer('火', false);
assert.equal(P.getWeakProgress(P.getQuestionId('kanji', 1, '火')).days, 0, 'a miss restarts the count');

// Data saved before the weak flag existed keeps its weak spots.
storeFromOutside({ questions: { 'grade1:水': { seen: 4, correct: 1, wrong: 3 } } });
assert.equal(weak('水'), true);
answer('水', true);
assert.equal(weak('水'), true);

// Study time, by day.
storeFromOutside({ questions: {} });
const ms = (count) => P.getStudyDays(count).map((day) => day.ms).join();
assert.equal(ms(2), '0,0', 'data from before study time existed');
P.addStudyTime({ review: 1000.4 });
P.addStudyTime({ review: 500, read: 200 });
P.addStudyTime({});
assert.equal(P.getStudyDays(1)[0].steps.review, 1500);
nextDay(); nextDay();
P.addStudyTime({ other: 50 });
assert.equal(ms(4), '0,1700,0,50', 'a day without study stays empty');
for (let i = 0; i < 400; i++) { nextDay(); P.addStudyTime({ other: 1 }); }
assert.equal(Object.keys(P.load().days).length, 366, 'about a year is kept');

// What the daily plan asks.
storeFromOutside({ questions: {} });
[1, 2, 3].forEach((grade) => P.setTotalQuestions('kanji', grade, 2));
P.setTotalQuestions('word', 1, 9);
assert.equal(P.getNextNewGrade('kanji'), 1, 'starts with grade 1');
P.recordAnswer('kanji', 2, '引', true);
assert.equal(P.getNextNewGrade('kanji'), 2, 'goes on where the learner is');
P.recordAnswer('kanji', 2, '羽', false);
assert.equal(P.getNextNewGrade('kanji'), 3, 'then the next grade');
assert.equal(P.getOldDueCount('kanji'), 0, 'missed today for the first time: not a review yet');
assert.equal(P.getDueCount('kanji'), 1);
assert.equal(P.getSeenTexts('kanji').join(''), '引羽');
assert.equal(P.wasSeenToday('grade2:引'), true);
P.recordAnswer('kanji', 2, '引', true);
assert.equal(P.getSeenTodayCount('kanji'), 2, 'each kanji counts once');
assert.equal(P.getSeenTodayCount('word', 'wordMeaning'), 0);
P.recordAnswer('word', 1, '山', true);
P.recordLearnAnswer('wordMeaning', 1, '山', 'good', { recall: true });
P.recordLearnAnswer('wordMeaning', 1, '川', 'good', { recall: true });
assert.equal(P.getSeenTodayCount('word'), 1);
assert.equal(P.getSeenTodayCount('word', 'wordMeaning'), 2, 'reading and meaning of one word count once');
nextDay();
assert.equal(P.getOldDueCount('kanji'), 2);
assert.equal(P.wasSeenToday('grade2:引'), false);
assert.equal(P.getSeenTodayCount('kanji'), 0);
['医', '員'].forEach((text) => P.recordAnswer('kanji', 3, text, true));
assert.equal(P.getNextNewGrade('kanji'), 1, 'then what was skipped');
['一', '右'].forEach((text) => P.recordAnswer('kanji', 1, text, true));
assert.equal(P.getNextNewGrade('kanji'), null);

console.log('progress tests passed');

// A third, correct try can still leave accuracy under half.
[false, false, true].forEach((ok) => answer('金', ok));
assert.equal(weak('金'), true);

// A cleared spot stays cleared on correct answers, even at low accuracy.
for (let i = 0; i < 8; i++) answer('月', false);
for (let i = 0; i < 3; i++) { nextDay(); answer('月', true); }
assert.equal(weak('月'), false);
nextDay(); answer('月', true);
assert.equal(weak('月'), false);
answer('月', false);
assert.equal(weak('月'), true);

answer('土', true);
assert.ok(P.getFirstSeenToday('kanji').includes('土'));
assert.equal(P.getFirstSeenToday('reverse').length, 0);
nextDay();
assert.equal(P.getFirstSeenToday('kanji').length, 0);
console.log('first-seen day test passed');

// Reviews are due by calendar day: learned at 20:00, due the whole next day.
const at = (day, hour) => { now = new Date(2026, 2, day, hour).getTime(); };
const id = (text) => P.getQuestionId('kanji', 1, text);
const due = (text) => P.isDue(P.getQuestionStats(id(text)));
P.resetAll();
at(1, 20); answer('山', true);
assert.equal(due('山'), false);
assert.equal(P.getDueCount('kanji'), 0);
at(1, 23); assert.equal(due('山'), false);
at(2, 0); assert.equal(due('山'), true);
at(2, 19);
assert.equal(P.getDueCount('kanji'), 1);
assert.equal(P.getDueCount('reverse'), 0, 'each mode counts its own');
answer('川', false);
assert.equal(P.getDueCount('kanji'), 2, 'a miss is due the same day');
assert.equal(P.isDue(P.getQuestionStats(id('空'))), false, 'never seen is not due');

// Repeating a question on one day leaves its schedule alone.
answer('山', true);
const { interval, dueAt } = P.getQuestionStats(id('山'));
assert.equal(interval, 2.5, 'due by the day, so it was a full review');
at(2, 21); answer('山', true); answer('山', true);
P.recordLearnAnswer('kanji', 1, '山', 'easy');
assert.equal(P.getQuestionStats(id('山')).interval, interval);
assert.equal(P.getQuestionStats(id('山')).dueAt, dueAt);
answer('山', false);
assert.equal(due('山'), true, 'an early miss still resets it');
// Early, but after long enough to earn more than it had.
at(3, 12); answer('山', true); at(4, 12); answer('山', true);
assert.equal(P.getQuestionStats(id('山')).interval, 2.5, 'due again on day 7');
at(6, 12); assert.equal(due('山'), false); answer('山', true);
assert.equal(P.getQuestionStats(id('山')).interval, 5, 'two days remembered, times 2.5');
assert.equal(P.getQuestionStats(id('山')).dueAt, now + 5 * 24 * 60 * 60 * 1000);
console.log('review schedule test passed');

// The progress bar counts different questions, not answers.
P.resetAll();
P.setTotalQuestions('kanji', 1, 80);
for (let i = 0; i < 80; i++) answer(i % 2 ? '山' : '川', true);
assert.equal(P.getGradeProgressPercent('kanji', 1), 3);
assert.equal(P.getGradeStatus('kanji', 1), 'familiar');
P.recordLearnAnswer('kanji', 1, '木', 'good', { recall: true });
assert.equal(P.getGradeProgressPercent('kanji', 1), 4);

// A question that is no longer in the data keeps its history but counts nowhere.
[false, false, false].forEach((ok) => P.recordAnswer('word', 2, 'お祭り', ok));
P.setTotalQuestions('word', 2, 10);
assert.deepEqual([P.getLeechCount('word'), P.getDueCount('word'), P.getGradeProgressPercent('word', 2)], [1, 1, 10]);
P.markRemoved('word', 2, ['祭り']);
assert.deepEqual([P.getLeechCount('word'), P.getDueCount('word'), P.getGradeProgressPercent('word', 2)], [0, 0, 0]);
assert.equal(P.getQuestionStats(P.getQuestionId('word', 2, 'お祭り')).wrong, 3);
assert.equal(P.getDueCount('kanji'), 0);
P.markRemoved('word', 2, ['祭り', 'お祭り']);
assert.equal(P.getLeechCount('word'), 1, 'it counts again when the data has it again');

// Reading stats never goes back to storage until something is written.
P.getLeechCount('word');
reads = 0;
for (let i = 0; i < 100; i++) { P.getQuestionStats(id('山')); P.getGradeProgressPercent('kanji', 1); }
assert.equal(reads, 0);
P.setHook('山', 'three peaks');
assert.equal(P.getHook('山'), 'three peaks');
storeFromOutside({ questions: {} });
assert.equal(P.isSeen(id('山')), false, 'a write from another tab is picked up');
console.log('progress, removed questions and snapshot tests passed');
