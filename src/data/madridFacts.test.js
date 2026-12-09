import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// Madrid facts pass (owner, 2026-12-09): every Madrid landmark page shows
// plain facts, each citing the https page that states it. No opinion words,
// prices, opening hours, weekly schedules, ratings, rankings, street
// addresses, chain-level facts or em/en dashes, and the same for summaries
// and tips.
const ALL = getRegion('madrid').landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted)\b|\bknown for\b/i;
// Lowercase only: "Gran Vía", "San Francisco el Grande" and the "Spanish Grand
// Prix" are names, not praise.
const GRAND = /\bgrand\b(?! piano)/;
// "A major shopping street", "every bullfighter's ambition" (review, 2026-12-09).
const LEANING = /\bmajor\b|\bambition\b/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first talking picture released in Spain", "one of only four ...".
const RANKING_MORE = [/\bfirst\b[^.]*\bin (Spain|Europe|the world)\b/i, /\bone of only\b/i, /\bonly\b[^.]*\bin the world\b/i];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
// "Circo Price" and its founder Thomas Price are names, not prices.
const PRICE = /[$€£]|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\baffordable\b|\blow-cost\b|\badmission\b|\beuros?\b|\b\d+ cents\b/i;
const priceIn = (s) => PRICE.test(s.replace(/\b(Circo|Thomas) Price\b/g, ''));
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly)\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and the Spanish day names.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b|\\b(?:lunes|martes|miércoles|jueves|viernes|sábados?|domingos?)\\b`,
  'i'
);
// Timing that goes stale: "night races", "a late-night club", "every year",
// "each season", "continuously through the day".
const TIMING = /\bnight (races|shows)\b|\blate-night\b|\bevery year\b|\beach (season|summer|year)\b|\bthrough the day\b/i;
const RATING = /\bMichelin\b|\bRepsol\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\bsoles? Repsol\b|\b(?:[1-4]|one|two|three|four)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b/i;
// A house number on a street ("Calle Mayor, 61", "Plaza de Santa Ana 15",
// "32 Spring Street"); years such as "Calle Mayor in 1906" are not addresses.
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}[A-Za-z]? (?:Street|Avenue|Place|Road|Boulevard)\b|\b(?:Calle|Plaza|Paseo|Avenida|Carrera|Costanilla|Glorieta|Ronda|Cava)(?: (?:de|del|de la|de los|de las))? [A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]*(?: (?:de |del |la |los |las )?[A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]*)*,? (?:n[º°o]\.? ?)?(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}\b/;
const CHAIN = /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|the (brand|chain))\b|\boriginal location\b|\bfirst (Madrid )?shop\b/i;
const DASH = /[–—]/;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
// Facts only: "plays its home games here" needs the place's name.
const HERE = /\bhere\b/i;
// A subject-less fragment ("Opened in 1904", "Is run by ...") names nothing.
const FRAGMENT = /^(Is|Was|Has|Had|Opened|Founded|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Designed|Completed|Features|Brings|Traces|Specializes)\b/;

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    isRanking(s) && 'ranking',
    priceIn(s) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s) || TIMING.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    CHAIN.test(s) && 'chain',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

// Kept with no facts: no source found, and nothing shows them closed for good.
const NO_FACTS = new Set(['heladeria-veneta', 'casa-julio-croquetas']);

describe('Madrid facts', () => {
  it('has every landmark, without Rocambolesc (no Madrid shop on its own list)', () => {
    expect(ALL.length).toBe(114);
    expect(ALL.some((l) => l.id === 'rocambolesc' || /rocambolesc/i.test(l.name))).toBe(false);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the two no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !NO_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain facts or dashes', () => {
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
    const bad = ALL.flatMap((l) => l.facts.filter((f) => DANGLING.test(f) || HERE.test(f) || FRAGMENT.test(f) || !/[.!?]$/.test(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('keeps summaries and tips just as plain, with no "free"', () => {
    const bad = [];
    for (const l of ALL)
      for (const [k, s] of [['summary', l.summary], ['tip', l.tip]]) {
        if (!s) continue;
        const p = problems(s);
        if (/\bfree\b/i.test(s)) p.push('free');
        if (DANGLING.test(s)) p.push('dangling');
        if (p.length) bad.push(`${l.id} ${k} [${p.join(',')}]: ${s}`);
      }
    expect(bad).toEqual([]);
  });

  it('shows the moved and renamed places where they are now', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    // Café Central moved into the Ateneo de Madrid (OSM relation 22449567).
    expect(byId['cafe-central-jazz']).toMatchObject({ name: 'Café Central Ateneo', lat: 40.415241, lng: -3.6982345 });
    // Villa Rosa's tablao was renamed after a dispute over the old name.
    expect(byId['villa-rosa-tablao'].name).toBe('Tablao Flamenco 1911');
  });
});
