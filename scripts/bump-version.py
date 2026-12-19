#!/usr/bin/env python3
"""Stamp a new release version. Run by .github/workflows/deploy-pages.yml on every merge to main.

Version = YYYY-MM-DD.N (Asia/Tokyo date); N counts that day's releases from 1.
Updates, in step: the newest CHANGELOG.md heading (what the About panel shows),
CACHE_VERSION in sw.js (so installed copies fetch the new files) and the static
fallback in index.html. If CHANGELOG.md has an `## [Unreleased]` section with
notes it becomes the release entry; otherwise one is made from --title.

usage: bump-version.py [--title "PR title"] [--date YYYY-MM-DD]   (prints the version)
"""
import argparse, datetime, re, sys, zoneinfo

p = argparse.ArgumentParser()
p.add_argument('--title', default='')
p.add_argument('--date', default='')
a = p.parse_args()

date = a.date or datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Tokyo')).strftime('%Y-%m-%d')
log = open('CHANGELOG.md', encoding='utf-8').read()
used = [int(n) for n in re.findall(r'^## \[%s\.(\d+)\]' % re.escape(date), log, re.M)]
version = f'{date}.{max(used, default=0) + 1}'

m = re.search(r'^## \[Unreleased\][ \t]*\n(.*?)(?=^## \[|\Z)', log, re.M | re.S)
if m and m.group(1).strip():
    log = log[:m.start()] + f'## [{version}]\n' + m.group(1) + log[m.end():]
else:
    if m:  # empty Unreleased heading: drop it
        log = log[:m.start()] + log[m.end():]
    title = a.title.strip() or 'Maintenance release'
    entry = f'## [{version}]\n\n### Changed\n- {title}\n\n'
    first = re.search(r'^## \[', log, re.M)
    log = log[:first.start()] + entry + log[first.start():]
open('CHANGELOG.md', 'w', encoding='utf-8').write(log)

def sub(path, pattern, repl):
    text = open(path, encoding='utf-8').read()
    new, n = re.subn(pattern, repl, text, count=1)
    if n != 1:
        sys.exit(f'bump-version: pattern not found in {path}')
    open(path, 'w', encoding='utf-8').write(new)

sub('sw.js', r"const CACHE_VERSION = '[^']*';", f"const CACHE_VERSION = 'kanji-drill-v{version}';")
sub('index.html', r'(id="about-version">)v[^<]*', rf'\g<1>v{version}')
print(version)
