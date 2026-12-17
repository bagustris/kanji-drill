#!/usr/bin/env python3
"""Build data/reading-types.json: for each kanji in the grade 1-9 files, tag
every reading as 'o' (音読み) or 'k' (訓読み), keyed by the reading string
exactly as it appears in the grade file. Source: kanji_metadata.json
(readings_on / readings_kun), too big (5.5 MB) to ship, so only the tags for
our ~2,100 kanji are kept. Run from the repo root after updating the submodule."""
import json
K = 'vendor/kanji-data/kanji/'
meta = json.load(open(K + 'kanji_metadata.json'))
fold = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
core = lambda r: fold(r.split('.')[0].strip('-'))
ON_FALLBACK = {'どん', 'しつ'}  # in the grade files but not in the metadata
out = {}
for g in range(1, 10):
    for e in json.load(open(f'{K}kyoiku-grade{g}.json')):
        md = meta.get(e['kanji'], {})
        ons = {core(x) for x in md.get('readings_on', [])}
        kuns = {core(x) for x in md.get('readings_kun', [])}
        tags = {}
        for r in e['readings']:
            c = core(r)
            if '.' in r: t = 'k'
            elif c in ons and c not in kuns: t = 'o'
            elif c in kuns and c not in ons: t = 'k'
            elif c in ons: t = 'o'
            else: t = 'o' if c in ON_FALLBACK else 'k'
            tags[r] = t
        out[e['kanji']] = tags
json.dump(out, open('data/reading-types.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'kanji')
