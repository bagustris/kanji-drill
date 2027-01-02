# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

漢字ドリル (Kanji Drill) — a static, browser-only multiple-choice quiz for
the 1,026 Kyōiku kanji (grades 1–6) plus junior-high kanji (grades 7–9,
data-only "grade" numbers, not part of the official Kyōiku list). Plain
HTML/CSS/JS, **no framework, no build step, no `package.json`**. Designed to
run as-is on GitHub Pages. See `README.md` for full feature documentation
(it's authoritative and detailed — read it before making non-trivial changes
to the learning/distractor engines) and `PLAN.md` for the original design
rationale.

## Commands

There is no build/lint/typecheck tooling — this repo is intentionally
buildless. The two things you'll actually run:

```bash
# Serve locally (required — data is loaded via fetch(), which file:// blocks)
python3 -m http.server 8000
# then open http://localhost:8000

# Run the test suites (Node built-ins only, no deps)
node js/learning/distractors/__tests__/run-tests.js
node js/learning/review/__tests__/run-tests.js
node js/learning/recall/__tests__/run-tests.js
node js/learning/plan/__tests__/run-tests.js
node js/__tests__/progress-tests.js
node js/__tests__/backup-tests.js
node js/__tests__/saving-tests.js
node js/__tests__/app-tests.js
```

`node js/__tests__/two-tabs-test.js` checks saving in two real pages and needs Playwright. `.github/workflows/tests.yml`
runs all of them on pull requests. Those are the only test suites in the repo. `ReviewScheduler`,
`SpacedRepetitionStrategy`, `ProgressManager` and the recall modules are covered; `QuestionSelector` itself (the
orchestration/randomness layer) still has no automated tests.

## Architecture

### Script loading — order matters, there's no bundler

Every JS file is a plain `<script>` tag in `index.html`, loaded in dependency
order, and everything shares the global scope (`ProgressManager`,
`SettingsManager`, `QuestionSelector`, `DistractorGenerator`, etc. are all
top-level `const`s / IIFEs). When adding a new module:

1. Add its `<script src="...">` tag to `index.html` **before** `js/app.js`
   and after anything it depends on.
2. Add its path to `CORE_ASSETS` in `sw.js` — the service worker precaches
   an explicit file list, not a glob, so a forgotten entry means the file
   silently 404s for users running the installed/offline PWA even though it
   works fine when testing over a live connection. Don't bump `CACHE_VERSION` by hand: on merge to `main`,
   `.github/workflows/deploy-pages.yml` runs `scripts/bump-version.py`, which stamps
   `YYYY-MM-DD.N` (`.1` = first merge that day) into `CHANGELOG.md`, `sw.js` and
   `index.html`. Note your change under `## [Unreleased]` in `CHANGELOG.md`.

### Layers

```
index.html            Markup + script load order for all three screens
js/settings.js         SettingsManager — user prefs (localStorage: kanji-drill-settings)
js/progress.js         ProgressManager — learning history (localStorage: kanji-drill-progress)
js/progress-view.js    ProgressView — read-only rendering of ProgressManager data
js/backup.js           Backup — backup file format and safe replacing of records (loaded first)
js/learning/           Adaptive Learning Engine (question ordering) — see below
js/learning/review/    ReviewScheduler — spaced-repetition intervals — see below
js/learning/recall/    RecallCard, RecallPrompt — cards without choices — see below
js/learning/plan/      StudyTimer, DailyPlan, StudyReminder — the きょう card — see below
js/learning/distractors/  Adaptive Distractor Generator (wrong-answer choice) — see below
js/app.js              Screen navigation, quiz flow, keyboard/arrow nav, DOM wiring
vendor/kanji-data/kanji/kyoiku-gradeN.json      Kanji + reading pool per grade (1-9), mode = "kanji"
vendor/kanji-data/words/kyoiku-wordsN.json      Word + reading pool per grade (1-9), mode = "word"
sw.js                  Service worker; CORE_ASSETS must mirror index.html's script list
```

`ProgressManager` (`js/progress.js`) is the **only** module allowed to touch
`localStorage` for progress data; `SettingsManager` (`js/settings.js`) is the
only one for preferences. `ProgressView` only reads/renders — it computes
nothing. Keep this separation when editing: e.g. a new stat needs a getter
added to `ProgressManager`, not ad-hoc `localStorage` reads elsewhere.

Both have a `backup` object (`key`, `read`, `isValid`, `write`) that `js/backup.js`
uses for the backup file. A new or changed field must be added to `isValidRecord`
in the same file, optional, so that older backups still load.

Inside `ProgressManager`, read-only getters use `readSnapshot()` (parsed once,
until another tab writes). That is load-bearing
for performance, not cosmetic — see README "Progress tracking".

Every write is an operation: add it to `OPERATIONS` and call `change(type, args, scope)`. Never read, edit and write
the record directly: another tab may write in between. An operation may be applied twice (to the snapshot, then to the
newest stored record), taken back and applied again when an older one arrives late (`applyInOrder()`), and much later than it was made, so it must depend only on the record, its arguments and `now()`,
never on `Date.now()`, and its arguments must survive JSON. `commit()` and `backup.write()` run only through
`exclusively()` and must stay synchronous. Study time is in `kanji-drill-days`, because older versions drop fields they
don't know; put any new field that must survive an old tab there too. The snapshot
is shared: **never return a piece of it uncopied**, and note that a spread is
shallow (`getQuestionStats` copies `latencies`/`confusions` explicitly).

### Rounds and screens

- `startRound()` only picks the items (`{ entry }`); `renderQuestion()` builds each question when it is
  shown, because choosing distractors is slow on a large pool. Don't read other fields of a question that
  hasn't been shown yet.
- An empty pool (no weak spot left) goes back to the home screen.
- Browser history has one entry per open layer (a round or its summary, and Settings), so the phone's Back
  button closes the top one. `showScreen()`, `openSettings()` and `closeSettings()` call `syncHistory()`; a new
  overlay must be counted in `openLayers()`.
- `loadData()` marks stored questions that are no longer in the data (`gone`), so they stop counting.

### Cumulative review — the `sourceGrade` invariant

Every entry loaded in `app.js` is tagged with `sourceGrade`, in both
single-grade and review rounds, and progress is always keyed by *that*
grade — never by a round-wide grade. `state.grade` is `null` during a review
round for exactly this reason. If you add a code path that records progress,
key it by `q.sourceGrade`; keying it any other way forks one kanji's history
into two records and corrupts both its schedule and the dashboard totals.

Growing the candidate pool (as review does) also re-exposes the distractor
`maxCandidates` cap — check it, the failure is silent.

### Adaptive Learning Engine (`js/learning/`)

Picks *which* question comes next (instead of plain random), via a
strategy-pattern pipeline: `QuestionSelector` → reads stats from
`ProgressManager` → scores candidates through a pluggable
`QuestionSelectionStrategy` (default: `SpacedRepetitionStrategy`, config in
`QuestionSelectorConfig.js`) → ranks (`rank()`, once per round) → picks randomly
from the top slice, avoiding recent repeats (`pick()`, once per question). Strategies must be pure functions (no
`localStorage`/`ProgressManager` access, no randomness, deterministic) — so
anything clock-derived (`daysSinceLastSeen`, `daysUntilDue`) or aggregated
(`medianLatencyMs`) is precomputed in `QuestionSelector.buildStats()` and
passed in via `stats`.

### Review scheduling (`js/learning/review/`)

`ReviewScheduler.nextIntervalDays(stats, isCorrect, latencyMs, config)` owns
the SM-2-style interval ladder (wrong → 0/due-now; first correct → 1 day;
correct → `× 2.5`, or `× 1.2` if slower than `slowAnswerMs`; capped at
`maxIntervalDays`; an answer before the due day only counts for the days passed,
`stats.earlyDays`). It's pure and returns an *interval*, never a due date —
`ProgressManager.recordAnswer()` stamps `dueAt = lastSeen + interval` and
persists `interval`/`dueAt`/`latencies` on the question stat. Ask
`ProgressManager.isDue()` whether something is due (by calendar day); don't
compare `dueAt` with the clock. That call is
guarded by `typeof ReviewScheduler !== 'undefined'` because the distractor
test harness loads `progress.js` without the learning modules; don't remove
the guard.

Answer latency is measured in `app.js` (`performance.now()` stamped at the
end of `renderQuestion`, read in `handleAnswer`). Samples over 30s are
**dropped, not clamped** — clamping would record a fake 30-second answer.

### Recall cards (`js/learning/recall/`)

`state.isRecall` sessions show a prompt, reveal the answer on request and let
the learner grade themselves. They run for any mode when `studyMode` is
`'recall'`, and always for the optional modes `meaning` and
`wordMeaning` (`BASE_MODE` in `app.js` maps those to the mode whose data and layout
they reuse; `state.mode` stays the real one, because progress is keyed by it).

- `RecallCard` (pure) decides which presses count. Don't grade or reveal in
  `app.js` without going through it.
- `RecallPrompt.shows()` lists what may show before the reveal. Anything new on
  the card that could give the answer away must check it, including Settings
  toggles flipped mid-card. Hints are masked and opt-in.
- `recordLearnAnswer(…, { recall: true, hinted })` keeps recall totals
  (`recallAnswered`/`recallCorrect`) out of `answered`/`correct` and `history`.
  Use `practised` where "has worked on this grade" is meant.

### Daily plan (`js/learning/plan/`)

The きょう card. All three modules are pure; `app.js` feeds them (`planNumbers()`, `startPlanStep()`).

- `studyStep()` names what the time on screen counts for, null for nothing (home, summary, Settings open). `updateStudyTimer()` must run
  whenever that changes; `showScreen()`, Settings and `visibilitychange` do it. Time is saved there and about once a
  minute (`days`, by local `YYYY-MM-DD`). `take()` gives one part per local day; pass its `at` on to `addStudyTime()`.
- `checkPlanOffer()` runs between two cards and shows the bar that offers the next step at the time goal. It must never
  interrupt the round. `noWordsFor` keeps Read off while no word of the data uses the known kanji.
- A plan round is a normal session with `state.planStep` set, and `state.roundLimit` where the round size
  isn't the setting. Anything else that fills `state` for a round must reset both, as `openLookup()` does.
- "Review" means due and first met before today (`isOldDue()`), so missing a new kanji doesn't reopen step 1.

### Adaptive Distractor Generator (`js/learning/distractors/`)

Picks *which wrong answers* appear alongside the correct reading, via the
same pattern: `DistractorGenerator` → builds a candidate pool from the
current grade/mode's other items → `SimilarityFeatures.compute()` (pure
feature extraction: reading similarity, first-mora match, this learner's
past confusions on this exact question, meaning overlap, etc.) →
`DistractorStrategy` (default: `WeightedDistractorStrategy`, config in
`DistractorConfig.js`) → top N unique readings. `DistractorConfig.weights`
and `selection.maxCandidates` matter more than they look — see README's
"Known bug fixed: distractor diversity collapse" for why `maxCandidates`
must exceed the largest real data pool (~560 candidates at grade 9).

Kanji mode (`buildKanjiQuestion()` in `app.js`) never asks "how is this bare
kanji read?": it only asks bare questions
(options filtered by `question.readingType` using `data/reading-types.json`).
Taught readings (`taughtReadings()`: `PRIMARY_READING_OVERRIDE` / first-listed,
plus its stem) come first; once the kanji has been answered correctly, its
other readings are asked ~half the time, as the book teaches them on later
pages. There is no word-in-context question. `question.otherReadings`
keeps the target's own readings out of a bare question's distractors, including right ones the grade file
leaves out (`data/other-readings.json`). Reverse/Learn still use `primaryReading()`.
`UNASKED_READINGS` lists readings in the data that kanji mode must neither ask nor offer: read
`askedReadings(entry)`, not `entry.readings`, when building a question.
Re-run `scripts/build-reading-types.py` and `scripts/build-other-readings.py` when the submodule's grade files change.
The bare question's reveal also shows up to two look-alike kanji (`renderSimilar()`, data from
`data/similar-kanji.json`, built by `scripts/build-similar-kanji.py` — re-run it too): neighbours the
learner has answered correctly, or whose reading they just picked wrongly.

Both engines follow the same extension recipe: add a new strategy module,
add its `<script>` tag before `js/app.js`, point the relevant `Config.js` at
it — no changes needed to `QuestionSelector.js` / `DistractorGenerator.js`
themselves.

Quiz reveals in kanji/reverse mode show at most two example words, each using the asked reading
(`quizExamples()`), from `data/reading-examples.json`, keyed by the reading exactly as in the grade file.
Re-run `python3 scripts/build-reading-examples.py ~/JMdict_e` when the submodule's grade files change.

The parts line (`renderKanjiComposition()`) labels each part from `data/kanji-parts.json`. Meanings follow
the `showMeaning` setting; the sound clue (a part sharing the asked reading) is only added once
`state.lastAnswer` is set or in Learn mode, because it gives the answer away. Labels are hand-written in
`scripts/build-kanji-parts.py`; re-run it when the submodule's grade or stroke-order files change.
Where KanjiVG's top level is unnamed or incomplete, the same file's `parts` gives the split by stroke number
(`HAND` in the script, else nested groups). Always pass it to `kanjiComponentParts()`/`parseKanjiComposition()`,
so the glyph's colors and the line below it agree.

### Stroke-order animation (kanji mode)

`renderKanjiPrompt()` in `app.js` picks between an animated KanjiVG
stroke-order SVG and the plain character, gated on the `strokeAnimation`
setting (default on) — shared by `renderQuestion()` and the Settings
toggle's `change` handler, so flipping the setting mid-question redraws the
kanji already on screen (safe either before or after answering: neither
state gives away the reading being quizzed).

When the setting is on, `renderKanjiPrompt()` deliberately leaves
`#quiz-kanji` empty rather than setting the plain character first —
`renderKanjiStrokeOrder()` (data at `vendor/kanji-data/stroke-order/kanjivg/`,
jōyō kanji only, guarded by `renderGen` the same way the speech-synthesis
callbacks are) is the only thing that ever writes to it in that path, writing
either the fetched SVG or, on a fetch miss, the plain character as a genuine
fallback — never both in sequence. Don't reintroduce a synchronous
`el.quizKanji.textContent = q.text` ahead of that call; it would bring back
a flash of the plain character right before the SVG replaces it.

The SVG is click-to-replay (`animateStrokeOrder(svg)` re-runs on click, no
visible hint text — `cursor: pointer` is the only affordance), which is
exactly what bit auto-advance-off mode once already: `onContinueClick`
(armed whenever `state.awaitingContinue` is true) advances on *any* document
click, so a tap meant only to replay the animation — or to open/use
Settings — also satisfied it and silently skipped to the next question.
Both are excluded by target (`#quiz-kanji`, `#settings-overlay`) in
`onContinueClick`. Any future interactive element added inside the quiz card
during the reveal needs the same exclusion, or it inherits this bug.

### Data lives in a submodule

`vendor/kanji-data` (submodule, https://github.com/bagustris/kanji-data)
holds this app's data, organized there by data domain rather than by app:
`kanji/kyoiku-gradeN.json`, `words/kyoiku-wordsN.json`,
`sentences/kyoiku-sentencesN.json`, and the maintenance tools under
`scripts/kyoiku/`. `MODE_FILE` in `app.js` maps each quiz mode to its
`{dir, prefix}` pair — run `git submodule update --init` after cloning, or
`loadData()`'s `fetch()` calls 404. Because the live site fetches this at
runtime (not a pre-generated committed copy), GitHub Pages deploys via
`.github/workflows/deploy-pages.yml` (explicit `submodules: true` checkout)
instead of the classic branch-deploy source, which does not check out
submodules — don't switch Pages back to "deploy from a branch" without
first moving the data back to a plain committed directory.

### Data shape

`data/gradeN.json` (kanji mode): `{ "kanji": "口", "readings": ["くち", "コウ"], "meaning": "..." }`
**Reading script is meaningful, not cosmetic**: on'yomi are written in
katakana, kun'yomi in hiragana, with a `.` marking the okurigana boundary
(`なが.い`, rendered with the tail greyed by `readingHTML()`). That is the stored form;
*display* of on'yomi is katakana only from grade 3 (`displayReading()`, `EARLY_GRADE_MAX`) — grade 1–2
kanji show everything in hiragana, as the drill book does. Anything
comparing or deduping readings must therefore fold the two kana scripts
together first (`readingKey()` in `DistractorGenerator.js`, `foldReading()`
in `SimilarityFeatures.js`) — キョウ and きょう are one spoken answer, and
offering both as choices marks a correct reader wrong. Word and sentence
files stay in plain hiragana (furigana always is).

`data/wordsN.json` (word mode): same shape but `"word"` instead of `"kanji"`,
plus an optional `examples: [{sentence, translation}]` (up to 2, attached
whenever a sentence's `target` exactly matches the word — see
`vendor/kanji-data/scripts/kyoiku/augment-words.js`), rendered in word mode's
answer-reveal panel the way kanji mode renders its own `examples`. The word
pool also includes inflected (okurigana) forms like 買う/食べる, generated
by that same script from each kanji's own `examples` where the word is that
kanji plus a kana-only suffix — coverage follows whatever the kanji dataset
already has, so not every kanji has one.
`readings` is almost always length 1; a few (notably 一〜十) carry two. Grade
files 1–6 are the official Kyōiku set; 7–9 are junior-high kanji, editorially
curated (not copied from an official answer key) — see README's "Progress
tracking" / data section before assuming a reading is wrong.

### Progress/settings storage keys

- `kanji-drill-progress` — per-question stats, per-grade totals, answer
  history, per-question confusion counts (used by both engines above).
- `kanji-drill-days` — study time by day, and the times of the last restore and resets.
- `kanji-drill-recent` — the last 200 answers with what each changed, to put a late save in its place. May be lost.
- `kanji-drill-unsaved:<id>` — changes a closing tab couldn't save; taken over by the next save.
- `<key>.before-restore` — the record the last restored backup replaced. `<key>.damaged` — one that couldn't be parsed.
- `kanji-drill-settings` — `showMeaning`, `roundSize`, `playAudio`,
  `autoAdvance`, `showExamples`, `strokeAnimation`, `studyMode`
  (`quiz`, `learn` or `recall`), and others (see `DEFAULTS`).

Both are versioned, defensively-parsed JSON blobs (see `load()` in each
file) — preserve that pattern (never assume a key exists) when extending
either shape, since older localStorage data must keep loading without a
migration step.
