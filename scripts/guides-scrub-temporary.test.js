// The published-guide scrub (scripts/guides-scrub-temporary.mjs) on fixture
// text and a made-up PDF. No production access here.
import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { SCRUBS, scrubText, splitPages, joinPages, dropPdfPages, drawCaption, describeChanges } from './guides-scrub-temporary.mjs';

const WINTER = 'g_a37fd43d3b2fb43a6862bef8';
const TOP8 = 'g_9695dab5e8edf062a5b48efd';
const page = (n, body) => `--- Page ${n} ---\n${body}`;

// The Winter Edition's lines as the dropper stores them (the same PDF text as
// public/guides/Park-City-Winter-2026-27-City-Guide.pdf), 17 pages.
const CALENDAR = `L A N D M A R K H U N T E R S · P A R K C I T Y · H O L I D A Y - W E E K C A L E N D A R
Holiday-Week Calendar
🎄 The week between Christmas and New Year's is the busiest of the winter. ⚠ Check each event on the day.
When What Where
Dec 24 · 3-7 pm 🎄 60th Christmas Eve Torchlight Parade - skiers carry lights down the
slope at sunset
Canyons Village
Dec 31 🎆 New Year's Eve parties and fireworks - check the resort calendar for
times`;
const PICK = `L A N D M A R K H U N T E R S · P A R K C I T Y · P I C K Y O U R D A Y
Pick Your Day
Three easy plans. Choose one, but be flexible - the weather and open lifts decide.`;
const winterText = (p17) =>
  Array.from({ length: 17 }, (_, i) => {
    const n = i + 1;
    if (n === 4)
      return page(n, `December 18, 2015, and turned two ski areas into one. It starts at Miners Camp, on the Mountain Village side.
⚠ This winter it was not on the list of open lifts on opening day (November 25). Check the live lift page before
you plan on it. If it is closed, you cannot ski between the villages.`);
    if (n === 5)
      return page(n, `Transit Center. Make sure your ticket is for the right resort. Deer Valley has a torchlight parade (skiers carrying
lights down the slope) at sunset on December 30.
🚌 Getting around`);
    if (n === 8)
      return page(n, `Three areas to eat. "Après-ski" means food and drinks after
skiing. Book dinners early from December 26 to January 2 - it is the busiest week of the year. 💳 Resort`);
    if (n === 12)
      return page(n, `7 🚂 Le Depot. This French restaurant was the town's old train station.
8 ❄ The Snowglobe Stroll. Giant snow globes made by Utah artists light up Main Street until early January.
💡 Go after dark. + Add to my itinerary 📍 Google · Apple · Waze
The Olympic ski jumps at Utah Olympic Park. Photo: Mangoman88 · public domain`);
    if (n === 13) return page(n, `☐ 💳 Bring a card or your phone.
☐ 🕘 Book dinners early for December 26-January 2.
☐ 📍 Choose a meeting point by name.`);
    if (n === 17) return page(n, p17);
    return page(n, `Page ${n} text.`);
  }).join('\n\n');

describe('scrubText, Winter Edition', () => {
  it('takes out the one-off dates and the holiday calendar, and keeps the evergreen page', () => {
    const r = scrubText(winterText(`${CALENDAR}\n${PICK}`), SCRUBS[WINTER]);
    expect(r.missing).toEqual([]);
    expect(r.tooLong).toEqual([]);
    expect(r.dropPages).toEqual([]);
    expect(r.pageCount).toBe(17);
    for (const gone of ['60th', 'Dec 24', 'Dec 31', 'torchlight parade (skiers', 'December 30', 'Snowglobe', 'Go after dark', 'December 26', 'opening day']) expect(r.text, gone).not.toContain(gone);
    for (const kept of [
      'Pick Your Day',
      'It starts at Miners Camp, on the Mountain Village side.\nCheck the live lift page before\nyou plan on it.',
      'Make sure your ticket is for the right resort.\n🚌 Getting around',
      "Book dinners early over Christmas and New Year's - it is the busiest week of the year.",
      // The calendar's annual rows, undated, as in the redacted static PDF.
      'Holiday-Week Calendar\n',
      'Christmas Eve Christmas Eve Torchlight Parade - skiers carry lights down the slope at sunset Canyons Village',
      'Some evenings Silver Sky Nights',
      "☐ 🕘 Book dinners early for the week between Christmas and New Year's.",
      "7 🚂 Le Depot. This French restaurant was the town's old train station.\nThe Olympic ski jumps",
      'December 18, 2015',
    ])
      expect(r.text, kept).toContain(kept);
    expect(r.changes.map((c) => c.page).sort((a, b) => a - b)).toEqual([4, 5, 8, 12, 13, 17]);
    expect(describeChanges(WINTER, SCRUBS[WINTER], r)).toMatch(/page 17 \(part of the page/);
  });

  it('drops a wholly temporary page 17 (the last page)', () => {
    const r = scrubText(winterText(CALENDAR), SCRUBS[WINTER]);
    expect(r.dropPages).toEqual([17]);
    expect(r.pageCount).toBe(16);
    expect(r.text).not.toContain('--- Page 17 ---');
    expect(r.text).not.toContain('Holiday-Week Calendar');
    expect(r.text).toContain('--- Page 16 ---\nPage 16 text.');
  });

  it('renumbers the pages after a dropped one', () => {
    const text = [page(1, 'One.'), page(2, CALENDAR), page(3, 'Three.')].join('\n\n');
    const r = scrubText(text, { pages: [{ ...SCRUBS[WINTER].pages[0], page: 2 }], edits: [] });
    expect(r.text).toBe([page(1, 'One.'), page(2, 'Three.')].join('\n\n'));
  });

  it('stops before any change when page 17 is not the calendar', () => {
    expect(() => scrubText(winterText('Pick Your Day only'), SCRUBS[WINTER])).toThrow(/isn't the page expected/);
  });

  it('lists an edit that matched nothing instead of guessing', () => {
    const r = scrubText([page(1, 'Nothing dated here.'), page(17, CALENDAR)].join('\n\n'), SCRUBS[WINTER]);
    expect(r.missing.length).toBe(4);
  });

  it('round-trips text with nothing to change', () => {
    const text = `lead\n${[page(1, 'A.\nB.'), page(2, 'C.')].join('\n\n')}`;
    expect(joinPages(splitPages(text))).toBe(text);
  });
});

describe('scrubText, Top 8 Articles', () => {
  it('takes out the view count as of a day and the guide count', () => {
    const text = [
      page(2, 'Drawn from the two published guides and the app.'),
      page(3, 'A walk through the Colosseum at dawn. It had 22,287,919 views when checked on 6 December 2026. Watch it before you go.'),
      page(11, 'The article was posted 10 November 2026.'),
    ].join('\n\n');
    const r = scrubText(text, SCRUBS[TOP8]);
    expect(r.missing).toEqual([]);
    expect(r.text).toContain('Drawn from the published guides and the app.');
    expect(r.text).toContain('A walk through the Colosseum at dawn. Watch it before you go.');
    expect(r.text).not.toMatch(/views|22,287,919/);
    // A publication date is permanent.
    expect(r.text).toContain('posted 10 November 2026');
  });
});

describe('dropPdfPages', () => {
  it('leaves the given pages out and keeps the rest in order', async () => {
    const doc = await PDFDocument.create();
    for (const w of [100, 200, 300]) doc.addPage([w, 100]);
    doc.setTitle('Fixture');
    const out = await PDFDocument.load(await dropPdfPages(await doc.save(), [2]));
    expect(out.getPages().map((p) => p.getWidth())).toEqual([100, 300]);
    expect(out.getTitle()).toBe('Fixture');
    await expect(dropPdfPages(await doc.save(), [9])).rejects.toThrow(/None of those pages/);
  });
});

describe('drawCaption', () => {
  it('writes the caption on the given page only', async () => {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]);
    doc.addPage([300, 300]);
    const out = await drawCaption(await doc.save(), 2, 'Photo: Someone, CC BY-SA, via Wikimedia Commons.', { x: 10, y: 10 });
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(out)), { mergePages: false });
    expect(text[0].trim()).toBe('');
    expect(text[1]).toContain('Photo: Someone, CC BY-SA, via Wikimedia Commons.');
  });
});

