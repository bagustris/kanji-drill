#!/usr/bin/env python3
"""Build data/similar-kanji.json: for each grade 1-9 kanji, up to 5 look-alike
kanji, ranked by shared components (Jaccard >= 0.5 over the `radicals` column of the
submodule's kanji_n1..n5.csv; at least 2 shared). Candidates from the same or an
earlier grade rank first. Each entry is
  [kanji, grade, shownReading, gloss, [allReadings]]
so the app can show it without loading that kanji's grade file. shownReading is
the primary reading (PRIMARY_READING_OVERRIDE in js/app.js; on'yomi in
katakana from grade 3 on, hiragana for grade 1-2 as in the drill book).
Run from the repo root after updating the submodule."""
import csv, json
K = 'vendor/kanji-data/kanji/'
rad = {}
for n in range(1, 6):
    for r in csv.DictReader(open(f'{K}kanji_n{n}.csv')):
        rad[r['kanji']] = set(r['radicals'].split())
types = json.load(open('data/reading-types.json'))
kata = lambda s: ''.join(chr(ord(c) + 0x60) if 'ぁ' <= c <= 'ゖ' else c for c in s)
fold = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
full = lambda r: fold(r.strip('-'))
# Read from js/app.js so the two can't drift.
import re
src = open('js/app.js', encoding='utf-8').read()
EARLY = int(re.search(r'const EARLY_GRADE_MAX = (\d+);', src).group(1))
block = re.search(r'const PRIMARY_READING_OVERRIDE = \{(.*?)\};', src, re.S).group(1)
OVERRIDE = dict(re.findall(r"(\S):\s*'([^']+)'", block))
info = {}
for g in range(1, 10):
    for e in json.load(open(f'{K}kyoiku-grade{g}.json')):
        k = e['kanji']
        # the data writes on'yomi in katakana, the override table is hiragana
        p = next((r for r in e['readings'] if fold(r) == OVERRIDE.get(k)), e['readings'][0])
        if types[k].get(p) == 'o': shown = kata(p) if g > EARLY else fold(p)  # grades 1-2 stay hiragana
        else: shown = p
        gloss = e['meaning'].split(',')[0].strip()
        info[k] = (g, shown, gloss, sorted({full(r) for r in e['readings']}))
# Pairs the drill book itself flags on its まちがえやすいかん字 pages (grade 1-2).
# Pinned ahead of the component ranking, in both directions.
BOOK_PAIRS = ['木本', '王玉', '貝見', '日目', '学字', '人入', '大犬', '村林']
pinned = {}
for a, b in BOOK_PAIRS:
    pinned.setdefault(a, []).append(b)
    pinned.setdefault(b, []).append(a)
out = {}
for k, (g, *_rest) in info.items():
    mine = rad.get(k, set())
    cands = []
    for o, (og, *_r) in info.items():
        if o == k: continue
        shared = len(mine & rad.get(o, set()))
        if shared < 2: continue
        j = shared / len(mine | rad[o])
        if j < 0.5 or (shared < 3 and min(len(mine), len(rad[o])) < 3): continue
        cands.append((0 if og <= g else 1, -j, og, o))
    cands.sort()
    ranked = pinned.get(k, []) + [o for *_x, o in cands if o not in pinned.get(k, [])]
    if ranked:
        out[k] = [[o, info[o][0], info[o][1], info[o][2], info[o][3]] for o in ranked[:5]]
json.dump(out, open('data/similar-kanji.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'kanji with neighbours')
