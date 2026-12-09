import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// Paris facts pass (owner, 2026-12-09), the same rules as Madrid's and
// Milan's: every Paris landmark page shows plain facts, each citing the https
// page that states it. No opinion words, prices, opening hours, weekly or
// hourly schedules (English or French day names), ratings or awards,
// rankings, street addresses, chain or parent-group facts, future plans or
// em/en dashes or "free", and the same for summaries and the tips that stay.
const REGION = getRegion('paris');
const ALL = REGION.landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|classic|reputation|romance|romantic|pioneering|distinguished|sensation|celebrated)\b|\bknown for\b|\bwell known\b/i;
// Lowercase only: the "Grand Palais", "Grand Bassin" and "Le Grand Rex" are
// names, not praise.
const GRAND = /\bgrand\b(?! piano)/;
const LEANING = /\bmajor\b|\bambition\b/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first ... in France", "one of only four ...".
const RANKING_MORE = [/\bfirst\b[^.]*\bin (France|Paris|Europe|the world)\b/i, /\bone of only\b/i, /\bonly\b[^.]*\bin the world\b/i];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
const PRICE = /[$€£]|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\beuros?\b|\b\d+ cents\b/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly|hourly)\b|\bevery hour\b|\b\d{1,2}h\d{0,2}\b|\bheures?\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and the French day names. French clock
// times ("23h", "18h30", "heures") are caught with the hours above.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b|(?<![\\p{L}])(?:lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?)(?![\\p{L}])`,
  'iu'
);
// Timing that goes stale: "club nights", "a late-night club", "every year",
// "each season", "a 15-minute visit", "350 concerts a year", and yearly
// dates ("the season opens on 7 December").
const TIMING =
  /\b(club|music|theme|themed) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) year\b|\bevery day\b|\beach (season|summer)\b|\bseason opens\b|\bopens on \d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b|\bnight lighting\b|\bafter dark\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b/i;
const RATING = /\bMichelin\b|\bGault (et|&) Millau\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;
// A house number on a street ("2 bis avenue Foch", "6 Place
// Saint-Germain-des-Prés", "32 Spring Street"); years such as "Rue Richer in
// 1869" and areas such as "14,000 square metres" are not addresses.
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}[A-Za-z]? (?:Street|Avenue|Place|Road|Boulevard)\b|(?<![\d,.])\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}(?: ?(?:bis|ter))?,? (?:[Rr]ue|[Aa]venue|[Bb]oulevard|[Pp]lace|[Qq]uai|[Ii]mpasse|[Pp]assage|[Cc]ours|[Aa]llée|[Ss]quare|[Vv]illa|[Cc]haussée|[Ff]aubourg) (?:de |du |des |de la |d')?[A-ZÀ-Ý]/;
// Chain and owner lines: "other locations", "the brand", "part of the ...
// Group", "owned by LVMH" (review, 2026-12-09).
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\bfirst (Paris )?shop\b|\bGroup\b|\bLVMH\b/;
const DASH = /[–—]/;
// Plans go stale: "plan to largely demolish it", "will host".
const FUTURE = /\bwill\b|\bplans? to\b|\b(?:is|are) (?:set|due|scheduled) to\b/i;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
// Facts only: "was crowned here" needs the place's name.
const HERE = /\bhere\b/i;
// A subject-less fragment ("Opened in 1904", "Is run by ...") names nothing.
const FRAGMENT = /^(Is|Was|Has|Had|Opened|Founded|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Designed|Completed|Features|Brings|Traces|Specializes|Sparkles|Rises|Stood|Built)\b/;

// "Free" is a price, but not in food terms ("free-range", "gluten-free").
const FREE = /\bfree\b(?!-range)/i;
const freeIn = (s) => FREE.test(s.replace(/\b[\w]+-free\b/gi, ''));

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    isRanking(s) && 'ranking',
    (PRICE.test(s) || freeIn(s)) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s) || TIMING.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    CHAIN.test(s) && 'chain',
    FUTURE.test(s) && 'future',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

// Kept with fewer than five: only these facts had a source (Le Duplex's
// DJ line was dropped in review, 2026-12-09: a dated event listing).
const FEW_FACTS = new Set(['le-duplex']);

describe('Paris facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(51);
    expect(ALL.every((l) => l.region === 'paris')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the one no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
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

  it('keeps the Eiffel Tower sparkle fact free of any schedule', () => {
    const l = ALL.find((x) => x.id === 'eiffel-tower');
    const sparkle = [...l.facts, l.summary, l.tip].filter((s) => s && /sparkl/i.test(s));
    expect(sparkle.filter((s) => /\bhours?\b|\bhourly\b|\bafter dark\b|\bnight(s|ly)?\b|\bevening\b|\bevery\b|\bdusk\b|\bsunset\b/i.test(s))).toEqual([]);
  });

  it('never says Accor Arena still hosts the Paris Masters', () => {
    // The Paris Masters left Bercy after 2024 (en.wikipedia.org/wiki/Accor_Arena).
    const l = ALL.find((x) => x.id === 'accor-arena');
    const masters = [...l.facts, l.summary, l.tip].filter((s) => s && /Paris Masters|\btennis\b/i.test(s));
    expect(masters.filter((s) => !/\buntil 2024\b/.test(s) || /\b(hosts|is home to|is the venue)\b/i.test(s))).toEqual([]);
  });
});
