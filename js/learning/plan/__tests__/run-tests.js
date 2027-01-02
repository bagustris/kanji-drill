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
  const times = (now) => Object.assign({}, ...timer.take(now).map((part) => part.times));
  assert.deepEqual(times(99 * MIN), { review: 40000, read: 10000 + MIN + 5000 });
  assert.deepEqual(timer.take(100 * MIN), [], 'taken once');

  timer.setStep('new', 200 * MIN); // coming back counts as an action
  assert.equal(times(200 * MIN + 30000).new, 30000);
  assert.equal(times(200 * MIN + 45000).new, 15000, 'taking does not stop the clock');
  assert.equal(timer.pendingMs(), 0);

  timer.input(199 * MIN); // the device clock went back
  timer.setStep(null, 199 * MIN + 1000);
  assert.ok(timer.pendingMs() <= 1000);
  console.log('study timer tests passed');
}

// Midnight, here in a time zone with clock changes (02:00 -> 03:00 on 2027-03-14,
// 02:00 -> 01:00 on 2027-11-07).
const zone = process.env.TZ;
process.env.TZ = 'America/New_York';
{
  const at = (...date) => new Date(...date).getTime();
  const parts = (timer, now) => timer.take(now).map((part) => [new Date(part.at).toDateString(), part.times]);
  const open = (now) => { const timer = StudyTimer.create(MIN); timer.setStep('read', now); return timer; };

  let timer = open(at(2026, 11, 31, 23, 59, 40));
  assert.deepEqual(parts(timer, at(2027, 0, 1, 0, 0, 10)), [['Thu Dec 31 2026', { read: 20000 }], ['Fri Jan 01 2027', { read: 10000 }]]);

  // Saved on the way: nothing is lost or counted twice.
  timer = open(at(2027, 0, 1, 23, 59, 40));
  assert.deepEqual(parts(timer, at(2027, 0, 1, 23, 59, 50)), [['Fri Jan 01 2027', { read: 10000 }]]);
  timer.input(at(2027, 0, 2, 0, 0, 5));
  assert.deepEqual(parts(timer, at(2027, 0, 2, 0, 0, 20)), [['Fri Jan 01 2027', { read: 10000 }], ['Sat Jan 02 2027', { read: 20000 }]]);

  // Left alone over midnight: one idle limit in all, not one per day.
  timer = open(at(2027, 0, 2, 23, 59, 30));
  assert.deepEqual(parts(timer, at(2027, 0, 3, 8)), [['Sat Jan 02 2027', { read: 30000 }], ['Sun Jan 03 2027', { read: 30000 }]]);

  // A day of 23 and one of 25 hours, studied to the end.
  for (const [month, day, hours] of [[2, 14, 23], [10, 7, 25]]) {
    timer = StudyTimer.create(48 * 60 * MIN);
    timer.setStep('read', at(2027, month, day));
    const [[, first], [, second]] = parts(timer, at(2027, month, day + 1, 0, 0, 5));
    assert.deepEqual([first.read, second.read], [hours * 60 * MIN, 5000]);
  }
  console.log('midnight tests passed');
}

{
  const start = (time, ...now) => /DTSTART:(\w+)\r\nDTEND:(\w+)/.exec(StudyReminder.ics(time, 'u', new Date(...now))).slice(1).join();
  assert.equal(start('02:30', 2027, 2, 14, 12), '20270315T023000,20270315T024500', 'the time asked for, not the one of the day it was skipped');
  assert.equal(start('02:30', 2027, 2, 14, 1), '20270315T023000,20270315T024500', 'skipped today: from tomorrow');
  assert.equal(start('02:30', 2027, 2, 13, 12), '20270314T023000,20270314T024500');
  assert.equal(start('01:50', 2027, 2, 14, 0), '20270314T015000,20270314T020500', 'always 15 minutes');
  assert.equal(start('01:30', 2027, 10, 7, 12), '20271108T013000,20271108T014500');
  // 01:15, an hour later than the first 01:15. Calendars take 01:30 as the first one.
  const second = new Date(new Date(2027, 10, 7, 1, 15).getTime() + 3600000);
  assert.match(StudyReminder.ics('01:30', 'u', second), /DTSTART:20271108T013000/);
  process.env.TZ = 'Australia/Lord_Howe'; // half an hour: 02:00 -> 02:30
  assert.equal(start('02:15', 2027, 9, 3, 1), '20271004T021500,20271004T023000');
  process.env.TZ = 'America/New_York';
  console.log('clock change tests passed');
}
if (zone === undefined) delete process.env.TZ;
else process.env.TZ = zone;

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
