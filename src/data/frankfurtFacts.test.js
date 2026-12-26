import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { checkPlace, problems, standAlone } from './factRules.js';

// Frankfurt facts pass (owner, 2026-12-09), the same rules as Lake Como's and
// NYC's: every Frankfurt landmark page shows plain facts, each citing the
// https page that states it. The rules themselves are shared with every city
// (src/data/factRules.js); this file adds German day names and clock words,
// staffing, recurring activities, visiting info, side businesses, meal times
// and US spelling, and keeps Frankfurt's own counts and place checks.
const REGION = getRegion('frankfurt');
const ALL = REGION.landmarks;
const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
const text = (l) => [...l.facts, l.summary, l.tip].filter(Boolean);
const lines = (l) => text(l).map((s) => [l.id, s]);

// Weekly schedules and clock times in German: "Montag", "dienstags",
// "Ruhetag", "geöffnet", "Öffnungszeiten", "10 Uhr".
const GERMAN_DAYS =
  /(?<![\p{L}])(?:montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?|sonnabends?|sonntags?|feiertags?|werktags?|ruhetag|wochenende|geöffnet|geschlossen|öffnungszeiten)(?![\p{L}])|\b\d{1,2}(?:[.:]\d\d)? ?Uhr\b/iu;
// Staffing goes stale: "staffed by", "employs 40 people", "the waiters", "the
// current owner", "chef Anna Weber", "management", "led by". A past post with
// its years stays ("director from 1945 to 1974").
const STAFFING =
  /\bstaff(ed|ing|s)?\b|\bemploy(s|ees?)\b|\bwait(er|ers|ress|resses)\b|\bowners?\b|\bchefs?\b|\bmanagement\b|\bled by\b|\b(?:current|new) (?:director|manager)\b/i;
// Recurring activities go stale: "training sessions", "guided tours", "hosts
// concerts and events", "regular readings", "workshops".
const RECURRING =
  /\btraining sessions?\b|\bguided tours?\b|\bannual(ly)?\b|\b(?:hosts|holds|offers) (?:regular )?(?:concerts|events|festivals|markets|readings|workshops|parties)\b|\bregular(?:ly)?\b|\bworkshops?\b/i;
// Visiting info belongs nowhere on a fact or summary: "visits are by
// registration", "visitors can climb", "can be climbed", "by appointment",
// "free to enter", "shows are usually in German".
const VISITING =
  /\bvisits? (?:are|is|require)\b|\bvisitors (?:can|may|must|need|should)\b|\bcan be (?:climbed|visited|booked|toured|reached)\b|\bby (?:registration|appointment|reservation)\b|\bbook(?:ing)? (?:ahead|in advance)\b|\bto (?:enter|climb|visit)\b|\busually in German\b/i;
// Side businesses: shops, catering, event hire and merchandise.
const SIDE_BUSINESS =
  /\b(?:gift|museum|online|souvenir) shops?\b|\bwebshop\b|\bcatering\b|\bprivate (?:events|parties|hire)\b|\bevent (?:space|rental|hire)s?\b|\bvenue hire\b|\bmerchandise\b|\btakeaway\b|\bdelivery\b/i;
// Meal times in German as well as English ("breakfast and lunch" is in the
// shared rules): "Frühstück", "Mittagstisch", "Abendessen".
const MEALS = /(?<![\p{L}])(?:frühstück|mittagstisch|mittagessen|abendessen|abendkarte)(?![\p{L}])/iu;
// "First ... in Germany", "Germany's oldest", "Frankfurt's only".
const RANKING_DE = /\bfirst\b[^.]*\bin (?:Germany|Hesse|Frankfurt)\b|\b(?:Germany|Hesse|Frankfurt)['’]s (?:first|only|oldest|largest|tallest|busiest)\b/i;
// US spelling, like every other city.
const UK = /\b\w*(metre|colour|flavour|centre|theatre|honour|artefact|storey|neighbour|favour)\w*\b/i;

describe('Frankfurt facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(33); // 32 + Frankfurt-Hahn Airport (2026-12-26)
    expect(ALL.every((l) => l.region === 'frankfurt')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  // No exceptions: the five landmarks review cut below five were topped up
  // with history and physical facts from their pages (2026-12-09).
  it('has 5 or more facts on every landmark', () => {
    expect(ALL.filter((l) => l.facts.length < 5).map((l) => l.id)).toEqual([]);
  });

  it('writes dates in US order ("March 18, 2015", not "18 March 2015")', () => {
    const DAY_FIRST = /\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December)\b/;
    expect(ALL.flatMap(lines).filter(([, s]) => DAY_FIRST.test(s))).toEqual([]);
  });

  it('keeps undated counts that go stale out: zoo animals, market products, collection sizes', () => {
    const bad = ALL.flatMap(lines).filter(([, s]) => /\b\d[\d,]* (?:animals|species|products|works)\b/i.test(s));
    expect(bad).toEqual([]);
    expect(text(byId['frankfurt-airport']).filter((s) => /destinations/.test(s))).toEqual(['As of 2022, Frankfurt Airport served 330 destinations.']);
  });

  it('passes the shared fact rules on facts, summaries and tips (isCleanFact included)', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences ending in a period', () => {
    const bad = ALL.flatMap((l) => l.facts.filter((f) => standAlone(f).length || !/\.$/.test(f)).map((f) => `${l.id} [${standAlone(f)}]: ${f}`));
    expect(bad).toEqual([]);
  });

  it('keeps German day names, clock times and meal times out', () => {
    const bad = ALL.flatMap(lines).filter(([, s]) => GERMAN_DAYS.test(s) || MEALS.test(s));
    expect(bad).toEqual([]);
  });

  it('keeps staffing, recurring activities and side businesses out', () => {
    const bad = ALL.flatMap(lines).filter(([, s]) => STAFFING.test(s) || RECURRING.test(s) || SIDE_BUSINESS.test(s));
    expect(bad).toEqual([]);
  });

  it('keeps visiting info out of facts and summaries', () => {
    const bad = ALL.flatMap((l) => [...l.facts, l.summary].filter((s) => VISITING.test(s)).map((s) => `${l.id}: ${s}`));
    expect(bad).toEqual([]);
  });

  it('keeps German rankings out', () => {
    expect(ALL.flatMap(lines).filter(([, s]) => RANKING_DE.test(s))).toEqual([]);
  });

  it('spells facts, summaries and tips in US English, like every other city', () => {
    expect(ALL.flatMap(lines).filter(([, s]) => UK.test(s))).toEqual([]);
  });

  it('keeps the region tagline plain, without "major" even as a capitalized word', () => {
    expect(problems(REGION.tagline)).toEqual([]);
    expect(REGION.tagline).not.toMatch(/\bmajor\b/i);
  });

  it('dates the Städel only as its cited page does (founded in 1817)', () => {
    const l = byId['staedel-museum'];
    const years = text(l).filter((s) => /\b18(15|16|17)\b/.test(s));
    expect(years).toEqual(['The Städel Museum was founded in 1817 following a bequest by Frankfurt banker Johann Friedrich Städel.']);
    expect(l.factSources[years[0]]).toBe('https://en.wikipedia.org/wiki/St%C3%A4del');
  });

  it('keeps no Goethe University owner line on Museum Giersch', () => {
    expect(text(byId['museum-giersch']).filter((s) => /Goethe|universit/i.test(s))).toEqual([]);
  });

  it('keeps no terminal count on Frankfurt Airport', () => {
    expect(text(byId['frankfurt-airport']).filter((s) => /terminal/i.test(s))).toEqual([]);
  });

  it('keeps the corrected lines: Grüneburgpark has a Korean garden, not a Japanese one, and the Hauptbahnhof five halls', () => {
    expect(text(byId.grueneburgpark).filter((s) => /Japanese/i.test(s))).toEqual([]);
    expect(text(byId['frankfurt-hauptbahnhof']).filter((s) => /three (?:iron )?(?:train sheds|train halls)/i.test(s))).toEqual([]);
  });
});
