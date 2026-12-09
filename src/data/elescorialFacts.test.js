import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// El Escorial facts pass (owner, 2026-12-09), the Cape Town rules and more:
// every El Escorial landmark page shows plain facts, each citing the https
// page that states it. No opinion words, prices, opening hours, weekly
// schedules (English or Spanish day names), ratings or awards, rankings,
// street addresses, chain or parent-group facts, future plans or em/en
// dashes, and the same for summaries and tips. On top of Cape Town's: no
// staffing (owner, chef, management, "led by"), recurring activities
// (guided tours, training sessions, annual events), visiting info (entry
// routes, "open to visitors on", "can be visited"), side-business lines
// ("also runs", "runs a ... cart"), event lines (evacuations, wildfires),
// and US spelling (center, color, flavor, meter) like the rest of the file.
// Review (2026-12-09) added pet policies, meal times, menus and wine
// pairings, Holy Week, romería and festival lines, and -re spellings.
const REGION = getRegion('el-escorial');
const ALL = REGION.landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|classic|reputation|dramatic|scenic|bohemian|authoritative|affectionately)\b|\bknown for\b|\bwell known\b|\bnoted for\b/i;
// Lowercase only: "Gran Cocido" is a dish's name, not praise.
const GRAND = /\bgrand\b(?! piano)/;
const LEANING = /\bmajor\b|\bambition\b/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic|acclaimed)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first ... in Spain", "one of only four ...".
const RANKING_MORE = [/\bfirst\b[^.]*\bin (Spain|Europe|the world)\b/i, /\bone of only\b/i, /\bonly\b[^.]*\bin the world\b/i];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
// "Free" as a cost, "admission-free" too; only dietary and material
// compounds ("gluten-free", "lead-free", "free-range") are not prices.
const PRICE = /[$€£]|\beuros?\b|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\btickets?\b|(?<!\b(?:gluten|sugar|dairy|lactose|nut|alcohol|meat|fat|salt|egg|soy|caffeine|lead|plastic|BPA|chemical|pesticide)-)\bfree\b(?!-range)/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly)\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and the Spanish day names.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b|(?<![\\p{L}])(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?)(?![\\p{L}])`,
  'iu'
);
// Timing that goes stale: "club nights", "a late-night club", "every year",
// "each season", "a 15-minute visit", "350 concerts a year", "allow 3.5 hours".
const TIMING =
  /\b(club|music) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) year\b|\bannual(ly)?\b|\bevery day\b|\beach (season|summer)\b|\bseason opens\b|\bnight lighting\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b|\b(allow|takes?) (around |about |under )?(an? |\d+(\.\d+)? )?hours?\b|\bunder an hour\b/i;
// Ratings and awards: Michelin stars, Repsol Suns, guide listings, prizes.
const RATING =
  /\bMichelin\b|\bRepsol\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\bBlue Flag\b|\bNew ?7 ?Wonders\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?(?:stars?|suns?|soles)\b|\bstar rating\b|\bawards?\b|\bawarded\b|\bprizes?\b|\bpremios?\b/i;
// A house number on a street ("12 Calle Floridablanca", "Calle del Rey 12").
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}[A-Za-z]? (?:[A-Z][\w'-]* ){0,3}(?:Street|Avenue|Place|Road|Boulevard|Drive|Lane)\b|\b(?:Calle|Plaza|Avenida|Paseo|Carretera)(?: (?:de|del|de la|de los|las|los))? [\p{Lu}][\p{L}' ]*,? (?:n\.?º ?)?(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}\b/u;
// Chain and owner lines: "other locations", "sister restaurant", "the brand".
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\bgroup of (?:restaurants|museums)\b/i;
// Capitalized only: "school group visits" is not a company.
const GROUP = /\bGroup\b/;
// Cape Town review (2026-12-09): tolls, evening timing, sundowners, "aims
// to", comparisons.
const REVIEW = [/\btoll\b/i, /\bthroughout the evening\b/i, /\bsundowners?\b|\bgolden hour\b/i, /\baims to\b/i, /\bas many as in\b/i];
// Staffing goes stale: owners, chefs, management, "led by".
const STAFF = /\b(currently )?led by\b|\bexecutive chef\b|\bchef(?:-owner)?s?\b|\bowners?\b|\bmanagement\b|\bhead cook\b/i;
// Recurring activities go stale: tours, sessions, yearly programs.
const ACTIVITY = /\bguided (?:tours?|visits?)\b|\btraining sessions?\b|\b(?:runs|holds|organi[sz]es|offers|hosts) [^.]*\bworkshops\b|\bannual(?:ly)?\b|\b(?:each|every) year\b|\byearly\b/i;
// Visiting info: entry routes and visitor access.
const VISIT =
  /\bentry route\b|\bentrances?\b|\b(?:visitors|guests) (?:enter|reach|access)\b|\benters? through\b|\bopen to (?:visitors|the public) on\b|\bcan be visited\b|\bgives? access\b|\breserve in advance\b|\bbook ahead\b/i;
// Side businesses: "also runs a pizzeria", "runs a coffee cart".
const SIDE = /\balso runs\b|\bruns an? [^.]*\b(?:cart|pizzeria|shop|stand|kiosk|truck|bar|café)\b/i;
// Event lines: evacuations and wildfires go stale and alarm.
const EVENT = /\bevacuat\w*\b|\bwildfires?\b/i;
// Review (2026-12-09): pet policies, meal times, menus and wine pairings
// change; Holy Week, romería and festival lines are calendar timing.
const PETS = /\bdog-friendly\b|\bpet-friendly\b|\bpets?\b|\bdogs? (?:are )?(?:welcome|allowed)\b/i;
const MEALTIME = /\bbreakfasts?\b|\blunch(?:es)?\b|\bdinners?\b|\bsnacks?\b|\bmeriendas?\b|\bbrunch\b/i;
const MENU =
  /\bwine pairings?\b|\bpairs? [^.]*\bwines?\b|\btasting menus?\b|\bno fixed menu\b|\bmenu\b[^.]*\bchang\w*|\bchang\w* with (?:the )?(?:seasons?|market)\b|\bdishes that change\b/i;
const CALENDAR = /\bHoly Week\b|\bSemana Santa\b|\bromer[ií]as?\b|\bfestivals?\b|\bfiestas?\b|\bpilgrimages?\b|\bon many occasions\b/i;
// US spelling, like the rest of the file (center, sepulcher, theater, meter;
// "Centro", "Teatro" and a capitalized "Centre" in names are fine).
const UK = /\b(?:centre\w*|sepulchre\w*|theatre\w*|fibre\w*|colour\w*|flavour\w*|metres?|kilometres?|labour\w*|honour\w*|favour\w*|neighbour\w*|organis\w*|remodelled|grey)\b/;
const DASH = /[–—]/;
// Plans go stale: "will host", "slated for".
const FUTURE = /\bwill\b|\bplans? to\b|\bslated\b|\b(?:is|are) (?:set|due|scheduled) to\b/i;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
// Facts only: "was buried here" needs the place's name.
const HERE = /\bhere\b/i;
// A subject-less fragment ("Opened in 1977", "Home to ...") names nothing.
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
    ACTIVITY.test(s) && 'activity',
    VISIT.test(s) && 'visiting',
    SIDE.test(s) && 'side business',
    EVENT.test(s) && 'event',
    PETS.test(s) && 'pets',
    MEALTIME.test(s) && 'meal time',
    MENU.test(s) && 'menu',
    CALENDAR.test(s) && 'calendar',
    UK.test(s) && 'spelling',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

// Kept with no facts: no source found, and OpenStreetMap does not show them
// closed (checked 2026-12-09). Los Valencianos (node 6653652571) and La
// Parrilla del Príncipe (node 9320893612) are mapped at their points; La
// Fonda Genara and Campo a través have no OSM element, but no page says
// they closed.
const NO_FACTS = new Set(['fonda-genara', 'los-valencianos-helados', 'parrilla-principe', 'campo-a-traves-helados']);
// Kept with fewer than five: only these facts had a source.
const FEW_FACTS = new Set([
  'montia-restaurant',
  'la-lonja',
  'plaza-de-la-constitucion',
  'pasteleria-ponton',
  'paco-pastel',
  'antigua-canela',
  'ermita-virgen-de-gracia',
  'fuente-del-seminario',
  'teatro-auditorio-san-lorenzo-de-el-escorial',
  'vesta-taberna',
]);

describe('El Escorial facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(60);
    expect(ALL.every((l) => l.region === 'el-escorial')).toBe(true);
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

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain, staff, activity, visiting or event lines, plans, UK spelling or dashes', () => {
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

  it('counts "admission-free" as a price, but not dietary compounds', () => {
    expect(PRICE.test('The garden is admission-free.')).toBe(true);
    expect(PRICE.test('Entry is free.')).toBe(true);
    expect(PRICE.test('The bakery makes gluten-free bread.')).toBe(false);
  });

  it('keeps the region tagline plain', () => {
    expect(problems(REGION.tagline)).toEqual([]);
  });

  it('keeps nothing the owner ruled out', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    const text = (l) => [...l.facts, l.summary, l.tip || ''];
    // Restaurante Horizontal: sources disagree on its chef; no kitchen staff lines.
    expect(text(byId['restaurante-horizontal']).filter((s) => /\bchef|\bcook(?!ing)|\bkitchen (?:is|team)\b|led by/i.test(s))).toEqual([]);
    // No Michelin, Repsol or award lines on Montia, no award lines on Pontón.
    expect(text(byId['montia-restaurant']).filter((s) => /Michelin|Repsol|\bstars?\b|\bsun\b|award|guide|recogni/i.test(s))).toEqual([]);
    expect(text(byId['pasteleria-ponton']).filter((s) => /award|prize|premio|champion|campeonato|winner|won\b|mejor/i.test(s))).toEqual([]);
    // No green fees at the golf club.
    expect(text(byId['real-club-de-golf-la-herreria']).filter((s) => /green[- ]fee|\bfees?\b|tee[- ]time/i.test(s))).toEqual([]);
    // No wildfire evacuation at Robledo de Chavela.
    expect(text(byId['nasa-robledo-de-chavela']).filter((s) => /evacuat|wildfire/i.test(s))).toEqual([]);
    // campoatraves.es is a florist, not the ice cream shop.
    expect(ALL.filter((l) => /campoatraves\.es/i.test(JSON.stringify(l))).map((l) => l.id)).toEqual([]);
  });

  it('says the private places are private', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    for (const id of ['torre-fortaleza-campillo', 'tercera-casa-de-oficios', 'cocheras-del-rey', 'la-granjilla-la-fresneda'])
      expect(byId[id].facts.some((f) => /\bprivate\b/i.test(f)), id).toBe(true);
  });
});
