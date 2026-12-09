import { isCleanFact } from '../lib/factBullets.js';

// Shared fact rules (owner, 2026-12-09): one strictest set for every city's
// facts test (Madrid, Milan, Paris, Cape Town, Park City), so a rule fixed
// for one city is fixed for all. A landmark page shows plain facts: no
// opinion words, rankings, prices, opening hours or schedules, ratings or
// awards, street addresses, chain or parent-group lines, future plans,
// staffing, comparisons or em/en dashes. Each fact also stands on its own as
// a full sentence. City tests keep their own counts and place checks.

// Opinion words. "Classic" only as praise ("a classic", "the classic",
// "classic example"): "classic cocktails", "Classic French dishes" and the
// "World Baseball Classic" are menu words and names.
const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|reputation|dramatic|scenic|bohemian|authoritative|affectionately|pioneering|distinguished|sensation|celebrated)\b|\bknown for\b|\bwell known\b|\bnoted for\b/i;
// Lowercase only: the Romantic period, a Romantic-style garden or the
// romantic model of English parks are art history; romance as a mood is not.
const ROMANCE = /\bromance\b|\bromantic\b(?! (?:style|model|period|era|movement|garden|park)s?\b)/;
const CLASSIC = /\b(?:[Aa]|[Tt]he) classic\b|\bclassic examples?\b/;
// Lowercase only: "Gran Vía", "Grand Parade", the "Grand Palais" and the
// "Spanish Grand Prix" are names; a "grand piano" or "grand opening" is not
// praise.
const GRAND = /\bgrand\b(?! (?:piano|opening))/;
// "A major shopping street", "every bullfighter's ambition".
const LEANING = /\bmajor\b|\bambition\b/i;
// A capitalized word inside a sentence is part of a name, not praise:
// "Nathan's Famous", "a Best Western hotel", "Major League Baseball". The
// opinion checks run on the text with those words taken out. Lowercase
// "famous" and "best" stay opinion, and so does a capitalized word that
// opens a sentence ("Famous for its pastries").
const NAME_WORD = /(?<![.!?:]["”'’)]?\s+)(?<=\S\s+)[A-Z][\w'’-]*/g;
export const withoutNames = (text) => text.replace(NAME_WORD, '');

const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic|acclaimed)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first talking picture released in Spain", "one of only four ...".
const RANKING_MORE = [
  /\bfirst\b[^.]*\bin (Spain|Italy|France|Paris|South Africa|Africa|Europe|the world)\b/i,
  /\bone of only\b/i,
  /\bonly\b[^.]*\bin the world\b/i,
];

// Prices, in any currency: "$12", "€8", "R50", "ZAR", "euros", "30 cents",
// tickets and admission. The u flag and letter lookarounds keep "ZAR" from
// matching the end of "Alcázar" (\b treats "á" as a break). A ticket-window
// counter is how a bar takes orders, not a price.
const PRICE =
  /[$€£]|(?<![\p{L}\p{N}])(?:ZAR|rands?)(?![\p{L}])|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(?:er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\beuros?\b|\b\d+ cents\b|\btickets?\b(?!-window)|\btoll\b/iu;
const RAND = /(?<![\p{L}\p{N}])R ?\d/u;
// Names, not prices: Madrid's Circo Price and its founder Thomas Price.
const PRICE_NAMES = /\b(?:Circo|Thomas) Price\b/g;
// "Free" as a cost ("free parking", "free admission"). Other senses stay:
// gluten-free, nut-free, contact-free, free-range, the "free-press" case,
// "free land" given in 1890s history, "to free New Granada", butterflies
// that "fly free".
const FREE = /(?<![\p{L}-])(?<!\b(?:to|fly) )free(?![\p{L}-])(?! (?:land|press)\b)/iu;

// Meal times: "breakfast and lunch", "breakfast, brunch, lunch and
// dinner", "lunch and dinner", "a breakfast spot". "Breakfast burritos" is
// a dish.
const MEALS =
  /\bbreakfast(?:,| and| or) (?:brunch,? (?:and )?)?(?:brunch|lunch|dinner)\b|\blunch (?:and|or) dinner\b|\bbreakfast (?:spot|eatery|cafe|café|place|joint|restaurant|diner)s?\b/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly|hourly)\b|\bevery hour\b|\b\d{1,2}h\d{0,2}\b|\bheures?\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights", and Spanish, Italian, French and Afrikaans
// day names. "Mardi Gras" is a festival, not a Tuesday.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b` +
    `|(?<![\\p{L}])(?:lunes|martes|miércoles|jueves|viernes|sábados?|domingos?` +
    `|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabat[oi]|domenic(?:a|he)` +
    `|lundis?|mardis?(?! Gras)|mercredis?|jeudis?|vendredis?|samedis?|dimanches?` +
    `|sondae?|maandae?|dinsdae?|woensdae?|donderdae?|vrydae?|saterdae?)(?![\\p{L}])`,
  'iu'
);
// Timing that goes stale: "club nights", "a late-night club", "an annual
// fair", "every year", "each season", "a 15-minute visit", "350 concerts a
// year", "allow 3.5 hours", and yearly dates ("the season opens on 7
// December").
const TIMING =
  /\b(club|music|theme|themed) nights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) year\b|\bannual(ly)?\b|\bevery day\b|\beach (season|summer)\b|\bseason opens\b|\bopens on \d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b|\bnight lighting\b|\bafter dark\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b|\b(allow|takes?) (around |about |under )?(an? |\d+(\.\d+)? )?hours?\b|\bunder an hour\b|\bthroughout the evening\b|\bsundowners?\b|\bgolden hour\b/i;

// Ratings, guides and awards. A praise title stays out even as a name:
// "named America's Best Rose Garden", "named Best Cheesecake in Madrid",
// nicknamed "The World’s Most Famous Arena".
const TITLE = /\b(?:[Nn]amed|[Vv]oted|[Cc]rowned|[Nn]icknamed|[Dd]ubbed|[Bb]illed as|[Cc]alled)\b[^.]{0,40}?\b(?:Best|Most|Top|Greatest|Finest|Famous)\b/;
const RATING =
  /\bMichelin\b|\bJames Beard\b|\bRepsol\b|\bGambero Rosso\b|\bGault (et|&) Millau\b|\bEat Out\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\bBlue Flag\b|\bNew ?7 ?Wonders\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;

// A house number on a street, in English, Afrikaans, Spanish, Italian or
// French ("108 Shortmarket Street", "1500 Kearns Blvd", "Bree Street 12",
// "Calle Mayor, 61", "Via Santa Marta, 11", "2 bis avenue Foch"). Years
// ("Calle Mayor in 1906") and areas ("14,000 square metres") are not addresses.
const NOT_YEAR = '(?!1[0-9]\\d\\d\\b|20\\d\\d\\b)';
// A US house number can look like a year ("1500 Kearns Blvd"), so the
// English pattern skips only numbers after a year word ("in 1890 Main Street").
const AFTER_YEAR_WORD = '(?<!\\b(?:[Ii]n|[Ss]ince|[Uu]ntil|[Bb]y|[Ff]rom|[Oo]f|[Bb]efore|[Aa]fter|[Aa]round|[Cc]irca|[Aa]nd|[Bb]etween) )';
const ADDRESS = [
  new RegExp(`${AFTER_YEAR_WORD}\\b\\d{1,4}[A-Za-z]? (?:[A-Z][\\w'-]* ){0,3}(?:Street|Avenue|Place|Road|Boulevard|Drive|Lane|Highway|Parkway|Way|Court|Straat|Weg|Blvd|Ave|St|Rd|Dr|Ln|Hwy|Pkwy)\\b|\\b(?:Street|Road|Avenue|Boulevard|Straat),? ${NOT_YEAR}\\d{1,4}\\b`),
  new RegExp(
    `\\b(?:Calle|Plaza|Paseo|Avenida|Carrera|Costanilla|Glorieta|Ronda|Cava)(?: (?:de|del|de la|de los|de las))? [A-ZÁÉÍÓÚÑ][\\wáéíóúñü'-]*(?: (?:de |del |la |los |las )?[A-ZÁÉÍÓÚÑ][\\wáéíóúñü'-]*)*,? (?:n[º°o]\\.? ?)?${NOT_YEAR}\\d{1,4}\\b`
  ),
  new RegExp(
    `\\b(?:Via|Viale|Piazza|Piazzale|Corso|Largo|Vicolo|Ripa|Alzaia)(?: (?:de|del|della|dei|degli|delle|di|San|Santa|Sant'))? [A-ZÀÈÉÌÒÙ][\\wàèéìòù'-]*(?: (?:de |del |della |dei |degli |delle |di |e )?[A-ZÀÈÉÌÒÙ][\\wàèéìòù'-]*)*,? (?:n[º°o]\\.? ?)?${NOT_YEAR}\\d{1,4}\\b`
  ),
  new RegExp(
    `(?<![\\d,.])\\b${NOT_YEAR}\\d{1,4}(?: ?(?:bis|ter))?,? (?:[Rr]ue|[Aa]venue|[Bb]oulevard|[Pp]lace|[Qq]uai|[Ii]mpasse|[Pp]assage|[Cc]ours|[Aa]llée|[Ss]quare|[Vv]illa|[Cc]haussée|[Ff]aubourg) (?:de |du |des |de la |d')?[A-ZÀ-Ý]`
  ),
];

// Chain and owner lines: "other locations", "sister restaurant", "part of
// the Iziko group", "owned by LVMH", "its ninth Utah location", "also has a
// location in Salt Lake City", "also owns Matilda". "Run by the University
// of Milan" names the owner and stays.
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain))\b|\boriginal location\b|\bfirst (?:[A-Z]\w+ )?shop\b|\b(?:part of|managed by) (?:the )?(?:Iziko|University)\b|\brun by (?:the )?Iziko\b|\bIziko (?:group|museums)\b|\bTest Kitchen\b|\bgroup of (?:restaurants|museums)\b|\bLVMH\b|\bCampari-owned\b|\b(?:has|have) (?:a )?locations? in\b|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)) (?:[\w&'.+-]+ ){0,4}?locations?\b|\balso owns?\b|\balso runs? (?:\w+ )?locations?\b/i;
// Capitalized only: "school group visits" is not a company.
const GROUP = /\bGroup\b/;

// Plans go stale: "huts slated for replacement", "will host". The noun stays:
// "opened under the will of Clotilde", "free will". "Will" as a name is
// capitalized.
const FUTURE = /(?<!\b(?:the|his|her|their|its|a|free|own) )\bwill\b(?! of\b)|\bplans? to\b|\bslated\b|\b(?:is|are) (?:set|due|scheduled) to\b/i;

// Staffing goes stale: "is led by Chef and Owner Adam Ross", "led by Chef de
// Cuisine", "executive chef", "wine director". History stays: "a
// restoration led by Pinin Brambilla Barcilon", "OMA, led by Rem Koolhaas".
const STAFF =
  /\b(?:is|are|currently|has been|have been) led by\b|\bled by (?:the )?(?:chef|executive chef|wine director)\b|\bexecutive chef\b|\bchef de cuisine\b|\bwine director\b/i;

// Claims and comparisons: "aims to", "as many as in the United Kingdom".
const REVIEW = [/\baims to\b/i, /\bas many as in\b/i];

const DASH = /[–—]/;

// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
export const DANGLING = /^(He|She|It|Its|They|This|That|These|Those|Also|The same)\b/;
// Facts only: "was imprisoned here" needs the place's name.
export const HERE = /\bhere\b/i;
// "Also" leans on another fact ("Maison Glacée also serves coffee"). An
// alternative name ("also known as", "also called") and the title "The Sun
// Also Rises" stay.
const ALSO = /\balso\b/i;
const ALSO_OK = /\balso (?:known as|called)\b|\bThe Sun Also Rises\b/gi;
// A subject-less fragment ("Opened in 1904", "Is run by ...") names nothing.
// A participle that opens a clause before a named subject stays: "Built in
// the Fascist era, the Arengario ...".
export const FRAGMENT =
  /^(?:Is|Was|Has|Had|Sits|Hosts|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Features|Brings|Traces|Specializes|Home to|Part of|Lies|Sparkles|Rises|Stood)\b|^(?:Opened|Founded|Designed|Completed|Named|Located|Built)\b(?![^.]*, (?:the )?[A-Z])/;
// A full sentence ends in . ! or ?, inside a closing quote or not:
// 'takes its name from "snowy mountain."'.
export const END = /[.!?]["'”’]?$/;

/** The content rules a fact, summary, tip or tagline breaks. */
export function problems(s) {
  const n = withoutNames(s);
  const opinion = OPINION.test(n) || ROMANCE.test(n) || CLASSIC.test(n) || GRAND.test(n) || LEANING.test(n);
  const ranking = RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
  const p = s.replace(PRICE_NAMES, '');
  const price = PRICE.test(p) || RAND.test(p) || FREE.test(p);
  return [
    opinion && 'opinion',
    ranking && 'ranking',
    price && 'price',
    (HOURS.test(s) || MEALS.test(s) || SCHEDULE.test(s) || TIMING.test(s)) && 'hours',
    (RATING.test(s) || TITLE.test(s)) && 'rating',
    ADDRESS.some((r) => r.test(s)) && 'address',
    (CHAIN.test(s) || GROUP.test(s)) && 'chain',
    FUTURE.test(s) && 'future',
    REVIEW.some((r) => r.test(s)) && 'review',
    STAFF.test(s) && 'staff',
    DASH.test(s) && 'dash',
  ].filter(Boolean);
}

/** The stand-alone checks a fact breaks: dangling, here, also, fragment, end. */
export function standAlone(text) {
  return [
    DANGLING.test(text) && 'dangling',
    HERE.test(text) && 'here',
    ALSO.test(text.replace(ALSO_OK, '')) && 'also',
    FRAGMENT.test(text) && 'fragment',
    !END.test(text) && 'end',
  ].filter(Boolean);
}

/**
 * Every rule a line breaks. kind 'fact' adds the stand-alone checks;
 * 'summary' and 'tip' add dangling; 'tagline' is content rules only.
 */
export function checkText(text, kind = 'fact') {
  const r = problems(text);
  if (kind === 'fact') return [...r, ...standAlone(text)];
  if (kind !== 'tagline' && DANGLING.test(text)) r.push('dangling');
  return r;
}

/**
 * Every broken rule on a landmark's facts, summary and tip, including the
 * fact bullets' own isCleanFact, as "id kind [rules]: text" lines.
 */
export function checkPlace(l) {
  const lines = [...(l.facts || []).map((f) => ['fact', f]), ['summary', l.summary], ['tip', l.tip]];
  const bad = [];
  for (const [kind, text] of lines) {
    if (!text) continue;
    const r = checkText(text, kind);
    if (!isCleanFact(text)) r.push('isCleanFact');
    if (r.length) bad.push(`${l.id} ${kind} [${r.join(',')}]: ${text}`);
  }
  return bad;
}
