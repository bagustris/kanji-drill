// Saving progress while other tabs write, close, restore or run an older version,
// and while storage fails. Each tab is its own context on one shared store, and
// waits for a lock that the test hands out, so the order is exact.
// Run: node js/__tests__/saving-tests.js (real pages: two-tabs-test.js)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert/strict');

const PROGRESS = 'kanji-drill-progress';
const DAYS = 'kanji-drill-days';
const files = ['backup.js', 'settings.js', 'progress.js', 'learning/review/ReviewSchedulerConfig.js', 'learning/review/ReviewScheduler.js'];
const source = files.map((file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).join('\n');

let clock = new Date(2027, 0, 2, 12).getTime();
class FakeDate extends Date {
  constructor(...args) { super(...(args.length ? args : [clock])); }
  static now() { return clock; }
}

// One browser: its storage, and the queue of tabs waiting to save.
function browser(store = {}) {
  const queue = [];
  const tabs = [];
  const storage = (fail) => ({
    get length() { return Object.keys(store).length; },
    key: (i) => Object.keys(store)[i] ?? null,
    getItem: (k) => { if (fail.read) throw new Error('SecurityError'); return store[k] ?? null; },
    setItem: (k, v) => { fail.beforeWrite?.(); if (fail.write) throw new Error('QuotaExceededError'); store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  });
  const settle = () => new Promise((resolve) => { setImmediate(resolve); });
  return {
    store,
    open() {
      const fail = {};
      const context = vm.createContext({
        Date: FakeDate, localStorage: storage(fail), addEventListener: () => {},
        navigator: { locks: { request: (name, task) => new Promise((resolve, reject) => {
          queue.push({ tab, run: async () => { try { resolve(await task()); } catch (err) { reject(err); } } });
        }) } },
      });
      const { P, S, B } = vm.runInContext(`${source}\n({ P: ProgressManager, S: SettingsManager, B: Backup });`, context);
      const tab = { P, S, B, fail, stores: [P.backup, S.backup], answer: (text, ok = true) => P.recordAnswer('kanji', 1, text, ok) };
      tabs.push(tab);
      return tab;
    },
    // Lets one tab, or every waiting tab in turn, have the lock.
    async save(only) {
      for (let i = queue.findIndex(({ tab }) => !only || tab === only); i >= 0; i = queue.findIndex(({ tab }) => !only || tab === only)) {
        await queue.splice(i, 1)[0].run();
        await settle();
      }
    },
    close(tab) {
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].tab === tab) queue.splice(i, 1);
    },
  };
}

const minutes = (tab, count = 1) => tab.P.getStudyDays(count).map((day) => day.ms / 60000).join();
const stat = (tab, text) => tab.P.getQuestionStats(`grade1:${text}`);

(async () => {
  // A version from before study time rewrites the progress entry without `days`.
  {
    const b = browser();
    const tab = b.open();
    tab.P.addStudyTime({ review: 60000 });
    await b.save();
    clock += 24 * 3600 * 1000;
    tab.P.addStudyTime({ read: 90000 });
    await b.save();
    const old = JSON.parse(b.store[PROGRESS] || '{"version":1,"grades":{},"questions":{},"hooks":{},"history":[]}');
    delete old.days;
    old.questions['grade1:山'] = { seen: 1, correct: 1, wrong: 0, lastSeen: clock };
    b.store[PROGRESS] = JSON.stringify(old);
    const fresh = b.open();
    assert.equal(minutes(fresh, 2), '1,1.5');
    assert.equal(stat(fresh, '山').seen, 1);

    // The first versions with study time kept it in the progress entry. It moves
    // once, and again only if such a version writes more.
    b.store[PROGRESS] = JSON.stringify({ ...old, days: { '2027-01-03': { read: 30000 } } });
    for (let i = 0; i < 3; i++) {
      const next = b.open();
      assert.equal(minutes(next, 2), '1,2');
      next.P.start(() => {});
      await b.save();
      assert.equal(minutes(next, 2), '1,2');
    }
    assert.equal('days' in JSON.parse(b.store[PROGRESS]), false);
    console.log('older version tests passed');
  }

  // Two tabs with unsaved changes, in both orders: everything counts exactly once.
  for (const order of [[0, 1], [1, 0]]) {
    const b = browser();
    const tabs = [b.open(), b.open()];
    tabs[0].answer('川');
    await b.save();
    tabs[0].P.addStudyTime({ read: 60000 });
    tabs[0].answer('川');
    tabs[1].answer('川', false);
    tabs[1].answer('山', false);
    tabs[1].P.setHook('山', 'three peaks');
    assert.equal(stat(tabs[1], '山').wrong, 1, 'shown before it is saved');
    for (const i of order) await b.save(tabs[i]);
    const fresh = b.open();
    assert.deepEqual([stat(fresh, '川').seen, stat(fresh, '川').correct, stat(fresh, '川').wrong], [3, 2, 1]);
    assert.deepEqual([stat(fresh, '山').wrong, fresh.P.getHook('山'), minutes(fresh)], [1, 'three peaks', '1']);
    assert.equal(fresh.P.getGradeStats('kanji', 1).answered, 4);
    assert.equal(stat(fresh, '山').interval, 0, 'the miss is due');
    assert.equal(fresh.P.getDueCount('kanji'), order[0] === 0 ? 2 : 1);
  }
  console.log('two tab tests passed');

  // A restore or reset in one tab ends what another tab had not saved yet.
  {
    const b = browser();
    const [tab, other] = [b.open(), b.open()];
    tab.P.setHook('川', 'restored');
    await b.save();
    const file = tab.B.create(tab.stores);
    other.answer('山');
    await b.save();
    other.answer('火');
    other.P.addStudyTime({ read: 60000 });
    clock += 1;
    const restoring = tab.P.exclusively(() => tab.B.restore(tab.B.parse(file, tab.stores), tab.stores));
    await b.save(tab);
    assert.equal(await restoring, true);
    await b.save(other);
    for (const each of [b.open(), other]) {
      assert.deepEqual([each.P.isSeen('grade1:山'), each.P.isSeen('grade1:火'), each.P.getHook('川'), minutes(each)], [false, false, 'restored', '0']);
    }

    other.answer('山');
    await b.save();
    other.answer('山');
    other.P.recordAnswer('kanji', 2, '引', true);
    clock += 1;
    tab.P.reset('kanji', 1);
    await b.save(tab);
    await b.save(other);
    const fresh = b.open();
    assert.deepEqual([fresh.P.isSeen('grade1:山'), fresh.P.isSeen('grade2:引')], [false, true], 'only the reset grade');
    other.answer('山');
    await b.save();
    assert.equal(stat(b.open(), '山').seen, 1, 'and it starts again');

    // Made after the reset, by a tab that hasn't heard of it yet: kept.
    tab.P.reset('kanji', 1);
    await b.save(tab);
    clock += 1;
    other.answer('水');
    await b.save();
    assert.deepEqual([b.open().P.isSeen('grade1:山'), stat(b.open(), '水').seen], [false, 1]);

    // A reset that waited while another tab reset the grade too and went on.
    tab.P.reset('kanji', 1);
    clock += 1;
    other.P.reset('kanji', 1);
    clock += 1;
    other.answer('土');
    await b.save(other);
    await b.save(tab);
    assert.equal(stat(b.open(), '土').seen, 1);

    // Storage was unreadable when the answer was made, and then came the reset.
    tab.fail.read = true;
    const blind = b.open();
    blind.fail.read = true;
    blind.answer('木');
    blind.fail.read = false;
    tab.fail.read = false;
    clock += 1;
    other.P.reset('kanji', 1);
    await b.save(other);
    await b.save(blind);
    assert.equal(b.open().P.isSeen('grade1:木'), false);

    // The device clock was ahead at the reset: later answers still count.
    clock += 3600000;
    other.P.reset('kanji', 1);
    await b.save();
    clock -= 3600000;
    other.answer('木');
    await b.save();
    assert.equal(stat(b.open(), '木').seen, 1);
    console.log('restore and reset tests passed');
  }

  // Storage that can't be read is not an empty storage.
  {
    const b = browser();
    b.open().answer('山');
    await b.save();
    const tab = b.open();
    tab.fail.read = true;
    tab.P.addStudyTime({ read: 60000 });
    tab.answer('川');
    await b.save();
    assert.equal(tab.P.isUnsaved(), true);
    tab.fail.read = false;
    tab.P.retry();
    await b.save();
    assert.equal(tab.P.isUnsaved(), false);
    for (const each of [b.open(), tab]) assert.deepEqual([stat(each, '山').seen, stat(each, '川').seen, minutes(each)], [1, 1, '1']);

    // A damaged entry is replaced, but kept aside.
    b.store[PROGRESS] = '{"questions":{"grade1:山"';
    const next = b.open();
    next.answer('火');
    await b.save();
    assert.equal(b.store[`${PROGRESS}.damaged`], '{"questions":{"grade1:山"');
    assert.deepEqual([stat(b.open(), '火').seen, minutes(b.open())], [1, '1']);

    // Valid JSON of the wrong shape counts as damaged too.
    for (const broken of ['{"questions":{"grade1:山":null}}', '{"questions":[]}', '{"questions":{},"history":{}}']) {
      b.store[PROGRESS] = broken;
      const after = b.open();
      after.answer('火');
      await b.save();
      assert.deepEqual([after.P.isUnsaved(), b.store[`${PROGRESS}.damaged`], stat(b.open(), '火').seen], [false, broken, 1]);
    }
    b.store[DAYS] = '{"days":{"2027-01-02":null}}';
    const later = b.open();
    later.P.addStudyTime({ read: 60000 });
    await b.save();
    assert.deepEqual([b.store[`${DAYS}.damaged`], minutes(b.open())], ['{"days":{"2027-01-02":null}}', '1']);

    // A backup has what another tab just saved, though no event came yet; and there
    // is none while the saved part can't be read.
    const [one, two] = [b.open(), b.open()];
    one.P.getStudyDays(1);
    two.answer('金');
    await b.save();
    const inBackup = () => Object.keys(JSON.parse(one.B.create(one.stores)).data[PROGRESS].questions);
    assert.ok(inBackup().includes('grade1:金'));
    one.fail.read = true;
    assert.ok(inBackup().includes('grade1:金'), 'it was read before');
    const unread = b.open();
    unread.fail.read = true;
    unread.answer('土');
    await b.save();
    assert.throws(() => unread.B.create(unread.stores), /can't be read/);
    assert.equal(unread.P.isUnreadable(), true);
    console.log('unreadable storage tests passed');
  }

  // Full storage: the session goes on, and everything is saved once there is room.
  {
    const b = browser();
    const tab = b.open();
    const states = [];
    tab.P.start(() => states.push(tab.P.isUnsaved()));
    await b.save();
    tab.P.setTotalQuestions('kanji', 1, 80);
    tab.fail.write = true;
    for (const text of '一右雨円王音下火') { tab.answer(text); await b.save(); }
    tab.P.recordLearnAnswer('kanji', 1, '花', 'good');
    tab.P.recordLearnAnswer('kanji', 1, '貝', 'good', { recall: true });
    tab.P.setHook('貝', 'shell');
    tab.P.addStudyTime({ other: 60000 });
    await b.save();
    assert.equal(tab.P.getSeenTexts('kanji').length, 10, '70 of 80 are left');
    assert.deepEqual(b.store, {});
    const file = JSON.parse(tab.B.create(tab.stores)).data[PROGRESS];
    assert.deepEqual([Object.keys(file.questions).length, file.hooks['貝'], Object.values(file.days)[0].other], [10, 'shell', 60000], 'the backup has it all');
    clock += 60000;
    tab.fail.write = false;
    for (let i = 0; i < 2; i++) { tab.P.retry(); await b.save(); }
    assert.deepEqual(states, [true, false], 'told once each way');
    const fresh = b.open();
    assert.deepEqual([fresh.P.getGradeStats('kanji', 1).practised, fresh.P.getSeenTexts('kanji').length, fresh.P.getHook('貝'), minutes(fresh)], [10, 10, 'shell', '1']);
    assert.equal(stat(fresh, '一').lastSeen, clock - 60000, 'with the time it was answered');
    console.log('full storage tests passed');
  }

  // A tab closed before it got the lock leaves its changes for the next one.
  {
    const b = browser();
    const [closing, other] = [b.open(), b.open()];
    closing.answer('山');
    closing.P.handOver();
    b.close(closing);
    other.answer('川');
    await b.save();
    assert.deepEqual([stat(b.open(), '山').seen, stat(b.open(), '川').seen], [1, 1]);
    assert.deepEqual(Object.keys(b.store), [PROGRESS]);

    // It was only hidden: whoever saves first, each answer counts once.
    for (const first of [0, 1]) {
      const c = browser();
      const tabs = [c.open(), c.open()];
      tabs[0].answer('山');
      tabs[0].P.handOver();
      tabs[0].answer('火');
      tabs[1].answer('川');
      await c.save(tabs[first]);
      await c.save(tabs[1 - first]);
      tabs[0].answer('水');
      await c.save();
      const fresh = c.open();
      assert.deepEqual(['山', '火', '川', '水'].map((text) => stat(fresh, text).seen), [1, 1, 1, 1]);
      assert.deepEqual(Object.keys(c.store), [PROGRESS]);
    }
    // Hidden again, with one more answer, while another tab is halfway through saving.
    {
      const c = browser();
      const tabs = [c.open(), c.open()];
      tabs[0].answer('山');
      tabs[0].P.handOver();
      tabs[1].answer('川');
      tabs[1].fail.beforeWrite = () => {
        tabs[1].fail.beforeWrite = null;
        tabs[0].answer('火');
        tabs[0].P.handOver();
      };
      await c.save(tabs[1]);
      await c.save();
      const fresh = c.open();
      assert.deepEqual(['山', '火', '川'].map((text) => stat(fresh, text).seen), [1, 1, 1]);
      assert.deepEqual(Object.keys(c.store), [PROGRESS]);
    }

    // Two answers to one question, saved in the other order than they were given.
    {
      const c = browser();
      const tabs = [c.open(), c.open()];
      tabs[1].answer('山', false);
      tabs[1].P.handOver();
      c.close(tabs[1]);
      clock += 5000;
      tabs[0].answer('山');
      const third = c.open();
      clock += 5000;
      third.answer('山', false);
      tabs[0].P.handOver();
      c.close(tabs[0]);
      await c.save();
      assert.deepEqual([...c.open().P.getRecentHistory()], [false, true, false]);
      assert.equal(third.P.handOver(), true, 'nothing left');
      third.fail.write = true;
      third.answer('山');
      assert.equal(third.P.handOver(), false, 'closing now would lose it');
    }

    // Leftovers that make no sense don't stop the good ones, or later saves.
    const c = browser({ 'kanji-drill-unsaved:x': '[{"type":"answer","at":1},null', 'kanji-drill-unsaved:y': '[{"type":"gone","at":1}]' });
    const tab = c.open();
    tab.answer('山');
    await c.save();
    assert.equal(tab.P.isUnsaved(), false);
    assert.deepEqual([stat(c.open(), '山').seen, Object.keys(c.store)], [1, [PROGRESS]]);
    console.log('closed tab tests passed');
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
