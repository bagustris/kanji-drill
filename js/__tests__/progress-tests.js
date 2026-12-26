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
const context = {
  Date: FakeDate,
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
};
vm.createContext(context);
const source = fs.readFileSync(path.join(__dirname, '..', 'progress.js'), 'utf8');
const P = vm.runInContext(`${source}\nProgressManager;`, context);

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
store['kanji-drill-progress'] = JSON.stringify({ questions: { 'grade1:水': { seen: 4, correct: 1, wrong: 3 } } });
assert.equal(weak('水'), true);
answer('水', true);
assert.equal(weak('水'), true);

console.log('progress tests passed');

answer('土', true);
assert.equal(P.isFirstSeenToday(P.getQuestionId('kanji', 1, '土')), true);
nextDay();
assert.equal(P.isFirstSeenToday(P.getQuestionId('kanji', 1, '土')), false);
console.log('first-seen day test passed');
