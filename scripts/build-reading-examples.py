#!/usr/bin/env python3
"""Build data/reading-examples.json: for each reading of each grade 1-9 kanji,
up to two example words in which *that kanji* carries *that reading*:
  {kanji: {reading exactly as in the grade file: [{word, reading, gloss}, ...]}}
The kanji's own `examples` in the grade files are preferred; the rest come from
JMdict (© EDRDG, CC BY-SA 4.0). A word qualifies only if its reading can be split
kanji by kanji with the target kanji taking the wanted reading, so a kana match
elsewhere in the word doesn't count. Readings with no such word get no entry and
are printed for review.

Run from the repo root after updating the submodule:
  python3 scripts/build-reading-examples.py ~/JMdict_e [kanji-data dir]
JMdict_e.gz: https://www.edrdg.org/jmdict/edict_doc.html (gunzip it first)."""
import json, re, sys
from collections import defaultdict
from functools import lru_cache
from html import unescape

if len(sys.argv) < 2:
    sys.exit(__doc__)
K = (sys.argv[2] if len(sys.argv) > 2 else 'vendor/kanji-data') + '/kanji/'
MAX_EXAMPLES = 2
# Glosses the sources get wrong: the grade file gives 空く the meaning of 開く, and
# JMdict's notes tie the main sense of もと to 元, though 本 has it too, and leave
# 併せる with the main sense of 合わせる.
GLOSS_FIX = {('空く', 'あく'): 'to become empty; to become vacant', ('本', 'もと'): 'origin; source',
             ('併せる', 'あわせる'): 'to combine; to unite'}

fold = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
is_kanji = lambda c: '\u3400' <= c <= '\u9fff' or c > '\U00020000'
# Standard jōyō forms that dictionaries mostly list under the simplified form.
VARIANT = {'𠮟': '叱', '剝': '剥', '塡': '填', '頰': '頬'}
plain = lambda s: ''.join(VARIANT.get(c, c) for c in s)

VOICED = dict(zip('かきくけこさしすせそたちつてとはひふへほ', 'がぎぐげござじずぜぞだぢづでどばびぶべぼ'))
HALF = dict(zip('はひふへほ', 'ぱぴぷぺぽ'))
# Verb ending -> the sound it takes in a compound (受ける -> うけ, 引く -> ひき).
STEM = dict(zip('うくぐすつぬぶむる', 'いきぎしちにびみり'))

grades, readings = {}, defaultdict(set)
entries = []
for g in range(1, 10):
    for e in json.load(open(f'{K}kyoiku-grade{g}.json', encoding='utf-8')):
        entries.append((g, e))
        grades[plain(e['kanji'])] = g
        readings[plain(e['kanji'])].update(fold(r) for r in e['readings'])
for k, md in json.load(open(K + 'kanji_metadata.json', encoding='utf-8')).items():
    for r in md.get('readings_on', []) + md.get('readings_kun', []):
        readings[plain(k)].add(fold(r).strip('-'))


@lru_cache(None)
def forms(kanji):
    """{sound this kanji can make in a word: {base readings it comes from}}"""
    out = defaultdict(set)
    for r in readings.get(kanji, ()):
        core, _, tail = r.partition('.')
        if not core:
            continue
        sounds = {core}
        # Okurigana may be left unwritten: 受付 うけつけ, 引力 stays いん.
        if tail:
            sounds.add(core + tail[:-1] + STEM.get(tail[-1], tail[-1]))
            if tail[-1] == 'る' and len(tail) > 1:
                sounds.add(core + tail[:-1])
        for s in list(sounds):
            if len(s) > 1 and s[-1] in 'くきちつ':
                sounds.add(s[:-1] + 'っ')
        for s in list(sounds):
            for table in (VOICED, HALF):
                if s[0] in table:
                    sounds.add(table[s[0]] + s[1:])
        for s in sounds:
            out[s].add(core)
    return dict(out)


def splits(word, reading):
    """Every way to split `reading` over `word`: lists of (char, base readings)."""
    word, reading = plain(word), fold(reading)

    def go(i, j):
        if i == len(word):
            return [[]] if j == len(reading) else []
        c = word[i]
        src = word[i - 1] if c == '々' and i else c
        if not is_kanji(src):
            return [[(c, None)] + rest for rest in go(i + 1, j + 1)] if reading[j:j + 1] == fold(c) else []
        return [[(src, bases)] + rest
                for sound, bases in forms(src).items() if reading.startswith(sound, j)
                for rest in go(i + 1, j + len(sound))]
    return go(0, 0)


@lru_cache(None)
def readings_used(kanji, word, reading):
    """Base readings `kanji` surely has in `word`: those every split agrees on."""
    used = None
    for split in splits(word, reading):
        for c, bases in split:
            if c == kanji:
                used = set(bases) if used is None else used & bases
    return used or set()


BAD_KEB = re.compile(r'<ke_inf>&(sK|iK|oK|ateji|io);')
BAD_REB = re.compile(r'<re_nokanji/>|<re_inf>')
BAD_SENSE = re.compile(r'<misc>&(vulg|derog|X|sens);')
# Usable only when a reading has nothing better (停まる, 朕).
LAST_RESORT = re.compile(r'<misc>&(arch|obs|rare|dated);|<ke_inf>&rK;')
BAD_GLOSS = re.compile(r'\b(sex\w*|rap(e|ist)|prostitut\w*|brothel|genital\w*|penis|vagina\w*|semen|ejaculat\w*|'
                       r'masturbat\w*|porn\w*|suicide|incest|lewd\w*|erotic\w*|buttocks|adulter\w*|harlot|whore|arse|underboob|nipple|fellatio|phimosis)\b', re.I)
CRUDE_WORD = 'ケツ'  # ケツが青い has a harmless gloss
tags = lambda block, tag: [unescape(x) for x in re.findall(rf'<{tag}(?:\s[^>]*)?>(.*?)</{tag}>', block, re.S)]


def tier(pri):
    if any(p in ('ichi1', 'news1', 'spec1') for p in pri):
        return 0
    return 1 if pri else 2


def spellings_noted(sense):
    """Spellings a sense's note ties it to: "esp. 空ける", "usu. written as 空く"."""
    out = set()
    for note in tags(sense, 's_inf'):
        for m in re.finditer(r'\b(?:esp|usu|oft|often|usually|especially|only)\b\.?((?: (?:written|as|with))*) ?'
                             r'([ぁ-ヿ㐀-鿿々]+(?:(?:, | or | and |/|・)[ぁ-ヿ㐀-鿿々]+)*)', note):
            out.update(re.findall(r'[ぁ-ヺー㐀-鿿々]+', m.group(2)))
    return out


def sense_for(senses, word, reading, main, spellings):
    """The first sense that holds for this spelling and reading, or None.
    An entry can group spellings that differ in meaning (開ける, 空ける, 明ける)."""
    usable = []
    for sense in senses:
        stagk, stagr = tags(sense, 'stagk'), tags(sense, 'stagr')
        if (stagk and word not in stagk) or (stagr and reading not in stagr):
            continue
        noted = spellings_noted(sense) & spellings
        if not noted or word in noted:
            usable.append((word in noted, sense))
    # A secondary spelling is best described by the sense whose note names it. A stagk
    # restriction alone is no such sign: it often marks a niche sense (眼, in go).
    if not main:
        usable.sort(key=lambda u: not u[0])
    return usable[0][1] if usable else None


by_kanji = defaultdict(list)
best_tier = {}  # word -> commonness of its most common reading
xml = open(sys.argv[1], encoding='utf-8').read()
for m in re.finditer(r'<entry>(.*?)</entry>', xml, re.S):
    entry = m.group(1)
    kebs = [b for b in re.findall(r'<k_ele>(.*?)</k_ele>', entry, re.S) if not BAD_KEB.search(b)]
    rebs = [b for b in re.findall(r'<r_ele>(.*?)</r_ele>', entry, re.S) if not BAD_REB.search(b)][:2]
    if not kebs or not rebs:
        continue
    senses = re.findall(r'<sense>(.*?)</sense>', entry, re.S)
    spellings = {tags(b, 'keb')[0] for b in kebs}
    for ki, kb in enumerate(kebs):
        word = tags(kb, 'keb')[0]
        for ri, rb in enumerate(rebs):
            restr = tags(rb, 're_restr')
            if restr and word not in restr:
                continue
            sense = sense_for(senses, word, tags(rb, 'reb')[0], ki == 0, spellings)
            glosses = tags(sense, 'gloss') if sense else []
            if not glosses or CRUDE_WORD in word or BAD_SENSE.search(sense) or BAD_GLOSS.search(' '.join(glosses)):
                continue
            kana_usually = '&uk;' in sense
            gloss = glosses[0]
            if len(glosses) > 1 and len(gloss) + len(glosses[1]) < 32:
                gloss += '; ' + glosses[1]
            if len(gloss) > 60:
                continue
            kp, rp = tags(kb, 'ke_pri'), tags(rb, 're_pri')
            t = 3 if LAST_RESORT.search(sense + kb) else tier(set(kp) & set(rp))
            best_tier[word] = min(t, best_tier.get(word, 3))
            nf = min([int(p[2:]) for p in kp if p.startswith('nf')] or [99])
            for c in set(plain(word)):
                if is_kanji(c):
                    by_kanji[c].append((t, kana_usually, ki + ri, nf, word, tags(rb, 'reb')[0], gloss))

def okurigana_fit(word, kanji, tail):
    """0: written with the asked okurigana (太る for ふと.る), 1: with its stem
    (祝い for いわ.う), 2: another word on the same stem (下り for くだ.さる)."""
    after = word.partition(kanji)[2]
    if after.startswith(tail):
        return 0
    return 1 if after.startswith(tail[:-1] + STEM.get(tail[-1], tail[-1])) else 2


out, missing, counts = {}, [], [0, 0, 0]
for g, e in entries:
    kanji, key = e['kanji'], plain(e['kanji'])
    found = {}
    for r in e['readings']:
        core, _, tail = fold(r).partition('.')
        cands = []
        for i, x in enumerate(e.get('examples', [])):
            if x.get('reading') and not BAD_GLOSS.search(x['gloss']) and core in readings_used(key, x['word'], x['reading']):
                cands.append(((okurigana_fit(x['word'], kanji, tail), 0, i), x['word'], x['reading'], x['gloss']))
        for t, uk, alt, nf, word, reading, gloss in by_kanji[key]:
            # A rare homograph (円錐 まるぎり) would clash with the usual word (えんすい);
            # a kanji on its own (京 みやこ) is expected to have several readings.
            if len(word) > 6 or (t > best_tier[word] and plain(word) != key) or core not in readings_used(key, word, reading):
                continue
            harder = sum(1 for c in set(plain(word)) if is_kanji(c) and grades.get(c, 10) > g)
            rank = (3 if t == 3 else okurigana_fit(plain(word), key, tail), 1, t, uk, alt, harder, word == key, len(word) > 4, nf, len(word), word)
            # 叱 -> 𠮟, so the word shows the kanji that was asked
            cands.append((rank, word.replace(key, kanji), reading, gloss))
        cands.sort(key=lambda c: c[0])
        picked = []
        for rank, word, reading, gloss in cands:
            if rank[0] >= 2 and picked:
                break
            if len(picked) < MAX_EXAMPLES and word not in [p['word'] for p in picked]:
                picked.append({'word': word, 'reading': reading,
                               'gloss': GLOSS_FIX.get((word, reading), gloss)})
        counts[len(picked)] += 1
        if picked:
            found[r] = picked
        else:
            missing.append(f'{kanji}({g}) {r}')
    out[kanji] = found
json.dump(out, open('data/reading-examples.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{len(out)} kanji; readings with 0/1/2 examples: {counts}')
print('No example:', ', '.join(missing))
