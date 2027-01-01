// Guides carry only what stays true (owner, 2026-12-31). Every guide text Mapr
// reads from the repo is scanned for a one-day report: a weekday date
// ("Saturday, December 12, 2026"), "Today's", lift and trail counts, new snow,
// a forecast, or one day's run picks. docs/guides.md "Temporary content
// audit" has the list of what was taken out and why. Published guides live in
// Firestore; scripts/guides-scrub-temporary.mjs scrubs those.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { PARK_CITY_GUIDE } from './_lib/parkCityGuide.js';
import { PARK_CITY_TOWN_GUIDE } from './_lib/parkCityTownGuide.js';
import { PARK_CITY_GUIDES } from './_lib/parkCityGuideAsk.js';

const txt = (name) => readFileSync(new URL(`../public/guides/${name}`, import.meta.url), 'utf8');

const SOURCES = {
  'parkCityGuide.js PARK_CITY_GUIDE': PARK_CITY_GUIDE,
  'parkCityTownGuide.js PARK_CITY_TOWN_GUIDE': PARK_CITY_TOWN_GUIDE,
  'parkCityGuideAsk.js PARK_CITY_GUIDES': PARK_CITY_GUIDES,
  'Park-City-Canyons-2026-Ski-Guide.txt': txt('Park-City-Canyons-2026-Ski-Guide.txt'),
  'Park-City-Winter-2026-27-City-Guide.txt': txt('Park-City-Winter-2026-27-City-Guide.txt'),
};

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const DATED_REPORT = [
  ['a weekday date', new RegExp(String.raw`\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day,?\s+${MONTH}\s+\d{1,2},?\s+\d{4}\b`, 'i')],
  ["Today's", /\btoday['’]s\b/i],
  ['LIFTS OPEN', /\bLIFTS OPEN\b/],
  ['TRAILS OPEN', /\bTRAILS OPEN\b/],
  ['new snow', /\bnew snow\b/i],
  ['forecast', /\bforecast\b/i],
  ['Top 3 Recommended Runs', /\bTop 3 Recommended Runs\b/i],
  ['a weather line', /\bhigh near \d+/i],
  ['not running today', /\bnot running today\b/i],
  ['a 5 AM report', /\b5 AM REPORT\b/i],
];

describe("Mapr's guide knowledge carries no one-day report", () => {
  for (const [name, text] of Object.entries(SOURCES)) {
    it(name, () => {
      expect(text.length).toBeGreaterThan(500);
      const hits = DATED_REPORT.filter(([, re]) => re.test(text)).map(([what, re]) => `${what}: "${text.match(re)[0]}"`);
      expect(hits).toEqual([]);
    });
  }

  it('the patterns catch the first edition\'s report lines', () => {
    for (const line of [
      'PARK CITY, UTAH · SATURDAY, DECEMBER 12, 2026',
      "Today's Ski Report",
      '19 / 41 · LIFTS OPEN · 5 AM REPORT',
      '64 / 349 · TRAILS OPEN · 18%',
      'Eight inches of new snow fell overnight',
      'Snow, mainly before 5 PM; high near 10°F',
      "Today's Top 3 Recommended Runs",
      '4. Quicksilver Gondola · NOT RUNNING TODAY',
    ]) expect(DATED_REPORT.some(([, re]) => re.test(line)), line).toBe(true);
  });
});

describe('the dated report is gone from the ski and city guides', () => {
  it('has no December 12 report, counts, picks or one-day statuses', () => {
    for (const gone of [
      'December 12', 'Dec 12', 'DATED REPORT', '19 / 41', '64 / 349', '8 in.', 'BEFORE YOU GO TODAY', 'WEATHER', 'Groomers\' pick',
      'Opened Dec', 'Open since', 'OPENS DEC', 'Opens Dec', 'since opening day', 'not confirmed open', 'open dates from @PCMtnAlert',
    ]) {
      expect(PARK_CITY_GUIDE, gone).not.toContain(gone);
    }
    expect(PARK_CITY_GUIDE).toMatch(/^PARK CITY & CANYONS VILLAGE SKI GUIDE, 2026 Winter Ski Edition\. /);
  });

  it('keeps the evergreen runs, lifts and landmarks', () => {
    for (const kept of ['MOUNTAIN VILLAGE · PARK CITY MOUNTAIN, UTAH\nGroomed runs above the Mountain Village base.', 'Beginner: Your 5 Runs in Order', 'Lift & Gondola Field Guide', 'Landmarks to Hunt', 'The gondola that joined the Park City and Canyons sides into one resort in 2015.', 'Utah Olympic Park']) {
      expect(PARK_CITY_GUIDE, kept).toContain(kept);
    }
  });

  it("takes the city guide's one-off dates out, keeps the calendar's annual rows undated, and keeps its history", () => {
    for (const gone of ['60th', 'Dec 24', 'Dec 30', 'Dec 31', 'Jan 3-4', 'Snowglobe', 'sunset on December 30', 'until early January', 'December 26', 'on opening day (November 25)', '8 hidden gems', 'started December 6', 'From December 18', 'turns 100 years old']) {
      expect(PARK_CITY_TOWN_GUIDE, gone).not.toContain(gone);
    }
    for (const kept of [
      'Holiday-Week Calendar',
      'Christmas Eve | Christmas Eve Torchlight Parade - skiers carry lights down the slope at sunset | Canyons Village',
      "Book dinners early over Christmas and New Year's",
      "[ ] Book dinners early for the week between Christmas and New Year's.",
      'It opened on December 18, 2015',
      '7 hidden gems',
      'Winter schedules run all ski season.',
      'The theatre opened on Christmas Day 1926.',
      'It opened on November 19, 2026',
      'Pick Your Day',
    ]) {
      expect(PARK_CITY_TOWN_GUIDE, kept).toContain(kept);
    }
  });
});

const pdfOf = async (name) => {
  const { readPdf } = await import('./_lib/guideDropper.js');
  return readPdf(readFileSync(new URL(`../public/guides/${name}`, import.meta.url)));
};

// The dated strings scripts/guides-redact-static.py took out (its SKI_GONE and
// CITY_GONE lists): really deleted from the files, not covered up.
const SKI_PDF_GONE = ['December 12', 'Dec 12', '8 in.', 'new snow', 'L I F T S O P E N', 'NOT RUNNING', 'Not running today', 'Opened Dec', 'Open since', 'Opens Dec', 'OPENS DEC', "today's", 'confirmed open today', '18/43', '62/349', '5 AM', 'Dec 11', 'Nov 25', "Today's Ski Report", 'Top 3 Recommended Runs'];
const CITY_PDF_GONE = ['8 hidden gems', 'started December 6', 'From December 18', 'turns 100 years old', 'December 30', 'December 26', 'opening day (November 25)', 'Snowglobe', '60th', 'Dec 24', 'Dec 25', 'Dec 30', 'Dec 31', 'Jan 3-4', 'Until about Jan', 'turns 100 (opened'];

describe('the ski guide PDF', () => {
  it('has none of the dated strings, and its footers count 1 to 10', async () => {
    const pdf = await pdfOf('Park-City-Canyons-2026-Ski-Guide.pdf');
    const all = pdf.pages.join('\n');
    for (const gone of SKI_PDF_GONE) expect(all, gone).not.toContain(gone);
    pdf.pages.forEach((t, i) => expect(t, `page ${i + 1}`).toMatch(new RegExp(`(?:Edition ${i + 1}|\\n${i + 1})\\s*(?:\\n|$)`)));
    expect(all).toContain('Sources checked December 2026');
    expect(all).toContain('P A R K C I T Y & C A N Y O N S V I L L A G E · L I F T S');
  });

  it("has no ski report or Top 3 page (10 pages), and keeps the Canyons Village photo credit", async () => {
    const { readPdf } = await import('./_lib/guideDropper.js');
    const pdf = await readPdf(readFileSync(new URL('../public/guides/Park-City-Canyons-2026-Ski-Guide.pdf', import.meta.url)));
    expect(pdf.pageCount).toBe(10);
    const all = pdf.pages.join('\n');
    expect(all).not.toMatch(/Today's Ski Report|Top 3 Recommended Runs|L I F T S O P E N · 5 A M/);
    // The credit the removed Top 3 page printed, now on the page that still shows the photo.
    expect(pdf.pages[9]).toContain('Canyons Village base. Photo: Leijurv, CC BY-SA, via Wikimedia Commons.');
    expect(pdf.pages[9]).toContain('8. Canyons Village base');
  });
});

describe('the city guide PDF', () => {
  it('has none of the one-off dates, and keeps the annual calendar rows and Pick Your Day', async () => {
    const pdf = await pdfOf('Park-City-Winter-2026-27-City-Guide.pdf');
    expect(pdf.pageCount).toBe(17);
    const all = pdf.pages.join('\n');
    for (const gone of CITY_PDF_GONE) expect(all, gone).not.toContain(gone);
    for (const kept of ['Christmas Eve Torchlight Parade', 'Park City Museum is closed', 'Pick Your Day', "over Christmas and New Year's", 'It opened on', '7 hidden gems', 'Winter schedules run all ski season.', 'Christmas Day 1926. On the north side']) expect(all, kept).toContain(kept);
  });
});

