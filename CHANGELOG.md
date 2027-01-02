# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Starting after 1.3.0, this project uses [Calendar Versioning](https://calver.org/)
(`YYYY-MM-DD.N`: the release date plus a counter, `.1` for the first release
merged that day, `.2` for the next, ...) instead of semantic versioning. Versions
are stamped automatically when a PR is merged to `main` (see
`scripts/bump-version.py`); describe your change under `## [Unreleased]`.

The version shown in the app's Settings → About panel is read from the latest
entry below (see `loadAppVersion()` in `js/app.js`), so this file is the single
source of truth for the app version.

## [2027-01-02.5]

### Added
- きょう: in a long review or reading round, a bar offers the next step once the
  step's 6 or 4 minutes are reached. Keep answering to stay.

### Fixed
- きょう: Read no longer returns to the home screen again and again when your kanji are
  in no word of their grade. It looks in all grades, and says so if there are none.
- Study time around midnight counts for the day it was spent on, and an open home
  screen starts the new day by itself.
- The calendar reminder keeps the time you asked for when the clocks change.

## [2027-01-02.4]

### Added
- A bar at the top when answers can't be saved (storage full or blocked), with a
  button to save a backup, and one on the home screen when a new version is ready.

### Fixed
- Progress is no longer lost when the app is open in several tabs, when one of them
  still runs an older version, or when a backup is restored meanwhile.
- When storage is full or can't be read, answers stay for the session and are saved
  as soon as that works again. Saved progress is never replaced by an empty record.
- A save that is tried again late no longer undoes newer answers, notes or a newer
  start after a reset in another tab.
- A backup holds what a closed tab left unsaved, and nothing twice.
- A backup with a date that doesn't exist is refused.

## [2027-01-02.3]

### Added
- The きょう card shows what you did today: new kanji, kanji reviewed,
  words and sentences, and says when you reach 15 minutes.

### Changed
- Ordinary Words and Sentences rounds count for the plan's reading step.
- Once the daily plan is done, its steps fold away under ステップを見る.
- With Study mode set to まなぶ, the plan's review step hides the answer until you
  ask for it (思い出す).

## [2027-01-02.2]

### Added
- きょう card on the home screen: a daily plan of about 15 minutes (review, 5 new
  kanji, reading), the minutes studied today and the last 7 days.
- 毎日のお知らせ: adds a daily reminder to your calendar.

## [2027-01-02.1]

### Added
- After a round, つづける shows how many questions of the grade are left and goes
  on with them. Once all have been seen, the summary says so.
- もう一回 now repeats the same questions, as practice that isn't recorded. It
  used to start a new round, which つづける does now.
- つづける, →, Enter or Space skip the wait before the next question.

### Changed
- Auto-advance moves on after at least 2.5 seconds instead of 5 when examples or
  look-alikes are shown. Playing an example sentence stops it, so the sentence
  is heard to the end.
- New kanji held back because they look like one met today now come before
  repeats of kanji already seen, so a grade can be finished in one day.

## [2026-12-30.1]

### Added
- Reviews due today: the ふくしゅう button counts them (きょう 12問) and the
  suggestion on the home screen puts them before a new grade.
- Backup (Settings → バックアップ): 保存 saves progress, settings and おぼえ方 to a
  file, 読み込む restores them, also on another device.
- The phone's Back button closes Settings or goes back to the home screen instead
  of leaving the app.

### Changed
- Reviews are due by calendar day, not 24 hours after the last answer.
- Answering a question again before it is due no longer pushes its next review
  weeks away.
- ふくしゅう only asks questions you have already answered, never new ones.
- Progress by grade counts different kanji, not answers, so percentages (and some
  マスター marks) drop. Nothing you learned is lost.
- Kanji mode no longer asks or offers readings outside the 常用漢字表 that no
  school book teaches (号 さけぶ, 県 かける, 銀 しろがね). Learn mode and search
  still show them.
- English search puts whole meanings first: "ear" opens 耳, not 学 (learning).
- Opening Settings on an answered question stops it from moving on by itself.

### Fixed
- Right readings that a grade's list leaves out (温 あたためる, 変 かえる) are no
  longer offered as wrong choices, nor equally right kanji in reverse mode
  (はやい "fast": 速 and 早).
- Grade 1-2 kanji never show on'yomi in katakana: search results didn't follow
  this, nor quiz choices when the list of reading types failed to load.
- A pass with a hint before the due day no longer puts the review off.
- にがて no longer crashes when no weak spot is left or the word was removed from
  the app. Removed words no longer count as weak, due or practised.
- Starting a review with a lot of saved progress, or a 全部 round, no longer
  freezes the page.
- Learn mode: a double tap or a held key grades only one card, and the arrow keys
  work.
- Starting a second round while the first is still loading no longer mixes them.
- Stroke-order drawings already seen stay available offline after an update.
- 学校 is no longer in both grade 1 and 2 words, 卓 shows 食卓 instead of a wrong
  reading of 卓見, and the broken sentence for 分かつ is gone.
- Crude example words (such as 売春 on the grade 2 kanji 春) are replaced: 春分の日,
  青春.

## [2026-12-29.3]

### Fixed
- Kanji parts (なりたち): 329 kanji that showed no parts (営, 学, 強, 右) now
  show them, and incomplete ones (直, 事) now cover every stroke. Each part has
  its own color in the kanji and in the line below it, up to six.

## [2026-12-29.2]

### Fixed
- Removed 王さま and お祭り from word mode; they repeated 王様 and 祭り.

## [2026-12-29.1]

### Added
- 1,714 more words in word mode, mostly in grades 1-6. Words without a natural
  example sentence show none.

## [2026-12-27.3]

### Added
- Recall mode (思い出す, in Settings → モード): no choices. Reveal the answer, then
  grade yourself. Shown apart from quiz accuracy.
- Meaning practice for kanji and words. Optional, each with its own progress and
  review schedule.

### Fixed
- The 1–4 key hints on the self-grading buttons sit on their buttons again.

## [2026-12-27.2]

### Added
- The parts of a kanji show their meaning (氵 water + 青 blue).
- After answering, a part with the reading just asked is marked as a sound clue
  (青 セイ in 清).

## [2026-12-27.1]

### Added
- Recall first: the choices stay hidden until you tap 見る (setting, on by
  default). Answer time is measured up to that tap.
- A memory hook: after a miss, write your own story for the kanji or word. It
  comes back on the next miss and as a weak-spot clue.

### Changed
- A weak spot clears only after correct first answers on 3 different days.
- A new kanji waits for another day if a look-alike of it is new today.

## [2026-12-26.1]

### Added
- Nearly every kanji reading now has example words, including grades 7–9.

### Changed
- Kanji and reverse quizzes show at most two example words, always using the
  reading just asked.
- つづける stays on screen after answering, without scrolling down.

## [2026-12-24.1]

### Added
- A missed question comes back three questions later, until answered right.
- Weak spots in kanji and word mode show a clue before answering.

### Changed
- A wrong answer waits for つづける, even with auto-advance on, and shows the
  kanji's parts and examples.
- Due reviews are asked before new questions.

## [2026-12-20.1]

### Changed
- Grades 1-2: book-only readings, hiragana on'yomi, book look-alike pairs

## [2026-12-19.1]

### Added
- **Check for updates** button in Settings, below Install: re-checks for a new
  release, installs it and reloads, instead of waiting for the next visit.
- Release versions are now `YYYY-MM-DD.N` and are stamped automatically on merge
  to `main` (CHANGELOG, service-worker cache version, About panel).

### Changed
- Kanji mode asks the reading the 光村 drill book teaches first (木 き, 日 ひ,
  金 かね, 出 で.る, 入 はい.る, 先 せん); other readings are asked as bare
  questions once the kanji is answered correctly. Word-in-context questions are
  removed from kanji mode, so the spoken reading is always the kanji's own.
- The Learn card lists the book's reading first.

### Fixed
- The kanji composition hint no longer shows `CDP-XXXX` codes (components with no
  Unicode character are replaced by their sub-components).

## [2026-12-14]

### Fixed
- Updating this app no longer deletes the offline caches of other apps on the same
  site; only this app's old caches are removed.

## [2026-09-22]

### Added
- **にがて (weak-spot-only) review** — a second button next to ふくしゅう that
  drills only the kanji/words you keep missing (seen ≥ 3 times, right less
  than half — the same *leech* bar already used for the にがて badge and
  extra scaffolding), instead of the full cumulative pool. Disabled with a
  count until you have at least one. Works under both クイズ and まなぶ
  (Settings → モード), and stays in step with any leech cleared or newly
  created mid-round, including on もう一回/Retry.
- **Recommendation banner** — a single "what to do next" nudge above the
  grade grid, computed by a new `RecommendationEngine`
  (`js/learning/recommendation/`): a struggling grade (accuracy < 50%) first,
  then a にがて backlog, then the next grade to start, then a "start here"
  welcome for a brand-new learner, and a maintenance-review suggestion once
  everything looks solid. Tapping it just clicks whichever existing button
  (a grade, にがて, or ふくしゅう) it's pointing at.
- **なりたち (kanji composition hint)** — kanji mode now shows what a kanji
  is built from (林 → 木 + 木, 明 → 日 + 月), parsed from the KanjiVG file
  already fetched for stroke-order animation rather than any new data source
  (verified against all 2,136 grade 1-9 kanji). Shown up front rather than
  gated on answering — the kanji glyph is already the visible prompt, so this
  reveals nothing about the reading being quizzed. Toggle in Settings
  (**なりたちを表示**, on by default); kanji with no useful top-level
  decomposition (or none at all) show nothing.

### Changed
- Learn mode's revealed reading is smaller and no longer bold (was 2rem
  bold, matching reverse mode's kanji-headword reveal even though it's just
  a reading) — reverse mode's own kanji reveal is unaffected.
- The ふくしゅう button no longer shows an English "Quiz" gloss now that
  にがて sits right next to it as a second button.

## [2026-09-08]

### Changed
- Kanji readings now say what kind of reading they are, the way a 漢字辞典
  does: on'yomi (音読み) are written in katakana (圧 → アツ), kun'yomi
  (訓読み) stay in hiragana (永 → なが.い). All 2,136 kanji across grades 1-9
  were reclassified against KANJIDIC2 rather than by hand — 2,107 readings
  rewritten. The handful that no dictionary classifies as either, because
  they're really whole words (好 す.き, 亡 な.くなる, 踊 おど.り and three
  more), stay in hiragana.
- Okurigana in a reading is now grey instead of accent-red (永: なが**い**).
  It's context rather than the part being learned, so it recedes next to the
  kanji-derived core of the reading. Eleven kun'yomi also had their okurigana
  boundary corrected to the 常用漢字表 position (後 うしろ → うし.ろ, 交
  まじ.る → ま.じる, 向 むか.う → む.かう, 確 たしか.める → たし.かめる,
  混 まざ.る → ま.ざる, 暮 くら.す → く.らす, 入 いり → い.り, ...).

### Added
- 12 readings that the data's own example words already used but that the
  kanji entry itself didn't list (遊 ユ from 遊山, 帯 お.びる from 帯びる,
  冊 サク from 短冊, ...), recovered by segmenting each example word's reading
  against KANJIDIC2 and keeping only the reading actually used in it. Grades
  1-2 are deliberately untouched: nothing was added there, only rewritten
  into the on/kun kana convention.
- Meanings and readings for grades 1-6 were cross-checked against
  [Wikipedia's Kyōiku kanji list](https://en.wikipedia.org/wiki/Ky%C5%8Diku_kanji).
  No meaning needed changing (every difference was a synonym — "big"/"large",
  "die"/"death"), and every reading in the data is attested there or in
  KANJIDIC2.

### Fixed
- A distractor that is a homophone of the correct answer in the other kana
  script (きょう offered against a correct キョウ) can no longer appear as an
  answer choice, and two choices that differ only by script no longer count
  as distinct. Reading similarity is likewise measured on the folded kana, so
  the on/kun script split doesn't make the distractor engine think キョウ and
  きょう are unrelated sounds. Sentence mode's furigana and word mode's
  readings stay hiragana throughout, as furigana in Japanese text always is.

## [2026-09-07]

### Fixed
- Word mode no longer quizzes an inflected word's full reading (e.g. 早める
  -> はやめる). The word's own okurigana was already written out in the
  prompt, so any option ending in a different kana suffix (早まる's はやまる,
  早口's はやくち) could be eliminated on sight without knowing 早's actual
  reading — only the option matching what was already on screen made sense.
  The kanji part is now shown highlighted in red (matching sentence mode's
  own target highlight, and inspired by ../wanikanji's compound-context
  glyph), the trailing okurigana stays plain text right after it, and only
  the kanji-part reading (はや) is quizzed — the full reading is still shown
  on the Learn-mode flashcard reveal, spoken by TTS, and listed in the round
  summary, just not offered as an eliminable multiple-choice answer.
- Word mode's example sentences (れい文) now actually appear on the answer
  reveal with **答えた後に例を表示 / Show example after answering** on. The
  rendering code was correct all along; `vendor/kanji-data` was pinned to a
  commit predating `augment-words.js`, so every word entry the app loaded
  had no `examples` field (and grade 1 served 80 words instead of the 106
  advertised on the home screen). Bumping the submodule brings 100% example
  coverage across all nine grades.
- Settings dialog: scrolling it on a phone no longer reloads the page. The
  overlay is now its own scroll container (`overflow-y: auto` +
  `overscroll-behavior: contain`), so a swipe over the settings panel stops
  at the dialog instead of chaining to the document and triggering Android
  Chrome's pull-to-refresh; `overscroll-behavior-y: contain` on the page
  itself suppresses the same gesture on every other screen. The panel is
  also centred with `margin: auto` rather than flex `align-items: center`,
  so its top is reachable when it is taller than the viewport instead of
  being clipped off screen.

## [2026-09-06]

### Added
- Added learning mode for kanji.

### Fixed
- Readings fixed to match elementary school (kyōiku) reading lists.

## [1.3.0] - 2026-08-27  

### Added
- Settings toggle **筆順アニメーション / Stroke-order animation** (on by
  default) for the animated kanji-mode prompt, falling back to the plain
  character when it's off.
- Tapping the app title (漢字ドリル) now goes home from any screen.
- Word mode's pool now includes inflected (okurigana) words like 買う, 急ぐ,
  飲む, 食べる, alongside its existing compound words (熟語) — generated from
  each kanji's own example words wherever the word is that kanji plus a
  kana-only suffix (`vendor/kanji-data/scripts/kyoiku/augment-words.js`).
- Word mode now reveals an example sentence (れい文) on the answer reveal,
  the same way kanji mode reveals example words — attached whenever a
  sentence's target exactly matches the word.
- Reverse mode now also reveals example words on the answer reveal, reusing
  the same kanji-file `examples` data kanji mode already shows.
- Every word now has an example sentence on the answer reveal (100%
  coverage, up from ~62%): `augment-words.js`'s exact-target match now
  checks every grade (not just a word's own) and falls back to the Tanaka
  Corpus, and a new `generate-filler-sentences.js` mechanically templates a
  plain sentence for any word still left over, from the word and its own
  meaning gloss.

### Changed
- Settings toggle **この漢字を使うことばを表示 / Show words that use this
  kanji** renamed to **答えた後に例を表示 / Show example after answering**,
  since it now also controls word mode's example sentence and reverse mode's
  example words.
- Okurigana words (買う, 食べる, ...) are now ordered ahead of compound words
  in word mode's pool, so a new learner actually meets them first — the
  question selector's tie-break made array order equivalent to learning
  order, and they were previously appended to the end where they rarely
  surfaced.
- The exact kanji/word being quizzed is now highlighted in red within its
  example (word list or sentence), matching how sentence mode already
  highlights its own target; the example text itself is no longer bold.
- The kanji-mode prompt (both the animated stroke-order SVG and the plain
  character) is noticeably bigger: 5rem/7rem → 6rem/8.5rem on mobile,
  6rem/8.5rem → 7.5rem/10rem at the ≥480px breakpoint.
- Reworked the color system for consistency and contrast: introduced
  `--accent-ink` (accent used as foreground text/glyph color — kanji prompt,
  readings, links, active-state labels — with its own lighter dark-mode
  value, since the plain `--accent` red read at only ~3:1 contrast as text on
  the dark background) and `--muted` (one token for the secondary/English
  sub-label gray used throughout, replacing 33 separate hardcoded copies of
  the same color, also retuned per-theme for WCAG AA contrast).
- "Words that use this kanji"'s English sub-label now sits below the
  Japanese label, matching how every other bilingual label in the app is
  laid out (it previously sat inline to the right, the one inconsistent
  case).

### Fixed
- Every kanji-mode question briefly flashed the plain character before the
  animated stroke-order SVG popped in over it. `renderKanjiPrompt()` now
  leaves the prompt blank while the SVG loads instead of showing the plain
  character first — the plain character only ever appears as a genuine
  fallback (animation off, or this kanji has no stroke data), never as a
  transitional state before the animation.
- Tapping the animated kanji to replay its stroke order — or opening/using
  Settings — while a revealed answer was waiting for a manual "tap to
  continue" (auto-advance off) silently skipped straight to the next
  question instead. `onContinueClick` now ignores clicks on `#quiz-kanji`
  and `#settings-overlay`.

### Removed
- The "タップしてもう一度 — Tap to replay" hint text under the animated
  kanji. Tapping it still replays the stroke-order animation (`cursor:
  pointer` is now the only affordance for that) — only the visible hint
  text was removed.

## [1.2.0] - 2026-08-26

### Changed
- Kanji, word, and sentence data now lives in the shared
  [kanji-data](https://github.com/bagustris/kanji-data) repo (added as the
  `vendor/kanji-data` submodule, organized there by data domain —
  `kanji/`, `words/`, `sentences/` — rather than by app) instead of this
  app's own `data/` directory, so the same JMdict/Kanji Alive-backed
  dataset can be reused by other apps in the family. Deployment switched
  from GitHub Pages' classic "deploy from branch" to a GitHub Actions
  workflow (`.github/workflows/deploy-pages.yml`), since the live site now
  fetches data straight out of the submodule and the branch-deploy
  pipeline doesn't check out submodules.
- Auto-advance can now be combined with "Show words that use this kanji"
  instead of being force-disabled while it's on. The timed pause is held to
  at least 5 seconds whenever the example-word list is showing, giving
  enough time to read it before the quiz moves on.
- Example words on the answer reveal are shown slightly larger, since they
  were hard to read on mobile. Each row now wraps as a whole instead of
  breaking a 熟語 mid-character when it doesn't fit a narrow screen.

### Added
- Kanji-mode quiz prompts now show an animated stroke-order diagram (from
  KanjiVG data mirrored into kanji-data) instead of a static character —
  in the app's accent red, larger than the old plain-character size, and
  drawn in twice as fast as a typical stroke-order reference diagram since
  this is a quiz prompt, not a lookup view. Tap/click it to replay. Falls
  back to a plain accent-red character (not bold — a bold system-font
  glyph next to the KanjiVG brush-stroke look read as two mismatched
  fonts) for kanji without stroke data. Word, sentence, and reverse-mode
  prompts are unchanged.
- A second example sentence for every kanji in sentence mode (grades 1-9), each
  using a different common word for the same kanji so it appears in two
  contexts (e.g. 出 via 出発 and 出かける). Sentence counts roughly double per
  grade. New `validate-sentences.js` (now in the kanji-data submodule's
  `scripts/kyoiku/`) checks the structural invariants (target is a
  substring of its sentence, readings are valid kana, sentences are unique
  per grade, the second word differs from the first).

## [1.1.1] - 2026-08-12

### Fixed
- Sentence mode now reads the whole example sentence aloud instead of only the
  target kanji's reading, so the audio matches the sentence shown on screen.

## [1.1.0] - 2026-08-11

### Added
- Example words ("この漢字を使うことば / Words that use this kanji") revealed on
  the kanji-mode answer, backfilled for ~1,230 kanji from the
  [Kanji alive](https://kanjialive.com) dataset (CC BY 4.0) via the new
  `tools/fetch-examples-kanjialive.js`; attribution added to `CREDITS.md`.
- Settings toggle **この漢字を使うことばを表示 / Show words that use this kanji**
  (on by default) to hide that panel.

### Fixed
- Auto-advance could hang forever on browsers whose speech-synthesis engine
  silently accepts an utterance but never fires `onend`/`onerror` (notably some
  older Android/Chrome builds): with audio on, the advance waited on a speech
  callback that never arrived. `js/audio.js` now falls back to a length-based
  timeout so the reading always resolves.

### Changed
- Auto-advance is now suppressed whenever "Show words that use this kanji" is
  on — its timed pause is sized for the reading alone and would cut the example
  list off before it can be read. The Settings toggle is disabled in that case
  and the quiz waits for a manual continue; the underlying auto-advance
  preference is preserved and resumes once examples are turned back off.

## [1.0.0] - 2026-08-09

### Added
- Multiple-choice reading quiz for the 1,026 Kyōiku kanji (grades 1–6) plus
  junior-high kanji (grades 7–9), with an adaptive distractor engine that ranks
  wrong answers by reading/meaning similarity and past confusions.
- Sentence reading quiz (grades 1–2) and reverse quiz (逆引き: reading + meaning
  → kanji), the latter tracked as its own spaced-repetition skill.
- Optional spoken readings (読み上げ) via the browser's speech synthesis, and
  auto-advance (自動で次へ) with a length-adaptive reveal pause.
- Adaptive learning engine (spaced repetition with per-kanji intervals, answer
  latency awareness, leech scaffolding for weak spots) and cumulative review
  (ふくしゅう) pooling every studied grade.
- Progress dashboard and per-question/per-grade history in `localStorage`.
- Installable, offline-capable PWA via a precaching service worker.
- Settings panel (show meaning, spoken readings, auto-advance, round size) and
  an About section.
