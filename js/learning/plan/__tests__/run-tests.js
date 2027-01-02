// Plain-Node tests for the daily plan: study time, what comes next, what to read
// and the calendar reminder. Run with: node js/learning/plan/__tests__/run-tests.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert');

const source = ['StudyTimer.js', 'DailyPlan.js', 'StudyReminder.js']
  .map((file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).join('\n');
const { StudyTimer, DailyPlan, StudyReminder } = vm.runInThisContext(`${source}\n({ StudyTimer, DailyPlan, StudyReminder });`);
const MIN = 60 * 1000;

{
  const timer = StudyTimer.create(MIN);
  timer.input(5000); // on the home screen: not study
  timer.setStep('review', 10000);
  timer.input(40000);
  timer.setStep('read', 50000); // straight on to the next step
  timer.input(60000);
  timer.input(60000 + 10 * MIN); // walked away: only the idle limit counts
  timer.setStep(null, 65000 + 10 * MIN);
  assert.deepEqual(timer.take(99 * MIN), { review: 40000, read: 10000 + MIN + 5000 });
  assert.deepEqual(timer.take(100 * MIN), {}, 'taken once');

  timer.setStep('new', 200 * MIN); // coming back counts as an action
  assert.equal(timer.take(200 * MIN + 30000).new, 30000);
  assert.equal(timer.take(200 * MIN + 45000).new, 15000, 'taking does not stop the clock');
  assert.equal(timer.pendingMs(), 0);
  console.log('study timer tests passed');
}

{
  const day = { due: 12, reviewMs: 0, newToday: 0, newLeft: true, readMs: 0, known: true };
  const next = (changes) => DailyPlan.next(DailyPlan.steps({ ...day, ...changes }))?.id ?? null;
  assert.equal(next({}), 'review');
  assert.equal(next({ due: 0 }), 'new');
  assert.equal(next({ reviewMs: 6 * MIN }), 'new', 'a backlog ends by time');
  assert.equal(next({ due: 0, newToday: 5 }), 'read');
  assert.equal(next({ due: 0, newLeft: false }), 'read');
  assert.equal(next({ due: 0, newToday: 5, readMs: 4 * MIN }), null);
  assert.equal(next({ due: 0, known: false }), 'new', 'the first day starts with new kanji');
  assert.deepEqual([0, 3, 5, 9].map(DailyPlan.newRoundSize), [5, 2, 5, 5]);
  console.log('daily plan tests passed');
}

{
  const word = (text, example) => ({ word: text, examples: example ? [{ sentence: '。' }] : undefined });
  const words = [word('空'), word('人人'), word('大人', true), word('山', true), word('山空', true), word('山川', true), word('川'), word('人々', true)];
  const read = new Set(['大人']);
  const pick = (count) => DailyPlan.wordsToRead(words, {
    today: new Set(['山', '川']), known: new Set(['山', '川', '人', '大']), readToday: (entry) => read.has(entry.word),
  }, count).map((entry) => entry.word);
  assert.deepEqual(pick(99), ['山', '山川', '川', '山空', '人々', '人人', '大人']);
  assert.deepEqual(pick(2), ['山', '山川']);
  console.log('words to read tests passed');
}

{
  const url = 'https://example.org/kanji/';
  const now = new Date(2026, 11, 31, 8, 0);
  const ics = StudyReminder.ics('19:05', url, now);
  assert.match(ics, /\r\nDTSTART:20261231T190500\r\nDTEND:20261231T192000\r\nRRULE:FREQ=DAILY\r\n/);
  const stamp = /\r\nDTSTAMP:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\r\n/.exec(ics).slice(1).map(Number);
  assert.equal(Date.UTC(stamp[0], stamp[1] - 1, ...stamp.slice(2)), now.getTime(), 'stamped in UTC');
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75), 'no line needs folding');
  assert.match(StudyReminder.ics('19:05', url, new Date(2026, 11, 31, 20, 0)), /DTSTART:20270101T190500/, 'past: from tomorrow');
  assert.match(StudyReminder.ics('23:50', url, new Date(2026, 11, 31, 8, 0)), /DTEND:20270101T000500/, 'over midnight');
  const link = new URL(StudyReminder.googleUrl('07:30', url, 'Asia/Tokyo', new Date(2027, 0, 2, 6, 0)));
  assert.equal(link.host, 'calendar.google.com');
  assert.equal(link.searchParams.get('dates'), '20270102T073000/20270102T074500');
  assert.equal(link.searchParams.get('recur'), 'RRULE:FREQ=DAILY');
  assert.equal(link.searchParams.get('ctz'), 'Asia/Tokyo');
  assert.throws(() => StudyReminder.ics('', url));
  assert.throws(() => StudyReminder.ics('25:00', url));
  console.log('reminder tests passed');
}
