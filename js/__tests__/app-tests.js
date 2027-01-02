// Plain-Node tests for js/app.js: grade 1-2 kanji never show on'yomi in
// katakana, and つづける works through a whole grade. Loads the app's scripts in index.html order with a stub page.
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
  const stored = {};
  const context = vm.createContext({
    console, setTimeout, clearTimeout, performance, navigator: {}, history: { state: null, pushState: () => {}, back: () => {} },
    location: { protocol: 'http:' }, matchMedia: () => ({ matches: false }), addEventListener: () => {},
    localStorage: {
      getItem: (key) => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; }, removeItem: (key) => { delete stored[key]; },
    },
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

  // Continuing a grade: every round brings only new kanji until none is left,
  // look-alikes of today's kanji included.
  const grade = loadApp();
  await grade.run("Promise.all([loadData('kanji', 1), loadSimilarKanji()]).then(([items]) => { state.mode = 'kanji'; state.itemList = items; })");
  let left = grade.run('unseenLeft()');
  assert.equal(left, 80);
  while (left > 0) {
    grade.run(`pickQuestions(state.itemList, 'kanji', 10)
      .forEach((e) => ProgressManager.recordAnswer('kanji', e.sourceGrade, e.kanji, true, null, 1000))`);
    assert.equal(grade.run('unseenLeft()'), left - 10);
    left -= 10;
  }
  grade.run('state.isReview = true');
  assert.equal(grade.run('unseenLeft()'), null);
  console.log('continue-a-grade test passed');

  // もう一回: the same questions without the in-round repeats, and nothing recorded
  // but the time spent.
  const again = loadApp();
  await again.run("loadData('kanji', 1).then((items) => { state.mode = 'kanji'; state.itemList = items; startRound(); })");
  const play = () => again.run(`while (state.screen === 'quiz') {
    const q = state.questions[state.index];
    handleAnswer(state.index === 0 ? q.options.find((o) => o !== q.correctReading) : q.correctReading, null);
    advanceQuestion();
  }`);
  const asked = () => again.run("state.questions.filter((q) => !q.isRetry).map((q) => q.text + q.correctReading).sort().join()");
  const choicesAsked = () => again.run("state.questions.filter((q) => !q.isRetry).map((q) => q.text + [...q.options].sort()).sort().join('|')");
  const saved = () => again.run(`(() => {
    const { days, lastUpdated, ...answers } = JSON.parse(localStorage.getItem('kanji-drill-progress'));
    return JSON.stringify(answers);
  })()`);
  play();
  const [questions, options, progress] = [asked(), choicesAsked(), saved()];
  assert.ok(progress.includes('"seen":1'));
  again.run('replayRound()');
  assert.equal(again.run('studyStep()'), 'other', 'the time still counts');
  assert.equal(again.run('state.questions.length'), 10);
  play();
  assert.equal(asked(), questions);
  assert.equal(choicesAsked(), options, 'with the same choices');
  assert.equal(saved(), progress);
  assert.equal(again.run('state.score'), 9);
  again.run('startRound()');
  assert.equal(again.run('state.isReplay'), false);
  console.log('try-again test passed');

  // Daily plan: new kanji go on with the next grade when one runs out, and the
  // results don't count as study time.
  const plan = loadApp();
  await plan.run(`loadData('kanji', 1).then((items) => {
    [[1, 80], [2, 160]].forEach(([grade, total]) => ProgressManager.setTotalQuestions('kanji', grade, total));
    items.slice(0, 78).forEach((e) => ProgressManager.recordAnswer('kanji', 1, e.kanji, true, null, 1000));
    return startPlanStep('new');
  })`);
  assert.deepEqual([...plan.run('[state.grade, state.questions.length, studyStep()]')], [1, 2, 'new']);
  plan.run(`while (state.screen === 'quiz') {
    state.questionShownAt = 0;
    gradeCard('good');
  }`);
  assert.equal(plan.run('state.screen'), 'summary');
  assert.equal(plan.run('studyStep()'), null);
  await plan.run('continueRound()');
  assert.deepEqual([...plan.run('[state.screen, state.grade, state.questions.length]')], ['quiz', 2, 5]);

  // Ordinary rounds count for the plan too.
  const counted = (mode, isReview) => plan.run(`state.planStep = null; state.mode = '${mode}'; state.isReview = ${isReview}; studyStep()`);
  assert.deepEqual([counted('word', false), counted('word', true), counted('sentence', false)], ['read', 'read', 'read']);
  assert.deepEqual([counted('kanji', true), counted('kanji', false), counted('reverse', false)], ['review', 'other', 'other']);

  // Going home while the next step is still loading cancels it.
  plan.run("showScreen('summary')");
  const loading = plan.run("startPlanStep('new')");
  plan.run("showScreen('home')");
  await loading;
  assert.equal(plan.run('state.screen'), 'home');
  console.log('daily plan round test passed');
})().catch((err) => { console.error(err); process.exitCode = 1; });
