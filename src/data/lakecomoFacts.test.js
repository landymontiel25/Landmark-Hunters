import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// Lake Como facts pass (owner, 2026-12-09), the same rules as Milan's and
// Paris's: every Lake Como landmark page shows plain facts, each citing the
// https page that states it. No opinion words, prices or "free", opening
// hours, clock times, weekly schedules (English or Italian day names), tolls,
// ratings or awards, rankings, street addresses, chain or parent-group facts,
// staffing lines, future plans or em/en dashes, and the same for summaries
// and the tips that stay.
const REGION = getRegion('lake-como');
const ALL = REGION.landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|classic|reputation|romance|romantic|pioneering|distinguished|sensation|celebrated|scenic|picturesque|luxury|luxurious|opulent|dramatic|perfect)\b|\bknown for\b|\bwell known\b|\bin the heart of\b/i;
// Lowercase only: the "Grand Hotel Tremezzo" is a name, not praise.
const GRAND = /\bgrand\b(?! piano)/;
const LEANING = /\bmajor\b|\bambition\b/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first ... in Italy", "one of only four ...", "as many as in Rome",
// "surpassed that of China".
const RANKING_MORE = [
  /\bfirst\b[^.]*\bin (Italy|Lombardy|Europe|the world)\b/i,
  /\bone of only\b/i,
  /\bonly\b[^.]*\bin the world\b/i,
  /\bas many as in\b/i,
  /\b(surpass|outnumber|outrank)\w*\b/i,
];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
const PRICE =
  /[$€£]|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\btickets?\b|\beuros?\b|\blire\b(?! banknote)|\b\d+ cents\b|\btolls?\b/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly|hourly)\b|\bevery hour\b|\b\d{1,2}:\d\d\b|\balle ore\b|\bdalle ore\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and the Italian day names.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b|(?<![\\p{L}])(?:luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabat[oi]|domenic(?:a|he))(?![\\p{L}])`,
  'iu'
);
// Timing that goes stale: "club nights", "every year", "each season", "a
// 15-minute visit", "throughout the evening", "lit after dark", and yearly
// dates ("the season opens on 7 December").
const TIMING =
  /\b(club|music|theme|themed) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) year\b|\bevery day\b|\beach (season|summer)\b|\bseason opens\b|\bopens on \d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b|\bnight lighting\b|\bafter dark\b|\bthrough the day\b|\bthroughout the (evening|day|night)\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b|\bseasonal(ly)?\b/i;
const RATING = /\bMichelin\b|\bGambero Rosso\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;
// A house number on a street ("Salita Mella 13", "Via Vitani, 16", "32
// Spring Street"); years such as "Via Regina in 1905" are not addresses.
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}[A-Za-z]? (?:Street|Avenue|Place|Road|Boulevard)\b|\b(?:Via|Viale|Piazza|Piazzale|Corso|Largo|Vicolo|Salita|Lungolario|Passeggiata)(?: (?:de|del|della|dei|degli|delle|di|San|Santa|Sant'))? [A-ZÀÈÉÌÒÙ][\wàèéìòù'-]*(?: (?:de |del |della |dei |degli |delle |di |e )?[A-ZÀÈÉÌÒÙ][\wàèéìòù'-]*)*,? (?:n[º°o]\.? ?)?(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}\b/;
// Chain and owner lines: "other locations", "the brand", "part of the ...
// Group", "acquired by its current owning family".
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\bfirst (Como )?shop\b|\bGroup\b|\bLVMH\b|\bowning family\b/;
// Staffing and ownership go stale: "staffed by", "employs 40 people", "the
// waiters", "the current owner", "Chef ...", "same management", "led by".
const STAFF =
  /\bstaff(ed|ing|s)?\b|\bemploy(s|ees?)\b|\bwait(er|ers|ress|resses)\b|\bowners?\b|\bchefs?\b|\bmanagement\b|\bled by\b|\bexecutive chef\b/i;
// Recurring activities go stale: "training sessions", "guided tours", "an
// annual festival".
const RECURRING = /\btraining sessions?\b|\bguided tours?\b|\bannual(ly)?\b/i;
const DASH = /[–—]/;
// Plans go stale: "plan to largely demolish it", "will host", "began
// redeveloping".
const FUTURE = /\bwill\b|\bplans? to\b|\b(?:is|are) (?:set|due|scheduled) to\b|\bredevelop/i;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
// Facts only: "was filmed here" needs the place's name.
const HERE = /\bhere\b/i;
// A subject-less fragment ("Opened in 1904", "Is run by ...") names nothing.
const FRAGMENT = /^(Is|Was|Has|Had|Opened|Founded|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Designed|Completed|Features|Brings|Traces|Specializes|Sparkles|Rises|Stood|Built|Named|Offers|Stands|Lies|Home to|Part of|Located)\b/;

// "Free" is a price, but not in food terms ("gluten-free", "free-range").
const FREE = /\bfree\b(?!-range)/i;
const freeIn = (s) => FREE.test(s.replace(/\b[\w]+-free\b/gi, ''));

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    isRanking(s) && 'ranking',
    (PRICE.test(s) || freeIn(s)) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s) || TIMING.test(s) || RECURRING.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    CHAIN.test(s) && 'chain',
    STAFF.test(s) && 'staff',
    FUTURE.test(s) && 'future',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

// Kept with no facts: no source states anything about them that passes these
// rules. OpenStreetMap still maps the shops and the square (checked
// 2026-12-09); the bench has no page of its own.
const NO_FACTS = new Set(['la-fabbrica-del-gelato', 'piazza-giuseppe-garibaldi-menaggio', 'osteria-il-pozzo', 'osteria-del-gallo-como', 'the-10-10-bench']);
// Kept with fewer than five: only these facts had a source.
const FEW_FACTS = new Set([
  'gelab-gelateria',
  'hotel-ristorante-la-darsena',
  'menaggio-lakefront-promenade',
  'piazza-cavour-como',
  'punta-spartivento-bellagio',
  'ristorante-sociale-como',
  'ristorante-terrazza-barchetta',
  'passerella-degli-innamorati-varenna',
]);
// Sites of other businesses with the same names (review, 2026-12-09).
const WRONG_SITES = /osteriailpozzo\.it|osteriadelgallo\.it|hoteldarsena\.it|\/\/(www\.)?gelab\.it|lafabbricadelgelato\.com/i;

describe('Lake Como facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(59);
    expect(ALL.every((l) => l.region === 'lake-como')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('never cites or links the sites of other businesses with the same names', () => {
    const bad = [];
    for (const l of ALL) {
      for (const [f, u] of Object.entries(l.factSources || {})) if (WRONG_SITES.test(u)) bad.push(`${l.id}: ${u}: ${f}`);
      for (const k of ['website', 'bookingUrl']) if (l[k] && WRONG_SITES.test(l[k])) bad.push(`${l.id} ${k}: ${l[k]}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the ones no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !NO_FACTS.has(l.id) && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
    expect(ALL.filter((l) => l.facts.length === 0).map((l) => l.id).sort()).toEqual([...NO_FACTS].sort());
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain or staffing facts, plans or dashes', () => {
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

  it('spells facts, summaries and tips in US English, like every other city', () => {
    const UK = /\b\w*(metre|colour|flavour|centre|theatre|honour|artefact|storey|neighbour|favour)\w*\b/i;
    expect(ALL.flatMap((l) => [...l.facts, l.summary, l.tip].filter((s) => s && UK.test(s)).map((s) => `${l.id}: ${s}`))).toEqual([]);
  });

  it('keeps the region tagline plain', () => {
    expect(problems(REGION.tagline)).toEqual([]);
  });

  it('keeps no Porta Torre height, since the English and Italian pages disagree', () => {
    const l = ALL.find((x) => x.id === 'porta-torre-como');
    expect([...l.facts, l.summary, l.tip].filter((s) => s && /\b\d+ ?(m|metres|meters)\b|\bhigh\b|\btall\b/i.test(s))).toEqual([]);
  });

  it('keeps nothing about visiting Isola Comacina for food or its artists houses', () => {
    // The island's restaurant and artists' houses have been closed since COVID.
    const l = ALL.find((x) => x.id === 'isola-comacina-viewpoint');
    expect([...l.facts, l.summary, l.tip].filter((s) => s && /restaurant|locanda|caf[eé]|artists/i.test(s))).toEqual([]);
  });

  it('cites the Orrido di Bellano age only to its own site', () => {
    const l = ALL.find((x) => x.id === 'orrido-di-bellano');
    const age = l.facts.filter((f) => /million years/i.test(f));
    expect(age.map((f) => l.factSources[f])).toEqual(['https://www.orridobellano.eu/it/orrido-di-bellano/']);
  });

  it('names Ristorante Barchetta as its own site does', () => {
    const l = ALL.find((x) => x.id === 'ristorante-terrazza-barchetta');
    expect(l.name).toBe('Ristorante Barchetta');
  });
});
