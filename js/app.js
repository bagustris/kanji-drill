const OPTIONS_COUNT = 4;

const state = {
  mode: 'kanji',
  // The single grade being drilled, or null in cumulative review mode (where
  // the pool spans several grades and each *item* carries its own grade —
  // see sourceGrade in loadData/pickQuestions).
  grade: null,
  isReview: false,
  // Learn (flashcard) sessions reuse the cumulative-review pool/screen but
  // self-grade instead of picking from options — see startCumulative/renderQuestion.
  isLearn: false,
  // Recall sessions: the answer stays hidden until the learner reveals it and
  // grades themselves. `card` is the current question's RecallCard.
  isRecall: false,
  card: null,
  // Every kanji with its folded primary reading, for spotting prompts that fit
  // more than one kanji (reverse recall only) — see startSession.
  kanjiPrompts: [],
  // Search lookup: a read-only Learn-style card deck (no self-grading, no
  // progress recorded) opened from the home screen's search box.
  isLookup: false,
  itemList: [],
  // Non-null only for a review round: a filter applied to itemList to get the
  // subset pickQuestions() draws from (questions already seen, or only the
  // weak spots). itemList itself stays the full cumulative pool so
  // buildQuestion()'s distractor generation still has enough candidates — see
  // startRound(), seenPickPool() and leechPickPool(). Stored as a function
  // rather than a pre-computed array and re-applied on every startRound() call
  // (including Retry) so a leech cleared — or newly created — mid-round is
  // reflected the next round, instead of freezing the ふくしゅう pool from
  // whenever the session started.
  pickPool: null,
  // This round's questions. One that hasn't been shown yet is only
  // { entry: item }: see renderQuestion().
  questions: [],
  index: 0,
  score: 0,
  missed: [],
  correctItems: [],
  // Learn-mode-only: counts per self-graded quality, and the cards graded
  // "again" (shown in the summary the way missed quiz answers are).
  learnCounts: null,
  learnAgainItems: [],
  // Recall-only: cards passed with a hint, listed apart from the recalled ones.
  hintedItems: [],
  // performance.now() stamp taken when the current question finished
  // rendering; nulled once consumed so a re-render can't double-count.
  questionShownAt: null,
  // Recall-first: time taken before tapping 見る, and when that tap happened.
  recallMs: null,
  revealedAt: 0,
  // Auto-advance (default off): after answering we either arm a timer or wait
  // for a user gesture. `advanceTimer` holds the pending auto-advance timeout
  // (cleared if the user advances first); `awaitingContinue` is true while a
  // revealed answer is waiting for the user to move on manually.
  advanceTimer: null,
  awaitingContinue: false,
  // True while a revealed answer will move on by itself. つづける, →, Enter and
  // Space skip the rest of that wait.
  autoAdvancing: false,
  answeredAt: 0,
  // True while もう一回 repeats the round just played: scored, never recorded.
  isReplay: false,
  // Which step of the daily plan this session was started as, or null.
  planStep: null,
  // Whether this round began before the step's time was reached, so it still has to
  // offer moving on; and whether that offer is on screen.
  offerDue: false,
  offerShown: false,
  // Returns the size of a round that ignores the roundSize setting, or null.
  roundLimit: null,
  screen: 'home',
};

const el = {
  screens: {
    home: document.getElementById('screen-home'),
    quiz: document.getElementById('screen-quiz'),
    summary: document.getElementById('screen-summary'),
  },
  modeButtons: document.querySelectorAll('.mode-btn'),
  modeToggles: document.querySelectorAll('.mode-toggle'),
  gradeCounts: document.querySelectorAll('.grade-count'),
  gradeButtons: document.querySelectorAll('.grade-btn'),
  btnQuit: document.getElementById('btn-quit'),
  btnNextRound: document.getElementById('btn-next-round'),
  btnNextRoundLabel: document.getElementById('btn-next-round-label'),
  btnRetry: document.getElementById('btn-retry'),
  summaryGradeDone: document.getElementById('summary-grade-done'),
  summaryPlanDone: document.getElementById('summary-plan-done'),
  notice: document.getElementById('notice'),
  planOffer: document.getElementById('plan-offer'),
  planOfferText: document.getElementById('plan-offer-text'),
  btnPlanOfferNext: document.getElementById('btn-plan-offer-next'),
  btnPlanOfferStay: document.getElementById('btn-plan-offer-stay'),
  noticeText: document.getElementById('notice-text'),
  btnNoticeBackup: document.getElementById('btn-notice-backup'),
  btnNoticeRetry: document.getElementById('btn-notice-retry'),
  btnNoticeReload: document.getElementById('btn-notice-reload'),
  todayMinutes: document.getElementById('today-minutes'),
  todayGoal: document.getElementById('today-goal'),
  todayNote: document.getElementById('today-note'),
  todayResult: document.getElementById('today-result'),
  todayPlan: document.getElementById('today-plan'),
  todaySteps: document.querySelectorAll('.today-step'),
  todayWeek: document.getElementById('today-week'),
  reminderTime: document.getElementById('reminder-time'),
  btnReminderGoogle: document.getElementById('btn-reminder-google'),
  btnReminderIcs: document.getElementById('btn-reminder-ics'),
  btnHome: document.getElementById('btn-home'),
  btnHomeTitle: document.getElementById('btn-home-title'),
  quizProgress: document.getElementById('quiz-progress'),
  quizKanji: document.getElementById('quiz-kanji'),
  quizMeaning: document.getElementById('quiz-meaning'),
  quizComposition: document.getElementById('quiz-composition'),
  quizInstruction: document.getElementById('quiz-instruction'),
  quizOptions: document.getElementById('quiz-options'),
  quizRecall: document.getElementById('quiz-recall'),
  quizHook: document.getElementById('quiz-hook'),
  quizHookInput: document.getElementById('quiz-hook-input'),
  settingRecallFirst: document.getElementById('setting-recall-first'),
  quizAnswerReveal: document.getElementById('quiz-answer-reveal'),
  quizGradeButtons: document.getElementById('quiz-grade-buttons'),
  recallActions: document.getElementById('recall-actions'),
  btnRecallReveal: document.getElementById('btn-recall-reveal'),
  btnRecallHint: document.getElementById('btn-recall-hint'),
  recallHintNote: document.getElementById('recall-hint-note'),
  quizContext: document.getElementById('quiz-context'),
  quizExamples: document.getElementById('quiz-examples'),
  quizClue: document.getElementById('quiz-clue'),
  quizSimilar: document.getElementById('quiz-similar'),
  quizUsage: document.getElementById('quiz-usage'),
  quizContinue: document.getElementById('quiz-continue'),
  quizLeechBadge: document.getElementById('quiz-leech-badge'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  searchResults: document.getElementById('search-results'),
  btnReview: document.getElementById('btn-review'),
  reviewBtnLabel: document.getElementById('review-btn-label'),
  reviewCount: document.getElementById('review-count'),
  btnReviewWeak: document.getElementById('btn-review-weak'),
  reviewWeakBtnLabel: document.getElementById('review-weak-btn-label'),
  reviewWeakCount: document.getElementById('review-weak-count'),
  recommendationBanner: document.getElementById('recommendation-banner'),
  recommendationText: document.getElementById('recommendation-text'),
  summaryScore: document.getElementById('summary-score'),
  summaryMissed: document.getElementById('summary-missed'),
  summaryCorrect: document.getElementById('summary-correct'),
  fileWarning: document.getElementById('file-protocol-warning'),
  loadError: document.getElementById('load-error-banner'),
  gradeProgressList: document.getElementById('grade-progress-list'),
  btnSettings: document.getElementById('btn-settings'),
  btnSettingsClose: document.getElementById('btn-settings-close'),
  settingsOverlay: document.getElementById('settings-overlay'),
  settingShowMeaning: document.getElementById('setting-show-meaning'),
  settingShowExamples: document.getElementById('setting-show-examples'),
  settingPlayAudio: document.getElementById('setting-play-audio'),
  settingAutoAdvance: document.getElementById('setting-auto-advance'),
  settingStrokeAnimation: document.getElementById('setting-stroke-animation'),
  settingShowComposition: document.getElementById('setting-show-composition'),
  settingRoundSizeButtons: document.querySelectorAll('#setting-round-size .segmented-btn'),
  settingStudyModeButtons: document.querySelectorAll('#setting-study-mode .segmented-btn'),
  installButton: document.getElementById('btn-install'),
  installHint: document.getElementById('settings-install-hint'),
  updateRow: document.getElementById('settings-update-row'),
  updateButton: document.getElementById('btn-update'),
  updateHint: document.getElementById('settings-update-hint'),
  aboutVersion: document.getElementById('about-version'),
  btnBackupSave: document.getElementById('btn-backup-save'),
  btnBackupRestore: document.getElementById('btn-backup-restore'),
  backupFile: document.getElementById('backup-file'),
  backupHint: document.getElementById('settings-backup-hint'),
};

// Core screen navigation is wired up first, before dashboard rendering or
// any other setup below — so a bug (or a stale-cache version mismatch
// between index.html and this script, see js/sw.js's CACHE_VERSION) in
// that later code can never leave the grade/mode buttons unresponsive.

// data-*-count attributes hold the exact label text to display (e.g.
// "80字"); sentence-count reads "準備中" (not ready yet) for any grade that
// doesn't have a data/sentencesN.json yet, which parseInt() naturally turns
// into NaN/falsy everywhere a total is checked, so those grades just show
// "no total" — see registerTotalQuestionCounts() below.
// Reverse mode drills the same grade files as kanji mode (given a reading +
// meaning, pick the kanji), so it reuses the kanji counts. So does kanji
// meaning; word meaning uses the word files.
const COUNT_ATTR = {
  kanji: 'kanjiCount', word: 'wordCount', sentence: 'sentenceCount', reverse: 'kanjiCount',
  meaning: 'kanjiCount', wordMeaning: 'wordCount',
};

// The optional modes test a skill of their own on the same kanji and words, so
// they load, lay out and summarise their cards like an existing mode. They
// have no choices to pick from: they are always recall cards.
const BASE_MODE = { meaning: 'kanji', wordMeaning: 'word' };

function baseMode(mode) {
  return BASE_MODE[mode] || mode;
}

function asksMeaning(mode) {
  return mode === 'meaning' || mode === 'wordMeaning';
}

// 'quiz', 'learn' or 'recall': what a grade or review button starts.
function studyModeFor(mode) {
  return BASE_MODE[mode] ? 'recall' : SettingsManager.get('studyMode');
}

el.modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.classList.contains('active')) return;
    el.modeButtons.forEach((b) => b.classList.toggle('active', b === btn));
    const mode = btn.dataset.mode;
    el.gradeCounts.forEach((span) => {
      span.textContent = span.dataset[COUNT_ATTR[mode]];
    });
    el.gradeButtons.forEach((gbtn) => {
      gbtn.dataset.mode = mode;
      gbtn.disabled = !isGradeAvailable(Number(gbtn.dataset.grade), mode);
    });
    renderDashboard();
  });
});

// Every grade button (and the cumulative review button below) launches
// the MCQ quiz, a Learn/flashcard or a recall session over the same pool,
// depending on the studyMode setting (Settings → モード) — a single global
// switch rather than a second button cluttering every grade tile.
el.gradeButtons.forEach((btn) => {
  btn.dataset.mode = 'kanji';
  btn.addEventListener('click', () => {
    const grade = Number(btn.dataset.grade);
    startGrade(btn.dataset.mode, grade, studyModeFor(btn.dataset.mode));
  });
});

el.btnReview.addEventListener('click', () => {
  startCumulative(getSelectedMode());
});

el.btnReviewWeak.addEventListener('click', () => {
  startCumulative(getSelectedMode(), { weak: true });
});

// The recommendation banner is a shortcut to an action that already exists
// elsewhere on the screen (a grade button, にがて, or ふくしゅう) — it never
// starts a session itself, so renderRecommendation() and RecommendationEngine
// never need to duplicate startGrade/startCumulative's logic.
el.recommendationBanner.addEventListener('click', () => {
  const { type, grade } = el.recommendationBanner.dataset;
  if (type === 'grade') document.querySelector(`.grade-btn[data-grade="${grade}"]`)?.click();
  else if (type === 'weak' && !el.btnReviewWeak.disabled) el.btnReviewWeak.click();
  else if (type === 'review' && !el.btnReview.disabled) el.btnReview.click();
});

el.btnQuit.addEventListener('click', () => showScreen('home'));
el.btnHome.addEventListener('click', () => showScreen('home'));
el.btnHomeTitle.addEventListener('click', () => showScreen('home'));
el.btnNextRound.addEventListener('click', () => continueRound());
el.btnRetry.addEventListener('click', () => replayRound());
el.quizContinue.addEventListener('click', () => {
  if (state.isLookup) stepLookup(1);
  else continueQuiz();
});
el.quizGradeButtons.querySelectorAll('.quiz-grade-btn').forEach((btn) => {
  btn.addEventListener('click', () => gradeCard(btn.dataset.quality));
});
el.btnRecallReveal.addEventListener('click', revealRecallCard);
el.btnRecallHint.addEventListener('click', showRecallHint);

// The grade name shown in the dashboard (e.g. "3年生") is read straight off
// the matching grade button rather than duplicated in a lookup table — strip
// its key-badge/count child spans and what's left is the label text.
function gradeDisplayName(grade) {
  const btn = document.querySelector(`.grade-btn[data-grade="${grade}"]`);
  if (!btn) return '';
  const clone = btn.cloneNode(true);
  clone.querySelectorAll('span').forEach((span) => span.remove());
  return clone.textContent.trim();
}

// Total question counts per grade/mode are already known statically (see the
// grade-count data attributes in index.html) — register them once so the
// dashboard can show a completion percentage without fetching any data.
function registerTotalQuestionCounts() {
  el.gradeButtons.forEach((btn) => {
    const grade = Number(btn.dataset.grade);
    const counts = btn.querySelector('.grade-count');
    Object.entries(COUNT_ATTR).forEach(([mode, attr]) => {
      ProgressManager.setTotalQuestions(mode, grade, parseInt(counts.dataset[attr], 10));
    });
  });
}

// An app left open shows the reviews of the day it was opened on: count them
// again when the learner comes back to it.
document.addEventListener('visibilitychange', () => {
  updateStudyTimer();
  // A phone may close a hidden app without another event.
  if (document.hidden) ProgressManager.handOver();
  else if (ProgressManager.isUnsaved()) ProgressManager.retry();
  if (!document.hidden && state.screen === 'home') renderDashboard();
});

// The mode toggle only flips which mode the grade buttons will launch (see
// its click handler below) — state.mode itself isn't set until a grade is
// actually started, so the dashboard reads the active toggle directly to
// know which mode's per-grade progress to show.
function getSelectedMode() {
  return document.querySelector('.mode-btn.active').dataset.mode;
}

function renderDashboard() {
  const mode = getSelectedMode();
  const grades = [...el.gradeButtons].map((btn) => {
    const grade = Number(btn.dataset.grade);
    return { grade, name: gradeDisplayName(grade) };
  });
  ProgressView.renderAll(mode, grades);
  // Computed once and shared with renderReviewButton/renderRecommendation
  // below — both need this mode's leech count on every dashboard render, and
  // getLeechCount() does a full scan of every stored question stat, not a
  // cheap lookup.
  const leechCount = ProgressManager.getLeechCount(mode);
  // Kept in step with the dashboard rather than called separately: the two
  // read the same progress data, and finishing a grade for the first time is
  // exactly what flips review from unavailable to available.
  renderReviewButton(leechCount);
  renderRecommendation(mode, leechCount);
  if (state.screen === 'home') renderToday();
}

// ---- Daily plan (きょう) ----------------------------------------------------
// DailyPlan decides what is done and what comes next, StudyTimer counts the time,
// StudyReminder builds the calendar event. The plan is about kanji, whatever mode
// is selected below it.

const studyTimer = StudyTimer.create();
const SAVE_TIME_EVERY_MS = 60 * 1000;

// Which step the time on screen counts for; null when nothing is being studied.
// Ordinary rounds count too: what was practised matters, not the button pressed.
function studyStep() {
  if (document.hidden || state.screen !== 'quiz' || isSettingsOpen()) return null;
  if (state.planStep) return state.planStep;
  if (['word', 'sentence'].includes(baseMode(state.mode))) return 'read';
  return state.isReview && state.mode === 'kanji' ? 'review' : 'other';
}

// Called whenever the screen changes or the app is hidden. Time is saved then, and
// about once a minute while studying, not on every tap.
function updateStudyTimer() {
  const now = Date.now();
  studyTimer.setStep(studyStep(), now);
  saveStudyTime(now);
}

function saveStudyTime(now) {
  studyTimer.take(now).forEach(({ at, times }) => ProgressManager.addStudyTime(times, at));
}

// At midnight today's numbers start again, also on a home screen nobody touches.
(function waitForMidnight() {
  const wait = new Date().setHours(24, 0, 1, 0) - Date.now();
  setTimeout(() => {
    updateStudyTimer();
    if (state.screen === 'home') renderDashboard();
    waitForMidnight();
  }, wait);
}());

['pointerdown', 'keydown', 'scroll'].forEach((type) => document.addEventListener(type, () => {
  const now = Date.now();
  studyTimer.input(now);
  if (studyTimer.pendingMs() >= SAVE_TIME_EVERY_MS) saveStudyTime(now);
}, { capture: true, passive: true }));
window.addEventListener('pagehide', () => { updateStudyTimer(); ProgressManager.handOver(); });

// The kanji known when no word at all was found for them (most kanji of grades 7-9
// are in no word of the data). Reading stays off until others are known.
let noWordsFor = null;
const knownKanji = () => [...ProgressManager.getSeenTexts('kanji')].sort().join('');

function planNumbers() {
  const [{ steps }] = ProgressManager.getStudyDays(1);
  return {
    due: ProgressManager.getOldDueCount('kanji'),
    reviewMs: steps.review || 0,
    newToday: ProgressManager.getFirstSeenToday('kanji').length,
    newLeft: ProgressManager.getNextNewGrade('kanji') !== null,
    readMs: steps.read || 0,
    known: studiedGrades('kanji').length > 0 && noWordsFor !== knownKanji(),
  };
}

function nextPlanStep() {
  return DailyPlan.next(DailyPlan.steps(planNumbers()));
}

// Whether the running plan step is one that ends by time and isn't there yet.
function isBeforeGoal() {
  const goal = DailyPlan.goalMs(state.planStep);
  const [{ steps }] = ProgressManager.getStudyDays(1);
  return goal !== null && (steps[state.planStep] || 0) < goal;
}

// Between two cards of a plan round: once the step's time is reached, a bar offers
// the next step. It doesn't interrupt; answering on is staying. What is left
// unanswered stays due.
function checkPlanOffer() {
  if (!state.offerDue) return;
  updateStudyTimer(); // counts the time not saved yet
  if (isBeforeGoal()) return;
  state.offerDue = false;
  state.offerShown = true;
  const next = nextPlanStep();
  const [label, gloss] = next ? PLAN_LABELS[next.id] : ['', ''];
  const minutes = DailyPlan.goalMs(state.planStep) / 60000;
  const english = (text) => { const span = document.createElement('span'); span.textContent = text; return span; };
  el.planOfferText.replaceChildren(
    next ? `${minutes}分できました！` : `${minutes}分できました！きょうの分はおわり！`,
    english(next ? `${minutes} minutes done` : `${minutes} minutes done. Today's plan is done`),
  );
  el.btnPlanOfferNext.replaceChildren(next ? `つぎ：${label}` : 'おわる', english(next ? `Next: ${gloss}` : 'Finish'));
}

function renderPlanOffer() {
  el.planOffer.classList.toggle('hidden', !state.offerShown);
}

el.btnPlanOfferNext.addEventListener('click', () => {
  const next = nextPlanStep();
  if (next) startPlanStep(next.id);
  else showScreen('home');
});
el.btnPlanOfferStay.addEventListener('click', () => {
  state.offerShown = false;
  renderPlanOffer();
});

const PLAN_LABELS = { review: ['ふくしゅう', 'Review'], new: ['新しい漢字', 'New kanji'], read: ['言葉と文を読む', 'Read words and sentences'] };

function renderToday() {
  const numbers = planNumbers();
  const steps = DailyPlan.steps(numbers);
  const next = DailyPlan.next(steps);
  const minutes = (ms) => Math.floor(ms / 60000);
  const goal = (ms, limit) => `${Math.min(minutes(ms), minutes(limit))} / ${minutes(limit)}分`;
  const amount = {
    review: numbers.due > 0 ? `${numbers.due}問・${goal(numbers.reviewMs, DailyPlan.GOALS.reviewMs)}` : 'なし None due',
    new: numbers.newLeft ? `${Math.min(numbers.newToday, DailyPlan.GOALS.newKanji)} / ${DailyPlan.GOALS.newKanji}字` : 'ぜんぶ見ました All seen',
    read: numbers.known || numbers.readMs > 0 ? goal(numbers.readMs, DailyPlan.GOALS.readMs) : noWordsFor === null ? '漢字のあとで After some kanji' : '言葉がまだありません No words yet',
  };
  const span = (className, text) => {
    const node = document.createElement('span');
    node.className = className;
    node.textContent = text;
    return node;
  };
  el.todaySteps.forEach((btn, i) => {
    const step = steps.find(({ id }) => id === btn.dataset.step);
    const [label, english] = PLAN_LABELS[step.id];
    btn.disabled = !step.available;
    btn.classList.toggle('done', step.done);
    btn.classList.toggle('next', step === next);
    const mark = span('today-mark', step.done ? '✓' : String(i + 1));
    if (step.done) mark.setAttribute('aria-label', 'done');
    const name = span('today-label', label);
    name.append(span('', english));
    btn.replaceChildren(mark, name, span('today-amount', amount[step.id]));
  });
  // The steps fold away once the plan is done. Only on that change, so a later
  // redraw doesn't close them again on someone who opened them.
  const finished = next === null;
  if (el.todayPlan.classList.contains('finished') !== finished) {
    el.todayPlan.classList.toggle('finished', finished);
    el.todayPlan.open = !finished;
  }

  const results = [
    ['新しい漢字', 'new kanji', numbers.newToday],
    ['ふくしゅう', 'reviewed', ProgressManager.getSeenTodayCount('kanji') - numbers.newToday],
    ['言葉', 'words', ProgressManager.getSeenTodayCount('word', 'wordMeaning')],
    ['文', 'sentences', ProgressManager.getSeenTodayCount('sentence')],
  ].filter(([, , count]) => count > 0);
  el.todayResult.classList.toggle('hidden', results.length === 0);
  el.todayResult.replaceChildren(
    results.map(([label, , count]) => `${label} ${count}`).join('・'),
    span('', results.map(([, english, count]) => `${count} ${english}`).join(', ')),
  );

  const week = ProgressManager.getStudyDays(7);
  const today = week[6];
  el.todayMinutes.textContent = minutes(today.ms);
  el.todayGoal.textContent = `めやす ${minutes(DailyPlan.TOTAL_MS)}分 / goal ${minutes(DailyPlan.TOTAL_MS)} min`;
  const missed = week[5].ms === 0 && week.slice(0, 5).some((day) => day.ms > 0);
  el.todayNote.textContent = next === null && !numbers.known && noWordsFor !== null
    ? 'きょうの分はおわり！いまの漢字を使う言葉はまだありません Today\'s plan is done. There are no words with your kanji yet'
    : next === null ? 'きょうの分はおわり！ Today\'s plan is done'
    : today.ms >= DailyPlan.TOTAL_MS ? (numbers.due > 0
      ? `${minutes(DailyPlan.TOTAL_MS)}分できました！ふくしゅうはあと${numbers.due}問 ${minutes(DailyPlan.TOTAL_MS)} minutes reached, reviews left: ${numbers.due}`
      : `${minutes(DailyPlan.TOTAL_MS)}分できました！ ${minutes(DailyPlan.TOTAL_MS)} minutes reached`)
    : today.ms > 0 ? 'その調子！ Keep going'
    : missed ? 'きのうはお休みでした。きょうは少しだけでも No study yesterday. Even a little today helps'
    : 'きょうはまだです Not started today';
  const most = Math.max(DailyPlan.TOTAL_MS, ...week.map((day) => day.ms));
  el.todayWeek.replaceChildren(...week.map((day) => {
    const column = span('today-day', '');
    const bar = span('today-bar', '');
    bar.style.height = `${day.ms > 0 ? Math.max(8, Math.round((day.ms / most) * 100)) : 0}%`;
    const track = span('today-track', '');
    track.append(bar);
    column.append(track, span('', '日月火水木金土'[day.date.getDay()]));
    return column;
  }));
  el.todayWeek.setAttribute('aria-label', `Minutes studied, last 7 days: ${week.map((day) => minutes(day.ms)).join(', ')}`);
}

el.todaySteps.forEach((btn) => btn.addEventListener('click', () => startPlanStep(btn.dataset.step)));

// つづける on the summary. A plan step is started anew even when it goes on: the
// grade that new kanji come from may just have run out.
function continueRound() {
  if (state.planStep === null) startRound();
  else return startPlanStep(nextPlanStep()?.id ?? state.planStep);
}

async function startPlanStep(step) {
  const grades = studiedGrades('kanji');
  const idOf = (mode, entry) => ProgressManager.getQuestionId(mode, entry.sourceGrade, itemText(entry));
  if (step === 'review') {
    // Reviewing means remembering first, so for the まなぶ setting, whose cards show
    // the answer at once, the same cards come with the answer hidden.
    const studyMode = studyModeFor('kanji') === 'learn' ? 'recall' : studyModeFor('kanji');
    await startSession('kanji', {
      grade: null, isReview: true, planStep: step, studyMode,
      load: cumulativeLoader('kanji', grades),
      // With nothing due any more, つづける goes on as a normal ふくしゅう round.
      pickPool: (items) => {
        const due = items.filter((entry) => ProgressManager.isOldDue(idOf('kanji', entry)));
        return due.length > 0 ? due : seenPickPool('kanji')(items);
      },
    });
  } else if (step === 'new') {
    // Learn cards: readings, meaning and the parts the kanji is made of.
    const grade = ProgressManager.getNextNewGrade('kanji');
    if (grade === null) { showScreen('home'); return; } // every kanji has been seen
    await startSession('kanji', {
      grade, planStep: step, studyMode: 'learn', load: () => loadData('kanji', grade),
      pickPool: (items) => items.filter((entry) => !ProgressManager.isSeen(idOf('kanji', entry))),
      roundLimit: () => DailyPlan.newRoundSize(ProgressManager.getFirstSeenToday('kanji').length),
    });
  } else {
    if (grades.length === 0) return;
    // Learn cards of words, which show the reading, meaning and example sentences.
    const readToday = (entry) => ProgressManager.wasSeenToday(idOf('word', entry));
    const wordsToRead = (items, count) => DailyPlan.wordsToRead(shuffle(items), {
      today: new Set(ProgressManager.getFirstSeenToday('kanji')),
      known: new Set(ProgressManager.getSeenTexts('kanji')),
      readToday,
    }, count);
    await startSession('word', {
      grade: null, isReview: true, planStep: step, studyMode: 'learn',
      // Not enough new to read in the grades studied for a round: look in every grade.
      load: async () => {
        const items = await cumulativeLoader('word', grades)();
        const size = SettingsManager.get('roundSize');
        const wanted = size === 'all' ? 1 : size;
        const round = wordsToRead(items, wanted);
        if (round.length === wanted && !round.some(readToday)) return items;
        // A grade that can't be loaded (offline) doesn't stop the others, but then
        // finding nothing doesn't mean that there are no words.
        const results = await Promise.allSettled([...el.gradeButtons].map((btn) => loadData('word', Number(btn.dataset.grade))));
        const everyGrade = results.flatMap(({ value }) => value || []);
        const failed = results.find(({ status }) => status === 'rejected');
        if (failed && wordsToRead(everyGrade, 1).length === 0) throw failed.reason;
        return everyGrade;
      },
      pickPool: (items) => {
        const words = wordsToRead(items, roundSizeFor(items));
        noWordsFor = words.length === 0 ? knownKanji() : null;
        return words;
      },
    });
  }
}

function saveFile(text, type, name) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function initReminder() {
  const appUrl = location.origin + location.pathname;
  el.btnReminderGoogle.addEventListener('click', () => {
    if (!el.reminderTime.reportValidity()) return;
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    window.open(StudyReminder.googleUrl(el.reminderTime.value, appUrl, timeZone), '_blank', 'noopener');
  });
  el.btnReminderIcs.addEventListener('click', () => {
    if (!el.reminderTime.reportValidity()) return;
    saveFile(StudyReminder.ics(el.reminderTime.value, appUrl), 'text/calendar', 'kanji-drill-reminder.ics');
  });
}
initReminder();

// One "what to do next" nudge above the grade grid — RecommendationEngine
// (js/learning/recommendation/) turns this mode's per-grade stats and にがて
// count into a single recommendation; this function only fetches what it
// asks for and renders the result, the same read/render split ProgressView
// keeps for the rest of the dashboard.
function renderRecommendation(mode, leechCount) {
  // Filtered by isGradeAvailable the same way studiedGrades() is — sentence
  // mode disables grade buttons with no sentence data for that grade, and an
  // unfiltered list here would let RecommendationEngine perpetually target an
  // unanswerable, disabled grade (nextGrade never leaves answered === 0).
  const grades = [...el.gradeButtons]
    .filter((btn) => isGradeAvailable(Number(btn.dataset.grade), mode))
    .map((btn) => {
      const grade = Number(btn.dataset.grade);
      const stats = ProgressManager.getGradeStats(mode, grade);
      return { grade, name: gradeDisplayName(grade), answered: stats.practised, accuracy: stats.practisedAccuracy };
    });
  const rec = RecommendationEngine.recommend({ grades, leechCount, dueCount: ProgressManager.getDueCount(mode) });
  el.recommendationText.innerHTML = `${rec.text}<span>${rec.sub}</span>`;
  el.recommendationBanner.dataset.type = rec.type;
  el.recommendationBanner.dataset.grade = rec.grade ?? '';
  el.recommendationBanner.classList.remove('hidden');
}

// Settings dialog: a plain modal (backdrop click / Escape / close button
// dismiss it) rather than something wired into the arrow-key nav groups —
// it's reached by mouse/touch or Tab, matching how a native <dialog> would
// behave, without the added complexity of a full focus trap.
// Centralizes the show/hide decision so both renderQuestion() and the
// showMeaning toggle's change handler agree on it — reverse mode, leeches,
// and Learn mode (a study view, not a recall quiz) always force the meaning
// visible regardless of the showMeaning preference; forward quiz-mode
// questions honor it. Without this shared check, toggling showMeaning off
// mid-question could hide a meaning that was supposed to be force-shown
// until the next card re-rendered.
function applyMeaningVisibility() {
  // On a recall card the meaning follows the card, not the setting: it is
  // either part of the prompt, or shown at the reveal, or a hint the learner
  // asks for. When it is the answer, renderRecallAnswer() shows it instead.
  if (state.isRecall) {
    const visible = state.card !== null && !asksMeaning(state.mode) && RecallPrompt.shows(state.mode, 'meaning', RecallCard.isRevealed(state.card));
    el.quizMeaning.classList.toggle('hidden', !visible);
    el.quizComposition.classList.remove('hide-meanings');
    return;
  }
  const q = state.questions[state.index];
  const isReverse = state.mode === 'reverse';
  const leech = q && ProgressManager.isLeech(ProgressManager.getQuestionId(state.mode, q.sourceGrade, q.text));
  const forceShow = isReverse || leech || state.isLearn;
  const hidden = !forceShow && !SettingsManager.get('showMeaning');
  el.quizMeaning.classList.toggle('hidden', hidden);
  // The parts' meanings hint at the kanji's own, so they follow the same rule.
  el.quizComposition.classList.toggle('hide-meanings', hidden);
}

// Resolves the tri-state playAudio preference (see settings.js): an explicit
// user choice (true/false) always wins; `null` (never chosen) falls back to
// off in an installed/standalone PWA — where a ja-JP speech voice is often
// network-dependent and thus unavailable offline — and on in a browser tab.
function audioEnabled() {
  const pref = SettingsManager.get('playAudio');
  return pref === null ? !isStandaloneDisplay() : pref;
}

// Speaks a reading when audio is enabled and supported; a silent no-op
// otherwise. Centralized so every call site shares the same gate. The
// okurigana dot (e.g. "おぼ.える") is a display marker, not something to
// pronounce, so it's stripped before the reading is spoken.
function speakReading(reading, onEnd) {
  const text = reading ? reading.replace(/\./g, '') : '';
  if (text && audioEnabled() && AudioPlayer.isSupported()) {
    AudioPlayer.speak(text, onEnd);
  } else if (onEnd) {
    onEnd();
  }
}

// How long the revealed answer stays on screen before auto-advancing, scaled to
// how much there is to read: a single kanji reading needs less time than a long
// compound (熟語) or an example sentence. `text` is the reading/sentence being
// shown/spoken; a wrong answer gets a larger base, and the result is clamped so
// nothing is instant or interminable. With audio on this is only the floor — the
// advance also waits for the utterance to finish (see handleAnswer).
// Auto-advance's floor while example words are on screen (see handleAnswer)
// — long enough for a glance at the 熟語 list, short enough to still feel
// automatic. つづける skips it; turning auto-advance off gives unlimited time.
const EXAMPLES_READ_MS = 2500;

function advanceDelayMs(text, isCorrect) {
  const len = (text || '').length;
  const ms = (isCorrect ? 650 : 1300) + len * 120;
  return Math.min(isCorrect ? 6000 : 8000, Math.max(isCorrect ? 700 : 1800, ms));
}

function isSettingsOpen() {
  return !el.settingsOverlay.classList.contains('hidden');
}

function openSettings() {
  holdRevealedAnswer();
  el.settingsOverlay.classList.remove('hidden');
  renderInstallRow();
  el.btnSettingsClose.focus();
  updateStudyTimer();
  syncHistory();
}

function closeSettings() {
  el.settingsOverlay.classList.add('hidden');
  el.btnSettings.focus();
  updateStudyTimer();
  syncHistory();
}

// The phone's Back button: each open layer (a round or its summary, and
// Settings) has one history entry, so Back closes the top layer instead of
// leaving the app. Closing a layer on screen drops its entry again.
let goingBack = false; // history.state is out of date until the next popstate

function openLayers() {
  return (state.screen === 'home' ? 0 : 1) + (isSettingsOpen() ? 1 : 0);
}

function syncHistory() {
  if (goingBack) return;
  const entries = history.state?.layers || 0;
  const open = openLayers();
  for (let layers = entries + 1; layers <= open; layers++) history.pushState({ layers }, '');
  if (open < entries) {
    goingBack = true;
    history.go(open - entries);
  }
}

window.addEventListener('popstate', () => {
  const pressed = !goingBack;
  goingBack = false;
  const entries = history.state?.layers || 0;
  if (pressed && isSettingsOpen() && openLayers() > entries) closeSettings();
  if (pressed && state.screen !== 'home' && openLayers() > entries) showScreen('home');
  syncHistory();
});
// A page reloaded in the middle of a round starts at home, on that round's entry.
window.addEventListener('load', syncHistory);

// PWA install: Chrome/Edge/Android fire `beforeinstallprompt`, which we
// stash until the user taps the Settings button. Browsers with no such
// event (iOS Safari, desktop Safari/Firefox) get manual "Add to Home
// Screen" instructions instead, since there's no install API to call there.
let deferredInstallPrompt = null;

function isStandaloneDisplay() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function renderInstallRow() {
  if (isStandaloneDisplay()) {
    el.installButton.classList.add('hidden');
    el.installHint.textContent = 'インストール済み — Already installed';
    el.installHint.classList.remove('hidden');
    return;
  }
  if (deferredInstallPrompt) {
    el.installButton.classList.remove('hidden');
    el.installHint.classList.add('hidden');
    return;
  }
  el.installButton.classList.add('hidden');
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  el.installHint.textContent = isIOS
    ? '共有ボタン → ホーム画面に追加 — Share button → Add to Home Screen'
    : 'ブラウザメニューの「インストール」から追加できます — Use your browser menu → Install app';
  el.installHint.classList.remove('hidden');
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  renderInstallRow();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  renderInstallRow();
});

function initSettingsPanel() {
  el.settingShowMeaning.checked = SettingsManager.get('showMeaning');
  applyMeaningVisibility();

  const roundSize = String(SettingsManager.get('roundSize'));
  el.settingRoundSizeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === roundSize);
  });

  const studyMode = SettingsManager.get('studyMode');
  el.settingStudyModeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === studyMode);
  });

  el.settingShowMeaning.addEventListener('change', () => {
    SettingsManager.set('showMeaning', el.settingShowMeaning.checked);
    applyMeaningVisibility();
  });

  el.quizRecall.addEventListener('click', revealChoices);
  el.quizHookInput.addEventListener('input', () => {
    const q = state.questions[state.index];
    if (q) ProgressManager.setHook(q.text, el.quizHookInput.value);
  });
  el.settingRecallFirst.checked = SettingsManager.get('recallFirst');
  el.settingRecallFirst.addEventListener('change', () => {
    SettingsManager.set('recallFirst', el.settingRecallFirst.checked);
    // Turning it off shows the choices now; turning it on starts next question.
    if (!el.settingRecallFirst.checked && isRecalling()) revealChoices();
  });

  el.settingShowExamples.checked = SettingsManager.get('showExamples');
  el.settingShowExamples.addEventListener('change', () => {
    SettingsManager.set('showExamples', el.settingShowExamples.checked);
    // Only re-render if this question's examples were already revealed
    // (options disabled) — toggling the setting on before answering must not
    // reveal them early and give away the reading.
    const answered = state.screen === 'quiz' && (state.isRecall ? RecallCard.isRevealed(state.card)
      : el.quizOptions.children[0] && el.quizOptions.children[0].disabled);
    if (answered) {
      const q = state.questions[state.index];
      renderExamples(q);
      if (state.lastAnswer) renderSimilar(q, state.lastAnswer.selected, state.lastAnswer.isCorrect);
    }
  });

  // Init from the *resolved* default (audioEnabled()), not the raw tri-state
  // preference: a never-chosen `null` must render as off/on per context, not
  // as an unchecked box everywhere. Toggling writes a real boolean.
  el.settingPlayAudio.checked = audioEnabled();
  el.settingPlayAudio.addEventListener('change', () => {
    SettingsManager.set('playAudio', el.settingPlayAudio.checked);
  });

  el.settingAutoAdvance.checked = SettingsManager.get('autoAdvance');
  el.settingAutoAdvance.addEventListener('change', () => {
    SettingsManager.set('autoAdvance', el.settingAutoAdvance.checked);
  });

  el.settingStrokeAnimation.checked = SettingsManager.get('strokeAnimation');
  el.settingStrokeAnimation.addEventListener('change', () => {
    SettingsManager.set('strokeAnimation', el.settingStrokeAnimation.checked);
    // Redraw the kanji already on screen — safe before or after answering,
    // since neither the animation nor the plain character gives away the
    // reading being quizzed.
    if (state.screen === 'quiz' && baseMode(state.mode) === 'kanji') {
      renderKanjiPrompt(state.questions[state.index].text, renderGen);
    }
  });

  el.settingShowComposition.checked = SettingsManager.get('showComposition');
  el.settingShowComposition.addEventListener('change', () => {
    SettingsManager.set('showComposition', el.settingShowComposition.checked);
    // Redrawing mid-question never gives the reading away: a part's sound
    // clue is only added once the question has been answered.
    el.quizComposition.classList.add('hidden');
    el.quizComposition.textContent = '';
    // On a recall card the parts are a hint, so they wait for the reveal.
    if (state.screen === 'quiz' && baseMode(state.mode) === 'kanji'
      && (!state.isRecall || RecallCard.isRevealed(state.card))) {
      renderKanjiComposition(state.questions[state.index].text, renderGen);
    }
  });

  el.settingRoundSizeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      el.settingRoundSizeButtons.forEach((b) => b.classList.toggle('active', b === btn));
      SettingsManager.set('roundSize', btn.dataset.value === 'all' ? 'all' : Number(btn.dataset.value));
    });
  });

  // Global switch for what the grade buttons and the cumulative review
  // button launch — see the click handlers registered above.
  el.settingStudyModeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      el.settingStudyModeButtons.forEach((b) => b.classList.toggle('active', b === btn));
      SettingsManager.set('studyMode', btn.dataset.value);
      renderReviewButton();
    });
  });

  el.btnSettings.addEventListener('click', openSettings);
  el.btnSettingsClose.addEventListener('click', closeSettings);
  el.settingsOverlay.addEventListener('click', (e) => {
    if (e.target === el.settingsOverlay) closeSettings();
  });

  el.installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    renderInstallRow();
  });

  renderInstallRow();
  initUpdateButton();
  initBackup();
}

// Saves all progress and settings to a file, and reads them back (js/backup.js).
function initBackup() {
  const stores = [ProgressManager.backup, SettingsManager.backup];
  const say = (text) => { el.backupHint.textContent = text; el.backupHint.classList.remove('hidden'); };

  const saveBackup = async () => {
    try {
      saveFile(await ProgressManager.exclusively(() => Backup.create(stores)), 'application/json', Backup.fileName());
    } catch (err) {
      say(err.message);
    }
  };
  el.btnBackupSave.addEventListener('click', saveBackup);
  el.btnNoticeBackup.addEventListener('click', saveBackup);

  el.btnBackupRestore.addEventListener('click', () => {
    el.backupHint.classList.add('hidden'); // what it says is about the last file
    el.backupFile.value = ''; // so choosing the same file again counts as a change
    el.backupFile.click();
  });

  el.backupFile.addEventListener('change', async () => {
    const [file] = el.backupFile.files;
    if (!file) return;
    const { key, read, count } = ProgressManager.backup;
    let data;
    let current;
    try {
      data = Backup.parse(await file.text(), stores);
      current = count(read());
    } catch (err) {
      say(err.message);
      return;
    }
    const held = count(data[key]);
    if (!confirm(`このファイルの記録は${held}問です。いまの記録${current}問と設定を置きかえますか？\n`
      + `This file holds ${held} items. Replace the ${current} on this device, and the settings?`)) return;
    if (await ProgressManager.exclusively(() => Backup.restore(data, stores))) location.reload();
    else say('空き容量が足りません。記録は元のままです — Not enough storage. Nothing was changed');
  });
}

// The bar at the top: answers that could not be saved, on every screen, or else a
// new version that only needs a reload, on the home screen. Reloading matters when
// several tabs are open: an old one doesn't know how the new one saves.
let updateWaiting = false;

function renderNotice() {
  const unsaved = ProgressManager.isUnsaved();
  // A backup would then lack everything saved before, so none is offered.
  const unreadable = unsaved && ProgressManager.isUnreadable();
  el.notice.classList.toggle('hidden', !unsaved && !(updateWaiting && state.screen === 'home'));
  el.notice.classList.toggle('warning', unsaved);
  const english = document.createElement('span');
  english.textContent = unreadable ? 'Saved progress can\'t be read, so nothing is saved now. Keep this page open and try again.'
    : unsaved
    ? 'Not saved: storage is full or blocked. Keep this page open and save a backup.'
    : 'A new version is ready.';
  el.noticeText.replaceChildren(unreadable ? '記録を読めないので、保存もできません。このページを閉じないで、もう一度ためしてください'
    : unsaved
    ? '記録を保存できません。このページを閉じないで、バックアップを保存してください'
    : '新しいバージョンがあります', english);
  el.btnNoticeBackup.classList.toggle('hidden', !unsaved || unreadable);
  el.btnNoticeRetry.classList.toggle('hidden', !unsaved);
  el.btnNoticeReload.classList.toggle('hidden', unsaved);
}

el.btnNoticeRetry.addEventListener('click', () => ProgressManager.retry());
el.btnNoticeReload.addEventListener('click', () => location.reload());
window.addEventListener('beforeunload', (e) => { if (!ProgressManager.handOver()) e.preventDefault(); });

// Manual "check for updates". The service worker serves the cache first and
// refreshes it in the background, so a new release normally shows up only on
// the visit after the one that fetched it. This forces the check: ask the
// browser to re-fetch sw.js (its CACHE_VERSION changes every release), wait
// for the new worker to take over, then reload so the page runs the new files.
function initUpdateButton() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) {
    el.updateRow.classList.add('hidden');
    return;
  }
  const say = (text) => { el.updateHint.textContent = text; el.updateHint.classList.remove('hidden'); };
  const idle = () => { el.updateButton.disabled = false; };

  // sw.js skips waiting and claims clients, so an update found on page load can
  // take over while this page still runs the old HTML/JS. A controller change
  // after load (when one already existed) means exactly that: reloading is the
  // update. (The first-ever install also fires it, but then the page is current.)
  let staleBehindWorker = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    staleBehindWorker = true;
    updateWaiting = true;
    renderNotice();
  });

  el.updateButton.addEventListener('click', async () => {
    el.updateButton.disabled = true;
    say('確認中… — Checking…');
    try {
      if (staleBehindWorker) { say('更新しました — Updated, reloading…'); setTimeout(() => location.reload(), 400); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) { location.reload(); return; }
      let reloading = false;
      const reload = () => { if (!reloading) { reloading = true; location.reload(); } };
      await reg.update();
      const worker = reg.installing || reg.waiting;
      // The update may have activated while reg.update() was in flight.
      if (!worker && staleBehindWorker) { say('更新しました — Updated, reloading…'); setTimeout(reload, 400); return; }
      if (!worker) { say('最新バージョンです — Already up to date'); idle(); return; }
      say('更新中… — Updating…');
      // The worker skips waiting and claims clients, so once it is active the
      // fresh cache is in place; the timeout covers a stalled download.
      const giveUp = setTimeout(() => { say('更新できませんでした。もう一度お試しください — Update failed, try again'); idle(); }, 30000);
      const done = () => { clearTimeout(giveUp); say('更新しました — Updated, reloading…'); setTimeout(reload, 400); };
      if (worker.state === 'activated') { done(); return; }
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') done();
        else if (worker.state === 'redundant') { clearTimeout(giveUp); say('更新できませんでした。もう一度お試しください — Update failed, try again'); idle(); }
      });
    } catch {
      say('更新を確認できませんでした (オフライン?) — Could not check (offline?)');
      idle();
    }
  });
}

// The About panel's version is read from CHANGELOG.md (the single source of
// truth — see its header) rather than duplicated here: parse the newest
// `## [YYYY-MM-DD.N]` (or legacy `## [x.y.z]`) heading and show it. The static
// v-number in index.html is the offline/pre-fetch fallback, so a failed
// fetch just leaves that in place.
async function loadAppVersion() {
  try {
    const res = await fetch('CHANGELOG.md');
    if (!res.ok) return;
    const text = await res.text();
    const match = text.match(/^##\s*\[(\d{4}-\d{2}-\d{2}(?:\.\d+)?|\d+\.\d+\.\d+)\]/m);
    if (match) el.aboutVersion.textContent = `v${match[1]}`;
  } catch {
    // offline / fetch blocked — keep the static fallback from index.html
  }
}

initSettingsPanel();
loadAppVersion();
registerTotalQuestionCounts();
ProgressView.init();
renderDashboard();
// Saved by another tab, or saving started or stopped failing.
ProgressManager.start(() => {
  renderNotice();
  if (state.screen === 'home') renderDashboard();
});

el.gradeProgressList.addEventListener('click', (e) => {
  const btn = e.target.closest('.grade-row-reset');
  if (!btn) return;
  const grade = Number(btn.dataset.grade);
  const mode = getSelectedMode();
  const name = gradeDisplayName(grade);
  if (!confirm(`${name}の成績をリセットしますか？\nReset progress for ${name}?`)) return;
  ProgressManager.reset(mode, grade);
  renderDashboard();
});

if (location.protocol === 'file:') {
  el.fileWarning.classList.remove('hidden');
}

function showScreen(name) {
  // Cut off any reading still being spoken so it can't play over the next
  // screen when the user quits mid-quiz or lands on the summary (renderQuestion
  // handles the question-to-question case).
  AudioPlayer.stop();
  // Going home cancels a round or lookup that is still loading.
  if (name === 'home') lookupGen++;
  // Leaving the quiz screen mid-reveal (quit, or the summary) must clear any
  // pending auto-advance timer and the manual-continue state so neither fires
  // against the next screen.
  if (state.advanceTimer !== null) {
    clearTimeout(state.advanceTimer);
    state.advanceTimer = null;
  }
  state.awaitingContinue = false;
  state.autoAdvancing = false;
  el.quizContinue.classList.add('hidden');
  // Lookup rides on the Learn flags; don't let them outlive the lookup.
  if (name !== 'quiz' && state.isLookup) {
    state.isLookup = false;
    state.isLearn = false;
  }
  state.screen = name;
  Object.entries(el.screens).forEach(([key, section]) => {
    section.classList.toggle('hidden', key !== name);
  });
  updateStudyTimer();
  if (name === 'home') renderToday();
  renderNotice();
  syncHistory();
}

function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Kanji entries use `kanji`, word entries use `word`, sentence entries use
// `sentence` (the full example sentence, unique per entry) — same shape
// otherwise.
function itemText(entry) {
  return entry.kanji ?? entry.word ?? entry.sentence;
}

// Splits a target (a word or okurigana-inflected kanji, e.g. "立てる") into
// its kanji part and trailing okurigana kana.
function splitOkurigana(target) {
  const okurigana = (target.match(/[ぁ-ゟ]+$/) || [''])[0];
  const kanjiPart = okurigana ? target.slice(0, -okurigana.length) : target;
  return { kanjiPart, okurigana };
}

// Wraps just the kanji part of the target in a highlight so sentence-mode
// questions show which reading is being quizzed — the okurigana and the
// rest of the sentence stay plain, unstyled context. `kanjiHTML` replaces
// the kanji part's own display (used to swap in furigana once answered).
function highlightTarget(sentence, target, kanjiHTML) {
  const start = sentence.indexOf(target);
  if (start === -1) return sentence;
  const end = start + target.length;
  const { kanjiPart, okurigana } = splitOkurigana(target);
  const highlighted = `<span class="quiz-target-kanji">${kanjiHTML ?? kanjiPart}</span>${okurigana}`;
  return `${sentence.slice(0, start)}${highlighted}${sentence.slice(end)}`;
}

// Ruby annotation over the kanji part of a target, matching how both
// こくご textbooks and くりかえし漢字ドリル print furigana: the reading sits
// above the kanji only. Shown after answering so the learner sees the
// reading attached to the kanji in its sentence, which is the association
// the drill books are built around.
function furiganaHTML(kanjiPart, reading) {
  if (!kanjiPart) return kanjiPart;
  return `<ruby>${kanjiPart}<rt>${reading}</rt></ruby>`;
}

// A reading like "おぼ.える" marks where kanji-derived reading ends and
// okurigana (kana not carried by the kanji itself) begins.
function readingHTML(reading) {
  const dot = reading.indexOf('.');
  if (dot === -1) return escapeHtml(reading);
  const core = reading.slice(0, dot);
  const okurigana = reading.slice(dot + 1);
  return `${escapeHtml(core)}<span class="okurigana">${escapeHtml(okurigana)}</span>`;
}

// DOM-node twin of readingHTML(): same structure (core text + styled okurigana
// span), for callers that must not go through innerHTML.
function readingNodes(reading) {
  const dot = reading.indexOf('.');
  if (dot === -1) return [reading];
  const okurigana = document.createElement('span');
  okurigana.className = 'okurigana';
  okurigana.textContent = reading.slice(dot + 1);
  return [reading.slice(0, dot), okurigana];
}

// The part of a reading before the okurigana dot, e.g. "まな.ぶ" -> "まな".
// In sentence mode the trailing okurigana is already written out as plain
// kana in the sentence itself (it's not being quizzed, only the kanji's
// reading is), so answer choices only need this core part.
function coreReading(reading) {
  const dot = reading.indexOf('.');
  return dot === -1 ? reading : reading.slice(0, dot);
}

// Word mode's equivalent of coreReading(), for readings that carry no dot
// notation (unlike the kanji file sentence mode reads its readings from,
// vendor/kanji-data/words/*.json readings are plain kana strings). An
// inflected word like 早める shows its own okurigana directly in the quiz
// prompt (renderQuestion), so — same reasoning as sentence mode — only the
// kanji-part reading needs to be quizzed; the trailing める is inferred by
// stripping the word text's own visible kana suffix from the end of its
// reading (splitOkurigana), which every reading in the data is confirmed to
// end with exactly. Without this, distractor readings for other okurigana
// words (e.g. 早まる/はやまる, 早い/はやい) leaked which option was correct:
// only the one ending in the same visible suffix as what's already on
// screen could possibly be right, regardless of whether the kanji's own
// reading was actually known.
function wordCoreReading(word, reading) {
  const { okurigana } = splitOkurigana(word);
  return okurigana && reading.endsWith(okurigana) ? reading.slice(0, reading.length - okurigana.length) : reading;
}

// The inverse of wordCoreReading(), for the handful of places that still
// need the word's WHOLE reading rather than just the quizzed core: TTS
// should pronounce the full word (はやめる), not the truncated core alone
// (はや), and the Learn-mode flashcard reveal / round-summary row should
// show the full reading rather than repeat only the part already quizzed.
// wordFullReading() reconstructs the plain pronunciation by re-appending the
// word's own okurigana; wordDisplayReading() reinserts the kanji/okurigana
// boundary dot so readingHTML() renders it the same way a kanji-file
// reading already does (e.g. "はや.める").
function wordFullReading(q) {
  return q.correctReading + splitOkurigana(q.text).okurigana;
}
// Shared by wordDisplayReading (single quizzed reading) and allReadingsHTML
// (every reading) — loadData() already stripped word readings down to their
// kanji-part core (wordCoreReading), so re-appending the word's own
// okurigana here is unconditional, not a suffix check.
function wordDisplayReadingFor(text, reading) {
  const { okurigana } = splitOkurigana(text);
  return okurigana ? `${reading}.${okurigana}` : reading;
}
function wordDisplayReading(q) {
  return wordDisplayReadingFor(q.text, q.correctReading);
}

// Learn mode's answer reveal shows every reading in q.allReadings, not just
// the one quizzed reading (q.correctReading) — a kanji like 分 carries 7
// readings, and a study view that hides 6 of them defeats the point of
// "learning". Word mode's readings need the same dot-reinsertion
// wordDisplayReadingFor() does for the single quizzed reading.
function allReadingsHTML(q) {
  const readings = baseMode(state.mode) === 'word'
    ? q.allReadings.map((r) => wordDisplayReadingFor(q.text, r))
    : q.allReadings;
  return readings.map(readingHTML).join('<span class="reading-sep">、</span>');
}

// Adaptive replacement for the old random weightedSample(): builds a pool of
// {id, entry} candidates (id = ProgressManager's stable question ID) and
// repeatedly asks QuestionSelector for the next best question, removing each
// pick from the ranked pool so a single round never repeats a question
// (QuestionSelector's own recent-history queue additionally keeps picks
// diverse across rounds/retries within the same page session).
// `entry.sourceGrade` rather than a single round-wide grade: in cumulative
// review the pool spans several grades, and a question's progress must stay
// under the grade it actually belongs to (grade2:山 whether it was drilled
// from the grade-2 button or a review round). Keying it any other way would
// fork one kanji's history into two records.
// Reviews due today come first (most overdue first), then unseen questions, then
// the rest. QuestionSelector ranks within the last two groups.
// A new kanji waits for another day if a look-alike of it is also new (in this
// round, or first seen today): meeting both at once invites mixing them up. It
// is still used once no other new one is left, before repeating seen ones, so
// つづける can always finish a grade.
function areLookAlikes(a, b) {
  const lists = (x, y) => (similarKanji[x] || []).some(([neighbour]) => neighbour === y);
  return lists(a, b) || lists(b, a);
}

function pickQuestions(itemList, mode, count) {
  const candidates = itemList.map((entry) => ({ id: ProgressManager.getQuestionId(mode, entry.sourceGrade, itemText(entry)), entry }));
  const due = candidates
    .map((c) => ({ c, stats: ProgressManager.getQuestionStats(c.id) }))
    .filter(({ stats }) => ProgressManager.isDue(stats))
    .sort((a, b) => (a.stats.dueAt || 0) - (b.stats.dueAt || 0))
    .slice(0, count)
    .map(({ c }) => c);

  const picked = [...due];
  const dueSet = new Set(due);
  const rest = candidates.filter((c) => !dueSet.has(c));
  const apart = ['kanji', 'reverse'].includes(baseMode(mode));
  const fresh = rest.filter((c) => !ProgressManager.isSeen(c.id));
  const newKanji = [];
  const metToday = apart ? ProgressManager.getFirstSeenToday(mode) : [];
  const waiting = fresh.filter((c) => metToday.some((kanji) => areLookAlikes(kanji, itemText(c.entry))));
  const fill = (candidatesLeft, isNew) => {
    const pool = picked.length < count ? QuestionSelector.rank(candidatesLeft) : [];
    while (picked.length < count && pool.length > 0) {
      const choice = QuestionSelector.pick(pool);
      picked.push(choice);
      pool.splice(pool.indexOf(choice), 1);
      if (!isNew || !apart) continue;
      newKanji.push(itemText(choice.entry));
      for (let i = pool.length - 1; i >= 0; i--) {
        if (areLookAlikes(itemText(choice.entry), itemText(pool[i].entry))) waiting.push(...pool.splice(i, 1));
      }
    }
  };
  fill(fresh.filter((c) => !waiting.includes(c)), true);
  fill(waiting, false);
  fill(rest.filter((c) => ProgressManager.isSeen(c.id)), false);
  return picked.map((c) => c.entry);
}

// Folds kana scripts, drops the okurigana dot and strips (han)dakuten so a
// rendaku'd reading (ほん -> ぼん/ぽん) still matches its base reading.
function matchKey(reading) {
  return foldSearchText(reading).normalize('NFD').replace(/[\u3099\u309A]/g, '');
}

// Keeps only example words whose reading contains the quizzed reading's core.
function examplesForReading(examples, reading) {
  if (!Array.isArray(examples)) return [];
  const core = matchKey(coreReading(reading));
  // On'yomi ending in く/き/ち/つ geminate before a following consonant
  // (ガク -> がっこう), so the sokuon form counts as the same reading.
  const geminated = /[くきちつ]$/.test(core) ? core.slice(0, -1) + 'っ' : null;
  return examples.filter((ex) => {
    if (!ex.reading) return false;
    const key = matchKey(ex.reading);
    return key.includes(core) || (geminated !== null && key.includes(geminated));
  });
}

// Example words for a quiz reveal: at most two, each using this kanji with
// `reading` (as written in the grade file). data/reading-examples.json already
// holds exactly those, checked kanji by kanji; the looser filter above only
// steps in when that file didn't load.
const MAX_QUIZ_EXAMPLES = 2;
function quizExamples(target, reading) {
  const examples = target.readingExamples
    ? target.readingExamples[reading] || []
    : examplesForReading(target.examples, reading);
  return examples.slice(0, MAX_QUIZ_EXAMPLES);
}

// Bare-kanji quizzes (forward and reverse) ask one reading per kanji — the
// first one listed (虫 むし, 本 ほん). Quizzing a rare one in isolation
// (虫 ちゅう, 本 もと) makes the kanji harder to learn; the rest are still shown
// on reveal and in Learn mode, and are better met inside words (word mode).
// The data's first reading isn't always the one to teach, so this lists the
// few justified exceptions.
// Verified against the 光村 grade-1 かん字 pages (furigana beside each kanji):
// the data lists some on'yomi first (木 もく, 日 にち, 金 きん) or a different
// kun (出 だ.す, 入 い.れる), and 先 さき before せん, but the book teaches
// き, ひ, かね, で.る, はい.る, せん first. The other readings arrive on later
// pages (木 もく in 木よう日, 土 ど, 先 さき), which is what the "learned"
// pool in buildKanjiQuestion() models. Must match an entry in the kanji's
// readings exactly.
// 等 is など in the data, which is written in kana (see UNASKED_READINGS).
const PRIMARY_READING_OVERRIDE = {
  生: 'せい', 学: 'がく',
  木: 'き', 日: 'ひ', 金: 'かね', 出: 'で.る', 入: 'はい.る', 先: 'せん',
  等: 'とう',
};

// Readings in the grade files that the 常用漢字表 doesn't have and no school
// book teaches (号 さけ.ぶ, 銀 しろがね), or that a kanji only takes inside a
// compound (車 ぐるま). Learn mode and search show them; kanji mode never asks
// one or offers it as a choice. Left out on purpose, because pupils do meet them:
// plain forms of a listed reading (好 す.き, 異 こと.なる) and the readings of
// prefecture names (媛 ひめ, 岐 ギ, 滋 シ, 阪 さか). Written as in the data.
const UNASKED_READINGS = {
  車: ['ぐるま'], 刀: ['がたな'],
  医: ['い.する', 'い.やす'], 階: ['きざはし'], 館: ['たて'], 局: ['つぼね'], 銀: ['しろがね'],
  具: ['そな.える', 'つぶさ.に'], 県: ['か.ける'], 庫: ['くら'], 号: ['さけ.ぶ', 'よびな'],
  皿: ['ベイ'], 詩: ['うた'], 対: ['そろ.い', 'あいて'], 丁: ['ひのと'], 帳: ['とばり'],
  鉄: ['くろがね'], 等: ['など'], 箱: ['ソウ'], 勉: ['つと.める'], 予: ['あらかじ.め'],
  陽: ['ひ'], 両: ['ふたつ', 'てる'],
  茨: ['かや', 'くさぶき', 'ジ', 'シ'], 岡: ['コウ'], 潟: ['セキ'], 観: ['み.る'], 希: ['まれ'],
  給: ['たま.う'], 漁: ['あさ.る'], 熊: ['ユウ'], 埼: ['キ', 'さき'], 崎: ['キ'], 児: ['こ'],
  鹿: ['ロク'], 然: ['しか.し'], 束: ['つか'], 側: ['かわ'], 沖: ['わく'], 奈: ['からなし', 'ダイ'],
  梨: ['リ'], 兵: ['つわもの'], 未: ['いま.だ'], 労: ['ねぎら.う'],
  眼: ['め'], 護: ['まも.る'], 術: ['すべ'], 証: ['あかし'], 性: ['さが'], 素: ['もと'],
  則: ['のっと.る'], 貯: ['た.める'], 停: ['と.める', 'と.まる'], 判: ['わか.る'], 非: ['あら.ず'],
  仏: ['フツ'], 留: ['とど.まる'],
  拡: ['ひろ.がる', 'ひろ.げる'], 株: ['シュ'], 警: ['いまし.める'], 視: ['み.る'], 詞: ['ことば'],
  樹: ['き'], 宣: ['のたま.う'], 腸: ['はらわた'], 否: ['いや'],
  誰: ['スイ'], 頃: ['ケイ'],
};

function askedReadings(entry) {
  const unasked = UNASKED_READINGS[entry.kanji];
  return unasked ? entry.readings.filter((r) => !unasked.includes(r)) : entry.readings;
}

function primaryReading(target) {
  const override = PRIMARY_READING_OVERRIDE[target.kanji];
  // The data writes on'yomi in katakana (セイ), the override tables in
  // hiragana, so match with the kana scripts folded.
  const hit = override && target.readings.find((r) => toHiragana(r) === override);
  return hit || target.readings[0];
}

// --- Kanji mode questions -------------------------------------------------
// Mimics a Japanese elementary 漢字ドリル. A bare kanji is never asked "how is
// it read?" — that has several right answers (虫 むし / ちゅう). Instead:
// it asks a bare question with no label (as in the book); only readings of the
// asked type are offered, on'yomi in katakana from grade 3 on (虫 -> むし,
// 校 -> コウ; grade 1–2 stay hiragana, see EARLY_GRADE_MAX).

// Grades 1–2: pupils meet only the readings the book teaches on each kanji's
// page, all in hiragana, with no on/kun distinction. For these kanji a bare
// question never moves on to the later readings (青 しょう, 百 もも), and
// on'yomi aren't shown in katakana.
const EARLY_GRADE_MAX = 2;

// The later readings a grade 1–2 pupil has met by the book's second pass
// (the 「読み方が新しいかん字」 boxes: 月よう日 げつ, 木よう日 もく, 土よう日 ど,
// 水よう日 すい, 火よう日 か, 八日 よう, 大すき だい, 学ぶ まなぶ, 文字 もん,
// 入れる いれる, 二日 か, 六日 むい, 七日 なの, 正月 しょう, 天の川 あま; 月 がつ
// and 日 にち come from the same pages). Only these may follow the first
// reading for grade 1–2 kanji, once answered correctly; every other later
// reading (青 しょう, 百 もも) isn't taught yet. Not yet confirmed against a
// page, so absent: 金 きん, 先 さき, 出 だ.す. Entries must match the kanji's
// readings exactly.
const BOOK_LATER_READINGS = {
  月: ['がつ', 'げつ'], 日: ['にち', 'か'], 木: ['もく'], 土: ['ど'], 水: ['すい'],
  火: ['か'], 八: ['よう'], 大: ['だい'], 学: ['まな.ぶ'], 文: ['もん'], 入: ['い.れる'],
  六: ['むい'], 七: ['なの'], 正: ['しょう'], 天: ['あま'],
};

const toHiragana = (s) => s.replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const toKatakana = (s) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

function readingTypeOf(entry, reading) {
  const t = entry.readingTypes && entry.readingTypes[reading];
  if (t === 'o') return 'on';
  if (t === 'k') return 'kun';
  return reading.includes('.') ? 'kun' : null;
}

// On'yomi are shown in katakana in a bare 音 question, as in a drill book.
// Display only: the stored/compared answer strings stay hiragana.
// Grade 1–2 pages (see EARLY_GRADE_MAX) print every reading in hiragana — the
// on/kun distinction isn't taught yet — so katakana starts at grade 3. That also
// holds when reading-types.json didn't load (readingType null). Other modes have
// no readingType: a word's katakana (消しゴム) stays as written.
function displayReading(q, reading) {
  if (q.readingType === undefined) return reading;
  if (q.sourceGrade <= EARLY_GRADE_MAX) return toHiragana(reading);
  return q.readingType === 'on' ? toKatakana(reading) : reading;
}

// A drill-book page teaches one or two readings per kanji, and they are
// variants of one stem (太: ふとい/ふとる, 黒: くろ/くろい), not "one on'yomi
// plus one kun'yomi". A bare question therefore asks the primary reading
// (primaryReading(), first-listed + PRIMARY_READING_OVERRIDE) or a reading
// sharing its stem. Other readings join once the kanji has been answered
// correctly (the book teaches them on later pages) and are shown on reveal /
// in Learn mode.
function taughtReadings(target) {
  const primary = primaryReading(target);
  const stem = matchKey(coreReading(primary));
  return askedReadings(target).filter((r) => r === primary || matchKey(coreReading(r)) === stem);
}

// Reading most recently asked per kanji id, this session only.
const lastKanjiReading = {};

// Reverse, Learn and search show readings straight from the data (on'yomi in
// katakana); grade 1–2 kanji print them in hiragana like the book, matching
// displayReading() in the quiz. Display only — never used for comparisons.
function gradeScript(target, reading) {
  return target.sourceGrade <= EARLY_GRADE_MAX ? toHiragana(reading) : reading;
}

// Where the choices of a kanji question come from: every item with only the
// readings it can be asked for. For a grade 1–2 question (`early`) that limits
// every grade 1–2 candidate to the readings a pupil has been taught (its taught
// readings plus BOOK_LATER_READINGS), so untaught ones (青 しょう, 百 もも) can't
// show up as options.
function choicePool(itemList, early) {
  return itemList.map((item) => {
    let readings = askedReadings(item);
    if (early && item.sourceGrade <= EARLY_GRADE_MAX) {
      const later = BOOK_LATER_READINGS[item.kanji] || [];
      const taught = new Set(taughtReadings(item));
      readings = readings.filter((r) => taught.has(r) || later.includes(toHiragana(r)));
    }
    return { ...item, readings };
  });
}

function buildKanjiQuestion(target, itemList) {
  const types = target.readingTypes;
  const base = {
    id: ProgressManager.getQuestionId('kanji', target.sourceGrade, itemText(target)),
    text: itemText(target),
    meaning: target.meaning,
    grade: target.sourceGrade,
    frequency: target.frequency,
  };

  // Bare questions only. The book teaches a kanji's first reading on its first
  // page and further readings on later pages (木 き, later もく), so once the
  // kanji has been answered correctly the other readings join the pool — for
  // grade 1–2 kanji only those in BOOK_LATER_READINGS. Half of those later
  // questions still revisit the first (taught) reading.
  const learned = ProgressManager.getCorrectCount(base.id) > 0;
  const taught = taughtReadings(target);
  const taughtKeys = new Set(taught.map((r) => matchKey(coreReading(r))));
  const early = target.sourceGrade <= EARLY_GRADE_MAX;
  const bookLater = BOOK_LATER_READINGS[target.kanji] || [];
  const later = askedReadings(target).filter((r) => !taughtKeys.has(matchKey(coreReading(r))) && (!early || bookLater.includes(toHiragana(r))));
  const useLater = learned && later.length > 0 && Math.random() < 0.5;
  const pool = useLater ? later : taught;
  // Don't repeat the reading just asked for this kanji when there's a choice.
  const fresh = pool.filter((r) => r !== lastKanjiReading[base.id]);
  const correctReading = shuffle(fresh.length ? fresh : pool)[0];
  lastKanjiReading[base.id] = correctReading;
  const readingType = types ? readingTypeOf(target, correctReading) : null;
  const distractors = DistractorGenerator.generate(
    { ...base, reading: correctReading, otherReadings: [...target.readings, ...(target.otherReadings || [])], readingType },
    choicePool(itemList, early),
  );
  return {
    text: base.text,
    sourceGrade: target.sourceGrade,
    meaning: target.meaning,
    correctReading,
    readingType,
    options: shuffle([correctReading, ...distractors]),
    examples: quizExamples(target, correctReading),
  };
}

// Distractor selection is delegated to the Adaptive Learning Engine's
// DistractorGenerator (js/learning/distractors/) instead of a random pick —
// see README "Adaptive Distractor Generation" for how it ranks candidates.
function buildQuestion(target, itemList, mode) {
  if (mode === 'kanji') return buildKanjiQuestion(target, itemList);
  const correctReading = shuffle(target.readings)[0];
  const question = {
    id: ProgressManager.getQuestionId(mode, target.sourceGrade, itemText(target)),
    text: itemText(target),
    reading: correctReading,
    meaning: target.meaning,
    // Feeds SimilarityFeatures' grade-proximity term. In a single-grade round
    // every candidate shares one grade, so it contributes a constant and
    // changes no ranking; in review it usefully prefers same-grade wrong
    // answers over ones drawn from a distant grade.
    grade: target.sourceGrade,
    frequency: target.frequency,
  };
  const distractors = DistractorGenerator.generate(question, itemList);

  const options = shuffle([correctReading, ...distractors]);
  return {
    text: question.text,
    sourceGrade: target.sourceGrade,
    sentence: target.sentence,
    target: target.target,
    // Sentence mode shows a translation of the whole sentence instead of
    // the target's own word/kanji gloss (still used above for `question`,
    // which feeds the distractor engine's meaning-similarity scoring —
    // that stays word-level so it isn't diluted by shared English function
    // words across unrelated sentence translations).
    meaning: mode === 'sentence' ? (target.translation || target.meaning) : target.meaning,
    correctReading,
    options,
    // Word mode's own example sentences (see
    // vendor/kanji-data/scripts/kyoiku/augment-words.js — pulled from the
    // sentence dataset by exact target match), shown on answer reveal the
    // same way kanji mode shows example words.
    examples: mode === 'word' && Array.isArray(target.examples) ? target.examples : [],
  };
}

// Reverse mode loads the same grade files as kanji mode.
// Builds a reverse question: the prompt is a reading + meaning and the four
// options are kanji (one correct, three confusable distractors from
// DistractorGenerator.generateKanji). The correct kanji is stored in the same
// `correctReading` slot the forward modes use for the correct reading, so
// handleAnswer's answer-matching/recording stays mode-agnostic — only the
// rendering and the summary row differ (both branch on state.mode).
function buildReverseQuestion(target, itemList) {
  const kanji = itemText(target);
  const reading = gradeScript(target, primaryReading(target));
  const question = {
    id: ProgressManager.getQuestionId('reverse', target.sourceGrade, kanji),
    text: kanji,
    reading,
    meaning: target.meaning,
    grade: target.sourceGrade,
    frequency: target.frequency,
  };
  // Another kanji with this reading and a meaning in common is just as right
  // (はや.い "fast": 速 and 早), so it can't be one of the wrong choices.
  const alsoRight = RecallPrompt.alternatives(
    { kanji, reading: foldSearchText(reading), meaning: target.meaning },
    itemList.flatMap((e) => e.readings.map((r) => ({ kanji: e.kanji, reading: foldSearchText(r), meaning: e.meaning }))),
  );
  const distractors = DistractorGenerator.generateKanji(question, itemList.filter((e) => !alsoRight.includes(e.kanji)));
  const options = shuffle([kanji, ...distractors]);
  return {
    text: kanji,
    sourceGrade: target.sourceGrade,
    reading,
    meaning: target.meaning,
    correctReading: kanji,
    options,
    isReverse: true,
    // Reverse mode reuses the same kanji-file data as kanji mode, so the
    // same example words are available and reinforce the same kanji -> word
    // association, now shown after the correct kanji has been revealed —
    // limited to words using the reading that was prompted.
    examples: quizExamples(target, primaryReading(target)),
  };
}

// Learn mode's counterpart to buildQuestion/buildReverseQuestion: same card
// shape minus `options` — a flashcard has nothing to distract, so there's no
// need to pay DistractorGenerator's cost building a set that's never shown.
function buildCard(target, mode) {
  const correctReading = mode === 'kanji' ? gradeScript(target, primaryReading(target)) : shuffle(target.readings)[0];
  // Learn mode is a study view, not a quiz reveal — it shows every reading a
  // kanji/word carries (kept in the data's own order, e.g. 分's kun'yomi
  // before its on'yomi), not just the one randomly picked for TTS/summary.
  const allReadings = mode === 'kanji' ? target.readings.map((r) => gradeScript(target, r)) : target.readings;
  if (mode === 'kanji') {
    // The book's reading leads (木 き before もく), matching what Learn speaks.
    const ordered = [correctReading, ...allReadings.filter((r) => r !== correctReading)];
    return {
      text: itemText(target),
      sourceGrade: target.sourceGrade,
      meaning: target.meaning,
      correctReading,
      allReadings: ordered,
      examples: Array.isArray(target.examples) ? target.examples : [],
    };
  }
  return {
    text: itemText(target),
    sourceGrade: target.sourceGrade,
    sentence: target.sentence,
    target: target.target,
    meaning: mode === 'sentence' ? (target.translation || target.meaning) : target.meaning,
    correctReading,
    allReadings,
    examples: mode === 'word' && Array.isArray(target.examples) ? target.examples : [],
  };
}

// A recall card is the Learn card of its base mode, plus what a prompt that
// hides the answer needs: for a kanji to be remembered, a word that
// tells it apart from others with its reading, and the kanji that fit anyway.
function buildRecallCard(target, mode) {
  const base = baseMode(mode);
  if (base !== 'reverse') return { ...buildCard(target, base), glosses: RecallPrompt.glosses(target.meaning) };
  const card = buildReverseCard(target);
  const examples = [...quizExamples(target, primaryReading(target)), ...(target.examples || [])];
  return {
    ...card,
    // Some meanings name the kanji itself: "insect (as in 昆虫)".
    meaning: RecallPrompt.mask(card.meaning, card.text),
    contexts: RecallPrompt.contexts(card.text, examples),
    alternatives: RecallPrompt.alternatives(
      { kanji: card.text, reading: toHiragana(primaryReading(target)), meaning: target.meaning },
      state.kanjiPrompts,
    ),
  };
}

function buildReverseCard(target) {
  const kanji = itemText(target);
  const reading = gradeScript(target, primaryReading(target));
  return {
    text: kanji,
    sourceGrade: target.sourceGrade,
    reading,
    meaning: target.meaning,
    correctReading: kanji,
    allReadings: target.readings.map((r) => gradeScript(target, r)),
    isReverse: true,
    examples: Array.isArray(target.examples) ? target.examples : [],
  };
}

// kanji-data organizes by data domain, not by app — grade/words/sentences
// files each live under a different top-level directory there (kanji/,
// words/, sentences/) with a kyoiku- prefix.
const MODE_FILE = {
  kanji: { dir: 'kanji', prefix: 'kyoiku-grade' },
  reverse: { dir: 'kanji', prefix: 'kyoiku-grade' },
  word: { dir: 'words', prefix: 'kyoiku-words' },
  meaning: { dir: 'kanji', prefix: 'kyoiku-grade' },
  wordMeaning: { dir: 'words', prefix: 'kyoiku-words' },
  sentence: { dir: 'sentences', prefix: 'kyoiku-sentences' },
};

// Every entry is tagged with the grade whose file it came from, in both
// single-grade and review rounds, so nothing downstream needs to branch on
// which kind of round it is — see pickQuestions().
const rawDataCache = new Map();
function fetchGradeFile(mode, grade) {
  const { dir, prefix } = MODE_FILE[mode];
  const file = `${prefix}${grade}`;
  const key = `${dir}/${file}`;
  if (!rawDataCache.has(key)) {
    rawDataCache.set(key, fetch(`vendor/kanji-data/${key}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load ${file} data (HTTP ${res.status})`);
        return res.json();
      })
      .catch((err) => { rawDataCache.delete(key); throw err; }));
  }
  return rawDataCache.get(key);
}

// Generated data that kanji/reverse mode can do without. Resolves to {} on any
// failure (HTTP error, bad JSON, JSON null, timeout). Not cached on failure, so
// the next loadData() retries. Bounded by a timeout so a stalled request can't
// hold up starting a round.
const optionalDataCache = new Map();
function loadOptionalData(url) {
  if (!optionalDataCache.has(url)) {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000));
    optionalDataCache.set(url, Promise.race([
      fetch(url).then((res) => { if (!res.ok) throw new Error(url); return res.json(); }),
      timeout,
    ])
      .then((data) => { if (!data || typeof data !== 'object') throw new Error(url); return data; })
      .catch(() => { optionalDataCache.delete(url); return {}; }));
  }
  return optionalDataCache.get(url);
}

// 音/訓 tag per reading (built by scripts/build-reading-types.py). Without it,
// kanji mode falls back to untyped single-reading questions.
const loadReadingTypes = () => loadOptionalData('data/reading-types.json');

// { kanji: [reading, ...] }: right readings the grade file doesn't list (変
// かえる), so they aren't offered as wrong ones (built by
// scripts/build-other-readings.py).
const loadOtherReadings = () => loadOptionalData('data/other-readings.json');

// { kanji: { reading: [{ word, reading, gloss }, ...] } }, at most two words per
// reading (built by scripts/build-reading-examples.py). See quizExamples().
const loadReadingExamples = () => loadOptionalData('data/reading-examples.json');

// Labels for a kanji's parts (built by scripts/build-kanji-parts.py):
// { labels: {part: meaning}, exceptions: {kanji: {part: meaning}},
//   sounds: {kanji: {part: [readings shared with the kanji]}},
//   parts: {kanji: [[part, [stroke numbers]], ...]} where KanjiVG's own top
//   level is no use; see kanjiComponentParts() }.
const loadKanjiParts = () => loadOptionalData('data/kanji-parts.json');

// Look-alike kanji (data/similar-kanji.json, built by scripts/build-similar-kanji.py):
// { kanji: [[neighbour, grade, shownReading, gloss, [readingCores]], ...] }.
// Used on the bare-question reveal and to keep new look-alikes apart. Optional:
// loading gives up waiting after 3 seconds, and a failure just means neither.
let similarKanji = {};
let similarKanjiPromise = null;
function loadSimilarKanji() {
  if (!similarKanjiPromise) {
    similarKanjiPromise = fetch('data/similar-kanji.json')
      .then((res) => { if (!res.ok) throw new Error('similar-kanji'); return res.json(); })
      .then((data) => { if (data && typeof data === 'object') similarKanji = data; })
      .catch(() => { similarKanjiPromise = null; });
  }
  return Promise.race([similarKanjiPromise, new Promise((resolve) => setTimeout(resolve, 3000))]);
}

async function loadData(mode, grade) {
  let entries = await fetchGradeFile(mode, grade);
  // Nothing to recall without a meaning, so such an entry is never asked.
  if (asksMeaning(mode)) {
    entries = entries.filter((entry) => RecallPrompt.glosses(entry.meaning).length > 0);
  }
  ProgressManager.markRemoved(mode, grade, entries.map(itemText));
  const usesKanjiFile = ['kanji', 'reverse'].includes(baseMode(mode));
  if (usesKanjiFile) loadKanjiParts(); // preload only: a round can start without it
  const [types, otherReadings, readingExamples] = await Promise.all([
    mode === 'kanji' ? loadReadingTypes() : {},
    mode === 'kanji' ? loadOtherReadings() : {},
    usesKanjiFile ? loadReadingExamples() : {},
    usesKanjiFile ? loadSimilarKanji() : null,
  ]);
  return entries.map((entry) => ({
    ...entry,
    sourceGrade: grade,
    readingTypes: mode === 'kanji' ? types[entry.kanji] : undefined,
    otherReadings: otherReadings[entry.kanji],
    readingExamples: readingExamples[entry.kanji],
    // Sentence and word answers only quiz the kanji's own reading — the
    // okurigana is already written out on screen (in the sentence, or in
    // the word's own text), so options drop it. See coreReading()/
    // wordCoreReading() for why each mode needs its own stripping logic.
    readings: mode === 'sentence' ? entry.readings.map(coreReading)
      : baseMode(mode) === 'word' ? entry.readings.map((r) => wordCoreReading(entry.word, r))
      : entry.readings,
  }));
}

// Grades that both have data for this mode and have actually been drilled.
// This is what makes review *cumulative* rather than a firehose: it pools
// only what you've already started, so it never introduces new material —
// it just stops earlier grades from decaying while you work on a later one.
function studiedGrades(mode) {
  return [...el.gradeButtons]
    .map((btn) => Number(btn.dataset.grade))
    .filter((grade) => isGradeAvailable(grade, mode) && ProgressManager.getGradeStats(mode, grade).practised > 0);
}

function isGradeAvailable(grade, mode) {
  const counts = document.querySelector(`.grade-btn[data-grade="${grade}"] .grade-count`);
  return mode !== 'sentence' || parseInt(counts.dataset.sentenceCount, 10) > 0;
}

// Enables/labels the single cumulative-review button for the currently
// selected mode/studyMode — its label and click behavior (see the listener
// above) both follow the studyMode setting, so this stays one button instead
// of a separate one per session type. Called on mode switch and after every
// round, since finishing a grade for the first time is exactly what makes
// review become available.
//
// While reviews are due today the button counts them; otherwise it lists the
// grades it covers.
//
// `leechCount`: optional — renderDashboard() already has this mode's count
// (shared with renderRecommendation) and passes it through; the studyMode
// toggle handler calls this alone, with no count to share, so it's computed
// here in that case instead.
function renderReviewButton(leechCount) {
  const mode = getSelectedMode();
  const grades = studiedGrades(mode);
  const dueCount = ProgressManager.getDueCount(mode);
  const label = grades.length === 0 ? '学年を1つ終えると使えます'
    : dueCount > 0 ? `きょう ${dueCount}問`
    : grades.map(gradeDisplayName).join('・');
  el.btnReview.disabled = grades.length === 0;
  el.reviewCount.textContent = label;
  // No English gloss here (unlike にがて below) — with the two buttons sitting
  // side by side, "Quiz" next to にがて's own gloss reads as clutter, and
  // クイズ needs no translation the way the less obvious にがて does.
  el.reviewBtnLabel.textContent = { learn: 'まなぶ', recall: '思い出す' }[studyModeFor(mode)] || 'クイズ';
  renderReviewWeakButton(mode, leechCount ?? ProgressManager.getLeechCount(mode));
}

// にがて (weak-spot-only) counterpart to renderReviewButton — gated on
// ProgressManager.getLeechCount() rather than studiedGrades(), since a grade
// can be "studied" with zero leeches yet (nothing missed enough times to
// qualify — see isLeech's seen>=3/accuracy<50% bar).
function renderReviewWeakButton(mode, leechCount) {
  el.btnReviewWeak.disabled = leechCount === 0;
  el.reviewWeakCount.textContent = leechCount === 0
    ? 'にがてはまだありません'
    : `${leechCount}問`;
  el.reviewWeakBtnLabel.innerHTML = {
    learn: 'まなぶ<span>Learn weak spots</span>',
    recall: '思い出す<span>Recall weak spots</span>',
  }[studyModeFor(mode)] || 'にがて<span>Weak spot</span>';
}

// One grade's session. `studyMode` is what the grade button starts (see
// studyModeFor()): the quiz, or cards over the same *entire* pool, available
// whether or not that grade has ever been quizzed. Learn is deliberately not
// gated on studiedGrades() the way startCumulative() below is — its whole
// point is to let a learner preview a fresh grade before ever taking its quiz,
// which a studied-only gate would make impossible (see the isLearn design
// discussion: flashcards that only ever cover material you've already quizzed
// are just a second quiz UI, not a pre-study step).
async function startGrade(mode, grade, studyMode) {
  await startSession(mode, { grade, studyMode, load: () => loadData(mode, grade) });
}

// Shared loader for every cumulative-review variant (quiz/learn, all/にがて
// only): pools every grade already studied in this mode — see studiedGrades'
// doc comment for why the pool stays cumulative rather than a firehose.
function cumulativeLoader(mode, grades) {
  return async () => (await Promise.all(grades.map((g) => loadData(mode, g)))).flat();
}

// Restricts startRound()'s pickQuestions() pool to this learner's leeches
// (にがて) while leaving state.itemList — and so buildQuestion()'s distractor
// candidates — at the full cumulative set. A leech-only itemList would
// otherwise starve DistractorGenerator of unique wrong-reading candidates,
// the mirror image of the maxCandidates warning in CLAUDE.md.
function leechPickPool(mode) {
  return (itemList) => itemList.filter((entry) => ProgressManager.isLeech(
    ProgressManager.getQuestionId(mode, entry.sourceGrade, itemText(entry)),
  ));
}

// The same for a normal ふくしゅう round: only questions answered before, because
// a started grade still has plenty that were never seen. With nothing seen
// there is nothing to narrow down to, so the whole pool stays.
function seenPickPool(mode) {
  return (itemList) => {
    const seen = itemList.filter((entry) => ProgressManager.isSeen(
      ProgressManager.getQuestionId(mode, entry.sourceGrade, itemText(entry)),
    ));
    return seen.length > 0 ? seen : itemList;
  };
}

// Every cumulative-review variant funnels through here — quiz, Learn or
// recall, over everything studied so far (`weak: false`, seenPickPool:
// spaced-repetition upkeep of material already introduced, as opposed to a
// grade button's job of introducing a single fresh grade before its first quiz)
// or narrowed to just this learner's stubborn kanji (`weak: true`,
// leechPickPool), mirroring a teacher spending review time on a learner's weak
// spots instead of re-drilling everything.
async function startCumulative(mode, { weak = false } = {}) {
  const grades = studiedGrades(mode);
  if (grades.length === 0) return;
  await startSession(mode, {
    grade: null,
    isReview: true,
    studyMode: studyModeFor(mode),
    load: cumulativeLoader(mode, grades),
    pickPool: weak ? leechPickPool(mode) : seenPickPool(mode),
  });
}

async function startSession(mode, { grade, isReview = false, studyMode, load, pickPool = null, planStep = null, roundLimit = null }) {
  el.loadError.classList.add('hidden');
  const myLookupGen = ++lookupGen; // cancels a still-loading lookup or round
  try {
    const itemList = await load();
    // A reading and meaning can fit a kanji from any grade. Without the full
    // index, only this round's own grades are checked.
    const index = studyMode === 'recall' && baseMode(mode) === 'reverse'
      ? await loadKanjiIndex().catch(() => itemList) : [];
    // A lookup or another round opened while this one was still loading wins
    // (it's the later, deliberate action). Nothing above touches `state`, so
    // the running round keeps its own data.
    if (lookupGen !== myLookupGen) return;
    state.mode = mode;
    state.grade = grade;
    state.isReview = isReview;
    state.isLearn = studyMode === 'learn';
    state.isRecall = studyMode === 'recall';
    state.card = null;
    state.isLookup = false;
    state.itemList = itemList;
    state.kanjiPrompts = index.map((entry) => ({
      kanji: entry.kanji, reading: toHiragana(primaryReading(entry)), meaning: entry.meaning,
    }));
    // Stored as the filter function itself (not its result) — see the
    // doc comment on state.pickPool for why startRound() re-applies it fresh
    // on every round rather than freezing the leech set here.
    state.pickPool = pickPool;
    state.planStep = planStep;
    state.roundLimit = roundLimit;
    renderDashboard();
    startRound();
  } catch (err) {
    if (lookupGen !== myLookupGen) return;
    console.error(err);
    el.loadError.textContent = location.protocol === 'file:'
      ? '読み込みに失敗しました。サーバー経由で開いてください（上の注意を参照）。'
      : '読み込みに失敗しました。ページを再読み込みしてください。';
    el.loadError.classList.remove('hidden');
  }
}

// Questions per round, from Settings.
function roundSizeFor(pool) {
  const configuredSize = SettingsManager.get('roundSize');
  return configuredSize === 'all' ? pool.length : configuredSize;
}

function startRound() {
  // pickPool (set only for a review round — see seenPickPool and leechPickPool)
  // narrows which questions get selected; buildQuestion always gets the full
  // state.itemList regardless, so distractor generation keeps its normal
  // candidate pool even when only a handful of leeches are being drilled.
  // Re-applied here (rather than once in startSession) so つづける — which
  // calls startRound() directly — picks up any leech cleared or newly
  // created by the round just played, instead of reusing a stale snapshot.
  const pool = state.pickPool ? state.pickPool(state.itemList) : state.itemList;
  // No weak spot left: the round just played cleared the last one, or the only
  // one is a word that the data no longer has.
  if (pool.length === 0) {
    renderDashboard();
    showScreen('home');
    return;
  }
  const count = Math.min(state.roundLimit ? state.roundLimit() : roundSizeFor(pool), pool.length);
  beginRound(pickQuestions(pool, state.mode, count).map((entry) => ({ entry })));
}

// もう一回: the same questions (same readings and choices) in a new order. Practice
// only: a right answer minutes after seeing it says little, so it must not clear
// a lapse or move a review.
function replayRound() {
  const questions = state.questions.filter((q) => !q.isRetry)
    .map((q) => (q.options ? { ...q, options: shuffle(q.options) } : q));
  beginRound(shuffle(questions), true);
}

function beginRound(questions, isReplay = false) {
  state.questions = questions;
  state.isReplay = isReplay;
  state.index = 0;
  state.score = 0;
  state.missed = [];
  state.correctItems = [];
  state.learnCounts = { again: 0, hard: 0, good: 0, easy: 0 };
  state.learnAgainItems = [];
  state.hintedItems = [];
  state.offerDue = isBeforeGoal();
  state.offerShown = false;
  showScreen('quiz');
  renderQuestion();
}

// Finding wrong choices compares the item with the whole pool, so a question is
// only built when it is shown: a 全部 round at once would freeze the page.
function buildRoundQuestion(entry) {
  if (state.isRecall) return buildRecallCard(entry, state.mode);
  if (state.isLearn) {
    return state.mode === 'reverse' ? buildReverseCard(entry) : buildCard(entry, state.mode);
  }
  return state.mode === 'reverse'
    ? buildReverseQuestion(entry, state.itemList)
    : buildQuestion(entry, state.itemList, state.mode);
}

const INSTRUCTION_TEXT = {
  sentence: ['赤字の読み方は？', 'Choose the reading for the bold red part'],
  reverse: ['この読み方の漢字は？', 'Choose the kanji for this reading'],
};
const DEFAULT_INSTRUCTION = ['正しい読み方は？', 'Choose the correct reading'];

// The answer is shown immediately in Learn mode (no flip step — see
// renderQuestion), so this reads as a statement of what's on screen rather
// than an instruction to recall something hidden.
const LEARN_INSTRUCTION_TEXT = {
  sentence: ['赤字の読み方', 'Reading for the bold red part'],
  reverse: ['この読み方の漢字', 'Kanji for this reading'],
};
const LEARN_DEFAULT_INSTRUCTION = ['読み方', 'Reading — grade yourself below'];

// Before the reveal: what to recall. Any listed answer counts, so a card with
// several right answers (虫 むし / チュウ) is still fair to grade.
const RECALL_INSTRUCTION_TEXT = {
  kanji: ['読み方を思い出そう', 'Recall a reading — any one of them counts'],
  word: ['読み方を思い出そう', 'Recall how the word is read'],
  sentence: ['赤字の読み方を思い出そう', 'Recall the reading of the bold red part'],
  reverse: ['この読み方の漢字を思い出そう', 'Recall the kanji for this reading'],
  meaning: ['意味を思い出そう', 'Recall the meaning — any one of them counts'],
  wordMeaning: ['意味を思い出そう', 'Recall the meaning — any one of them counts'],
};
const RECALL_GRADE_TEXT = ['答えを見る前に思い出せた？', 'Did you recall it before the answer? If not, choose Again'];

// Bumped every time a question renders. An audio-gated auto-advance captures
// this at answer time and only fires if it still matches — so a spoken reading
// that finishes (or is cancelled) after the learner has moved on, quit, or
// started a new round can't trigger a stray skip.
let renderGen = 0;

// --- Stroke-order animation (kanji mode only) ---------------------------
// KanjiVG data (jōyō kanji only, ~2,136 characters) mirrored into the
// kanji-data submodule specifically for this — see stroke-order/kanjivg/
// there. Not every kanji in this app's grade lists is jōyō, so a fetch miss
// falls back to the plain character (set by renderKanjiStrokeOrder itself,
// not shown first and then replaced — see the "no flash" note there) rather
// than showing an error; this is a quiz prompt, not a dictionary lookup.
const strokeOrderCache = new Map();

function kanjivgFilename(char) {
  return char.codePointAt(0).toString(16).padStart(5, '0') + '.svg';
}

function fetchKanjivgSvg(char) {
  const path = `vendor/kanji-data/stroke-order/kanjivg/${kanjivgFilename(char)}`;
  if (!strokeOrderCache.has(path)) {
    const p = fetch(path).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    strokeOrderCache.set(path, p);
  }
  return strokeOrderCache.get(path);
}

// Adapted from jed's js/app.js: sets each stroke's stroke-dasharray/
// stroke-dashoffset to its own length and transitions the offset to 0 with a
// per-stroke delay, giving a draw-in-order effect with no animation library.
// kvg: paths are always in stroke order regardless of nesting depth, so a
// plain query in document order is correct. Twice jed's pace (0.3s/0.35s vs
// 0.6s/0.7s) — a quiz prompt should read fast, unlike a lookup-view diagram.
const STROKE_DELAY_S = 0.3;
const STROKE_DURATION_S = 0.35;

// Also (re)starts each stroke's trace-dot (svg.kvgStrokeDots, set by
// renderKanjiStrokeOrder via addStrokeTraceDots) on the kvg-stroke-trace
// CSS animation (style.css) — one continuous, purely CSS-driven appear/
// move/fade-out per dot, with the same per-stroke delay as its path, rather
// than the path's own transition-based approach. A first version drove the
// dot with transitions instead (matching the path's own mechanism) and
// scheduled its fade-out via a second, later setTimeout; that measurably
// failed under headless-Chrome testing — the JS-side value updated
// correctly but the composited result didn't — and rather than trust that
// as a headless-only artifact, a single keyframe animation sidesteps the
// whole class of bug: there's no second JS-triggered mutation to
// (potentially) not composite, so nothing to guard against staleness on
// replay either. `animation: none` + a forced reflow restarts it cleanly,
// the same reflow trick the path's stroke-dashoffset transition already
// relies on (and one that DOES reflow both, since reflow is document-wide).
function animateStrokeOrder(svg) {
  const paths = svg.querySelectorAll('[id^="kvg:StrokePaths"] path');
  const dots = svg.kvgStrokeDots || [];
  paths.forEach((path, i) => {
    const len = path.getTotalLength();
    const delay = i * STROKE_DELAY_S;
    path.style.transition = 'none';
    path.style.strokeDasharray = String(len);
    path.style.strokeDashoffset = String(len);
    const dot = dots[i];
    if (dot) dot.style.animation = 'none';
    // force reflow so the path transition and the dot animation below both
    // restart from this state rather than skipping straight to their target
    void path.getBoundingClientRect();
    path.style.transition = `stroke-dashoffset ${STROKE_DURATION_S}s ease-in-out`;
    path.style.transitionDelay = `${delay}s`;
    if (dot) dot.style.animation = `kvg-stroke-trace ${STROKE_DURATION_S}s linear ${delay}s both`;
    requestAnimationFrame(() => { path.style.strokeDashoffset = '0'; });
  });
}

// Fills `target` with an animated stroke-order SVG once fetched, or the
// plain character if this kanji has no stroke data. myGen guards against a
// slow fetch resolving after the learner has already advanced to (or the
// round has rendered) a different question. Called only when the
// strokeAnimation setting is on (see renderKanjiPrompt) — the caller leaves
// #quiz-kanji empty in that case, and deliberately does NOT set the plain
// character first: this function is the only thing that ever writes to it,
// so there's no flash of the plain character before the animation appears,
// only a (typically sub-frame, same-origin-cached) blank gap while it loads.
async function renderKanjiStrokeOrder(char, myGen) {
  const svgText = await fetchKanjivgSvg(char);
  if (renderGen !== myGen) return;
  // The fetched file is a full XML document (declaration, licence comment,
  // internal DOCTYPE subset) ahead of the <svg> element — innerHTML only
  // understands HTML syntax, so keep just the <svg>...</svg> element.
  const svgMatch = svgText && svgText.match(/<svg[\s\S]*<\/svg>/);
  if (!svgMatch) { el.quizKanji.textContent = char; return; }
  // KanjiVG ships stroke:#000000;stroke-width:3 on the outer <g> — swap in
  // the app's accent red and a heavier weight so the animated glyph matches
  // the bold-red styling .quiz-kanji already applies to the plain-character
  // fallback (see style.css), instead of a thin black default.
  const svgHTML = svgMatch[0]
    .replace(/stroke:#000000/g, 'stroke:var(--accent-ink)')
    .replace(/stroke-width:3/g, 'stroke-width:4.5');
  el.quizKanji.innerHTML = svgHTML;
  const svg = el.quizKanji.querySelector('svg');
  // Component color, then trace dots (which read each path's color), then
  // the draw-in animation — see the design note above colorizeKanjiComponents
  // for why these three layer rather than compete.
  colorizeKanjiComponents(svg);
  svg.kvgStrokeDots = addStrokeTraceDots(svg, svg.querySelectorAll('[id^="kvg:StrokePaths"] path'));
  animateStrokeOrder(svg);
  // Normally already loaded, so this lands before the first paint.
  loadKanjiParts().then((partData) => {
    if (partData.parts?.[char]) colorizeKanjiComponents(svg, partData.parts[char]);
  });
  // Click-to-replay — it remains independent from the explicit Continue
  // button, so restudying stroke order never skips the revealed answer.
  svg.addEventListener('click', () => animateStrokeOrder(svg));
}

// Kanji mode's prompt: an animated stroke-order SVG when the setting is on
// (falling back to the plain character if this kanji has no stroke data —
// see renderKanjiStrokeOrder), otherwise the plain character outright with
// no fetch at all. Shared by renderQuestion and the Settings toggle, so
// flipping the setting mid-question redraws the kanji already on screen —
// safe to do even before answering, since neither state gives away the
// reading being quizzed.
function renderKanjiPrompt(char, myGen) {
  if (!SettingsManager.get('strokeAnimation')) {
    el.quizKanji.textContent = char;
    return;
  }
  el.quizKanji.textContent = '';
  renderKanjiStrokeOrder(char, myGen);
}

// --- Kanji composition hint (なりたち) -----------------------------------
// The same KanjiVG file fetched above for stroke order also carries a
// decomposition tree (kvg:element on nested <g> groups) that this app never
// otherwise reads — e.g. 林 is <g element="林"><g element="木"/><g
// element="木"/></g>, 明 is 日+月. That's the actual "what a kanji is built
// from" a Japanese kanji dictionary or textbook shows, not just a
// stroke-order demo, and it's already on disk for every kanji this app uses
// stroke order for (verified: 2,136/2,136 grade 1-9 kanji have an SVG).
//
// Depth is what makes this useful rather than noise: KanjiVG's tree recurses
// all the way to primitive strokes, so only the *direct* children of the
// whole-character root group are the textbook-level components — 諮's root
// has exactly two (言, 咨), not the four leaf elements nested further inside
// 咨. Atomic kanji (木) have zero such children, and a handful of entries
// have exactly one (a historical/variant-form cross-reference, not a
// composition) — both are treated as "nothing useful to show" rather than
// rendering a single, uninformative "part".
// Shared by parseKanjiComposition (a detached DOMParser doc, for the text
// hint) and colorizeKanjiComponents (the live SVG already injected into
// #quiz-kanji, for the glyph) — both a Document and an Element support the
// same querySelector, so one pair of helpers walks the tree for either.
// KanjiVG's whole-character group is always the sole child of the
// [id^="kvg:StrokePaths"] wrapper.
function kanjiCompositionRoot(container) {
  const strokePaths = container.querySelector('[id^="kvg:StrokePaths"]');
  return strokePaths && strokePaths.firstElementChild;
}

// Direct children only — see parseKanjiComposition's doc comment on why
// depth matters (KanjiVG recurses to primitive strokes; only depth-1 groups
// are textbook-level components). Returns [{label, nodes}]: one entry per
// distinct component. KanjiVG names a few components with a "CDP-XXXX" id
// (glyphs with no Unicode character, e.g. the 白+小 block inside 原) — those
// are unprintable, so they are replaced by their own child components. A
// component split in two (kvg:part="1"/"2", as in 武's 弋) is one entry whose
// nodes share a color.
//
// Many KanjiVG files leave top-level groups unnamed (営 is an unnamed ⺍+冖
// group plus 呂) or strokes loose (右). For those, `split` is the kanji's entry
// in kanji-parts.json's `parts`: [[label, [stroke numbers]], ...], and [] means
// the kanji is shown whole.
function kanjiComponentParts(root, split) {
  if (!root) return [];
  if (split) {
    const paths = root.querySelectorAll('path');
    return split.map(([label, strokes]) => ({ label, nodes: strokes.map((n) => paths[n - 1]).filter(Boolean) }));
  }
  const parts = [];
  let unusable = false;
  const add = (node) => {
    const label = node.getAttribute('kvg:element');
    if (!label) return;
    if (/^CDP-/i.test(label)) {
      const kids = [...node.children].filter((c) => c.tagName === 'g' && c.getAttribute('kvg:element'));
      // Nothing printable inside: showing the raw ID would be the bug, and
      // dropping the group would leave its strokes uncolored and unlabeled,
      // so show no composition for this kanji at all.
      if (kids.length === 0) { unusable = true; return; }
      kids.forEach(add);
      return;
    }
    // Only merge the next half of a split component: its kvg:part number must
    // exceed every part already collected (halves run 1, 2, ...). A same-label
    // node that restarts at 1 is a distinct component, and a whole component
    // is never folded into a split one.
    const partNo = parseInt(node.getAttribute('kvg:part'), 10);
    const existing = partNo
      && parts.find((p) => p.label === label
        && p.nodes.every((n) => parseInt(n.getAttribute('kvg:part'), 10) < partNo));
    if (existing) existing.nodes.push(node);
    else parts.push({ label, nodes: [node] });
  };
  [...root.children].filter((node) => node.tagName === 'g').forEach(add);
  return unusable ? [] : parts;
}

function parseKanjiComposition(svgText, split) {
  if (!svgText) return [];
  let doc;
  try {
    doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  } catch {
    return [];
  }
  const parts = kanjiComponentParts(kanjiCompositionRoot(doc), split).map((p) => p.label);
  return parts.length >= 2 ? parts : [];
}

// Categorical palette for tinting each top-level component's strokes (see
// colorizeKanjiComponents) — index-matched to parseKanjiComposition's part
// order, so the glyph and the なりたち text hint below always agree on which
// color means which component. Deliberately away from --correct/--incorrect
// (red/green — a component isn't right or wrong) and --accent-ink (reserved
// for "nothing to decompose" kanji, which keep the plain single-color
// glyph). 6 colors, because no grade 1-9 kanji has more parts than that (鬱),
// so two parts never share a color.
const KANJI_PART_COLORS = ['var(--kanji-part-1)', 'var(--kanji-part-2)', 'var(--kanji-part-3)', 'var(--kanji-part-4)', 'var(--kanji-part-5)', 'var(--kanji-part-6)'];

// Tints each top-level component's strokes a distinct color, layered on top
// of animateStrokeOrder's existing draw-in timing rather than replacing it —
// color carries "which component", the animation's timing carries "which
// order" (see the design note above renderKanjiStrokeOrder). Atomic/1-part
// kanji are left with the single accent-ink color already set by the
// text-replace in renderKanjiStrokeOrder. Must run before addStrokeTraceDots
// (below), which reads each path's resulting stroke color for its own dot.
// Called again with `split` once kanji-parts.json is in, which recolors the
// strokes and any dots from scratch.
function colorizeKanjiComponents(svg, split) {
  const root = kanjiCompositionRoot(svg);
  const parts = kanjiComponentParts(root, split);
  const colors = new Map();
  if (parts.length >= 2) {
    parts.forEach((part, i) => part.nodes.forEach((node) => {
      const paths = node.tagName === 'path' ? [node] : node.querySelectorAll('path');
      paths.forEach((path) => colors.set(path, KANJI_PART_COLORS[i % KANJI_PART_COLORS.length]));
    }));
  }
  svg.querySelectorAll('[id^="kvg:StrokePaths"] path').forEach((path, i) => {
    path.style.stroke = colors.get(path) || '';
    const dot = svg.kvgStrokeDots?.[i];
    if (dot) dot.style.fill = path.style.stroke || 'var(--accent-ink)';
  });
}

// A dot that travels along each stroke's own path as it draws, then
// disappears (see animateStrokeOrder) — a traveling pen-tip showing where
// the stroke is being drawn *right now*, not a persistent marker. An earlier
// version left a static dot at each stroke's start point and kept it on
// screen permanently, meant to keep order legible after the animation
// finished; that fought the actual ask (a moving dot that disappears, the
// convention seen in other stroke-order tools) and, on reflection, was
// solving a problem this app already has a cheap answer to — the glyph is
// click-to-replay, so "what was the order again" is one click away, not
// something that needs a permanent on-screen trace.
//
// Positioned with CSS offset-path (an SVG <path>'s `d` string is also valid
// CSS `path()` syntax) rather than manually sampling getPointAtLength()
// every frame — the kvg-stroke-trace keyframe animation (style.css) drives
// offset-distance from 0% to 100% itself; this only sets up the path to
// travel along and its color. Resting state (invisible, at the path's start)
// comes from the animation's own 0% keyframe plus animation-fill-mode: both
// in animateStrokeOrder, not from inline styles here.
//
// Colored to match whatever colorizeKanjiComponents set on that path (or the
// plain accent-ink default), read off the path rather than recomputed, so
// dot and stroke color can never disagree. `paths` is passed in (not
// re-queried) so the returned array is guaranteed index-aligned with it —
// animateStrokeOrder relies on that alignment on every replay.
function addStrokeTraceDots(svg, paths) {
  // Without offset-path support every dot would sit at the glyph origin and
  // just flash there, so skip them (the strokes still animate). Any dots from
  // an earlier call are removed first so a repeat call can't stack them.
  svg.querySelectorAll('.kvg-stroke-dot').forEach((d) => d.remove());
  if (!(window.CSS && CSS.supports('offset-path', 'path("M0 0")'))) return [];
  const svgNS = 'http://www.w3.org/2000/svg';
  return [...paths].map((path) => {
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('class', 'kvg-stroke-dot');
    // Larger than half the 4.5-wide stroke it travels along, with a
    // --card-bg ring around it: without both, the dot is indistinguishable
    // from the stroke itself, which is the same color and comparable width
    // (verified by screenshot — a same-size, same-color dot was invisible).
    dot.setAttribute('r', '3.5');
    dot.style.fill = path.style.stroke || 'var(--accent-ink)';
    dot.style.stroke = 'var(--card-bg)';
    dot.style.strokeWidth = '1.3';
    dot.style.offsetPath = `path("${path.getAttribute('d')}")`;
    // Appended as a sibling of its own path (not svg.appendChild) so it
    // shares that path's exact transform context — several KanjiVG groups
    // carry their own transform="...", and both getAttribute('d') and
    // offset-path are interpreted in that same local coordinate system, not
    // the outer <svg>'s.
    path.parentNode.appendChild(dot);
    return dot;
  });
}

// Kanji-mode-only, and shown up front rather than gated on answering: unlike
// reverse mode (where the kanji itself is the hidden answer), kanji mode's
// prompt already IS the kanji glyph, so a components hint here reveals
// nothing about the reading being quizzed — same reasoning that already lets
// applyMeaningVisibility() show the meaning during the question. Shares
// fetchKanjivgSvg's cache with renderKanjiStrokeOrder, so this never issues
// a second network request for the same file; myGen guards the same stale-
// response race renderKanjiStrokeOrder guards against. The setting is
// re-checked after the await too, not just before: an in-flight call started
// while it was on must not repopulate/reveal #quiz-composition if the
// learner switches it off before the fetch resolves (the toggle handler
// clears the element synchronously but doesn't bump renderGen, so myGen
// alone wouldn't catch this).
// `force` shows the parts after a miss even when the setting is off.
// Each part carries its meaning. Once the answer is out, a part that shares the
// reading just asked also shows it as a sound clue (青 セイ in 清) — never
// before, since it would give the answer away.
async function renderKanjiComposition(char, myGen, force = false) {
  const enabled = () => force || SettingsManager.get('showComposition');
  if (!enabled()) return;
  const partDataPromise = loadKanjiParts();
  const svgText = await fetchKanjivgSvg(char);
  if (renderGen !== myGen || !enabled()) return;
  // KanjiVG's own parts don't wait for the labels and splits, which are
  // optional and may be slow.
  drawKanjiComposition(char, parseKanjiComposition(svgText), {});
  const partData = await partDataPromise;
  if (renderGen !== myGen || !enabled()) return;
  const split = partData.parts?.[char];
  drawKanjiComposition(char, parseKanjiComposition(svgText, split), partData);
  // The glyph's own load may have failed where this one succeeded: keep its
  // colors in step with the line.
  const svg = el.quizKanji.querySelector('svg');
  if (svg && split) colorizeKanjiComponents(svg, split);
}

function drawKanjiComposition(char, parts, partData) {
  const q = state.questions[state.index];
  const answered = state.isLearn || state.lastAnswer !== null || (state.isRecall && RecallCard.isRevealed(state.card));
  const labelHTML = (part) => {
    const meaning = partData.exceptions?.[char]?.[part] ?? partData.labels?.[part];
    const sound = answered && partData.sounds?.[char]?.[part]?.some((r) => toHiragana(r) === toHiragana(q.correctReading));
    return (meaning ? `<span class="part-meaning">${escapeHtml(meaning)}</span>` : '')
      + (sound ? `<span class="part-sound">${escapeHtml(q.options ? displayReading(q, q.correctReading) : q.correctReading)}<span>おなじ音 Same sound</span></span>` : '');
  };
  // Same KANJI_PART_COLORS, same index — this line is the legend for the
  // colors colorizeKanjiComponents just applied to the glyph's own strokes.
  // The "+" separators are deliberately outside any colored span (plain
  // .quiz-composition color), mirroring how .reading-sep de-emphasizes a
  // separator against the content on either side of it.
  el.quizComposition.innerHTML = parts
    .map((part, i) => `<span class="composition-part" style="color:${KANJI_PART_COLORS[i % KANJI_PART_COLORS.length]}">${escapeHtml(part)}${labelHTML(part)}</span>`)
    .join('<span class="composition-sep">+</span>');
  el.quizComposition.classList.toggle('hidden', parts.length === 0);
}

// A weak spot gets a clue before answering: the learner's own memory hook, and
// one example that shows how the kanji or word is used, without its reading.
// Kana in a kanji-mode example is masked, because okurigana would pick out the
// right option. Reverse mode gets none (both would contain the answer) and
// sentence mode already has its sentence.
function renderClue(q, leech) {
  el.quizClue.innerHTML = '';
  el.quizClue.classList.add('hidden');
  if (!leech || state.isLearn || state.isRecall) return;
  if (state.mode !== 'kanji' && state.mode !== 'word') return;
  const rows = [];
  const hook = ProgressManager.getHook(q.text);
  if (hook) rows.push(`<span class="ex-hook">${escapeHtml(maskReading(hook, q))}</span>`);
  const example = SettingsManager.get('showExamples') ? q.examples?.[0] : null;
  if (example) {
    rows.push(state.mode === 'word'
      ? `<span class="ex-sentence-clue">${highlightTargetIn(example.sentence, q.text)}</span><span class="ex-gloss">${escapeHtml(example.translation || '')}</span>`
      : `<span class="ex-word">${highlightTargetIn(example.word.replace(/[ぁ-ゖァ-ヺー]+/g, '〜'), q.text)}</span><span class="ex-gloss">${escapeHtml(example.gloss || '')}</span>`);
  }
  if (rows.length === 0) return;
  el.quizClue.innerHTML = `<div class="quiz-examples-label">ヒント<span>Clue</span></div><ul>${rows.map((row) => `<li>${row}</li>`).join('')}</ul>`;
  el.quizClue.classList.remove('hidden');
}

// Blanks the answer's reading, in either kana script, out of a memory hook.
// `readings`: every reading that would be a right answer.
function maskReading(hook, q, readings = [q.correctReading]) {
  const fold = (text) => text.replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const parts = readings.flatMap((reading) => [reading.replace(/\./g, ''), reading.split('.')[0]])
    .sort((a, b) => b.length - a.length);
  let masked = hook;
  parts.filter(Boolean).forEach((part) => {
    const needle = fold(part);
    let at = fold(masked).indexOf(needle);
    while (at !== -1) {
      masked = masked.slice(0, at) + '〜' + masked.slice(at + needle.length);
      at = fold(masked).indexOf(needle);
    }
  });
  return masked;
}

// After a miss: the learner reads or writes a story for this kanji or word.
function renderHook(q) {
  if (baseMode(state.mode) === 'sentence') return;
  el.quizHookInput.value = ProgressManager.getHook(q.text);
  el.quizHook.classList.remove('hidden');
}

// A press meant to skip the last answer can land just after auto-advance has
// drawn this question; it must not uncover or answer it.
function isSettling() {
  return state.questionShownAt !== null && performance.now() - state.questionShownAt < RecallCard.SETTLE_MS;
}

function isRecalling() {
  return state.screen === 'quiz' && !el.quizRecall.classList.contains('hidden');
}

// Recall-first: the learner has tried, so show the choices. The answer time is
// taken here, since it measures recall rather than picking from a list.
function revealChoices() {
  if (!isRecalling() || isSettling()) return;
  const now = performance.now();
  state.recallMs = state.questionShownAt === null ? null : now - state.questionShownAt;
  state.revealedAt = now;
  el.quizRecall.classList.add('hidden');
  el.quizOptions.classList.remove('hidden');
}

// --- Recall cards ---------------------------------------------------------
// Prompt -> reveal -> one self-grade, with no choices at any point. RecallCard
// decides which presses count and RecallPrompt what may show before the
// reveal; the functions here only draw that.

function renderRecallCard(q) {
  state.card = RecallCard.create(performance.now());
  drawPrompt(q, false);
  const [main, sub] = RECALL_INSTRUCTION_TEXT[state.mode];
  el.quizInstruction.innerHTML = `${main}<span>${sub}</span>`;
  el.quizMeaning.textContent = q.meaning;
  applyMeaningVisibility();
  renderContext(q);
  el.recallActions.classList.remove('hidden');
  offerRecallHint(q, renderGen);
  if (RecallPrompt.shows(state.mode, 'readings', false)) speakReading(q.reading);
}

// Clears everything a recall card adds to the quiz screen. Runs for every
// question, so no other mode starts with a leftover.
function clearRecallCard() {
  state.card = null;
  el.recallActions.classList.add('hidden');
  el.btnRecallHint.classList.add('hidden');
  el.recallHintNote.classList.add('hidden');
  el.quizContext.classList.add('hidden');
  el.quizContext.innerHTML = '';
  el.quizGradeButtons.querySelectorAll('.quiz-grade-btn').forEach((btn) => { btn.disabled = false; });
}

// A word using the kanji, with the kanji blanked out.
function renderContext(q) {
  if (!q.contexts || q.contexts.length === 0) return;
  const rows = q.contexts.map((c) => `<li><span class="ex-word">${escapeHtml(c.word)}</span>`
    + `<span class="ex-reading">${escapeHtml(c.reading)}</span><span class="ex-gloss">${escapeHtml(c.gloss)}</span></li>`).join('');
  el.quizContext.innerHTML = `<div class="quiz-examples-label">〇に入る漢字<span>The kanji that fits 〇</span></div><ul>${rows}</ul>`;
  el.quizContext.classList.remove('hidden');
}

// The hint for a card, as text rows; [] when there is nothing useful to offer.
// It helps without giving the answer: whatever counts as right is blanked out.
async function recallHintRows(q) {
  const base = baseMode(state.mode);
  const rows = [];
  if (asksMeaning(state.mode)) {
    if (base === 'kanji') rows.push(await partsHint(q));
    else if (q.examples[0]) rows.push(escapeHtml(q.examples[0].sentence));
  } else if (base === 'reverse') {
    const strokes = countStrokes(await fetchKanjivgSvg(q.text));
    if (strokes) rows.push(`${strokes}画<span class="ex-gloss">${strokes} stroke${strokes === 1 ? '' : 's'}</span>`);
  } else {
    rows.push(`<span class="ex-gloss hint-gloss">${escapeHtml(q.meaning)}</span>`);
  }
  if (base !== 'sentence') {
    const hook = ProgressManager.getHook(q.text);
    const safe = asksMeaning(state.mode) ? RecallPrompt.mask(hook, q.glosses.map(RecallPrompt.normalizeGloss))
      : base === 'reverse' ? RecallPrompt.mask(hook, q.text)
      : maskReading(hook, q, q.allReadings);
    if (safe) rows.push(`<span class="ex-hook">${escapeHtml(safe)}</span>`);
  }
  return rows.filter(Boolean);
}

// "氵 water + 青 blue". A part whose label is the answer itself keeps no label.
async function partsHint(q) {
  const [svgText, partData] = await Promise.all([fetchKanjivgSvg(q.text), loadKanjiParts()]);
  const accepted = new Set(q.glosses.map(RecallPrompt.normalizeGloss));
  return parseKanjiComposition(svgText, partData.parts?.[q.text]).map((part) => {
    const label = partData.exceptions?.[q.text]?.[part] ?? partData.labels?.[part] ?? '';
    const shown = accepted.has(RecallPrompt.normalizeGloss(label)) ? '' : ` ${label}`;
    return escapeHtml(`${part}${shown}`);
  }).join(' + ');
}

function countStrokes(svgText) {
  return svgText ? (svgText.match(/<path\b/g) || []).length : 0;
}

// The button only appears once there is a hint to give.
async function offerRecallHint(q, myGen) {
  const rows = await recallHintRows(q);
  if (renderGen !== myGen || !state.card || state.card.phase !== 'prompt' || rows.length === 0) return;
  q.hintRows = rows;
  el.btnRecallHint.classList.remove('hidden');
}

function showRecallHint() {
  const q = state.questions[state.index];
  if (!state.card || state.card.phase !== 'prompt' || !q.hintRows) return;
  state.card = RecallCard.takeHint(state.card);
  el.btnRecallHint.classList.add('hidden');
  el.quizClue.innerHTML = `<div class="quiz-examples-label">ヒント<span>Hint</span></div><ul>${q.hintRows.map((row) => `<li>${row}</li>`).join('')}</ul>`;
  el.quizClue.classList.remove('hidden');
  el.recallHintNote.classList.remove('hidden');
}

function revealRecallCard() {
  if (!state.card) return;
  const card = RecallCard.reveal(state.card, performance.now());
  if (card === state.card) return;
  state.card = card;
  const q = state.questions[state.index];
  const base = baseMode(state.mode);

  el.recallActions.classList.add('hidden');
  if (base === 'sentence') drawPrompt(q, true);
  applyMeaningVisibility();
  renderRecallAnswer(q);
  if (base === 'kanji') renderKanjiComposition(q.text, renderGen);
  renderExamples(q);
  if (ProgressManager.getHook(q.text) || q.isRetry) renderHook(q);

  const [main, sub] = RECALL_GRADE_TEXT;
  el.quizInstruction.innerHTML = `${main}<span>${sub}</span>`;
  const allowed = RecallCard.allowedQualities(card);
  el.quizGradeButtons.querySelectorAll('.quiz-grade-btn').forEach((btn) => { btn.disabled = !allowed.includes(btn.dataset.quality); });
  el.quizGradeButtons.classList.remove('hidden');

  if (!RecallPrompt.shows(state.mode, 'readings', false)) {
    speakReading(base === 'sentence' ? q.sentence : base === 'word' ? wordFullReading(q) : q.correctReading);
  }
}

function renderRecallAnswer(q) {
  const base = baseMode(state.mode);
  const readings = `<div class="quiz-all-readings">${allReadingsHTML(q)}</div>`;
  const also = q.alternatives && q.alternatives.length > 0
    ? `<div class="quiz-also-correct">${escapeHtml(q.alternatives.join('・'))} も正解<span>Also correct</span></div>` : '';
  if (asksMeaning(state.mode)) {
    el.quizAnswerReveal.innerHTML = `${q.glosses.map(escapeHtml).join('<span class="reading-sep">/</span>')}${readings}`;
  } else if (base === 'reverse') {
    el.quizAnswerReveal.innerHTML = `${escapeHtml(q.text)}${readings}${also}`;
  } else if (base === 'sentence') {
    // The reading is the furigana now shown in the sentence itself.
    return;
  } else {
    el.quizAnswerReveal.innerHTML = allReadingsHTML(q);
  }
  el.quizAnswerReveal.classList.toggle('is-reading', base !== 'reverse');
  el.quizAnswerReveal.classList.remove('hidden');
}

function gradeRecallCard(quality) {
  const card = RecallCard.grade(state.card, quality, performance.now());
  if (card === state.card) return;
  state.card = card;
  const q = state.questions[state.index];

  // A repeat within the round is practice only, as in the quiz: the first try
  // is the one that is recorded and scored.
  if (!q.isRetry) {
    if (!state.isReplay) ProgressManager.recordLearnAnswer(state.mode, q.sourceGrade, q.text, quality, { recall: true, hinted: card.hinted });
    if (quality === 'again') state.learnAgainItems.push(q);
    else if (card.hinted) state.hintedItems.push(q);
    else state.score++;
  }
  // Ask a miss again three cards later (or at the end), until it is recalled.
  if (quality === 'again') state.questions.splice(state.index + 4, 0, { ...q, isRetry: true });

  renderDashboard();
  advanceQuestion();
}

// Draws the prompt of the current question. `showAnswer`: put the reading over
// the sentence's target (Learn mode, or a revealed recall card).
//
// Reverse prompts a reading (rendered through readingHTML so an okurigana
// dot becomes the styled span); sentence highlights the target in its
// sentence; word shows the bare word as-is (the reading, with its
// okurigana, is quizzed in the options); kanji goes through
// renderKanjiPrompt so the stroke-animation setting is respected.
function drawPrompt(q, showAnswer) {
  const base = baseMode(state.mode);
  if (base === 'reverse') {
    el.quizKanji.innerHTML = readingHTML(q.reading);
  } else if (base === 'sentence') {
    const { kanjiPart } = splitOkurigana(q.target);
    el.quizKanji.innerHTML = highlightTarget(q.sentence, q.target, showAnswer ? furiganaHTML(kanjiPart, q.correctReading) : undefined);
  } else if (base === 'kanji') {
    renderKanjiPrompt(q.text, renderGen);
  } else if (splitOkurigana(q.text).okurigana && state.mode === 'word') {
    // An inflected word (早める) shows its own okurigana directly here, the
    // same way sentence mode's target word does inside its sentence — so
    // only the kanji part is highlighted, and only the kanji part's reading
    // is quizzed (see wordCoreReading()). A plain compound (学校) has no
    // okurigana to give away, so it falls through to the plain branch below
    // unstyled, same as before this word ever had a kana suffix to worry
    // about. A word asked for its meaning is asked as a whole.
    el.quizKanji.innerHTML = highlightTarget(q.text, q.text);
  } else {
    el.quizKanji.textContent = q.text;
  }
}

function renderQuestion() {
  renderGen++;
  renderPlanOffer();
  state.recallMs = null;
  state.revealedAt = 0;
  el.quizRecall.classList.add('hidden');
  el.quizHook.classList.add('hidden');
  el.quizHookInput.value = '';
  const { entry } = state.questions[state.index];
  if (entry) state.questions[state.index] = buildRoundQuestion(entry);
  const q = state.questions[state.index];
  const base = baseMode(state.mode);
  const isReverse = base === 'reverse';
  // Cut off any reading still being spoken from the previous question's reveal
  // so audio never bleeds across the auto-advance.
  AudioPlayer.stop();
  // Flagged in review mode: the pool spans grades there, so without this a
  // grade-5 kanji surfacing mid-round just looks like a bug.
  const counter = `${state.index + 1} / ${state.questions.length}`;
  el.quizProgress.textContent = state.isLookup ? `けんさく ${counter}`
    : state.isLearn ? `まなぶ ${counter}`
    : state.isRecall ? `思い出す ${counter}`
    : state.isReview ? `ふくしゅう ${counter}`
    : counter;
  el.quizKanji.classList.toggle('is-word', base === 'word');
  el.quizKanji.classList.toggle('is-sentence', base === 'sentence');
  el.quizKanji.classList.toggle('is-reverse', isReverse);
  // Kanji-mode-only hint (see renderKanjiComposition below) — cleared here
  // unconditionally and re-populated only in the kanji branch below, the same
  // clear-then-repopulate shape quiz-examples uses a few lines down.
  el.quizComposition.classList.add('hidden');
  el.quizComposition.textContent = '';
  state.lastAnswer = null;
  clearRecallCard();
  // A leech (a kanji this learner keeps missing) gets extra scaffolding: its
  // meaning is shown as a hint even when the setting is off, and the card is
  // flagged so a "weak spot" marker appears — mirroring a teacher spending
  // more time on a stubborn kanji.
  const leech = ProgressManager.isLeech(ProgressManager.getQuestionId(state.mode, q.sourceGrade, q.text));
  el.quizLeechBadge.classList.toggle('hidden', !leech);
  if (leech) {
    const { days, needed } = ProgressManager.getWeakProgress(ProgressManager.getQuestionId(state.mode, q.sourceGrade, q.text));
    el.quizLeechBadge.querySelector('span').textContent = `Weak spot · ${days}/${needed} days`;
  }
  // Example words are revealed only after answering in quiz and recall mode
  // (before that they could give the reading away) and immediately in Learn
  // mode — clear/hide them for each new question either way; the isLearn
  // branch below re-populates them right away via renderExamples.
  el.quizExamples.innerHTML = '';
  el.quizExamples.classList.add('hidden');
  el.quizSimilar.textContent = '';
  el.quizSimilar.classList.add('hidden');
  renderUsage(q);
  renderClue(q, leech);

  if (state.isRecall) {
    el.quizOptions.classList.add('hidden');
    el.quizOptions.innerHTML = '';
    el.quizGradeButtons.classList.add('hidden');
    el.quizAnswerReveal.classList.add('hidden');
    el.quizAnswerReveal.innerHTML = '';
    // Not timed: the grade is the learner's own.
    state.questionShownAt = null;
    renderRecallCard(q);
    return;
  }

  drawPrompt(q, state.isLearn);
  if (state.mode === 'kanji') renderKanjiComposition(q.text, renderGen);
  el.quizMeaning.textContent = q.meaning;
  // See applyMeaningVisibility() for the show/hide rule (reverse/leech/Learn
  // always force it visible; forward quiz-mode questions honor the setting).
  applyMeaningVisibility();

  if (state.isLearn) {
    // Learn mode flow: the answer is shown immediately (no flip step) along
    // with the self-grade buttons — see the design note on LEARN_INSTRUCTION_TEXT.
    // A lookup has no self-grade row, so the "grade yourself below" wording
    // would point at buttons that aren't there.
    const [instructionMain, instructionSub] = state.isLookup ? ['読み方', 'Readings']
      : LEARN_INSTRUCTION_TEXT[state.mode] || LEARN_DEFAULT_INSTRUCTION;
    el.quizInstruction.innerHTML = `${instructionMain}<span>${instructionSub}</span>`;
    el.quizOptions.classList.add('hidden');
    el.quizOptions.innerHTML = '';

    if (state.mode !== 'sentence') {
      // Reverse mode's prompt is the reading (rendered above); the answer
      // here is the kanji, with all of that kanji's readings listed below it
      // for study. Forward modes' answer is every reading the kanji/word
      // has (allReadingsHTML), not just the one quizzed reading.
      el.quizAnswerReveal.innerHTML = isReverse
        ? `${escapeHtml(q.correctReading)}<div class="quiz-all-readings">${allReadingsHTML(q)}</div>`
        : allReadingsHTML(q);
      // Forward modes' reveal is a reading, not the bold-headword kanji
      // reverse mode shows here — de-emphasize it so it reads rather than
      // shouts (see CLAUDE.md / .quiz-answer-reveal.is-reading in style.css).
      el.quizAnswerReveal.classList.toggle('is-reading', !isReverse);
      el.quizAnswerReveal.classList.remove('hidden');
    } else {
      // Sentence mode's answer (furigana) is already inline in the prompt
      // above — no separate reveal line needed.
      el.quizAnswerReveal.classList.add('hidden');
      el.quizAnswerReveal.innerHTML = '';
    }
    renderExamples(q);
    // A lookup is read-only: no self-grade row (nothing to record), just a
    // "next" button when the search matched more than one kanji.
    el.quizGradeButtons.classList.toggle('hidden', state.isLookup);
    el.quizContinue.classList.toggle('hidden', !(state.isLookup && state.questions.length > 1));
  } else {
    el.quizGradeButtons.classList.add('hidden');
    el.quizAnswerReveal.classList.add('hidden');
    el.quizOptions.classList.remove('hidden');
    const [instructionMain, instructionSub] = INSTRUCTION_TEXT[state.mode] || DEFAULT_INSTRUCTION;
    el.quizInstruction.innerHTML = `${instructionMain}<span>${instructionSub}</span>`;
    el.quizOptions.classList.toggle('is-reverse', isReverse);
    el.quizOptions.textContent = '';
    q.options.forEach((option, i) => {
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      const badge = document.createElement('span');
      badge.className = 'key-badge key-badge-corner';
      badge.textContent = String(i + 1);
      // In reverse mode the options are kanji; readingNodes leaves a dot-free
      // kanji as plain text, so it's safe to route both through it. Built from
      // DOM nodes (same output as readingHTML) so option text is never parsed
      // as markup.
      btn.append(badge, ...readingNodes(displayReading(q, option)));
      btn.dataset.reading = option;
      // The choices appear where 見る was, so ignore the second half of a double tap.
      btn.addEventListener('click', () => {
        if (isSettling() || performance.now() - state.revealedAt < 300) return;
        handleAnswer(option, btn);
      });
      el.quizOptions.appendChild(btn);
    });
    if (SettingsManager.get('recallFirst')) {
      el.quizOptions.classList.add('hidden');
      el.quizRecall.classList.remove('hidden');
    }
  }

  // Reverse mode speaks the reading up front (it's already on screen, so this
  // leaks nothing) — mirroring a teacher reading the target aloud before the
  // learner points at the kanji. Forward quiz-mode questions must wait until
  // the answer is revealed (see handleAnswer), since the reading *is* the
  // answer; Learn mode's answer is already visible, so it's spoken here too.
  if (isReverse) speakReading(q.reading);
  else if (state.isLearn) speakReading(state.mode === 'sentence' ? q.sentence : state.mode === 'word' ? wordFullReading(q) : q.correctReading);

  // Stamped last, once the options are actually on screen, so the measured
  // latency is time-to-answer rather than time-to-answer plus render.
  state.questionShownAt = performance.now();
}

// Arrow-key navigation: each screen exposes an ordered list of button
// groups (each with a column count matching its on-screen grid/row/stack
// layout). Left/Right move within a group's row; Up/Down move within a
// group's column and, at a group's top/bottom edge, jump to the
// neighboring group in the same column. Buttons are real <button>
// elements, so once focused, Enter/Space activate them via native
// browser behavior — no extra handling needed here.
// Disabled buttons are dropped: focus() is a no-op on them, so leaving them
// in a group would strand arrow-key navigation on a dead cell (Sentence mode
// disables every grade that has no sentence data yet).
function enabledItems(items) {
  return [...items].filter((item) => !item.disabled);
}

function getNavGroups() {
  if (state.screen === 'home') {
    const grids = document.querySelectorAll('.grade-grid');
    return [
      { items: el.todayPlan.open ? enabledItems(el.todaySteps) : [], cols: 1 },
      // cols tracks the on-screen layout: each mode toggle is a single flex
      // row, so its column count is however many mode buttons it has.
      ...[...el.modeToggles].map((row) => ({ items: enabledItems(row.children), cols: row.children.length })),
      { items: enabledItems(grids[0].children), cols: 2 },
      { items: enabledItems(grids[1].children), cols: 2 },
      // The single review button is disabled until a grade has been studied
      // — empty on a fresh install and dropped below rather than stranding
      // focus on a dead cell.
      { items: enabledItems(grids[2].children), cols: 1 },
    ].filter((group) => group.items.length > 0);
  }
  if (state.screen === 'quiz') {
    const offer = { items: state.offerShown ? [el.btnPlanOfferNext, el.btnPlanOfferStay] : [], cols: 2 };
    // Learn mode swaps the 2x2 MCQ grid for the 4-across self-grade row —
    // the answer is already on screen (see renderQuestion), so there's no
    // flip step to navigate through.
    if (state.isLearn) {
      return [{ items: [el.btnQuit], cols: 1 }, offer, { items: [...el.quizGradeButtons.children], cols: 4 }];
    }
    if (state.isRecall) {
      const answer = RecallCard.isRevealed(state.card)
        ? { items: enabledItems(el.quizGradeButtons.children), cols: 4 }
        : { items: [el.btnRecallHint, el.btnRecallReveal].filter((btn) => !btn.classList.contains('hidden')), cols: 2 };
      return [{ items: [el.btnQuit], cols: 1 }, offer, answer];
    }
    return [
      { items: [el.btnQuit], cols: 1 },
      offer,
      isRecalling() ? { items: [el.quizRecall], cols: 1 } : { items: [...el.quizOptions.children], cols: 2 },
    ];
  }
  if (state.screen === 'summary') {
    return [{ items: [el.btnNextRound, el.btnRetry, el.btnHome], cols: 1 }];
  }
  return [];
}

function findFocusPosition(groups) {
  for (let g = 0; g < groups.length; g++) {
    const i = groups[g].items.indexOf(document.activeElement);
    if (i !== -1) return { g, i };
  }
  return null;
}

function navigate(dRow, dCol) {
  const groups = getNavGroups().filter((grp) => grp.items.length > 0);
  if (groups.length === 0) return;

  const pos = findFocusPosition(groups);
  if (!pos) {
    groups[0].items[0].focus();
    return;
  }

  const { g, i } = pos;
  const group = groups[g];
  const row = Math.floor(i / group.cols);
  const col = i % group.cols;

  if (dCol !== 0) {
    const newCol = col + dCol;
    if (newCol < 0 || newCol >= group.cols) return;
    const newIndex = row * group.cols + newCol;
    if (newIndex >= group.items.length) return;
    group.items[newIndex].focus();
    return;
  }

  const newRow = row + dRow;
  const withinIndex = newRow * group.cols + col;
  if (newRow >= 0 && withinIndex < group.items.length) {
    group.items[withinIndex].focus();
    return;
  }

  const targetGroupIndex = g + dRow;
  if (targetGroupIndex < 0 || targetGroupIndex >= groups.length) return;
  const targetGroup = groups[targetGroupIndex];
  let targetIndex;
  if (dRow > 0) {
    targetIndex = Math.min(col, targetGroup.cols - 1, targetGroup.items.length - 1);
  } else {
    const lastRow = Math.floor((targetGroup.items.length - 1) / targetGroup.cols);
    const candidate = lastRow * targetGroup.cols + Math.min(col, targetGroup.cols - 1);
    targetIndex = candidate < targetGroup.items.length ? candidate : targetGroup.items.length - 1;
  }
  targetGroup.items[targetIndex].focus();
}

const ARROW_DELTAS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

const MODE_KEYS = {
  k: 'kanji', w: 'word', s: 'sentence', g: 'reverse', m: 'meaning', v: 'wordMeaning',
};

// Keyboard shortcuts, mirrored by the on-screen key-badges: MODE_KEYS switch
// mode and 1-9 pick a grade on the home screen,
// 1-4 pick a quiz option (matching the 2x2 grid order) and 0 quits. On the
// summary screen 1 continues, 2 repeats the round and 3 returns home. On a recall card Enter/Space/→ reveal
// the answer, h opens the hint, and 1-4 grade once it is revealed. Arrow keys move focus between
// on-screen buttons on every screen.
document.addEventListener('keydown', (e) => {
  if (isSettingsOpen()) {
    if (e.key === 'Escape') closeSettings();
    return;
  }

  // Typing a memory hook must not trigger any quiz shortcut. Enter finishes it,
  // unless an IME is still composing the kana.
  if (e.target === el.quizHookInput) {
    if (!e.isComposing && e.keyCode !== 229 && (e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault();
      el.quizHookInput.blur();
    }
    return;
  }

  if (e.ctrlKey || e.metaKey || e.altKey) return;

  // Learn (flashcard) mode: the answer is already on screen (see
  // renderQuestion), so 1-4 pick a self-grade straight away instead of an
  // MCQ option — checked before arrow-nav for the same reason
  // awaitingContinue is below.
  // Typing into the search box must never trigger the home-screen shortcuts
  // (k/w/s/g/r/n/1-9) below.
  if (e.target === el.searchInput) {
    if (e.key === 'Escape') { el.searchInput.value = ''; renderSearchResults(); el.searchInput.blur(); }
    return;
  }

  // Nor may the digits of the reminder time start a grade.
  if (e.target === el.reminderTime) return;

  if (state.screen === 'quiz' && state.isLookup) {
    if (e.key === '0') { el.btnQuit.click(); return; }
    // Enter/Space on a focused button (Quit, Next, a usage sentence) is that
    // button's own click — preventDefault below would swallow it.
    const onButton = (e.key === 'Enter' || e.key === ' ') && document.activeElement?.matches('button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])');
    if (onButton) return;
    if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stepLookup(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLookup(-1); }
    return;
  }

  if (state.screen === 'quiz' && state.isRecall) {
    if (e.key === '0') { el.btnQuit.click(); return; }
    // A held-down key repeats; only the first press may reveal or grade.
    if (e.repeat && !ARROW_DELTAS[e.key]) { e.preventDefault(); return; }
    const isGo = e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar';
    if (!RecallCard.isRevealed(state.card)) {
      // Number keys do nothing until the answer is out, so nothing is graded
      // by accident. Enter/Space on a focused button of the card is that
      // button's click (closing Settings leaves the focus outside the card).
      if (isGo && el.screens.quiz.contains(document.activeElement) && document.activeElement.matches('button')) return;
      if (isGo || e.key === 'ArrowRight') { e.preventDefault(); revealRecallCard(); return; }
      if (e.key.toLowerCase() === 'h') { if (!el.btnRecallHint.classList.contains('hidden')) showRecallHint(); return; }
    } else {
      const btn = el.quizGradeButtons.children[Number(e.key) - 1];
      if (btn) { btn.click(); return; }
    }
    if (ARROW_DELTAS[e.key]) { e.preventDefault(); navigate(...ARROW_DELTAS[e.key]); }
    return;
  }

  if (state.screen === 'quiz' && state.isLearn) {
    if (e.key === '0') { el.btnQuit.click(); return; }
    if (ARROW_DELTAS[e.key]) { e.preventDefault(); navigate(...ARROW_DELTAS[e.key]); return; }
    // A held-down key repeats; only the first press may grade.
    if (e.repeat) { e.preventDefault(); return; }
    const index = Number(e.key) - 1;
    if (!(index >= 0 && index < 4)) return;
    const btn = el.quizGradeButtons.children[index];
    if (btn) btn.click();
    return;
  }

  // While a revealed answer is on screen, waiting for the learner or for
  // auto-advance, →/Enter/Space move on and 0 still quits; other keys are swallowed (the
  // options are already disabled, so there's nothing to navigate to). This is
  // checked before arrow-nav so → advances rather than moving focus.
  if (state.screen === 'quiz' && (state.awaitingContinue || state.autoAdvancing)) {
    if (e.key === '0') { el.btnQuit.click(); return; }
    // Enter/Space on a button reached with the keyboard (Quit, Settings, an
    // example sentence) is that button's own click. :focus-visible leaves out
    // one that only kept the focus from a tap.
    if (e.key !== 'ArrowRight' && document.activeElement?.matches('button:enabled:focus-visible')
      && document.activeElement !== el.quizContinue) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar' || e.key === 'ArrowRight') {
      e.preventDefault();
      // A key still held down from choosing the answer must not skip it.
      if (!e.repeat) continueQuiz();
    }
    return;
  }

  // Choices still hidden: Enter/Space/→ show them; number keys do nothing.
  if (isRecalling()) {
    if (e.key === '0') { el.btnQuit.click(); return; }
    const onButton = [el.btnQuit, el.btnPlanOfferNext, el.btnPlanOfferStay].includes(document.activeElement)
      && (e.key === 'Enter' || e.key === ' ');
    if (!onButton && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) {
      e.preventDefault();
      // Nor may one held down from skipping the last answer show these choices.
      if (!e.repeat) revealChoices();
      return;
    }
    if (!ARROW_DELTAS[e.key]) return;
  }

  if (ARROW_DELTAS[e.key]) {
    e.preventDefault();
    navigate(...ARROW_DELTAS[e.key]);
    return;
  }

  if (state.screen === 'home') {
    const key = e.key.toLowerCase();
    if (MODE_KEYS[key]) {
      document.querySelector(`.mode-btn[data-mode="${MODE_KEYS[key]}"]`).click();
      return;
    }
    if (key === 't') {
      const next = nextPlanStep();
      if (next) startPlanStep(next.id);
      return;
    }
    if (key === 'r') {
      if (!el.btnReview.disabled) el.btnReview.click();
      return;
    }
    if (key === 'n') {
      if (!el.btnReviewWeak.disabled) el.btnReviewWeak.click();
      return;
    }
    const btn = document.querySelector(`.grade-btn[data-grade="${e.key}"]`);
    if (btn) btn.click();
    return;
  }

  if (state.screen === 'quiz') {
    if (e.key === '0') {
      el.btnQuit.click();
      return;
    }
    const index = Number(e.key) - 1;
    if (!(index >= 0 && index < OPTIONS_COUNT)) return;
    const btn = el.quizOptions.children[index];
    if (!btn || btn.disabled) return;
    btn.click();
    return;
  }

  if (state.screen === 'summary') {
    if (e.key === '1') el.btnNextRound.click();
    else if (e.key === '2') el.btnRetry.click();
    else if (e.key === '3') el.btnHome.click();
  }
});

// ---- Search ---------------------------------------------------------------
// Looks a kanji up across every grade file (1-9) and opens it as a Learn-style
// card (all readings, meaning, example words, stroke order). The index is
// fetched lazily on first use and kept for the page's lifetime; the files are
// already in the service worker's precache, so this works offline too.
let kanjiIndexPromise = null;
const SEARCH_MAX_RESULTS = 30;

function loadKanjiIndex() {
  if (!kanjiIndexPromise) {
    const grades = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    kanjiIndexPromise = Promise.all(grades.map((g) => loadData('kanji', g)))
      .then((lists) => lists.flat())
      .catch((err) => { kanjiIndexPromise = null; throw err; });
  }
  return kanjiIndexPromise;
}

// Katakana -> hiragana and drop the okurigana dot, so "ガク", "がく" and
// "まな.ぶ" / "まなぶ" are all comparable (same folding idea as readingKey()).
function foldSearchText(text) {
  return text.toLowerCase().replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/\./g, '');
}

// kanji -> entry, built once per index (searchKanji runs on every keystroke).
const kanjiCharMaps = new WeakMap();
function kanjiCharMap(index) {
  if (!kanjiCharMaps.has(index)) kanjiCharMaps.set(index, new Map(index.map((e) => [e.kanji, e])));
  return kanjiCharMaps.get(index);
}

// How well a meaning fits an English query, best first: a whole meaning ("ear"
// for 耳), a whole word, the start of a word, any letters (学 "learning").
function meaningRank(meaning, query) {
  if (RecallPrompt.glosses(meaning).some((gloss) => RecallPrompt.normalizeGloss(gloss) === query)) return 0;
  const at = ` ${meaning.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  if (at.includes(` ${query} `)) return 1;
  return at.includes(` ${query}`) ? 2 : 3;
}

// Kanji characters typed in the query come first, in typed order (exact
// matches); otherwise fall back to reading, then meaning, substring matches.
function searchKanji(index, rawQuery) {
  const query = rawQuery.trim();
  if (!query) return { exact: false, items: [], missing: [] };
  const byChar = kanjiCharMap(index);
  const typed = [...new Set([...query].filter((c) => KANJI_CHAR_RE.test(c)))];
  const chars = typed.filter((c) => byChar.has(c));
  if (chars.length > 0) {
    // Kanji typed but outside grades 1-9 are reported rather than dropped.
    return { exact: true, items: chars.map((c) => byChar.get(c)), missing: typed.filter((c) => !byChar.has(c)) };
  }

  const folded = foldSearchText(query);
  const lower = query.toLowerCase();
  // Needs at least one real kana: '.', whitespace or ー alone fold to '' and
  // would otherwise prefix-match every kanji.
  const isKana = /^[\u3040-\u30FF.\s]+$/.test(query) && folded.replace(/\s/g, '') !== '';
  const items = index.filter((e) => isKana
    ? e.readings.some((r) => foldSearchText(r).startsWith(folded.replace(/\s/g, '')))
    : (e.meaning || '').toLowerCase().includes(lower));
  // Whole-reading matches (がく) before longer ones that merely start with it
  // (がくもん); Array.sort is stable, so grade order is kept within each.
  const whole = (e) => e.readings.some((r) => foldSearchText(coreReading(r)) === folded.replace(/\s/g, ''));
  if (isKana) items.sort((a, b) => Number(whole(b)) - Number(whole(a)));
  else {
    const ranks = new Map(items.map((e) => [e, meaningRank(e.meaning, lower)]));
    items.sort((a, b) => ranks.get(a) - ranks.get(b));
  }
  return { exact: false, items: items.slice(0, SEARCH_MAX_RESULTS), missing: [] };
}

let searchGen = 0;
let latestSearch = Promise.resolve();
function renderSearchResults() {
  return (latestSearch = runSearch());
}
async function runSearch() {
  const gen = ++searchGen;
  const query = el.searchInput.value;
  // Cleared up front so Enter can never open a previous query's results while
  // this render is empty, errored or superseded.
  el.searchResults._items = [];
  el.searchResults._exact = false;
  if (!query.trim()) {
    el.searchResults.classList.add('hidden');
    el.searchResults.innerHTML = '';
    return;
  }
  let result;
  try {
    result = searchKanji(await loadKanjiIndex(), query);
  } catch (err) {
    console.error(err);
    return;
  }
  if (gen !== searchGen) return; // a newer keystroke superseded this one
  el.searchResults.innerHTML = result.items.length === 0
    ? '<li class="search-empty">見つかりません<span>No kanji found</span></li>'
    : result.items.map((e, i) =>
      `<li><button type="button" class="search-result" data-i="${i}">` +
      `<span class="search-result-kanji">${escapeHtml(e.kanji)}</span>` +
      `<span class="search-result-reading">${e.readings.map((r) => readingHTML(gradeScript(e, r))).join('、')}</span>` +
      `<span class="search-result-meaning">${escapeHtml(e.meaning || '')}</span></button></li>`
    ).join('');
  if (result.missing.length > 0 && result.items.length > 0) {
    el.searchResults.insertAdjacentHTML('beforeend',
      `<li class="search-empty">${result.missing.map(escapeHtml).join('')} は見つかりません<span>Not in grades 1–9</span></li>`);
  }
  el.searchResults.classList.remove('hidden');
  el.searchResults.querySelectorAll('.search-result').forEach((btn) => {
    btn.addEventListener('click', () => openLookup([result.items[Number(btn.dataset.i)]]));
  });
  el.searchResults._items = result.items;
  el.searchResults._exact = result.exact;
}

// 使い方 (usage): a few of the dataset's example sentences that contain the
// searched kanji, mimicking the 使い方 column of a kanji drill book. Built from
// the same sentence files sentence mode uses, loaded lazily with the kanji
// index and reduced to a kanji -> entries map (each sentence is indexed under
// every kanji character in its target word).
const USAGE_PER_KANJI = 3;
// CJK ideographs incl. 々 and the supplementary plane (𠮟 is U+20B9F).
const KANJI_CHAR_RE = /^[\u4E00-\u9FFF\u3005\u{20000}-\u{2FA1F}]$/u;
let sentenceIndexPromise = null;

function loadSentenceIndex() {
  if (!sentenceIndexPromise) {
    // Grades without sentence data (isGradeAvailable) are skipped rather than
    // failing the whole index on a 404.
    const grades = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((g) => isGradeAvailable(g, 'sentence'));
    sentenceIndexPromise = Promise.all(grades.map((g) => loadData('sentence', g)))
      .then((lists) => {
        const map = new Map();
        lists.flat().forEach((entry) => {
          const { kanjiPart } = splitOkurigana(entry.target);
          // Furigana sits over the whole kanji part, so skip the ~20 targets
          // with kana inside it (真っ赤, 折り紙): one ruby reading over a
          // mixed run reads wrong, and plenty of cleaner sentences exist.
          if (entry.sentence.indexOf(entry.target) === -1 || ![...kanjiPart].every((ch) => KANJI_CHAR_RE.test(ch))) return;
          new Set(kanjiPart).forEach((ch) => {
            if (!map.has(ch)) map.set(ch, []);
            map.get(ch).push(entry);
          });
        });
        return map;
      })
      .catch((err) => { sentenceIndexPromise = null; throw err; });
  }
  return sentenceIndexPromise;
}

// At most one sentence per distinct target word (so 3 slots show 3 different
// usages, not three 一つ sentences). Ranked by the grade the sentence comes
// from (lower grade = more common vocabulary: 一つ before 一斗), then the
// shortest kanji part (the kanji on its own or in a short word illustrates
// it best), then the shortest sentence. Deterministic, so reopening a card
// shows the same ones.
function pickUsage(map, kanji) {
  const byTarget = new Map();
  (map.get(kanji) || []).forEach((entry) => {
    const best = byTarget.get(entry.target);
    if (!best || entry.sentence.length < best.sentence.length) byTarget.set(entry.target, entry);
  });
  return [...byTarget.values()]
    .sort((a, b) => a.sourceGrade - b.sourceGrade
      || splitOkurigana(a.target).kanjiPart.length - splitOkurigana(b.target).kanjiPart.length
      || a.sentence.length - b.sentence.length)
    .slice(0, USAGE_PER_KANJI)
    .map(({ sentence, target, readings, translation }) => ({ sentence, target, reading: readings[0], translation }));
}

// Only lookup cards carry `usage` (see openLookup); every other session's
// cards have none, so this clears and hides the panel for them.
function renderUsage(q) {
  const usage = state.isLookup && Array.isArray(q.usage) ? q.usage : [];
  el.quizUsage.innerHTML = '';
  el.quizUsage.classList.add('hidden');
  if (usage.length === 0) return;
  const rows = usage.map((u) => {
    const { kanjiPart } = splitOkurigana(u.target);
    const html = highlightTarget(u.sentence, u.target, furiganaHTML(kanjiPart, u.reading));
    return `<li><button type="button" class="ex-sentence ex-usage" aria-label="例文を読み上げる Play example sentence">${html}</button>` +
      `<span class="ex-gloss">${escapeHtml(u.translation || '')}</span></li>`;
  }).join('');
  el.quizUsage.innerHTML = `<div class="quiz-examples-label">つかいかた<span>Usage</span></div><ul>${rows}</ul>`;
  el.quizUsage.classList.remove('hidden');
  el.quizUsage.classList.toggle('has-audio', AudioPlayer.isSupported());
  el.quizUsage.querySelectorAll('.ex-sentence').forEach((btn, i) => {
    btn.addEventListener('click', () => AudioPlayer.speak(usage[i].sentence));
  });
}

let lookupGen = 0;
async function openLookup(entries) {
  // The sentence index is fetched on first use; a failure just means the card
  // opens without a usage section rather than not opening at all. lookupGen
  // drops a superseded open (a second tap while the first was still loading).
  const gen = ++lookupGen;
  let usageMap = null;
  try {
    usageMap = await loadSentenceIndex();
  } catch (err) {
    console.error(err);
  }
  if (gen !== lookupGen) return;

  AudioPlayer.stop();
  // The search input keeps focus once its screen is hidden, and the global key
  // handler ignores keys aimed at it — drop focus so ←/→/0 work on the card.
  el.searchInput.blur();
  state.mode = 'kanji';
  state.grade = null;
  state.isReview = false;
  state.isLearn = true;
  state.isRecall = false;
  state.isLookup = true;
  state.pickPool = null;
  state.planStep = null;
  state.roundLimit = null;
  state.offerDue = false;
  state.offerShown = false;
  state.itemList = entries;
  state.questions = entries.map((entry) => ({
    ...buildCard(entry, 'kanji'),
    usage: usageMap ? pickUsage(usageMap, entry.kanji) : [],
  }));
  state.index = 0;
  showScreen('quiz');
  renderQuestion();
}

function stepLookup(delta) {
  const n = state.questions.length;
  if (!state.isLookup || n < 2) return;
  state.index = (state.index + delta + n) % n;
  renderQuestion();
}

el.searchInput.addEventListener('input', renderSearchResults);
el.searchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  // Wait for the newest search, not just this call's: a superseded render
  // returns early and leaves the results empty.
  let gen;
  do {
    gen = searchGen;
    await renderSearchResults();
    await latestSearch;
  } while (gen + 1 !== searchGen);
  // Enter opens the match straight away: every kanji typed (as a deck), or the
  // top hit of a reading/meaning search.
  const items = el.searchResults._items || [];
  if (items.length === 0) return;
  openLookup(el.searchResults._exact ? items : [items[0]]);
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Whether q's examples will actually be shown on the answer reveal — kanji
// or reverse mode (example words) or word mode (example sentences), q
// carries examples data, and the setting is on. Shared by renderExamples
// and handleAnswer's auto-advance delay.
function hasVisibleExamples(q, force = false) {
  const examples = baseMode(state.mode) !== 'sentence' && Array.isArray(q.examples) ? q.examples : [];
  return examples.length > 0 && (force || SettingsManager.get('showExamples'));
}

// Renders the answer-reveal examples panel: example words for kanji and
// reverse mode (both read the same kanji-file data — see
// vendor/kanji-data/scripts/kyoiku/fetch-example-words.js and
// fetch-examples-kanjialive.js), example sentences for word mode (pulled
// from the sentence dataset by exact target match — see
// vendor/kanji-data/scripts/kyoiku/augment-words.js). A no-op — hiding the
// panel — when there are none or the setting is off, so entries that don't
// carry `examples` data simply show nothing.
// Wraps the first occurrence of `target` inside `text` in the same red
// highlight the sentence-mode prompt uses for its own target, so the exact
// word/kanji being quizzed stands out from the rest of the example — the
// text on either side is still escaped, just not inside the wrapped span.
function highlightTargetIn(text, target) {
  const start = text.indexOf(target);
  if (start === -1) return escapeHtml(text);
  const end = start + target.length;
  return `${escapeHtml(text.slice(0, start))}<span class="ex-target">${escapeHtml(text.slice(start, end))}</span>${escapeHtml(text.slice(end))}`;
}

function renderExamples(q, force = false) {
  const examples = baseMode(state.mode) !== 'sentence' && Array.isArray(q.examples) ? q.examples : [];
  if (!hasVisibleExamples(q, force)) {
    el.quizExamples.innerHTML = '';
    el.quizExamples.classList.add('hidden');
    return;
  }
  if (baseMode(state.mode) === 'word') {
    const rows = examples.map((ex) =>
      `<li><button type="button" class="ex-sentence" aria-label="例文を読み上げる Play example sentence">${highlightTargetIn(ex.sentence, q.text)}</button>` +
      `<span class="ex-gloss">${escapeHtml(ex.translation || '')}</span></li>`
    ).join('');
    // A word can carry more than one attached sentence (see augment-words.js) —
    // label pluralizes rather than hardcoding "Example sentence".
    const label = examples.length > 1 ? 'れい文<span>Example sentences</span>' : 'れい文<span>Example sentence</span>';
    el.quizExamples.innerHTML = `<div class="quiz-examples-label">${label}</div><ul>${rows}</ul>`;
    el.quizExamples.classList.remove('hidden');
    el.quizExamples.classList.toggle('has-audio', AudioPlayer.isSupported());
    el.quizExamples.querySelectorAll('.ex-sentence').forEach((sentence, index) => {
      const example = examples[index];
      sentence.addEventListener('click', () => {
        if (!example?.sentence) return;
        holdRevealedAnswer(); // or auto-advance would cut the sentence off
        AudioPlayer.speak(example.sentence.replace(/\./g, ''));
      });
    });
    return;
  }
  const rows = examples.map((ex) =>
    `<li><span class="ex-word">${highlightTargetIn(ex.word, q.text)}</span>` +
    `<span class="ex-reading">${escapeHtml(ex.reading || '')}</span>` +
    `<span class="ex-gloss">${escapeHtml(ex.gloss || '')}</span></li>`
  ).join('');
  el.quizExamples.innerHTML =
    `<div class="quiz-examples-label">この漢字を使うことば<span>Words that use this kanji</span></div><ul>${rows}</ul>`;
  el.quizExamples.classList.remove('hidden');
}

// Records a Learn card's self-graded recall quality and moves straight to the
// next card — unlike the quiz's handleAnswer, there's no auto-advance timer
// or manual-continue step to arm: picking a grade already is the "continue"
// gesture the way tapping a physical flashcard's next button would be.
function gradeCard(quality) {
  if (state.isRecall) { gradeRecallCard(quality); return; }
  if (!state.isLearn) return;
  // The next card's buttons appear where the last ones were: ignore the second
  // half of a double tap, as a recall card does.
  if (performance.now() - state.questionShownAt < RecallCard.SETTLE_MS) return;
  const q = state.questions[state.index];

  if (!state.isReplay) ProgressManager.recordLearnAnswer(state.mode, q.sourceGrade, q.text, quality);
  state.learnCounts[quality] += 1;
  if (quality === 'again') state.learnAgainItems.push(q);
  else state.score++;

  renderDashboard();
  advanceQuestion();
}

// Reveal-only "look-alike" panel for a bare-kanji question (kanji mode, not a
// context-word question): up to two kanji that share components with q.text,
// each with its primary reading and gloss, so 待 is seen next to 持. A neighbour
// is shown if this learner has already answered it correctly, or if the wrong
// option they just picked is one of its readings (the confusion in action,
// listed first and flagged, grade-capped). Follows the showExamples setting.
// Returns whether it rendered. Built with DOM nodes, not innerHTML.
function foldFull(reading) {
  return toHiragana(String(reading).replace(/^-+|-+$/g, ''));
}

function renderSimilar(q, selected, isCorrect) {
  el.quizSimilar.textContent = '';
  el.quizSimilar.classList.add('hidden');
  if (state.mode !== 'kanji' || state.isLearn || !SettingsManager.get('showExamples')) return false;
  const neighbours = Array.isArray(similarKanji[q.text]) ? similarKanji[q.text] : [];
  // Complete readings (okurigana kept), kana scripts folded, edge hyphens
  // stripped on both sides — さ.げる must not match 左's さ.
  const picked = isCorrect ? null : foldFull(selected);
  const shown = [];
  neighbours.forEach(([kanji, grade, reading, gloss, readings]) => {
    // Grade-capped: a younger learner isn't shown a junior-high look-alike.
    const confused = picked !== null && grade <= q.sourceGrade && readings.some((r) => foldFull(r) === picked);
    const seen = ProgressManager.getCorrectCount(ProgressManager.getQuestionId('kanji', grade, kanji)) > 0;
    if (confused || seen) shown.push({ kanji, reading, gloss, confused });
  });
  shown.sort((a, b) => b.confused - a.confused);
  const rows = shown.slice(0, 2);
  if (rows.length === 0) return false;

  const label = document.createElement('div');
  label.className = 'quiz-examples-label';
  label.append('にている漢字');
  const sub = document.createElement('span');
  sub.textContent = 'Look-alike kanji';
  label.append(sub);
  const list = document.createElement('ul');
  rows.forEach((r) => {
    const li = document.createElement('li');
    const word = document.createElement('span');
    word.className = 'ex-word';
    word.textContent = r.kanji;
    const reading = document.createElement('span');
    reading.className = 'ex-reading';
    reading.append(...readingNodes(r.reading));
    const gloss = document.createElement('span');
    gloss.className = 'ex-gloss';
    gloss.textContent = r.confused ? `${r.gloss} — ${displayReading(q, selected)} is its reading` : r.gloss;
    li.append(word, reading, gloss);
    list.append(li);
  });
  el.quizSimilar.append(label, list);
  el.quizSimilar.classList.remove('hidden');
  return true;
}

function handleAnswer(selected, btnEl) {
  const q = state.questions[state.index];
  const isCorrect = selected === q.correctReading;

  const latencyMs = state.recallMs !== null ? state.recallMs
    : state.questionShownAt === null ? null : performance.now() - state.questionShownAt;
  state.questionShownAt = null;

  [...el.quizOptions.children].forEach((btn) => {
    btn.disabled = true;
    if (btn.dataset.reading === q.correctReading) btn.classList.add('correct');
    else if (btn === btnEl) btn.classList.add('incorrect');
  });

  if (state.mode === 'sentence') {
    const { kanjiPart } = splitOkurigana(q.target);
    el.quizKanji.innerHTML = highlightTarget(q.sentence, q.target, furiganaHTML(kanjiPart, q.correctReading));
  }

  // Kanji and reverse mode reveal example words that use this kanji, and
  // word mode reveals an example sentence that uses this word, reinforcing
  // the reading the way a drill book's 熟語/例文 list does.
  renderExamples(q, !isCorrect);
  el.quizClue.classList.add('hidden');
  state.lastAnswer = { selected, isCorrect };
  state.answeredAt = performance.now();
  // Redrawn after the answer to add the sound clue (and, on a miss, forced on).
  if (state.mode === 'kanji') renderKanjiComposition(q.text, renderGen, !isCorrect);
  if (!isCorrect) renderHook(q);
  const similarShown = renderSimilar(q, selected, isCorrect);

  // q.sourceGrade, not state.grade — in review mode state.grade is null and
  // each question belongs to its own grade's progress record.
  // A repeat within the round is practice only: a right answer seconds after
  // seeing the reading says little, and must not clear the lapse.
  if (!q.isRetry) {
    if (!state.isReplay) ProgressManager.recordAnswer(state.mode, q.sourceGrade, q.text, isCorrect, selected, latencyMs);
    if (isCorrect) { state.score++; state.correctItems.push(q); }
    else state.missed.push(q);
  }
  // Ask a miss again three questions later (or at the end), until it is right.
  if (!isCorrect) {
    const retry = { ...q, options: shuffle(q.options), isRetry: true };
    state.questions.splice(state.index + 4, 0, retry);
  }

  renderDashboard();

  // Forward modes speak the reading now that it's revealed (it lives in
  // correctReading — couldn't be spoken earlier without giving the answer
  // away). Reverse mode already spoke it when the question rendered. Word
  // mode speaks/times its WHOLE reading (wordFullReading), not just the
  // kanji-part core that correctReading now holds (see wordCoreReading()).
  const spokenText = state.mode === 'sentence' ? q.sentence
    : state.mode === 'word' ? wordFullReading(q)
    : state.mode !== 'reverse' ? q.correctReading
    : '';
  // Length for the reading pause: the whole sentence in sentence mode, the
  // reading otherwise — so longer content gets more time on screen.
  const readText = state.mode === 'sentence' ? q.sentence
    : state.mode === 'reverse' ? q.reading
    : state.mode === 'word' ? wordFullReading(q)
    : q.correctReading;

  // A miss always waits for the learner, even with auto-advance on.
  if (SettingsManager.get('autoAdvance') && isCorrect) {
    // Length-adaptive so a long
    // compound or sentence gets more time than a single short reading. Floored
    // to EXAMPLES_READ_MS when the example-word list is also on screen, since
    // that needs its own reading time the reading-length formula doesn't know
    // about.
    const delay = Math.max(advanceDelayMs(readText, isCorrect), (hasVisibleExamples(q) || similarShown) ? EXAMPLES_READ_MS : 0);
    state.autoAdvancing = true;
    el.quizContinue.classList.remove('hidden');
    const willSpeak = !!spokenText && audioEnabled() && AudioPlayer.isSupported();
    if (willSpeak) {
      // With audio on, don't cut the spoken reading off: advance only once BOTH
      // the reading pause has elapsed AND the utterance has finished. renderGen
      // + the screen check guard against a late speech callback (from quitting
      // or retrying mid-reading) triggering a stray skip.
      const gen = renderGen;
      let waited = false;
      let spoken = false;
      const maybeAdvance = () => {
        if (waited && spoken && !state.awaitingContinue && gen === renderGen && state.screen === 'quiz') advanceQuestion();
      };
      state.advanceTimer = setTimeout(() => { state.advanceTimer = null; waited = true; maybeAdvance(); }, delay);
      speakReading(spokenText, () => { spoken = true; maybeAdvance(); });
    } else {
      state.advanceTimer = setTimeout(advanceQuestion, delay);
    }
  } else {
    // Manual advance (the default): speak the reading (forward modes), then let
    // the learner dwell on the revealed answer as long as they like and continue
    // with a tap/click or →/Enter/Space (see the quiz keydown handler).
    if (spokenText) speakReading(spokenText);
    waitForContinue();
  }
}

function waitForContinue() {
  state.awaitingContinue = true;
  state.autoAdvancing = false;
  el.quizContinue.classList.remove('hidden');
}

// つづける or its keys: moves on from a revealed answer, cutting an automatic wait
// short. つづける can appear right under the choice just tapped, so the second half
// of a double tap must not skip the answer.
function continueQuiz() {
  if (state.autoAdvancing && performance.now() - state.answeredAt < RecallCard.SETTLE_MS) return;
  if (state.awaitingContinue || state.autoAdvancing) advanceQuestion();
}

// Opening Settings or playing an example sentence on a revealed answer stops it
// from moving on by itself: the next question would appear behind the dialog (even
// after 自動で次へ is switched off there), or cut the sentence off. つづける moves on instead.
function holdRevealedAnswer() {
  if (state.screen !== 'quiz' || !state.lastAnswer || state.awaitingContinue) return;
  clearTimeout(state.advanceTimer);
  state.advanceTimer = null;
  waitForContinue();
}

// Moves to the next question (or the summary). The single exit point for both
// the auto-advance timer and a manual continue, so timer/awaiting state and
// the continue hint are always cleared exactly once.
function advanceQuestion() {
  if (state.screen !== 'quiz') return; // guards a late audio callback after quitting
  if (state.advanceTimer !== null) {
    clearTimeout(state.advanceTimer);
    state.advanceTimer = null;
  }
  state.awaitingContinue = false;
  state.autoAdvancing = false;
  el.quizContinue.classList.add('hidden');
  state.index++;
  if (state.index < state.questions.length) {
    checkPlanOffer();
    renderQuestion();
  } else showSummary();
}

// One review row: the prompt, its meaning, and the answer. Reverse mode's
// "answer" is a reading (correctReading holds the kanji there — see
// buildReverseQuestion), so it shows the kanji as the prompt and the reading
// as the answer, the mirror of the forward rows.
function summaryRowHTML(q) {
  const base = baseMode(state.mode);
  if (base === 'reverse') {
    return `<span>${q.text}</span><span class="missed-item-meaning">${q.meaning}</span><span>${readingHTML(q.reading)}</span>`;
  }
  const display = base === 'sentence' ? highlightTarget(q.sentence, q.target)
    : base === 'word' && splitOkurigana(q.text).okurigana ? highlightTarget(q.text, q.text)
    : q.text;
  // Word mode's correctReading is only the quizzed kanji-part core (see
  // wordCoreReading()) — the summary should still show the whole reading.
  const reading = base === 'word' ? wordDisplayReading(q) : displayReading(q, q.correctReading);
  return `<span>${display}</span><span class="missed-item-meaning">${q.meaning}</span><span>${readingHTML(reading)}</span>`;
}

// Questions of this grade and mode never answered yet; null in a review round,
// which has no single grade to finish.
function unseenLeft() {
  if (state.isReview) return null;
  return new Set(state.itemList
    .map((entry) => ProgressManager.getQuestionId(state.mode, entry.sourceGrade, itemText(entry)))
    .filter((id) => !ProgressManager.isSeen(id))).size;
}

// A new round goes on through the grade (see pickQuestions), so the button says
// how many unseen questions are left.
function renderContinueRound() {
  const left = unseenLeft();
  const planned = state.planStep === null ? null : nextPlanStep();
  el.summaryPlanDone.classList.toggle('hidden', state.planStep === null || planned !== null);
  el.summaryGradeDone.classList.toggle('hidden', left !== 0);
  if (planned && planned.id !== state.planStep) {
    const [label, gloss] = PLAN_LABELS[planned.id];
    const next = document.createElement('span');
    next.textContent = `Next: ${gloss}`;
    el.btnNextRoundLabel.replaceChildren(`つぎ：${label}`, next);
    return;
  }
  const english = document.createElement('span');
  english.textContent = left > 0 ? `Continue, ${left} left in this grade` : 'Next round';
  el.btnNextRoundLabel.replaceChildren(left > 0 ? `つづける（のこり ${left}）` : 'つづける', english);
}

function showSummary() {
  showScreen('summary');
  renderContinueRound();

  if (state.isLearn || state.isRecall) {
    const asked = state.questions.filter((q) => !q.isRetry).length;
    const label = state.isRecall ? '思い出せた<span>Recalled without help</span>' : 'おぼえていた<span>Recalled</span>';
    el.summaryScore.innerHTML = `${state.score} / ${asked} ${label}`;
    el.summaryMissed.innerHTML = '';
    [['もう一度おぼえよう', state.learnAgainItems], ['ヒントで思い出せた', state.hintedItems]].forEach(([title, items]) => {
      if (items.length === 0) return;
      const heading = document.createElement('h3');
      heading.textContent = title;
      el.summaryMissed.appendChild(heading);
      items.forEach((q) => {
        const row = document.createElement('div');
        row.className = 'missed-item';
        row.innerHTML = summaryRowHTML(q);
        el.summaryMissed.appendChild(row);
      });
    });
    el.summaryCorrect.innerHTML = '';
    return;
  }

  const asked = state.questions.filter((q) => !q.isRetry).length;
  el.summaryScore.innerHTML = `${state.score} / ${asked} 正解<span>Correct</span>`;
  el.summaryMissed.innerHTML = '';
  if (state.missed.length > 0) {
    const heading = document.createElement('h3');
    heading.textContent = 'まちがえたもの';
    el.summaryMissed.appendChild(heading);
    state.missed.forEach((q) => {
      const row = document.createElement('div');
      row.className = 'missed-item';
      row.innerHTML = summaryRowHTML(q);
      el.summaryMissed.appendChild(row);
    });
  }

  el.summaryCorrect.innerHTML = '';
  if (state.correctItems.length > 0) {
    const details = document.createElement('details');
    details.className = 'summary-correct-details';
    const summary = document.createElement('summary');
    summary.textContent = `せいかいしたもの（${state.correctItems.length}）`;
    details.appendChild(summary);
    state.correctItems.forEach((q) => {
      const row = document.createElement('div');
      row.className = 'missed-item';
      row.innerHTML = summaryRowHTML(q);
      details.appendChild(row);
    });
    el.summaryCorrect.appendChild(details);
  }
}
