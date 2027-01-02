// Saving from two real pages of one browser. saving-tests.js has the full list of
// cases; this checks that the browser's locks, events and page closing work as it
// assumes. Needs Playwright with Chromium: node js/__tests__/two-tabs-test.js
const fs = require('fs');
const http = require('http');
const path = require('path');
const assert = require('assert/strict');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  fs.readFile(file, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(err ? '' : data);
  });
});

(async () => {
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const errors = [];
  const open = async () => {
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(url);
    return page;
  };
  const answer = (page, text, ok = true) => page.evaluate(([t, o]) => ProgressManager.recordAnswer('kanji', 1, t, o, null, 1000), [text, ok]);
  const seen = (page, text) => page.evaluate((t) => ProgressManager.getQuestionStats(`grade1:${t}`).seen, text);
  const until = (page, test, arg) => page.waitForFunction(test, arg, { timeout: 5000 });
  // Every other save waits while this page holds the lock.
  const hold = (page) => page.evaluate(() => new Promise((held) => {
    navigator.locks.request('kanji-drill-progress', () => new Promise((release) => { window.release = release; held(); }));
  }));
  const release = (page) => page.evaluate(() => window.release());

  const [a, b, holder] = [await open(), await open(), await open()];

  // Both have changes waiting at the same time.
  await hold(holder);
  await answer(a, '山', false);
  await a.evaluate(() => ProgressManager.addStudyTime({ read: 60000 }));
  await answer(b, '山');
  await answer(b, '川');
  assert.deepEqual([await seen(a, '山'), await seen(b, '山')], [1, 1]);
  // Both wait for the lock.
  await until(holder, async () => (await navigator.locks.query()).pending.length === 2);
  assert.equal(await holder.evaluate(() => localStorage.getItem('kanji-drill-progress')), null);
  await release(holder);
  for (const page of [a, b]) {
    await until(page, () => ProgressManager.getQuestionStats('grade1:山').seen === 2 && ProgressManager.isSeen('grade1:川')
      && ProgressManager.getStudyDays(1)[0].ms === 60000);
  }
  // The home screen of a page that did nothing follows.
  await until(holder, () => document.getElementById('today-minutes').textContent === '1');
  console.log('two pages saving at once passed');

  // Closed while it waits for the lock.
  await hold(holder);
  await answer(b, '火');
  await b.close({ runBeforeUnload: true });
  await until(holder, () => Object.keys(localStorage).some((key) => key.startsWith('kanji-drill-unsaved:')));
  await release(holder);
  await answer(a, '水');
  await until(a, () => ProgressManager.isSeen('grade1:火') && !Object.keys(localStorage).some((key) => key.startsWith('kanji-drill-unsaved:')));
  assert.deepEqual([await seen(a, '火'), await seen(a, '水')], [1, 1]);
  console.log('page closed while saving passed');

  // Restored from Settings while another page has an answer waiting.
  const [download] = await Promise.all([a.waitForEvent('download'), a.evaluate(() => document.getElementById('btn-backup-save').click())]);
  await answer(a, '木');
  await hold(holder);
  a.on('dialog', (dialog) => dialog.accept());
  await a.setInputFiles('#backup-file', await download.path());
  await until(a, async () => (await navigator.locks.query()).pending.length === 1);
  await answer(holder, '金');
  await Promise.all([a.waitForNavigation(), release(holder)]);
  await until(a, () => document.readyState === 'complete');
  await until(holder, () => !ProgressManager.isSeen('grade1:金') && ProgressManager.isSeen('grade1:山'));
  assert.deepEqual([await seen(a, '山'), await seen(a, '木'), await seen(a, '金')], [2, 0, 0]);
  console.log('restore beside another page passed');

  // Storage fails: the bar shows, and goes once it works again.
  await a.evaluate(() => { window.setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await answer(a, '土');
  await a.waitForSelector('#notice.warning:not(.hidden)');
  assert.equal(await seen(a, '土'), 1);
  assert.equal(await a.isVisible('#btn-notice-reload'), false, 'reloading would lose them');
  await a.evaluate(() => { Storage.prototype.setItem = window.setItem; });
  await a.click('#btn-notice-retry');
  await a.waitForSelector('#notice', { state: 'hidden' });
  await until(holder, () => ProgressManager.isSeen('grade1:土'));
  console.log('storage failure bar passed');

  // A save that is tried again after another page saved newer work.
  const fail = (page) => page.evaluate(() => { window.setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  const retry = async (page) => {
    await page.evaluate(() => { Storage.prototype.setItem = window.setItem; });
    await page.click('#btn-notice-retry');
    await page.waitForSelector('#notice', { state: 'hidden' });
  };
  await fail(a);
  await answer(a, '月');
  await a.evaluate(() => ProgressManager.setHook('月', 'old'));
  await a.waitForSelector('#notice.warning:not(.hidden)');
  await answer(holder, '月', false);
  await holder.evaluate(() => ProgressManager.setHook('月', 'new'));
  await until(holder, () => localStorage.getItem('kanji-drill-progress').includes('"new"'));
  await retry(a);
  const moon = await a.evaluate(() => { const q = ProgressManager.getQuestionStats('grade1:月'); return [q.seen, q.lastCorrect, q.interval, ProgressManager.getHook('月')]; });
  assert.deepEqual(moon, [2, false, 0, 'new']);

  await fail(a);
  await a.evaluate(() => ProgressManager.reset('kanji', 1));
  await a.waitForSelector('#notice.warning:not(.hidden)');
  await answer(holder, '川');
  await until(holder, () => JSON.parse(localStorage.getItem('kanji-drill-progress')).questions['grade1:川'].seen === 2);
  await retry(a);
  assert.deepEqual([await seen(a, '月'), await seen(a, '川')], [0, 1]);
  console.log('late save beside newer work passed');

  // The backup has what a closed page left, though nobody has saved it yet.
  const exported = async (page) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('btn-backup-save').click())]);
    return JSON.parse(fs.readFileSync(await file.path(), 'utf8')).data['kanji-drill-progress'].questions;
  };
  const closing = await open();
  await hold(holder);
  await answer(closing, '日');
  await closing.close({ runBeforeUnload: true });
  await until(holder, () => Object.keys(localStorage).some((key) => key.startsWith('kanji-drill-unsaved:')));
  await release(holder);
  for (let i = 0; i < 2; i++) {
    assert.equal((await exported(a))['grade1:日'].seen, 1);
    await answer(a, '川'); // saves, and takes over what was left
    await until(holder, () => !Object.keys(localStorage).some((key) => key.startsWith('kanji-drill-unsaved:')));
  }
  console.log('backup with a closed page\'s answer passed');

  assert.deepEqual(errors, []);
  await browser.close();
})().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => { server.close(); setTimeout(() => process.exit(), 500); });
