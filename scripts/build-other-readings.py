#!/usr/bin/env python3
"""Build data/other-readings.json: for each kanji in the grade 1-9 files, the
right readings its grade file doesn't list (温 あたためる), so kanji mode doesn't
offer one as a wrong choice. Source: kanji_metadata.json (KANJIDIC). Only used
to compare, so they are plain hiragana without the okurigana dot. Run from the
repo root after updating the submodule."""
import json
K = 'vendor/kanji-data/kanji/'
meta = json.load(open(K + 'kanji_metadata.json', encoding='utf-8'))
fold = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s).replace('.', '').strip('-')
# Not in the metadata: readings from the 常用漢字表, and 𠮟, which it has under 叱.
EXTRA = {'中': ['じゅう'], '速': ['はやまる'], '剝': ['はがれる'], '振': ['ふれる'], '曽': ['ぞ'], '絡': ['からめる'], '𠮟': ['しち']}
out = {}
for g in range(1, 10):
    for e in json.load(open(f'{K}kyoiku-grade{g}.json', encoding='utf-8')):
        md = meta.get(e['kanji'], {})
        known = md.get('readings_on', []) + md.get('readings_kun', []) + EXTRA.get(e['kanji'], [])
        listed = {fold(r) for r in e['readings']}
        extra = [r for r in dict.fromkeys(map(fold, known)) if r and r not in listed]
        if extra:
            out[e['kanji']] = extra
json.dump(out, open('data/other-readings.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'kanji')
