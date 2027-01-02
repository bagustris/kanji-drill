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

// One found by id also keeps its classes and listeners, so a test can see whether it
// shows, and click it.
function idElement(id) {
  const tag = read('index.html').match(new RegExp(`<[^>]*\\bid="${id}"[^>]*>`))?.[0] || '';
  const classes = new Set((/\bclass="([^"]*)"/.exec(tag)?.[1] || '').split(' '));
  const listeners = [];
  const toggle = (name, on = !classes.has(name)) => { if (on) classes.add(name); else classes.delete(name); return on; };
  return Object.assign(element(), {
    classList: { toggle, add: (...names) => names.forEach((name) => toggle(name, true)), remove: (...names) => names.forEach((name) => toggle(name, false)), contains: (name) => classes.has(name) },
    addEventListener: (type, listener) => { if (type === 'click') listeners.push(listener); },
    click: () => listeners.forEach((listener) => listener({ target: null, stopPropagation: () => {}, preventDefault: () => {} })),
    replaceChildren(...children) { this.textContent = children.map((child) => (typeof child === 'string' ? child : child.textContent)).join(' '); },
  });
}

// `grades`: grade buttons, for what looks at the studied grades. `clock`: replaces Date.
function loadApp(missing = [], { grades = [], clock = Date } = {}) {
  const byId = {};
  const stored = {};
  const buttons = grades.map((grade) => Object.assign(element(), { dataset: { grade: String(grade) } }));
  const timers = [];
  const context = vm.createContext({
    console, clearTimeout, Date: clock,
    setTimeout: (task, ms) => { const timer = setTimeout(task, ms); timer.unref(); timers.push({ task, ms }); return timer; }, performance, navigator: {}, history: { state: null, pushState: () => {}, back: () => {} },
    location: { protocol: 'http:' }, matchMedia: () => ({ matches: false }), addEventListener: () => {},
    localStorage: {
      getItem: (key) => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; }, removeItem: (key) => { delete stored[key]; },
    },
    document: {
      addEventListener: () => {},
      getElementById: (id) => (byId[id] ||= idElement(id)),
      querySelector: element, querySelectorAll: (selector) => (selector === '.grade-btn' ? buttons : []), createElement: element,
    },
    fetch: async (url) => ({ ok: !missing.includes(url), json: async () => JSON.parse(read(url)), text: async () => read(url) }),
  });
  context.window = context;
  const scripts = [...read('index.html').matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]);
  vm.runInContext(scripts.map(read).join('\n'), context);
  return { byId, timers, run: (code) => vm.runInContext(code, context) };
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

  // Time of day under control.
  let now = new Date(2027, 0, 2, 12).getTime();
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const all = { grades: [1, 2, 3, 4, 5, 6, 7, 8, 9], clock: Clock };

  // Reading: these grade 7 kanji are in no word of any grade. It says so once and
  // the plan goes on, until more kanji are known.
  const rare = loadApp([], all);
  const know = (app, grade, text) => app.run(`[...'${text}'].forEach((kanji) => ProgressManager.recordAnswer('kanji', ${grade}, kanji, true, null, 1000))`);
  know(rare, 7, '与且丘丙串');
  assert.equal(rare.run('nextPlanStep().id'), 'read');
  await rare.run("startPlanStep('read')");
  assert.deepEqual([rare.run('state.screen'), rare.run('nextPlanStep()')], ['home', null]);
  assert.match(rare.byId['today-note'].textContent, /no words with your kanji yet/);
  know(rare, 1, '花');
  assert.equal(rare.run('nextPlanStep().id'), 'read');
  await rare.run("startPlanStep('read')");
  assert.ok(rare.run("state.screen === 'quiz' && state.questions.length > 0"));

  // 糸 is in no word of its own grade, but in one of another grade.
  const elsewhere = loadApp([], all);
  know(elsewhere, 1, '糸');
  await elsewhere.run("startPlanStep('read')");
  const words = () => elsewhere.run("state.questions.map((q) => q.entry ? q.entry.word : q.text).join()");
  assert.ok(elsewhere.run("state.screen === 'quiz'") && words().split(',').every((word) => word.includes('糸')), words());

  // Another kanji in place of a known one, after a reset: looked for again.
  const swapped = loadApp([], all);
  know(swapped, 7, '与');
  await swapped.run("startPlanStep('read')");
  assert.equal(swapped.run('nextPlanStep()'), null);
  swapped.run("ProgressManager.reset('kanji', 7)");
  know(swapped, 1, '花');
  assert.equal(swapped.run('nextPlanStep().id'), 'read');

  // A grade that can't be loaded doesn't stop the search in the others, and "no
  // words" is only said when all were searched.
  const partly = loadApp(['vendor/kanji-data/words/kyoiku-words9.json'], all);
  know(partly, 1, '糸');
  await partly.run("startPlanStep('read')");
  assert.ok(partly.run("state.screen === 'quiz' && state.questions.length > 0"));
  const unsure = loadApp(['vendor/kanji-data/words/kyoiku-words9.json'], all);
  unsure.run('console = { error: () => {} }');
  know(unsure, 7, '与');
  await unsure.run("startPlanStep('read')");
  assert.deepEqual([unsure.run('noWordsFor'), unsure.byId['load-error-banner'].classList.contains('hidden')], [null, false]);

  // Too few new words left in the grade for a round: others fill it, not repeats.
  const few = loadApp([], all);
  know(few, 1, '花');
  const ownGrade = await few.run(`loadData('word', 1).then((items) => items.filter((entry) => entry.word.includes('花')).map((entry) => entry.word))`);
  ownGrade.slice(1).forEach((word) => few.run(`ProgressManager.recordLearnAnswer('word', 1, '${word}', 'good')`));
  await few.run("startPlanStep('read')");
  const round = few.run("state.questions.map((q) => q.entry || { word: q.text, sourceGrade: q.sourceGrade }).map((entry) => [entry.sourceGrade, entry.word, ProgressManager.wasSeenToday(ProgressManager.getQuestionId('word', entry.sourceGrade, entry.word))])");
  assert.ok(round.length > 1 && round.some(([grade]) => grade > 1) && round.every(([, , again]) => !again), JSON.stringify(round));
  console.log('reading without words tests passed');

  // Time targets: a long review round offers the next step at six minutes, once,
  // and goes on if the learner does.
  const guided = loadApp([], all);
  guided.run("SettingsManager.set('roundSize', 'all'); ProgressManager.setTotalQuestions('kanji', 1, 80); ProgressManager.setTotalQuestions('kanji', 2, 160)");
  await guided.run("loadData('kanji', 1).then((items) => items.forEach((e) => ProgressManager.recordAnswer('kanji', 1, e.kanji, true, null, 1000)))");
  now += 24 * 3600 * 1000;
  await guided.run("startPlanStep('review')");
  const offered = () => !guided.byId['plan-offer'].classList.contains('hidden');
  const dueLeft = () => guided.run("ProgressManager.getOldDueCount('kanji')");
  const answerAfter = (ms) => {
    now += ms;
    guided.run('studyTimer.input(Date.now()); handleAnswer(state.questions[state.index].correctReading, null); advanceQuestion()');
  };
  for (let i = 0; i < 5; i++) answerAfter(60000);
  // Time in Settings, in a hidden tab or idle doesn't bring the offer closer.
  guided.run("isSettingsOpen = () => true; updateStudyTimer()"); now += 300000;
  guided.run("isSettingsOpen = () => false; updateStudyTimer(); document.hidden = true; updateStudyTimer()"); now += 300000;
  guided.run("document.hidden = false; updateStudyTimer()");
  answerAfter(30000);
  assert.deepEqual([offered(), dueLeft()], [false, 74]);
  answerAfter(300000); // idle: one more minute at most
  assert.deepEqual([offered(), dueLeft(), guided.run('nextPlanStep().id')], [true, 73, 'new']);
  assert.equal(guided.run('state.screen'), 'quiz', 'the round is not interrupted');
  assert.match(guided.byId['plan-offer-text'].textContent, /^6分できました！ 6 minutes done$/);
  assert.match(guided.byId['btn-plan-offer-next'].textContent, /Next: New kanji/);
  guided.byId['btn-plan-offer-stay'].click();
  assert.deepEqual([offered(), guided.run('state.screen')], [false, 'quiz'], 'このまま closes only the bar');
  answerAfter(60000);
  assert.deepEqual([offered(), dueLeft()], [false, 72], 'offered once');
  assert.equal(guided.run('beginRound(state.questions); state.offerDue'), false, 'nor in a round begun after the goal');

  // Reading ends at four minutes; an ordinary round never offers.
  await guided.run("startPlanStep('read')");
  for (let i = 1; i <= 4; i++) {
    now += 60000;
    guided.run("studyTimer.input(Date.now()); state.questionShownAt = 0; gradeCard('good')");
    assert.equal(offered(), i === 4, `after ${i} minutes`);
  }
  now += 24 * 3600 * 1000;
  await guided.run("startCumulative('kanji')");
  for (let i = 0; i < 8; i++) answerAfter(60000);
  assert.equal(offered(), false);

  // Time on the summary doesn't count either, in review or reading: five active
  // minutes there leave the next round where the last one ended.
  for (const [step, text, kanji] of [['review', 'kanji', '山川火'], ['read', 'word', '花']]) {
    const paused = loadApp([], all);
    paused.run("SettingsManager.set('roundSize', 10)");
    know(paused, 1, kanji);
    if (step === 'review') now += 24 * 3600 * 1000;
    await paused.run(`startPlanStep('${step}')`);
    const spent = () => paused.run(`ProgressManager.getStudyDays(1)[0].steps.${step} || 0`);
    const minute = (action = '') => { now += 60000; paused.run(`studyTimer.input(Date.now()); ${action}; updateStudyTimer()`); };
    const visible = () => !paused.byId['plan-offer'].classList.contains('hidden');
    minute();
    paused.run("showScreen('summary')");
    for (let i = 0; i < 5; i++) minute();
    assert.equal(spent(), 60000, `${text}: summary time is not counted`);
    await paused.run(`startPlanStep('${step}')`);
    minute('checkPlanOffer(); renderPlanOffer()');
    assert.deepEqual([paused.run('state.screen'), spent(), visible()], ['quiz', 120000, false], text);
  }
  console.log('time target tests passed');

  // An open home screen starts the new day by itself.
  const night = loadApp([], all);
  night.run("ProgressManager.addStudyTime({ read: 120000 }); renderDashboard()");
  assert.equal(night.byId['today-minutes'].textContent, 2);
  const midnight = night.timers.find(({ ms }) => ms > 60000);
  assert.equal(new Date(now + midnight.ms).toTimeString().slice(0, 8), '00:00:01');
  now += midnight.ms;
  midnight.task();
  assert.equal(night.byId['today-minutes'].textContent, 0);
  console.log('midnight on the home screen test passed');
})().catch((err) => { console.error(err); process.exitCode = 1; });
