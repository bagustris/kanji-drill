// Plain-Node tests for the backup file (Settings -> バックアップ): saving, checking
// and restoring. Run with: node js/__tests__/backup-tests.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert');

const PROGRESS = 'kanji-drill-progress';
const DAYS = 'kanji-drill-days';
const SETTINGS = 'kanji-drill-settings';
const store = {};
let room = Infinity; // characters that fit in storage
const used = () => Object.entries(store).reduce((sum, [k, v]) => sum + k.length + v.length, 0);
const context = {
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      if (used() - (k in store ? k.length + store[k].length : 0) + k.length + String(v).length > room) throw new Error('QuotaExceededError');
      store[k] = String(v);
    },
    removeItem: (k) => { delete store[k]; },
  },
};
vm.createContext(context);
const source = ['backup.js', 'settings.js', 'progress.js', 'learning/review/ReviewSchedulerConfig.js', 'learning/review/ReviewScheduler.js']
  .map((file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).join('\n');
const { Backup, P, S } = vm.runInContext(`${source}\n({ Backup, P: ProgressManager, S: SettingsManager });`, context);
const stores = [P.backup, S.backup];
const saved = () => JSON.parse(JSON.stringify(store));

// One of everything the app records.
P.recordAnswer('kanji', 1, '山', true, 'やま', 900);
P.recordAnswer('kanji', 1, '川', false, 'かい', 1200);
P.recordAnswer('word', 2, '学校', true);
P.recordLearnAnswer('sentence', 1, '学校へいく。', 'easy');
P.recordLearnAnswer('meaning', 1, '山', 'hard', { recall: true, hinted: true });
P.recordLearnAnswer('kanji', 1, '川', 'again', { recall: true });
P.markRemoved('word', 2, ['人口']);
P.setHook('川', 'three "streams"');
P.addStudyTime({ review: 90000, other: 10 });
S.set('roundSize', 'all');
const before = saved();
const text = Backup.create(stores, new Date(2026, 11, 30, 23, 59));

assert.equal(Backup.fileName(new Date(2026, 0, 5, 0, 1)), 'kanji-drill-backup-2026-01-05.json', 'the date is the local one');
const file = JSON.parse(text);
assert.deepEqual(Object.keys(file), ['app', 'format', 'savedAt', 'data']);
assert.deepEqual([file.app, file.format, file.savedAt], ['kanji-drill', 1, new Date(2026, 11, 30, 23, 59).toISOString()]);
assert.deepEqual(Object.keys(file.data), [PROGRESS, SETTINGS]);
assert.deepEqual(file.data[PROGRESS], { ...JSON.parse(before[PROGRESS]), days: JSON.parse(before[DAYS]).days }, 'study time is in the progress record');
console.log('save test passed');

// Anything that isn't a complete backup of this app is refused with a message,
// and storage isn't touched.
const withData = (change) => { const copy = JSON.parse(text); change(copy.data); return JSON.stringify(copy); };
const refused = (contents, message) => {
  assert.throws(() => Backup.parse(contents, stores), (err) => message.test(err.message), contents.slice(0, 80));
  assert.deepEqual(saved(), before);
};
refused('', /not a backup file/);
refused('水,みず', /not a backup file/);
refused(text.slice(0, -20), /not a backup file/);
refused('null', /not a Kanji Drill backup/);
refused('[1]', /not a Kanji Drill backup/);
refused('{"questions":{}}', /not a Kanji Drill backup/);
refused(text.replace('"app":"kanji-drill"', '"app":"kotoba"'), /not a Kanji Drill backup/);
refused(text.replace('"format":1', '"format":2'), /another version/);
refused(JSON.stringify({ ...file, data: undefined }), /damaged/);
[
  (d) => { delete d[PROGRESS]; },
  (d) => { delete d[SETTINGS]; },
  (d) => { d.other = {}; },
  (d) => { d[PROGRESS] = []; },
  (d) => { delete d[PROGRESS].questions; },
  (d) => { d[PROGRESS].version = 2; },
  (d) => { d[PROGRESS].questions['grade1:山'] = null; },
  (d) => { d[PROGRESS].questions['grade1:山'].seen = '3'; },
  (d) => { d[PROGRESS].questions['grade1:山'].dueAt = 'soon'; },
  (d) => { d[PROGRESS].questions['grade1:川'].confusions = ['かい']; },
  (d) => { d[PROGRESS].questions['grade1:山'].latencies = 900; },
  (d) => { d[PROGRESS].grades.grade1 = 5; },
  (d) => { d[PROGRESS].hooks['川'] = { a: 1 }; },
  (d) => { d[PROGRESS].history = [1, 0]; },
  (d) => { d[PROGRESS].days = { '2027-02-31': { read: 5 } }; },
  (d) => { d[PROGRESS].days = { '2027-2-3': { read: 5 } }; },
  (d) => { d[PROGRESS].days = { '2027-02-28': { read: -5 } }; },
  (d) => { d[SETTINGS].roundSize = 0; },
  (d) => { d[SETTINGS].studyMode = 'exam'; },
  (d) => { d[SETTINGS].autoAdvance = 'yes'; },
].forEach((change) => refused(withData(change), /damaged/));
// A step from a later version is kept: it still counts towards the day.
const laterStep = withData((d) => { d[PROGRESS].days = { '2028-02-29': { writing: 5 } }; });
assert.deepEqual(Backup.parse(laterStep, stores)[PROGRESS].days, { '2028-02-29': { writing: 5 } });
console.log('refused file tests passed');

// Progress saved by the first versions still loads: it has no schedule and no
// history, and settings had fewer keys.
const old = withData((d) => {
  d[PROGRESS] = { version: 1, lastUpdated: 5, grades: { grade1: { answered: 3, correct: 2 } }, questions: { 'grade1:山': { seen: 3, correct: 2, wrong: 1, lastSeen: 5 } } };
  d[SETTINGS] = { showMeaning: false, playAudio: null };
});
const restore = (contents) => Backup.restore(Backup.parse(contents, stores), stores);
assert.equal(P.backup.count(Backup.parse(old, stores)[PROGRESS]), 1);
assert.equal(P.backup.count(P.backup.read()), 5, 'the confirmation counts what is replaced');
assert.equal(restore(old), true);
assert.equal(P.getQuestionStats('grade1:山').seen, 3);
assert.equal(P.getHook('川'), '');
assert.equal(P.getDueCount('kanji'), 1);
assert.deepEqual([S.get('showMeaning'), S.get('roundSize')], [false, 10]);
assert.equal(store[`${PROGRESS}.before-restore`], before[PROGRESS]);
assert.equal(store[`${SETTINGS}.before-restore`], before[SETTINGS]);

// Back to the first file: everything returns, and only the latest replaced
// record is kept.
const second = saved();
assert.equal(restore(text), true);
assert.deepEqual([JSON.parse(store[PROGRESS]), JSON.parse(store[SETTINGS])], [JSON.parse(before[PROGRESS]), file.data[SETTINGS]]);
assert.equal(P.getHook('川'), 'three "streams"');
assert.deepEqual(JSON.parse(store[DAYS]).days, JSON.parse(before[DAYS]).days);
assert.equal(store[`${PROGRESS}.before-restore`], second[PROGRESS]);
assert.equal(Object.keys(store).filter((key) => key !== 'kanji-drill-recent').length, 6, 'three records and the three they replaced');
console.log('restore tests passed');

// Full storage: wherever it runs out, everything is put back.
const full = saved();
let failures = 0;
const needed = 3 * text.length + 200;
for (room = used(); room < used() + needed; room += 25) {
  if (restore(old)) break;
  failures += 1;
  assert.deepEqual(saved(), full, `with ${room - used()} characters left`);
  assert.equal(P.getHook('川'), 'three "streams"');
}
assert.ok(failures > 5, 'storage was full at more than one step');
assert.equal(P.getQuestionStats('grade1:山').seen, 3, 'and with enough room it works');

// The same on a device that has nothing saved yet.
Object.keys(store).forEach((key) => delete store[key]);
room = 100;
assert.equal(restore(text), false);
assert.deepEqual(saved(), {});
room = Infinity;
assert.equal(restore(text), true);
assert.deepEqual(Object.keys(store).sort(), [DAYS, PROGRESS, SETTINGS]);
console.log('full storage tests passed');
