#!/usr/bin/env python3
"""Build data/kanji-parts.json, the labels under a kanji's parts (清 = 氵 water + 青 blue):
  labels      {part: short English meaning}
  exceptions  {kanji: {part: meaning, or "" for no label}} where the usual label misleads
  sounds      {kanji: {part: [readings]}} on'yomi the part shares with the whole kanji,
              written exactly as in the grade file (清: {青: [セイ, ショウ]})
Parts are the ones the app shows: see kanjiComponentParts() in js/app.js.

A part that is itself a grade 1-9 kanji takes the first gloss from its grade file,
unless LABELS overrides it. Any other part is labelled only if it is in LABELS: the
dictionary glosses for those are mostly unusable ("Radical Number 9", "Surname").
A shared reading is a hint about sound, not a claim about the kanji's origin.

Run from the repo root after updating the submodule:
  python3 scripts/build-kanji-parts.py [kanji-data dir]"""
import json, re, sys
import xml.etree.ElementTree as ET
from collections import Counter

V = sys.argv[1] if len(sys.argv) > 1 else 'vendor/kanji-data'
KVG = '{http://kanjivg.tagaini.net}'

# "" = show the part without a label.
LABELS = dict(re.findall(r'([^\s,=]+)=([^,\n]*)', '''
氵=water,氺=water,冫=ice,亻=person,儿=legs,扌=hand,⺕=hand,⺤=claw,又=hand,廾=two hands
忄=heart,⺗=heart,艹=plants,⻌=road,辶=road,廴=long stride,彳=go,癶=two feet,疋=foot,夂=foot
宀=roof,冖=cover,亠=lid,广=building,厂=cliff,厓=cliff,疒=sickness,尸=body,囗=enclosure,冂=frame
匚=box,匸=box,凵=open box,勹=wrap,几=table,⻖=hill,⻏=village,刂=knife,灬=fire,攵=strike,殳=strike
礻=altar,示=altar,衤=clothes,飠=food,⻞=food,禾=grain,罒=net,罔=net,覀=cover,隹=bird,頁=head,酉=sake jar
⺨=animal,豕=pig,彑=pig's head,豸=beast,虍=tiger,龍=dragon,⺷=sheep,羔=lamb,鼡=mouse,𩵋=fish,禺=monkey,翟=pheasant
戈=halberd,弋=stake,聿=brush,帚=broom,耒=plough,匕=spoon,勺=ladle,斗=ladle,鬲=tripod,瓜=melon,栗=chestnut
幺=thread,韋=leather,袁=long robe,圭=jewel,玉=jewel,歹=death,彡=hair,髟=long hair,肋=rib,气=steam,巛=river,卉=plants,屮=sprout,朿=thorn
卩=kneeling person,㔾=kneeling person,耂=old,叟=old person,毋=mother,⺌=small,⺍=small,厶=private,卜=divination
丨=line,丿=slash,丶=dot,亅=hook,乂=cut,釆=separate,艮=stop,兌=exchange,云=cloud,昜=sunshine,昏=dusk,畐=full,喬=tall,坐=sit
莫=must not,勿=not,不=not,非=not,其=that,此=this,亦=also,竟=end,朋=friend,夭=die young,夸=boast,戋=small,縣=prefecture,廿=twenty
寸=inch,尺=ruler,斤=axe,反=opposite,甲=shell,旨=delicious,占=fortune-telling,尚=esteem,呂=spine,冊=book,安=peaceful,昭=bright
升=measure,亡=die,台=platform,丁=block,昆=insect,亜=next,為=do,才=talent
且=,予=,匹=,曹=,卸=,呉=,以=,必=
'''))
# 月 is "flesh" where KanjiVG traces it to 肉, except where that is a boat (舟) or a moon.
# 王 is "jewel" where it stands for 玉, except where it is a king.
EXCEPTIONS = {
    '青': {'月': ''}, '服': {'月': ''}, '勝': {'月': ''}, '朕': {'月': ''}, '騰': {'月': ''}, '朝': {'月': 'moon'}, '朗': {'月': 'moon'},
    '皇': {'王': 'king'}, '狂': {'王': 'king'}, '旺': {'王': 'king'}, '呈': {'王': 'king'}, '主': {'王': ''},
}
BY_ORIGIN = {('月', '肉'): 'flesh', ('王', '玉'): 'jewel', ('日', '曰'): ''}

fold = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
grade = {}
for g in range(1, 10):
    for e in json.load(open(f'{V}/kanji/kyoiku-grade{g}.json', encoding='utf-8')):
        grade[e['kanji']] = e
meta = json.load(open(f'{V}/kanji/kanji_metadata.json', encoding='utf-8'))
types = json.load(open('data/reading-types.json', encoding='utf-8'))


def parts_of(kanji):
    """[(label, original, is sound part, is radical)], mirroring kanjiComponentParts()."""
    root = ET.parse(f'{V}/stroke-order/kanjivg/{ord(kanji):05x}.svg').getroot()
    strokes = next(n for n in root.iter() if n.get('id', '').startswith('kvg:StrokePaths'))
    out = []

    def add(n):
        label = n.get(KVG + 'element')
        if not label:
            return
        if label.upper().startswith('CDP-'):
            for c in n:
                add(c)
            return
        out.append((label, n.get(KVG + 'original'), bool(n.get(KVG + 'phon')), bool(n.get(KVG + 'radical'))))
    for n in strokes[0]:
        if n.tag.endswith('}g'):
            add(n)
    return out if len(out) > 1 else []


def label_for(part):
    if part in LABELS:
        return LABELS[part]
    if part not in grade:
        return ''
    gloss = re.sub(r'\(.*?\)', '', re.split('[;,]', grade[part]['meaning'])[0])
    return re.sub(r'\s+', ' ', gloss).strip(' -')


def on_readings(part, original):
    own = {fold(r) for r in grade.get(part, {}).get('readings', []) if types[part].get(r) == 'o'}
    return own | {fold(r).strip('-') for c in (part, original) for r in meta.get(c, {}).get('readings_on', [])}


labels, exceptions, sounds, unlabelled = {}, {}, {}, Counter()
shown = 0
for kanji, e in grade.items():
    parts = parts_of(kanji)
    has_sound_part = any(phon for _, _, phon, _ in parts)
    for part, original, phon, radical in parts:
        usual = label_for(part)
        if usual:
            labels[part] = usual
        label = EXCEPTIONS.get(kanji, {}).get(part, BY_ORIGIN.get((part, original), usual))
        if label != usual:
            exceptions.setdefault(kanji, {})[part] = label
        shown += 1
        if not label:
            unlabelled[part] += 1
        # The radical carries meaning, not sound (木 ボク in 朴 ボク is a coincidence).
        if kanji in (part, original) or (not phon if has_sound_part else radical):
            continue
        shared = [r for r in e['readings'] if types[kanji].get(r) == 'o' and fold(r) in on_readings(part, original)]
        if shared:
            sounds.setdefault(kanji, {})[part] = shared
json.dump({'labels': labels, 'exceptions': exceptions, 'sounds': sounds},
          open('data/kanji-parts.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{len(labels)} labels; {shown - sum(unlabelled.values())} of {shown} parts labelled; {len(sounds)} kanji with a sound clue')
print('Most used without a label:', ' '.join(f'{p}{n}' for p, n in unlabelled.most_common(40)))
