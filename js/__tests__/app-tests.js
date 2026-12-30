// Plain-Node tests for js/app.js: grade 1-2 kanji never show on'yomi in
// katakana. Loads the app's scripts in index.html order with a stub page.
// Run with: node js/__tests__/app-tests.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// An element that has every property and does nothing, but keeps what is set.
const element = () => new Proxy(function () {}, {
  get: (own, key) => {
    if (key === Symbol.iterator) return [][Symbol.iterator].bind([]);
    if (key === Symbol.toPrimitive) return () => '';
    if (key === 'then') return undefined;
    if (!Object.hasOwn(own, key) || key === 'length' || key === 'name') own[key] = element();
    return own[key];
  },
  apply: () => element(),
});

function loadApp(missing = []) {
  const byId = {};
  const context = vm.createContext({
    console, setTimeout, clearTimeout, performance, navigator: {}, history: { state: null },
    location: { protocol: 'http:' }, matchMedia: () => ({ matches: false }), addEventListener: () => {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: {
      addEventListener: () => {},
      getElementById: (id) => (byId[id] ||= element()),
      querySelector: element, querySelectorAll: () => [], createElement: element,
    },
    fetch: async (url) => ({ ok: !missing.includes(url), json: async () => JSON.parse(read(url)), text: async () => read(url) }),
  });
  context.window = context;
  const scripts = [...read('index.html').matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]);
  vm.runInContext(scripts.map(read).join('\n'), context);
  return { byId, run: (code) => vm.runInContext(code, context) };
}

const KATAKANA = /[ァ-ヶ]/;
// Every choice of a question on each of these kanji, as shown on the buttons.
const choices = (app, grade, kanji) => app.run(`loadData('kanji', ${grade}).then((items) => items
  .filter((item) => ${JSON.stringify(kanji)}.includes(item.kanji))
  .flatMap((item) => { const q = buildQuestion(item, items, 'kanji'); return q.options.map((o) => displayReading(q, o)); }))`);

(async () => {
  const app = loadApp();
  const withoutTypes = loadApp(['data/reading-types.json']);
  for (const [grade, kanji] of [[1, '一王火学休九左三'], [2, '引羽科会海夏歌国']]) {
    for (const each of [app, withoutTypes]) {
      const shown = await choices(each, grade, kanji);
      assert.equal(shown.length, 32);
      assert.deepEqual(shown.filter((reading) => KATAKANA.test(reading)), [], `grade ${grade}`);
    }
  }
  const later = await choices(app, 3, '医員院');
  assert.ok(later.every((reading) => KATAKANA.test(reading)), `grade 3 keeps katakana: ${later}`);
  console.log('grade 1-2 choice tests passed');

  // Search results: 学 is a grade 1 kanji, 院 a grade 3 one.
  app.byId['search-input'].value = '学院';
  await app.run('renderSearchResults()');
  const [first, second] = app.byId['search-results'].innerHTML.split('<li>').slice(1);
  assert.match(first, /学.*がく/);
  assert.doesNotMatch(first, KATAKANA);
  assert.match(second, /院.*イン/);
  console.log('grade 1-2 search result test passed');
})().catch((err) => { console.error(err); process.exitCode = 1; });
