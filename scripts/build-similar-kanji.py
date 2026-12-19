#!/usr/bin/env python3
"""Build data/similar-kanji.json: for each grade 1-9 kanji, up to 5 look-alike
kanji, ranked by shared components (Jaccard >= 0.5 over the `radicals` column of the
submodule's kanji_n1..n5.csv; at least 2 shared). Candidates from the same or an
earlier grade rank first. Each entry is
  [kanji, grade, shownReading, gloss, [allReadings]]
so the app can show it without loading that kanji's grade file. shownReading is
the first-listed reading (on'yomi in katakana), with the 生/学 overrides.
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
OVERRIDE = {'生': 'せい', '学': 'がく'}
info = {}
for g in range(1, 10):
    for e in json.load(open(f'{K}kyoiku-grade{g}.json')):
        k = e['kanji']
        p = OVERRIDE.get(k, e['readings'][0])
        shown = kata(p) if types[k].get(p) == 'o' and g > 2 else p  # grades 1-2 stay hiragana
        gloss = e['meaning'].split(',')[0].strip()
        info[k] = (g, shown, gloss, sorted({full(r) for r in e['readings']}))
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
    if cands:
        out[k] = [[o, info[o][0], info[o][1], info[o][2], info[o][3]] for *_x, o in cands[:5]]
json.dump(out, open('data/similar-kanji.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'kanji with neighbours')
