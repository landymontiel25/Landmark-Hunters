#!/usr/bin/env python3
# True redaction of the temporary lines in the two static Park City PDFs
# (owner, 2026-12-31; docs/guides.md "Temporary content audit"). The text is
# deleted from the file (PyMuPDF add_redact_annot + apply_redactions), not
# covered, and where a label or sentence still needs words, a neutral,
# evergreen replacement is set in the guide's own typefaces (Playfair Display,
# Playfair Display Italic, Open Sans; OFL, from github.com/google/fonts) at
# the replaced text's size, colour and baseline. The ski guide's footers are
# renumbered 1 to 10.
#
#   python3 -m venv venv && venv/bin/pip install pymupdf fonttools
#   venv/bin/python scripts/guides-redact-static.py <fonts dir> [ski] [city]
#
# <fonts dir> holds PlayfairDisplay-400.ttf, PlayfairDisplay-Italic-400.ttf,
# OpenSans-400.ttf and OpenSans-700.ttf: the google/fonts variable files
# instanced with `fonttools varLib.instancer` (wght=400 or 700, wdth=100).
# It rewrites public/guides/Park-City-Canyons-2026-Ski-Guide.pdf and
# public/guides/Park-City-Winter-2026-27-City-Guide.pdf in place. It stops if
# a text it expects isn't there, or a replacement would run into the text
# after it, so a second run changes nothing.
import re
import sys
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
SKI = ROOT / 'public/guides/Park-City-Canyons-2026-Ski-Guide.pdf'
CITY = ROOT / 'public/guides/Park-City-Winter-2026-27-City-Guide.pdf'
FONTS = {'serif': 'PlayfairDisplay-400.ttf', 'italic': 'PlayfairDisplay-Italic-400.ttf', 'sans': 'OpenSans-400.ttf', 'bold': 'OpenSans-700.ttf'}

# (page, line contains, old text in that line, new text or None, font, every matching line?)
SKI_EDITS = [
    (1, 'with today', "today's open", 'the', 'serif', False),
    (1, 'Groomed runs above', ' Eight inches of new snow fell overnight, and 19 lifts and 64', None, None, False),
    (1, 'trails were reported open', 'trails were reported open in the 5 AM report on Saturday, December 12, 2026.', None, None, False),
    (2, 'Start at Mountain Village. It has', "It has today's groomers' pick for beginners and a green run all the way home. Tick", 'It has a green run all the way home. Tick', 'serif', False),
    (2, "Groomers' pick today", " · Groomers' pick today", None, None, False),
    (2, 'Open since Nov 25', ' · Open since Nov 25', None, None, False),
    (2, 'Opened Dec 7', ' · Opened Dec 7', None, None, True),
    (4, 'Build from the Bonanza blues', ", the best shot at today's 8 inches of new snow. Tick each", '. Tick each', 'serif', False),
    (4, 'Opened Dec 7', ' · Opened Dec 7', None, None, True),
    (4, 'Highest open pod', 'Highest open pod on this side; 8 in. fell in 24 hours. Go before lunch.', "A blue off McConkey's Express.", 'italic', False),
    (6, 'Opened Dec 5', ' · Opened Dec 5', None, None, True),
    (6, 'Opened Dec 7', ' · Opened Dec 7', None, None, True),
    (6, 'Opened Dec 8', ' · Opened Dec 8', None, None, True),
    (6, 'Steepest open terrain', 'Steepest open terrain on this side; follow patrol signage to the gate.', 'Follow patrol signage to the gate.', 'italic', False),
    (6, 'Trees hold new snow', 'Trees hold new snow and light on a snowy, flat-light day.', 'Trees hold snow and light on a snowy, flat-light day.', 'italic', False),
    (6, "The best of today's", "The best of today's 8 inches — get there before it's tracked.", "An open bowl off McConkey's Express.", 'italic', False),
    (8, 'L I F T S O P E N T O D A Y', ' O P E N T O D A Y', None, None, False),
    (8, 'Three things to know about', "every lift confirmed open today: what it is and where it goes, who it's for, and", "each lift: what it is and where it goes, who it's for, and", 'serif', False),
    (8, 'Reopened 9:09 AM', ' Reopened 9:09 AM Dec 11 after a delay; do warm-up laps here', ' Do warm-up laps here before PayDay.', 'sans', False),
    (8, 'before PayDay.', 'before PayDay.', None, None, False),
    (8, 'Running since opening day (Nov 25); start', ' Running since opening day (Nov 25); start here before your first', ' Start here before your first chairlift.', 'sans', False),
    (8, 'chairlift.', 'chairlift.', None, None, False),
    (8, "The hub of today's", " The hub of today's open terrain; Summit House at the top serves", ' Summit House at the top serves lunch 11 AM–3 PM.', 'sans', False),
    (8, 'lunch 11 AM', 'lunch 11 AM–3 PM.', None, None, False),
    (8, 'here opens Dec 16.', 'here opens Dec 16.', 'is at its base.', 'sans', False),
    (8, 'Opened Dec 11', " Opened Dec 11; none of today's 5-run plans need it.", ' None of the 5-run plans need it.', 'sans', False),
    (8, "Kokopelli is today's", " Kokopelli is today's Canyons groomers' pick.", ' Ride the Red Pine Gondola up to reach it.', 'sans', False),
    (8, 'Running since opening day (Nov 25).', ' Running since opening day (Nov 25).', ' Start here before your first chairlift.', 'sans', False),
    (8, 'Opened 10:24 AM', ' Opened 10:24 AM today after a delay; which runs off it are open', ' Which runs off it are open changes through the day,', 'sans', False),
    (8, "wasn't posted", "wasn't posted, so read the signs at the top.", 'so read the signs at the top.', 'sans', False),
    (8, 'open dates from @PCMtnAlert', '; open dates from @PCMtnAlert.', '.', 'sans', False),
    (9, 'NOT RUNNING TODAY', 'NOT RUNNING TODAY', None, None, False),
    (9, 'Not running today: drive', ' Not running today: drive or take the free Park City bus between the two villages.', ' When it is not running, drive or take the free Park City bus between the two villages.', 'serif', False),
    (9, 'not confirmed open today', ' Silverlode and Quicksilver are not confirmed open today, so check', ' Check the live lift status first.', 'serif', False),
    (9, 'first.', 'first.', None, None, False),
    (9, 'OPENS DEC 16', ' · OPENS DEC 16', None, None, False),
    (9, 'Opens Dec 16.', 'Opens Dec 16.', None, None, False),
]
SKI_SOURCES_OLD = ['Sources checked Dec 12, 2026', 'AM MT); OnTheSnow', 'named it either way', 'Landmark Hunters.']
SKI_SOURCES_NEW = [
    "Sources checked December 2026: Park City Mountain lift, terrain and hours pages; @PCMtnAlert (Park City Mountain's alerts on X); OnTheSnow; Ski Utah; Park Record.",
    "Trail ratings from OpenStreetMap piste data. Lift status changes through the day, so check the resort's live status before your first chair.",
    'Compiled by Grok Bot for Landmark Hunters.',
]
# Strings that must be gone afterwards (the tests check the same lists).
SKI_GONE = ['December 12', 'Dec 12', '8 in.', 'new snow fell', 'L I F T S O P E N', 'NOT RUNNING', 'Not running today', 'Opened Dec',
            'Open since', 'Opens Dec', 'OPENS DEC', "today's", 'confirmed open today', '18/43', '62/349', '5 AM', 'Dec 11', 'Nov 25']

CITY_EDITS = [
    (1, '8 hidden gems', '8 hidden gems · 5 details most people walk right past · tap "+', '7 hidden gems · 5 details most people walk right past · tap "+', 'sans', False),
    # Three lines re-set as two, so the paragraph has no early break.
    (4, 'This winter it was not on the list', 'This winter it was not on the list of open lifts on opening day (November 25). Check the live lift page before', 'Check the live lift page before you plan on it. If it is closed, you cannot ski between the villages.', 'sans', False),
    (4, 'you plan on it. If it is closed', 'you plan on it. If it is closed, you cannot ski between the villages. Pick one village for the day, or take the free', 'Pick one village for the day, or take the free bus between them.', 'sans', False),
    (4, 'bus between them.', 'bus between them.', None, None, False),
    (5, 'Winter schedules started December 6.', 'Winter schedules started December 6. Routes 101 and 10X connect the old town,', 'Winter schedules run all ski season. Routes 101 and 10X connect the old town,', 'sans', False),
    # A one-season change of hours, not a recurring one: out.
    (6, 'From December 18,', ' 💡 From December 18,', None, None, False),
    (6, 'Legends closes at 6 pm', 'Legends closes at 6 pm Sunday-Thursday and 7:30 pm Friday-Saturday.', None, None, False),
    (14, 'so it turns 100 years old', 'Christmas Day 1926, so it turns 100 years old on December 25, 2026. On the north side, look for a rat wearing', 'Christmas Day 1926. On the north side, look for a rat wearing 3D glasses. It is a real Banksy,', 'sans', False),
    (14, 'It is kept behind bulletproof glass.', '3D glasses. It is a real Banksy, called "Dirty Rat," painted in 2010. It is kept behind bulletproof glass.', 'called "Dirty Rat," painted in 2010. It is kept behind bulletproof glass.', 'sans', False),
    (5, 'Deer Valley has a torchlight parade', ' Deer Valley has a torchlight parade (skiers carrying', None, None, False),
    (5, 'at sunset on December 30.', 'lights down the slope) at sunset on December 30.', None, None, False),
    (8, 'from December 26 to January 2', 'from December 26 to January 2 - it is the busiest week of the year.', "over Christmas and New Year's - it is the busiest week of the year.", 'sans', False),
    (13, 'for December 26-January 2.', 'for December 26-January 2.', "for the week between Christmas and New Year's.", 'sans', False),
    # The holiday-week calendar, undated: annual rows only.
    (17, 'Dec 24 · 3-7 pm', 'Dec 24 · 3-7 pm', 'Christmas Eve', 'bold', False),
    (17, '60th Christmas Eve', '60th Christmas Eve Torchlight Parade - skiers carry lights down the', 'Christmas Eve Torchlight Parade - skiers carry lights down the', 'sans', False),
    (17, 'Dec 25', 'Dec 25', 'Christmas Day', 'bold', False),
    (17, 'The Egyptian Theatre turns 100', '🎭 The Egyptian Theatre turns 100 (opened Christmas Day 1926). 🏛️ Park', 'Park City Museum is closed', 'sans', False),
    (17, 'City Museum is closed', 'City Museum is closed', None, None, False),
    (17, 'Until about Jan', 'Until about Jan', "New Year's Eve", 'bold', False),
    (17, '3-4', '3-4', None, None, False),
    (17, 'Snowglobe Stroll', '❄️ Snowglobe Stroll: giant snow globes by Utah artists', "New Year's Eve parties and fireworks - check the resort calendar for", 'sans', False),
    (17, 'Historic Main Street', 'Historic Main Street', 'Canyons Village and around', 'sans', False),
]
# Set as second lines of the New Year's Eve row (now row 3): (line contains, text).
CITY_ROW3_SECOND = [('parties and fireworks - check the resort calendar for', 'times', 0), ('Canyons Village and around', 'town', 1)]
# Whole areas out, text, links and the art inside: the Snowglobe Stroll gem
# (page 12) and the calendar's Deer Valley and old New Year's Eve rows (17).
CITY_AREAS = [(12, pymupdf.Rect(40, 381, 565, 416)), (17, pymupdf.Rect(45, 308.6, 568, 361.2))]
CITY_GONE = ['8 hidden gems', 'started December 6', 'From December 18', 'turns 100 years old', 'December 30', 'December 26', 'opening day (November 25)', 'Snowglobe', '60th', 'Dec 24', 'Dec 25', 'Dec 30', 'Dec 31', 'Jan 3-4', 'Until about Jan', 'turns 100 (opened']


def lines_of(page):
    out = []
    for b in page.get_text('rawdict')['blocks']:
        for l in b.get('lines', []):
            chars = [(c, s) for s in l['spans'] for c in s['chars']]
            out.append((''.join(c['c'] for c, _ in chars), chars))
    return out


def rect_of(part):
    r = pymupdf.Rect(part[0][0]['bbox'])
    for c, _ in part:
        r |= pymupdf.Rect(c['bbox'])
    return r


def rgb(c):
    return ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)


class Page:
    def __init__(self, page, fontdir):
        self.page, self.fontdir, self.redact, self.inserts, self.expect = page, fontdir, [], [], []

    def width(self, text, font, size):
        return pymupdf.Font(fontfile=str(self.fontdir / FONTS[font])).text_length(text, fontsize=size)

    def edit(self, contains, old, new, font, every=False):
        lines = lines_of(self.page)
        hits = [(t, ch) for t, ch in lines if contains in t and old in t]
        if not hits or (len(hits) > 1 and not every):
            raise SystemExit(f'page {self.page.number + 1}: expected "{old}" once ({len(hits)} lines)')
        for t, chars in hits:
            for m in re.finditer(re.escape(old), t):
                part = chars[m.start():m.end()]
                r = rect_of(part)
                # Glyph boxes overlap their neighbours (the y in "Monkey,"):
                # keep the redaction off the characters on either side.
                if m.start() > 0 and not old[0].isspace():
                    r.x0 += 1.0
                if m.end() < len(chars) and not old[-1].isspace():
                    r.x1 -= 1.0
                self.redact.append(r)
                self.expect.append((t[max(0, m.start() - 12):m.start()], new or '', t[m.end():m.end() + 12]))
                c0, s0 = part[0]
                if new:
                    # A replacement must not run into what follows on its line.
                    after = chars[m.end():]
                    room = (after[0][0]['bbox'][0] if after else self.page.rect.width - 36) - r.x0
                    w = self.width(new, font, s0['size'])
                    if w > room + 0.5:
                        raise SystemExit(f'page {self.page.number + 1}: "{new}" is {w:.1f} pt, room {room:.1f} pt')
                    self.put(c0['origin'], new, font, s0['size'], s0['color'])

    def put(self, xy, text, font, size, color):
        self.inserts.append((xy, text, font, size, color))

    def apply(self):
        for r in self.redact:
            # Inset from the lines above and below; fill=False paints nothing.
            self.page.add_redact_annot(pymupdf.Rect(r.x0, r.y0 + 0.6, r.x1, r.y1 - 0.6), fill=False)
        self.page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_NONE, text=pymupdf.PDF_REDACT_TEXT_REMOVE)
        for key, file in FONTS.items():
            if any(i[2] == key for i in self.inserts):
                self.page.insert_font(fontname=f'lh{key}', fontfile=str(self.fontdir / file))
        for (x, y), text, font, size, color in self.inserts:
            self.page.insert_text((x, y), text, fontname=f'lh{font}', fontsize=size, color=rgb(color))
        # Every edited line reads as the text before + the new text + the text after.
        rows = {}
        for b in self.page.get_text('rawdict')['blocks']:
            for l in b.get('lines', []):
                for sp in l['spans']:
                    for c in sp['chars']:
                        rows.setdefault(round(c['origin'][1]), []).append((c['origin'][0], c['c']))
        flat = '\n'.join(' '.join(''.join(c for _, c in sorted(r)).split()) for r in rows.values())
        for before, new, after in self.expect:
            want = ' '.join((before + new + after).split())
            if want and want not in flat:
                raise SystemExit(f'page {self.page.number + 1}: expected to read "{want}"')
        self.redact, self.inserts, self.expect = [], [], []


def remove_area(page, rect):
    for link in page.get_links():
        if rect.contains(link['from']):
            page.delete_link(link)
    page.add_redact_annot(rect, fill=False)
    page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE, graphics=pymupdf.PDF_REDACT_LINE_ART_REMOVE_IF_COVERED, text=pymupdf.PDF_REDACT_TEXT_REMOVE)


def run_edits(doc, edits, fontdir):
    pages = {}
    for pn, contains, old, new, font, every in edits:
        p = pages.setdefault(pn, Page(doc[pn - 1], fontdir))
        p.edit(contains, old, new, font, every)
    return pages


def ski(fontdir):
    doc = pymupdf.open(SKI)
    for p in run_edits(doc, SKI_EDITS, fontdir).values():
        p.apply()
    last = Page(doc[doc.page_count - 1], fontdir)
    src = [(t, ch) for t, ch in lines_of(last.page) if any(t.startswith(o) for o in SKI_SOURCES_OLD)]
    if len(src) != len(SKI_SOURCES_OLD):
        raise SystemExit(f'sources note: found {len(src)} of {len(SKI_SOURCES_OLD)} lines')
    (x0, y0), s0 = src[0][1][0][0]['origin'], src[0][1][0][1]
    gap = src[1][1][0][0]['origin'][1] - y0
    for _, ch in src:
        last.redact.append(rect_of(ch))
    for i, t in enumerate(SKI_SOURCES_NEW):
        if last.width(t, 'sans', s0['size']) > last.page.rect.width - x0 - 36:
            raise SystemExit(f'sources line too long: {t}')
        last.put((x0, y0 + i * gap), t, 'sans', s0['size'], s0['color'])
    # The photo credit drawn in Helvetica earlier on 2026-12-31, set again in Open Sans.
    cred = [(t, ch) for t, ch in lines_of(last.page) if t.startswith('Canyons Village base. Photo: Leijurv')]
    if len(cred) != 1:
        raise SystemExit('photo credit not found on the last page')
    t, ch = cred[0]
    last.redact.append(rect_of(ch))
    last.put(ch[0][0]['origin'], t, 'sans', 6.4, 0x666666)
    last.apply()
    # Footers 1 to 10, right-aligned where the old numbers ended.
    for i, page in enumerate(doc):
        nums = [(t, ch) for t, ch in lines_of(page) if re.fullmatch(r'\d+', t) and ch[0][0]['bbox'][1] > 770]
        if len(nums) != 1:
            raise SystemExit(f'page {i + 1}: footer number not found')
        t, ch = nums[0]
        if t == str(i + 1):
            continue
        p = Page(page, fontdir)
        r, s = rect_of(ch), ch[0][1]
        p.redact.append(r)
        p.put((r.x1 - p.width(str(i + 1), 'sans', s['size']), ch[0][0]['origin'][1]), str(i + 1), 'sans', s['size'], s['color'])
        p.apply()
    save(doc, SKI)
    check(SKI, SKI_GONE)


def city(fontdir):
    doc = pymupdf.open(CITY)
    for pn, rect in CITY_AREAS:
        remove_area(doc[pn - 1], rect)
    pages = run_edits(doc, CITY_EDITS, fontdir)
    # Row 3's second lines, one line below its first (the old row 6 spacing).
    p17 = pages[17]
    for contains, text, col in CITY_ROW3_SECOND:
        first = [i for i in p17.inserts if contains in i[1]]
        if len(first) != 1:
            raise SystemExit(f'row 3: no first line "{contains}"')
        (x, y), _, font, size, color = first[0]
        p17.put((x, y + 12.0), text, font, size, color)
    for p in pages.values():
        p.apply()
    save(doc, CITY)
    check(CITY, CITY_GONE)


def save(doc, path):
    tmp = path.with_suffix('.tmp.pdf')
    doc.save(tmp, garbage=4, deflate=True)
    doc.close()
    tmp.replace(path)


def check(path, gone):
    doc = pymupdf.open(path)
    text = '\n'.join(p.get_text() for p in doc)
    left = [g for g in gone if g in text]
    if left:
        raise SystemExit(f'{path.name} still has: {left}')


if __name__ == '__main__':
    fontdir = Path(sys.argv[1])
    which = sys.argv[2:] or ['ski', 'city']
    if 'ski' in which:
        ski(fontdir)
    if 'city' in which:
        city(fontdir)
    print('done')
