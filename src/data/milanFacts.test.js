import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// Milan facts pass (owner, 2026-12-09), the same rules as Madrid's: every
// Milan and Monza landmark page shows plain facts, each citing the https page
// that states it. No opinion words, prices, opening hours, weekly schedules
// (English or Italian day names), ratings or awards, rankings, street
// addresses, chain or parent-group facts, future plans or em/en dashes, and
// the same for summaries. Tips were dropped.
const REGION = getRegion('milan');
const ALL = REGION.landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|classic|reputation)\b|\bknown for\b|\bwell known\b/i;
// Lowercase only: the "Italian Grand Prix" is a name, not praise.
const GRAND = /\bgrand\b(?! piano)/;
const LEANING = /\bmajor\b|\bambition\b/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first ... in Italy", "one of only four ...".
const RANKING_MORE = [/\bfirst\b[^.]*\bin (Italy|Europe|the world)\b/i, /\bone of only\b/i, /\bonly\b[^.]*\bin the world\b/i];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
const PRICE = /[$€£]|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\beuros?\b|\b\d+ cents\b/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly)\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and the Italian day names.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b|\\b(?:luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabat[oi]|domenic(?:a|he))\\b`,
  'i'
);
// Timing that goes stale: "club nights", "a late-night club", "every year",
// "each season", "a 15-minute visit", "350 concerts a year", and yearly
// dates ("the season opens on 7 December").
const TIMING =
  /\b(club|music) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) year\b|\bevery day\b|\beach (season|summer)\b|\bseason opens\b|\bopens on \d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b|\bnight lighting\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b/i;
const RATING = /\bMichelin\b|\bGambero Rosso\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;
// A house number on a street ("Via Spadari 9", "Via Santa Marta, 11",
// "32 Spring Street"); years such as "Via Spadari in 1912" are not addresses.
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}[A-Za-z]? (?:Street|Avenue|Place|Road|Boulevard)\b|\b(?:Via|Viale|Piazza|Piazzale|Corso|Largo|Vicolo|Ripa|Alzaia)(?: (?:de|del|della|dei|degli|delle|di|San|Santa|Sant'))? [A-ZÀÈÉÌÒÙ][\wàèéìòù'-]*(?: (?:de |del |della |dei |degli |delle |di |e )?[A-ZÀÈÉÌÒÙ][\wàèéìòù'-]*)*,? (?:n[º°o]\.? ?)?(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}\b/;
// Chain and owner lines: "other locations", "the brand", "part of the
// Campari Group", "bought by LVMH" (review, 2026-12-09).
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\bfirst (Milan )?shop\b|\bGroup\b|\bLVMH\b|\bCampari-owned\b/;
const DASH = /[–—]/;
// Plans go stale: "plan to largely demolish it", "will host".
const FUTURE = /\bwill\b|\bplans? to\b|\b(?:is|are) (?:set|due|scheduled) to\b/i;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
// Facts only: "was crowned here" needs the place's name.
const HERE = /\bhere\b/i;
// A subject-less fragment ("Opened in 1904", "Is run by ...") names nothing.
const FRAGMENT = /^(Is|Was|Has|Had|Opened|Founded|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Designed|Completed|Features|Brings|Traces|Specializes)\b/;

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    isRanking(s) && 'ranking',
    PRICE.test(s) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s) || TIMING.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    CHAIN.test(s) && 'chain',
    FUTURE.test(s) && 'future',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

// Kept with no facts: no source states anything that passes these rules, and
// OpenStreetMap still maps each one as open (checked 2026-12-09).
const NO_FACTS = new Set(['trattoria-milanese', 'san-giorgio-ristorante-pizzeria', 'latteria-san-marco', 'mag-cafe-navigli', 'gelateria-la-romana-monza']);
// Kept with fewer than five: only these facts had a source.
const FEW_FACTS = new Set(['gelateria-marghera', 'via-italia-monza', 'saint-georges-premier-monza', 'ratana-milano']);

describe('Milan facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(108);
    expect(ALL.every((l) => l.region === 'milan')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the ones no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !NO_FACTS.has(l.id) && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
    expect(ALL.filter((l) => l.facts.length === 0).map((l) => l.id).sort()).toEqual([...NO_FACTS].sort());
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain facts, plans or dashes', () => {
    const bad = ALL.flatMap((l) => l.facts.flatMap((f) => problems(f).map((p) => `${l.id} [${p}]: ${f}`)));
    expect(bad).toEqual([]);
  });

  // The fact bullets' own rules (src/lib/factBullets.js), shared with every
  // city: address lines, recurring schedules, chain lines, guides, admission.
  it('passes isCleanFact, facts and summaries', () => {
    const bad = ALL.flatMap((l) => [...l.facts, l.summary].filter((f) => f && !isCleanFact(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences', () => {
    const bad = ALL.flatMap((l) =>
      l.facts.filter((f) => DANGLING.test(f) || HERE.test(f) || /\balso\b/i.test(f) || FRAGMENT.test(f) || !/[.!?]$/.test(f)).map((f) => `${l.id}: ${f}`)
    );
    expect(bad).toEqual([]);
  });

  it('keeps summaries just as plain, with no "free", and has no tips', () => {
    const bad = [];
    for (const l of ALL) {
      const p = problems(l.summary);
      if (/\bfree\b/i.test(l.summary)) p.push('free');
      if (DANGLING.test(l.summary)) p.push('dangling');
      if (p.length) bad.push(`${l.id} [${p.join(',')}]: ${l.summary}`);
    }
    expect(bad).toEqual([]);
    expect(ALL.filter((l) => l.tip).map((l) => l.id)).toEqual([]);
  });

  it('keeps the region tagline plain', () => {
    expect(problems(REGION.tagline)).toEqual([]);
  });

  it('pins Gelateria La Romana at its Monza shop, not in Milan', () => {
    // OSM node 2371151034, Via Carlo Alberto, Monza.
    const l = ALL.find((x) => x.id === 'gelateria-la-romana-monza');
    expect(l).toMatchObject({ lat: 45.5851465, lng: 9.2753564 });
  });

  it('keeps nothing about the Ratanà building it leaves on 15 January 2027', () => {
    const l = ALL.find((x) => x.id === 'ratana-milano');
    expect([...l.facts, l.summary].filter((s) => /de Castillia|Catella/i.test(s))).toEqual([]);
  });
});
