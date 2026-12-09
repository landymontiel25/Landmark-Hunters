import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// Cape Town facts pass (owner, 2026-12-09), the same rules as Madrid's and
// Milan's: every Cape Town landmark page shows plain facts, each citing the
// https page that states it. No opinion words, prices, opening hours, weekly
// schedules (English or Afrikaans day names), ratings or awards, rankings,
// street addresses, chain or parent-group facts, future plans or em/en
// dashes, and the same for summaries and tips. Review (2026-12-09) added
// tolls, evening timing, sundowners, "aims to", comparisons and staffing lines.
const REGION = getRegion('cape-town');
const ALL = REGION.landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|classic|reputation|dramatic|scenic|bohemian|authoritative|affectionately)\b|\bknown for\b|\bwell known\b|\bnoted for\b/i;
// Lowercase only: "Grand Parade" is a name, not praise.
const GRAND = /\bgrand\b(?! piano)/;
const LEANING = /\bmajor\b|\bambition\b/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic|acclaimed)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first Holocaust centre in Africa", "one of only four ...".
const RANKING_MORE = [/\bfirst\b[^.]*\bin (South Africa|Africa|Europe|the world)\b/i, /\bone of only\b/i, /\bonly\b[^.]*\bin the world\b/i];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
// "Free" as a cost; "free-range" meat is a food term.
const PRICE = /[$€£]|\bR ?\d|\bZAR\b|\brands?\b|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\btickets?\b|\bfree\b(?!-range)/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly)\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and the Afrikaans day names.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b|\\b(?:sondae?|maandae?|dinsdae?|woensdae?|donderdae?|vrydae?|saterdae?)\\b`,
  'i'
);
// Timing that goes stale: "club nights", "a late-night club", "every year",
// "each season", "a 15-minute visit", "350 concerts a year", "allow 3.5 hours".
const TIMING =
  /\b(club|music) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) year\b|\bannual(ly)?\b|\bevery day\b|\beach (season|summer)\b|\bseason opens\b|\bnight lighting\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b|\b(allow|takes?) (around |about |under )?(an? |\d+(\.\d+)? )?hours?\b|\bunder an hour\b/i;
// Ratings and awards: Blue Flag status, New7Wonders, Michelin, Eat Out.
const RATING =
  /\bMichelin\b|\bEat Out\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\bBlue Flag\b|\bNew ?7 ?Wonders\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;
// A house number on a street ("108 Shortmarket Street", "Bree Street 12").
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}[A-Za-z]? (?:[A-Z][\w'-]* ){0,3}(?:Street|Avenue|Place|Road|Boulevard|Drive|Lane|Straat|Weg)\b|\b(?:Street|Road|Avenue|Boulevard|Straat),? (?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}\b/;
// Chain and owner lines: "other locations", "sister restaurant", "part of
// the Iziko group", "managed by Iziko museums", "part of the University".
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\b(?:part of|managed by|run by) (?:the )?(?:Iziko|University)\b|\bIziko (?:group|museums)\b|\bTest Kitchen\b|\bgroup of (?:restaurants|museums)\b/i;
// Capitalized only: "school group visits" is not a company.
const GROUP = /\bGroup\b/;
// Review (2026-12-09): a toll is a cost; evening timing and sundowners are
// marketing and schedule; "aims to" is a claim, not a fact; "as many as in
// the United Kingdom" is a comparison; a chef or "led by" line goes stale.
const REVIEW = [/\btoll\b/i, /\bthroughout the evening\b/i, /\bsundowners?\b|\bgolden hour\b/i, /\baims to\b/i, /\bas many as in\b/i];
const STAFF = /\b(currently )?led by\b|\bexecutive chef\b/i;
const DASH = /[–—]/;
// Plans go stale: "huts slated for replacement", "will host".
const FUTURE = /\bwill\b|\bplans? to\b|\bslated\b|\b(?:is|are) (?:set|due|scheduled) to\b/i;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
// Facts only: "was imprisoned here" needs the place's name.
const HERE = /\bhere\b/i;
// A subject-less fragment ("Opened in 1904", "Is run by ...") names nothing.
const FRAGMENT = /^(Is|Was|Has|Had|Opened|Founded|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Designed|Completed|Features|Brings|Traces|Specializes|Named|Home to|Part of|Lies|Located)\b/;

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    isRanking(s) && 'ranking',
    PRICE.test(s) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s) || TIMING.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    (CHAIN.test(s) || GROUP.test(s)) && 'chain',
    FUTURE.test(s) && 'future',
    REVIEW.some((r) => r.test(s)) && 'review',
    STAFF.test(s) && 'staff',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

// Kept with no facts: no source found, and nothing clearly shows them closed
// (checked 2026-12-09). Africa Café's domain is parked, but OSM still maps it
// as a restaurant; the Springbok Experience's domain is gone and OSM has no
// element for it, but no page says it closed.
const NO_FACTS = new Set(['africa-cafe', 'springbok-rugby-museum']);
// Kept with fewer than five: only these facts had a source.
const FEW_FACTS = new Set([
  'sea-point-pavilion',
  'harbour-house-kalk-bay',
  'the-bungalow-clifton',
  'baxter-theatre-centre',
  'la-colombe',
  'truth-coffee',
  'cape-town-science-centre',
]);

describe('Cape Town facts', () => {
  it("has every landmark, without Mzoli's (closed indefinitely since May 2021)", () => {
    expect(ALL.length).toBe(77);
    expect(ALL.every((l) => l.region === 'cape-town')).toBe(true);
    expect(ALL.some((l) => l.id === 'mzolis' || /mzoli/i.test(l.name))).toBe(false);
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
  it('passes isCleanFact, facts, summaries and tips', () => {
    const bad = ALL.flatMap((l) => [...l.facts, l.summary, l.tip].filter((f) => f && !isCleanFact(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences', () => {
    const bad = ALL.flatMap((l) =>
      l.facts.filter((f) => DANGLING.test(f) || HERE.test(f) || /\balso\b/i.test(f) || FRAGMENT.test(f) || !/[.!?]$/.test(f)).map((f) => `${l.id}: ${f}`)
    );
    expect(bad).toEqual([]);
  });

  it('keeps summaries and tips just as plain', () => {
    const bad = [];
    for (const l of ALL)
      for (const [k, s] of [['summary', l.summary], ['tip', l.tip]]) {
        if (!s) continue;
        const p = problems(s);
        if (DANGLING.test(s)) p.push('dangling');
        if (p.length) bad.push(`${l.id} ${k} [${p.join(',')}]: ${s}`);
      }
    expect(bad).toEqual([]);
  });

  it('keeps the region tagline plain', () => {
    expect(problems(REGION.tagline)).toEqual([]);
  });

  it('shows the moved and renamed places as they are now', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    // The Cape Wheel on Breakwater Boulevard: OSM way 422170709.
    expect(byId['cape-wheel']).toMatchObject({ lat: -33.9026832, lng: 18.4192895 });
    // Oranjezicht City Farm Market across the road since December 2025: OSM
    // way 1456471920 (check_date 2025-12-06).
    expect(byId['oranjezicht-market']).toMatchObject({ lat: -33.9029354, lng: 18.4178306 });
    // Officially the DHL Stadium since 2021.
    expect(byId['cape-town-stadium'].name).toBe('DHL Stadium');
  });

  it('keeps nothing about places that are gone or plans that may change', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    const text = (l) => [...l.facts, l.summary, l.tip || ''];
    // Rhodes Memorial's café burned down in the 2021 Table Mountain fire.
    expect(text(byId['rhodes-memorial']).filter((s) => /caf[eé]|tea room|restaurant/i.test(s))).toEqual([]);
    // Muizenberg's beach huts are being replaced.
    expect(text(byId['muizenberg-beach']).filter((s) => /\bhuts?\b/i.test(s))).toEqual([]);
    // The Pot Luck Club: no sister-restaurant or group lines.
    expect(text(byId['pot-luck-club']).filter((s) => /sister|Test Kitchen|group/i.test(s))).toEqual([]);
  });
});
