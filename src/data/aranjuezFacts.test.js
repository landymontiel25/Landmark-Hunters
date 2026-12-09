import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// Aranjuez facts pass (owner, 2026-12-09), the same rules as Cape Town's,
// Madrid's and Milan's: every Aranjuez landmark page shows plain facts, each
// citing the https page that states it. No opinion words, prices, opening
// hours, weekly schedules (English or Spanish day names), ratings or awards,
// rankings, street addresses, chain lines, future plans or em/en dashes, and
// the same for summaries and tips. Added for Aranjuez: staffing lines (owner,
// chef, management, "led by"), recurring activities (guided tours, annual
// events), visiting info, side-business lines (takeaway, private events),
// meal times and British spellings. Review (2026-12-09) brought back Cape
// Town's review lines (toll, evening timing, sundowners, "aims to",
// comparisons), night lighting, Eat Out / Blue Flag / New7Wonders and the
// University chain line, and removed four places with hand-typed points.
const REGION = getRegion('aranjuez');
const ALL = REGION.landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|classic|reputation|dramatic|scenic|bohemian|authoritative|affectionately|exquisite|opulent|romantic|dazzling|graceful|well-regarded|well-liked|quintessential|authentic)\b|\bknown for\b|\bwell known\b|\bnoted for\b/i;
// Lowercase only: "Casa Grande" is a name, not praise.
const GRAND = /\bgrand(est)?\b(?! piano)/;
const LEANING = /\bmajor\b|\bambition\b/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic|acclaimed|monumental)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first bullring in Spain", "one of only four ...".
const RANKING_MORE = [/\bfirst\b[^.]*\bin (Spain|Europe|the world)\b/i, /\bone of only\b/i, /\bonly\b[^.]*\bin the world\b/i];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
const PRICE = /[$€£]|\bEUR\b|\beuros?\b|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\bgood value\b|\badmission\b|\btickets?\b|\bfree\b(?!-range)/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly)\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and the Spanish day names ("cerrado los lunes").
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b|(?<!\\p{L})(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?)(?!\\p{L})`,
  'iu'
);
// Timing that goes stale: "club nights", "every year", "each season", "a
// 15-minute visit", "allow 3.5 hours".
const TIMING =
  /\b(club|music) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) (year|spring|summer|season)\b|\bannual(ly)?\b|\bevery day\b|\bseason opens\b|\bnight lighting\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b|\b(allow|takes?) (around |about |under )?(an? |\d+(\.\d+)? )?hours?\b|\bunder an hour\b/i;
// Meal times are a schedule too: "breakfast and lunch", "menú del día".
const MEALS = /\b(breakfast|lunch|dinner|supper|menú del día)\b/i;
// Ratings and awards: Michelin stars, guides, review sites, heritage-at-risk
// lists.
const RATING =
  /\bMichelin\b|\bEat Out\b|\bBlue Flag\b|\bNew ?7 ?Wonders\b|\bRepsol\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\bRed List\b|\bHispania Nostra\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;
// A house number on a street ("Calle Real 1", "Avenida de Palacio, 2",
// "46 Carretera de Andalucía").
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}[A-Za-z]? (?:[A-Z][\w'-]* ){0,3}(?:Street|Avenue|Place|Road|Boulevard|Drive|Lane|Calle|Avenida|Plaza|Carretera|Paseo)\b|\b(?:Calle|Avenida|Carretera|Paseo|Plaza)(?: (?:de|del|de la|de las|de los))? [\p{Lu}][\p{L}'-]*(?: [\p{Lu}][\p{L}'-]*)*,? (?!1[0-9]\d\d\b|20\d\d\b)\d{1,4}\b/u;
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\b(?:part of|managed by|run by) (?:the )?University\b|\bgroup of (?:restaurants|museums)\b/i;
const GROUP = /\bGroup\b/;
// Cape Town's review lines: a toll is a cost; evening timing and sundowners
// are marketing and schedule; "aims to" is a claim; "as many as in" is a
// comparison.
const REVIEW = [/\btoll\b/i, /\bthroughout the evening\b/i, /\bsundowners?\b|\bgolden hour\b/i, /\baims to\b/i, /\bas many as in\b/i];
// A chef, owner or "led by" line goes stale; so does "third generation".
const STAFF = /\b(currently )?led by\b|\bchefs?\b|\bowners?\b|\bowned by\b|\bowning\b|\bmanagement\b|\bmanaged by\b|\bfamily-run\b|\b(second|third|fourth) generation\b/i;
// Recurring activities: "guided tours", "annual festival", "hosts events",
// "tastings", "camps", "workshops".
const RECURRING = /\bguided (tours?|visits?)\b|\btours? (run|depart|leave)\b|\bseasonal\b|\b(hosts?|holds?|stages?|runs?)\b[^.]{0,30}\bevents?\b|\bmusic events?\b|\btastings?\b|\bworkshops?\b|\bcamps?\b|\bconcerts?\b|\bprogram(me)?\b/i;
// Visiting info: booking, reservations, time slots, accessibility, parking.
const VISITING =
  /\bbook(ing)? (ahead|a time|online)\b|\btime slots?\b|\breservations?\b|\breserve (a|ahead|your)\b|\bby appointment\b|\bwheelchair\b|\bparking\b|\bopen to (the )?(public|visitors)\b|\bclosed to (the )?public\b|\bvisitors (can|may|must)\b|\bcheck (the )?opening\b/i;
// Side businesses: takeaway, delivery, private events, shops, "also runs".
const SIDE =
  /\btake-?away\b|\btake home\b|\bto go\b|\bdelivery\b|\bcatering\b|\bprivate events?\b|\bgift shop\b|\bonline shop\b|\bsecond menu\b|\balso (runs|sells|offers|operates)\b|\brents?\b|\brentals?\b/i;
// US spelling: "gray", "laborer", "center", "meter", "theater".
const BRITISH =
  /\b\w*(labour|colour|flavour|honour|favour|neighbour|harbour|centre|metre|litre|theatre|organis|recognis|realis|travell|catalogue)\w*\b|\bgrey\b/i;
const DASH = /[–—]/;
const FUTURE = /\bwill\b|\bplans? to\b|\bslated\b|\b(?:is|are) (?:set|due|scheduled) to\b|\bin progress\b|\bunder way\b/i;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
const HERE = /\bhere\b/i;
const FRAGMENT = /^(Is|Was|Has|Had|Opened|Founded|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Designed|Completed|Features|Brings|Traces|Specializes|Named|Home to|Part of|Lies|Located)\b/;

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    isRanking(s) && 'ranking',
    PRICE.test(s) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s) || TIMING.test(s) || MEALS.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    (CHAIN.test(s) || GROUP.test(s)) && 'chain',
    FUTURE.test(s) && 'future',
    REVIEW.some((r) => r.test(s)) && 'review',
    STAFF.test(s) && 'staff',
    RECURRING.test(s) && 'recurring',
    VISITING.test(s) && 'visiting',
    SIDE.test(s) && 'side-business',
    BRITISH.test(s) && 'spelling',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

// Each fact names its place: the name (without its parenthetical) or one of
// these English or short forms.
const ALIASES = {
  'palacio-real-aranjuez': ['Royal Palace of Aranjuez'],
  'salon-de-porcelana-aranjuez': ['Porcelain Room'],
  'freson-de-aranjuez': ['strawberries', 'Strawberries'],
  'rio-tajo-aranjuez': ['Tagus'],
  'iglesia-de-san-antonio': ['Church of San Antonio'],
  'casa-de-oficios-y-caballeros': ['Casa de Caballeros y Oficios'],
  'bodega-del-real-cortijo': ['Real Cortijo', 'Real Bodega'],
  'reserva-el-regajal': ['El Regajal-Mar de Ontígola'],
  'almibar-restaurant': ['Restaurante Almíbar'],
  'asador-el-corral-de-la-abuela': ['El Corral de la Abuela'],
};
const names = (l) => [l.name.replace(/\s*\(.*\)$/, ''), ...(ALIASES[l.id] || [])];

// Kept with no facts: no source found, and nothing clearly shows them closed
// (OSM checked 2026-12-09): Carême, La Almazara, Rusiñol, Tenta Brewing and
// Isabelo are mapped in OSM at their points. The canoe club's only lines
// (rentals, location, school sessions) came from an empty script shell, not
// a page.
const NO_FACTS = new Set([
  'heladeria-isabelo',
  'restaurante-careme-aranjuez',
  'restaurante-la-almazara',
  'restaurante-rusinol-aranjuez',
  'tenta-brewing-aranjuez',
  'club-piraguismo-aranjuez',
]);
// Kept with fewer than five: only these facts had a source and passed review.
const FEW_FACTS = new Set([
  'casa-jose-restaurant',
  'casa-pablo-restaurant',
  'freson-de-aranjuez',
  'museo-faluas-reales',
  'aguatinta-restaurant',
  'iglesia-de-san-antonio',
  'postas-taperia',
  'almibar-restaurant',
  'rio-tajo-aranjuez',
  'bierlab-aranjuez',
  'teatro-real-carlos-iii',
]);
// Removed (review, 2026-12-09): hand-typed points with no OSM element and no
// source, against the rule that a place goes on the map only at a point OSM
// returns.
const REMOVED = ['churreria-palomino', 'dolce-fusione-gelato', 'el-tomate-restaurant', 'heladeria-la-rotonda'];

describe('Aranjuez facts', () => {
  it('has every landmark, without the four hand-typed places', () => {
    expect(ALL.length).toBe(48);
    expect(ALL.every((l) => l.region === 'aranjuez')).toBe(true);
    expect(ALL.filter((l) => REMOVED.includes(l.id)).map((l) => l.id)).toEqual([]);
  });

  it('puts Heladería Isabelo on its OSM point', () => {
    // OSM node 5981365488: "Isabelo", amenity=cafe, cuisine=ice_cream, Calle
    // de las Moreras.
    expect(ALL.find((l) => l.id === 'heladeria-isabelo')).toMatchObject({ lat: 40.0354412, lng: -3.59729 });
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('cites no page on the wrong or dead restaurant sites', () => {
    const WRONG = /casa-pablo\.com|restaurantelaalmazara\.com|careme\.es/i;
    const bad = ALL.flatMap((l) => [...Object.values(l.factSources || {}), l.bookingUrl || ''].filter((u) => WRONG.test(u)).map((u) => `${l.id}: ${u}`));
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the ones no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !NO_FACTS.has(l.id) && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
    expect(ALL.filter((l) => l.facts.length === 0).map((l) => l.id).sort()).toEqual([...NO_FACTS].sort());
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, staffing, schedules, visiting or side-business lines', () => {
    const bad = ALL.flatMap((l) => l.facts.flatMap((f) => problems(f).map((p) => `${l.id} [${p}]: ${f}`)));
    expect(bad).toEqual([]);
  });

  // The fact bullets' own rules (src/lib/factBullets.js), shared with every
  // city: address lines, recurring schedules, chain lines, guides, admission.
  it('passes isCleanFact, facts, summaries and tips', () => {
    const bad = ALL.flatMap((l) => [...l.facts, l.summary, l.tip].filter((f) => f && !isCleanFact(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences naming the place', () => {
    const bad = ALL.flatMap((l) =>
      l.facts
        .filter((f) => DANGLING.test(f) || HERE.test(f) || /\balso\b/i.test(f) || FRAGMENT.test(f) || !/\.$/.test(f) || !names(l).some((n) => f.includes(n)))
        .map((f) => `${l.id}: ${f}`)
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

  it('keeps out the details the sources disagree on or that go stale', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    const text = (id) => [...byId[id].facts, byId[id].summary, byId[id].tip || ''];
    // English and Spanish Wikipedia give different years or builders.
    expect(text('plaza-de-toros-aranjuez').filter((s) => /\b179\d\b|inaugurat/i.test(s))).toEqual([]);
    expect(text('teatro-real-carlos-iii').filter((s) => /\breopen|\b20\d\d\b/i.test(s))).toEqual([]);
    expect(text('real-cortijo-san-isidro').filter((s) => /\b1766\b/.test(s))).toEqual([]);
    expect(text('casa-de-infantes').filter((s) => /Serrano|\b17[67]\d\b/.test(s))).toEqual([]);
    expect(text('casa-de-oficios-y-caballeros').filter((s) => /\b1770\b|finished|completed/i.test(s))).toEqual([]);
    expect(text('iglesia-de-san-antonio').filter((s) => /Bonav[ií]a|ordered/i.test(s))).toEqual([]);
    // Closures, restorations in progress and the opening-year claim.
    expect(text('casa-del-labrador').filter((s) => /reopen|closed|restoration/i.test(s))).toEqual([]);
    expect(text('jardin-del-parterre').filter((s) => /restoration/i.test(s))).toEqual([]);
    expect(text('almibar-restaurant').filter((s) => /\b1982\b|generation/i.test(s))).toEqual([]);
    // The Tren de la Fresa's running-service lines go stale; its steam
    // engines run only sometimes ("en ocasiones").
    expect(text('tren-de-la-fresa').filter((s) => /hostess|departs|usually|Delicias/i.test(s))).toEqual([]);
    // Kayak rental lines came from a script bundle, not a page.
    expect(text('club-piraguismo-aranjuez').filter((s) => /\brent|kayak|paddleboard|time slot/i.test(s))).toEqual([]);
  });
});
