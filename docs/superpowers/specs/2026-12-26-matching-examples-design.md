# Matching example words and a pinned つづける

**Why:** the learner should see the reading just quizzed inside a real word, then move on without scrolling.

**Goals**
- After answering in kanji or reverse mode, show 1–2 example words in which the quizzed kanji has the quizzed reading.
- つづける is visible without scrolling, and covers no reveal content.

**Non-goals:** Learn mode keeps all its examples; word mode keeps its sentences; `vendor/kanji-data` is not changed.

**Constraints:** no build step or dependencies; a new data file must be in `sw.js` `CORE_ASSETS`; JMdict must be credited (EDRDG, CC BY-SA 4.0); generate from the submodule commit this repo records.

**Approaches**
- *Chosen:* `scripts/build-reading-examples.py` writes `data/reading-examples.json`, like the other generated files in `data/`. One PR; other apps do not get the data.
- Add the words to `kanji-data`: shared, but needs a second PR and a submodule bump.
- Trim the reveal panels rather than pin the button: cannot guarantee a fit on small phones.

**Decided**
- Existing matching examples come first, then generated ones, two at most.
- Generated words are common and short where possible, and the kanji itself must carry the reading.
- A reading with no such word shows none; never show a word with another reading. List these for the user.

**Left to the builder:** ranking details, file shape, CSS.
