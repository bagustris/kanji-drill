#!/usr/bin/env python3
"""Build data/kanji-parts.json, the labels under a kanji's parts (清 = 氵 water + 青 blue):
  labels      {part: short English meaning}
  exceptions  {kanji: {part: meaning, or "" for no label}} where the usual label misleads
  sounds      {kanji: {part: [readings]}} on'yomi the part shares with the whole kanji,
              written exactly as in the grade file (清: {青: [セイ, ショウ]})
  parts       {kanji: [[part, [stroke numbers]], ...]} where KanjiVG's own top level is no
              use (営: [[⺍, [1, 2, 3]], [冖, [4, 5]], [呂, [6, ...]]]); [] = show no parts
Parts are the ones the app shows: see kanjiComponentParts() in js/app.js, which takes
KanjiVG's top-level groups when they are all named and cover every stroke. Otherwise `parts`
applies: HAND below if the kanji is there, else the named groups inside the unnamed ones
(営 is an unnamed ⺍+冖 group, plus 呂). A Kangxi radical (石, 言, 食) is one unit and gets no
parts unless HAND or a complete KanjiVG top level gives them. The build stops if a stroke
belongs to no part, or to two.

A part that is itself a grade 1-9 kanji takes the first gloss from its grade file,
unless LABELS overrides it. Any other part is labelled only if it is in LABELS: the
dictionary glosses for those are mostly unusable ("Radical Number 9", "Surname").
A shared reading is a hint about sound, not a claim about the kanji's origin.

Run from the repo root after updating the submodule:
  python3 scripts/build-kanji-parts.py [kanji-data dir]"""
import json, re, sys, unicodedata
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
从=people,乑=crowd,廌=horned beast,丽=pair,升=measure,亡=die,台=platform,丁=block,昆=insect,亜=next,為=do,才=talent
且=,予=,匹=,曹=,卸=,呉=,以=,必=
'''))
# 月 is "flesh" where KanjiVG traces it to 肉, except where that is a boat (舟) or a moon.
# 王 is "jewel" where it stands for 玉, except where it is a king.
EXCEPTIONS = {
    '青': {'月': ''}, '服': {'月': ''}, '勝': {'月': ''}, '朕': {'月': ''}, '騰': {'月': ''}, '朝': {'月': 'moon'}, '朗': {'月': 'moon'},
    '皇': {'王': 'king'}, '狂': {'王': 'king'}, '旺': {'王': 'king'}, '呈': {'王': 'king'}, '主': {'王': ''},
    '祭': {'月': 'flesh'}, '散': {'月': 'flesh'}, '然': {'月': 'flesh'}, '惰': {'月': 'flesh'}, '望': {'王': ''}, '聖': {'王': ''}, '徴': {'王': ''},
    '弱': {'冫': 'dots'}, '弟': {'弔': ''}, '第': {'弔': ''}, '卸': {'正': ''},
}
BY_ORIGIN = {('月', '肉'): 'flesh', ('王', '玉'): 'jewel', ('日', '曰'): ''}

# Kanji whose KanjiVG tree leaves strokes loose or unnamed, split by shape. "右:ナ1-2 口3-5"
# numbers strokes in writing order; "冫=dots:6-9" also sets the label for this kanji only
# ("月=:4-7": no label). Nothing after the colon: a pictograph or a numeral, shown whole.
HAND = dict(line.split(':', 1) for line in '''
一:
二:
三:
五:
王:
川:
母:
西:
才:
久:
与:
了:
巨:
凸:
凹:
牙:
円:冂1-2 丨3 一4
右:ナ1-2 口3-5
左:ナ1-2 工3-5
有:ナ1-2 月3-6
布:ナ1-2 巾3-5
先:丿1 土=:2-4 儿5-6
年:丿1 干=:2-3,6 丨4 一5
本:木1-4 一5
末:一1 木2-5
未:一1 木2-5
来:一1 米2-7
夫:一1 大2-4
楽:白1-5 冫=dots:6-9 木10-13
塁:田1-5 冫=dots:6-9 土10-12
率:玄1-5 冫=dots:6-9 十10-11
渋:氵1-3 止4-7 冫=dots:8-11
摂:扌1-3 耳4-9 冫=dots:10-13
兆:儿=:1,4 冫=dots:2-3,5-6
戸:一1 尸=:2-4
声:士1-3 尸=:4-7
眉:尸=:1-4 目5-9
今:人1-2 一3 フ4
前:䒑1-3 月=:4-7 刂8-9
直:十1-2 目3-7 乚8
県:目1-5 乚6 小7-9
断:米1-6 乚7 斤8-11
継:糸1-6 米7-12 乚13
電:雨1-8 日=:9-12 乚13
竜:立1-5 日=:6-9 乚10
南:十1-2 冂3-4 丷5-6 干=:7-9
半:丷1-2 二3-4 丨5
平:一1 丷2-3 十4-5
北:匕=person:1-3 匕=person:4-5
万:一1 勹=:2-3
夜:亠1-2 亻3-4 夕5-7 丶8
央:冂1-2 大3-5
寒:宀1-3 井=:4-7 一8 八=:9-10 冫11-12
塞:宀1-3 井=:4-7 一8 八=:9-10 土11-13
具:目=:1-5 一6 八=:7-8
号:口1-3 丂4-5
汚:氵1-3 一4 丂5-6
祭:月1-4 又5-6 示7-11
事:一1 口2-4 ⺕5-7 亅8
乗:丿1 一2 艹=:3-5 木6-9
垂:丿1 一2 艹=:3-5 土6-8
世:廿1-4 乚5
昔:龷1-4 日5-8
共:龷1-4 八=:5-6
散:龷1-4 月5-8 攵9-12
展:尸1-3 廾=:4-6 衣7-10
畏:田=:1-5 衣=:6-9
旅:方1-4 𠂉5-6 从7-10
衆:血1-6 乑7-12
以:レ1-2 丶3 人4-5
印:丿1 丨2 二=:3-4 卩5-6
岡:冂1-2 䒑3-5 山6-8
官:宀1-3 㠯4-8
師:𠂤1-6 一7 巾8-10
帥:𠂤1-6 巾7-9
遣:中=:1-4 一5 㠯6-10 ⻌11-13
貴:中=:1-4 一5 貝6-12
観:𠂉1-2 一3 隹4-11 見12-18
権:木1-4 𠂉5-6 一7 隹8-15
勧:𠂉1-2 一3 隹4-11 力12-13
歓:𠂉1-2 一3 隹4-11 欠12-15
求:一1 氺2-6 丶7
挙:⺍1-3 一4 八=:5-6 手7-10
誉:⺍1-3 一4 八=:5-6 言7-13
候:亻1-2 丨3 ユ4-5 矢6-10
侯:亻1-2 ユ3-4 矢5-9
司:㇆1 一2 口3-5
倉:人1-2 戸3-5,7 一6 口8-10
隊:⻖1-3 丷4-5 豕6-12
遂:丷1-2 豕3-9 ⻌10-12
不:一1 丿2 丨3 丶4
民:乛1 氏2-5
無:𠂉1-2 一3 卌4-7 一8 灬9-12
舞:𠂉1-2 一3 卌4-7 一8 舛9-15
良:丶1 艮=:2-7
益:䒑1-3 八=:4-5 皿6-10
喜:吉1-6 䒑7-9 口10-12
善:羊1-6 䒑7-9 口10-12
興:𦥑1-4,11-13 同5-10 一14 八=:15-16
妻:一1 ⺕2-4 丨5 女6-8
象:𠂊1-2 冂=:3-4 丨5 豕6-12
免:𠂊1-2 口=:3-4,6 丨5 儿7-8
余:人1-2 二=:3-4 小=:5-7
在:一1 亻2-3 土4-6
存:一1 亻2-3 子4-6
我:手1,3-4 戈2,5-7
憲:宀1-3 龶4-7 罒8-12 心13-16
后:厂=:1-2 一3 口4-6
収:丩1-2 又3-4
従:彳1-3 丷4-5 疋6-10
専:一1 由=:2-6 寸7-9
恵:一1 由=:2-6 心7-10
段:丿1 丨2 三=:3-5 殳6-9
覧:臣1-7 𠂉8-9 一10 見11-17
監:臣1-7 𠂉8-9 一10 皿11-15
丹:冂1-2 丶3 一4
乞:𠂉1-2 乙=:3
亜:二=:1,7 口2-4 丨5 丨6
僅:亻1-2 廿=:3-6 口=:7-9 王=:10-13
兼:䒑1-3 ⺕4-6 丨7 丨8 八=:9-10
呉:口1-3 乚4 一5 八=:6-7
唐:广1-3 ⺕4-6 丨7 口8-10
奉:𡗗1-5 二=:6-7 丨8
寡:宀1-3 一4 自=:5-10 分11-14
帝:亠1-2 丷3-4 冖5-6 巾7-9
幻:幺1-3 ㇆4
慶:鹿1-8 心9-12 夂13-15
薦:艹1-3 廌4-16
抑:扌1-3 卬4-7
拳:丷1-2 二=:3-4 人=:5-6 手7-10
敢:丅1-2 耳3-8 攵9-12
斉:文=:1-4 丿5 二=:6-7 丨8
曹:一1 曲2-7 日8-11
為:丶1 勹=:2-5 灬=:6-9
獣:⺍1-3 田4-8 一9 口10-12 犬13-16
粛:聿1-4 米=:5-9 丿10 丨11
繭:艹1-3 冂4-5 丨6 糸7-12 虫13-18
膝:月1-4 木5-8 人=:9-10 氺11-15
華:艹1-3 一4 廾=:5-7 二=:8-9 丨10
虐:虍1-6 ⺕7-9
衰:衣1-2,7-10 口3-4,6 一5
賓:宀1-3 一4 少5-8 貝9-15
那:刀=:1,4 二=:2-3 ⻏5-7
麗:丽1-8 鹿9-19
表:土=:1-3 衣4-8
挿:扌1-3 千=:4-5,10 日=:6-9
斗:丶1 丶2 十3-4
至:一1 厶2-3 土4-6
行:彳1-3 亍4-6
高:亠1-2 口3-5 冋6-10
魚:𠂊1-2 田=:3-7 灬=:8-11
食:人1-2 良3-9
里:田1-5 土6-7
谷:八1-2 人=:3-4 口5-7
風:几1-2 丿3 虫4-9
随:⻖1-3 有4-9 ⻌10-12
鬼:甶1-6 儿7-8 厶9-10
'''.split('\n') if line)
RADICALS = {unicodedata.normalize('NFKC', chr(c)) for c in range(0x2F00, 0x2FD6)}

fold = lambda s: ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
grade = {}
for g in range(1, 10):
    for e in json.load(open(f'{V}/kanji/kyoiku-grade{g}.json', encoding='utf-8')):
        grade[e['kanji']] = e
meta = json.load(open(f'{V}/kanji/kanji_metadata.json', encoding='utf-8'))
types = json.load(open('data/reading-types.json', encoding='utf-8'))


def groups_of(kanji):
    """(the whole-character group, {path: stroke number}) from the KanjiVG file."""
    root = ET.parse(f'{V}/stroke-order/kanjivg/{ord(kanji):05x}.svg').getroot()
    whole = next(n for n in root.iter() if n.get('id', '').startswith('kvg:StrokePaths'))[0]
    return whole, {p: i for i, p in enumerate((n for n in whole.iter() if n.tag.endswith('}path')), 1)}


def split(whole, number, deep):
    """[[part, strokes, group]] from the named groups, and the strokes in none of them.
    deep=False mirrors kanjiComponentParts(): only CDP-XXXX groups are opened up, and the
    halves of a split part (kvg:part 1, 2, ...) are joined."""
    out, last, loose = [], [], []

    def add(node):
        strokes = [number[p] for p in node.iter() if p in number]
        label = node.get(KVG + 'element') or ''
        cdp = label.upper().startswith('CDP-')
        if node in number or not (label or deep):
            loose.extend(strokes)
        elif not label or cdp:
            for c in node:
                add(c)
        else:
            half = int(node.get(KVG + 'part') or 0)
            for i, part in enumerate(out):
                if half and part[0] == label and 0 < last[i] < half:
                    part[1].extend(strokes)
                    last[i] = half
                    return
            out.append([label, strokes, node])
            last.append(half)
    for n in whole:
        add(n)
    return out, loose


def numbers(spec):
    """'1-3,6' -> [1, 2, 3, 6]"""
    return [n for r in spec.split(',') for n in range(int(r.split('-')[0]), int(r.split('-')[-1]) + 1)]


def parts_of(kanji):
    """([(part, original, is sound part, is radical, label or None)], `parts` entry or None)"""
    whole, number = groups_of(kanji)
    parts, loose = split(whole, number, deep=False)
    own = [None] * len(parts)
    override = None
    if kanji in HAND:
        spec = re.findall(r'([^\s\d=]+)(?:=([^:]*)(:))?([\d,-]+)', HAND[kanji])
        # The group with the same name and strokes, else any with that name: 曹 has two 日.
        groups = [(n.get(KVG + 'element'), [number[p] for p in n.iter() if p in number], n) for n in whole.iter()]
        find = lambda part, strokes: next((n for name, own_strokes, n in sorted(groups, key=lambda g: g[1] != strokes)
                                           if name == part), None)
        parts, own = [[p, numbers(s), find(p, numbers(s))] for p, _, _, s in spec], [m if c else None for _, m, c, _ in spec]
        override = [[p, s] for p, s, _ in parts]
    elif len(parts) < 2 or loose:
        parts = [] if kanji in RADICALS else split(whole, number, deep=True)[0]
        # One part and nothing else is the kanji itself, or an older form of it.
        parts = parts if len(parts) > 1 else []
        own = [None] * len(parts)
        override = [[p, s] for p, s, _ in parts] or None
    used = sorted(s for _, strokes, _ in parts for s in strokes)
    if parts and used != sorted(number.values()):
        problems.append(f'{kanji}: ' + ' '.join(f'{p}{s}' for p, s, _ in parts) + f' of {len(number)} strokes')
    get = lambda n, k: n.get(KVG + k) if n is not None else None
    return [(p, get(n, 'original'), bool(get(n, 'phon')), bool(get(n, 'radical')), label)
            for (p, _, n), label in zip(parts, own)], override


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


labels, exceptions, sounds, overrides, unlabelled = {}, {}, {}, {}, Counter()
problems, whole_kanji = [], []
shown = 0
for kanji, e in grade.items():
    parts, override = parts_of(kanji)
    if override is not None:
        overrides[kanji] = override
    if not parts:
        whole_kanji.append(kanji)
    has_sound_part = any(phon for _, _, phon, _, _ in parts)
    for part, original, phon, radical, own_label in parts:
        usual = label_for(part)
        if usual:
            labels[part] = usual
        label = EXCEPTIONS.get(kanji, {}).get(part, BY_ORIGIN.get((part, original), usual))
        if own_label is not None:
            label = own_label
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
if problems:
    sys.exit('Strokes missing from the parts, or in two of them (add to HAND):\n' + '\n'.join(problems))
json.dump({'labels': labels, 'exceptions': exceptions, 'sounds': sounds, 'parts': overrides},
          open('data/kanji-parts.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{len(labels)} labels; {shown - sum(unlabelled.values())} of {shown} parts labelled; {len(sounds)} kanji with a sound clue')
print('Most used without a label:', ' '.join(f'{p}{n}' for p, n in unlabelled.most_common(40)))
print(f'{len(overrides)} kanji with their own split; {len(whole_kanji)} shown whole:', ''.join(whole_kanji))
