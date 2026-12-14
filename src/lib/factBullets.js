// The fact bullets under a landmark (owner, 2026-12-09): 3 to 5 of the
// place's own facts, no heading. Shown in an itinerary stop's Show more
// (StopCard) and in the trip builder's quick look (LandmarkSummarySheet).
// Only facts already in the catalog: a fact that breaks the copy rules is
// skipped, never rewritten, and a place with fewer clean facts than `min`
// shows what it has (never padded, never made up). Facts that cite a page
// (`factSources[text]`) come first, each group in its original order. Each
// bullet drops the place's name as its subject (bulletText, below).

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|amazing|hidden gems?|charming|stunning|legendary|renowned|spectacular|beloved|favou?rites?|delicious|popular)\b/i;
const DASH = /[—–]/;
// Prices and charges: "$25", "Fishing and parking cost extra", "a small fee".
const PRICE = /\$|\bcosts?\b|\bfees?\b/i;
const ADDRESS = /^\s*address\s*:/i;
// Opening hours go stale: "Open daily", "Opens at 9", "Hours: ...", "10 am".
const HOURS = /\bopen(s)?\s+(daily|every|from|until|\d)|\bhours\s*:|\b\d{1,2}(:\d{2})?\s?(am|pm)\b/i;
// Weekly schedules go stale too: "Open Sunday through Friday", "Closed on
// Mondays", "a jazz night on Thursdays", "Friday nights are Latin Fever",
// "every Tuesday", "on Friday and Saturday nights", "the first Friday of each
// month". "TGI Fridays", "Good Friday" and "Black Friday" are names, not
// schedules.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const NAMED = '(?<!\\b(?:TGI|Good|Black)\\s)';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|(?<!\\bTGI\\s)\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\bnights\\s+are\\b` +
    `|\\bevery\\s+(?:other\\s+)?${DAY}\\b|${NAMED}\\b${DAY}\\s+(?:nights|mornings|afternoons|evenings)\\b|\\b(?:first|second|third|fourth|last)\\s+${DAY}\\s+of\\b`,
  'i'
);
// "Friday is House Party Friday", "Sunday farmers' markets are a fixture":
// a weekday, up to four lowercase words, then "is"/"are". Case-sensitive so
// a dish or show name ("Sunday Night Lasagna is ...") isn't a schedule.
const DAY_IS = new RegExp(`${NAMED}\\b(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day\\s+(?:[a-z][\\w'’-]*\\s+){0,4}(?:is|are)\\b`);
// "Friday night events": a weekday then a lowercase "night" (review,
// 2026-12-09). "Sunday Night Lasagna" is a dish.
const DAY_NIGHT = new RegExp(`${NAMED}\\b(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day night\\b`);
// Brunch services and weekly runs are schedules too: "Sunday brunch",
// "weekday breakfast", "weekly open mic", "pop-ups every month", "live music
// every day and night", "weekend brunch", "local bands play on weekends".
// History stays: "Started as a weekend hobby", "played live music on
// weekends for decades".
const RECURRING =
  /\bbrunch\b|\bweekly\b|\bweeknights?\b|\bevery (?:day|week|month)\b|\bweekday (?:breakfast|lunch|dinner|hours|specials?)\b|\bweekend (?:brunch|hours|nights?|mornings?|markets?|service|specials?|lounge|gatherings?)\b|\b(?:open|opens|serves?|offers?|hosts?|runs?|plays?|draws?)\b[^.]{0,40}\bon weekends\b/i;
// A sentence that only says where the place is: "Located at 285 Aragon
// Avenue", "The gallery sits at 442 Lincoln Road", "Its address is ...",
// "Opened at 830 Brickell Plaza ...", or a bare "1 Main St, Miami". A
// number in a fact about something else stays ("The Grateful Dead lived at
// 710 Ashbury Street", "The address, 24 Willie Mays Plaza, also honors his
// number 24", "The 1908 Astor Court buildings"), and so does a height
// ("The pass stands at 9,717 feet", "Stands at 3,089 meters").
const STREET_SUFFIX = '(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Way|Ct|Court|Pl|Place|Ter|Terrace|Hwy|Highway|Causeway|Plaza|Lane|Ln|Trail|Circle|Parkway|Pkwy|Run|Mile)';
const ADDRESS_LINE = new RegExp(
  `^(?:(?:it|this \\w+|the \\w+)\\s+)?(?:is\\s+)?(?:located|sits|stands|opened)(?:\\s+(?:upstairs|downstairs|on the \\w+ floor))?\\s+at\\s+(?![\\d,.]+\\s*(?:feet|foot|ft|meters?|metres?|m)\\b)\\d|\\b(?:its|the(?: \\w+'s)?) address is\\b|^\\d{1,5}\\s+(?:[NSEW]{1,2}\\.?\\s+)?[\\w'. ]{1,30}\\s${STREET_SUFFIX}\\b,`,
  'i'
);
// A line about the chain, brand or restaurant group rather than this place:
// "The chain's menu ...", "the brand's original recipe", "Brickell outpost
// of ...", "branch of", "sister company", "franchisee", "V&E Restaurant
// Group", "growing to seven locations". "A chain of islands", "chain-link
// fencing", a sports franchise and "filmed at several locations" stay.
const CHAIN =
  /\bthe chain\b(?!-)|\bchain's\b|\bthe brand\b|\bbrand's\b|\boutposts? of\b|\bbranch of\b|\bthis branch\b|\bsister (?:company|restaurant|brand)\b|\bfranchisees?\b|\bfranchised\b|\bfranchise (?:locations?|restaurants?|stores?|owners?|outlets?|branch(?:es)?|units?)\b|\bas an? (?!expansion\b)[\w&' -]{1,30} franchise\b|\b(?:Hospitality|Restaurants?|Culinary|Food|Dining) Group\b|\b(?:has|have|had|opened|opening|growing to|grew to|expanded to|with)\b[^.]{0,30}\blocations\b/i;
// Guides and review sites as a rating: "Listed in the Michelin Guide", "a
// Bib Gourmand", "Listed on Yelp", "award-winning". A company named in a
// list ("went on to found ... Yelp and Palantir") stays.
const GUIDES =
  /\bmichelin (?:guide|stars?|bib|recogni[sz]ed|plate)\b|\bbib gourmand\b|\b(?:listed|rated|reviewed|featured|ranked|recommended|named|included) (?:in|on|by) (?:the )?(?:\d{4} )?(?:michelin|yelp|tripadvisor|zagat)\b|\bon (?:yelp|tripadvisor)\b|\baward-winning\b/i;
// Admission is a price, free or paid (owner: no prices): "Free admission",
// "Admission is free", "Paid admission", "admission varies". An office name
// ("Office of Undergraduate Admission") stays.
const ADMISSION =
  /\b(?:free|paid|ticketed|general|no|charges?|charged)\s+(?:general\s+)?admission\b|\badmission\s+(?:is|are|was|fees?|prices?|costs?|charges?|varies|tickets?|to)\b|\bfree to (?:visit|enter)\b/i;

// True when a fact can be shown as written.
export function isCleanFact(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return !(
    OPINION.test(text) ||
    DASH.test(text) ||
    PRICE.test(text) ||
    ADDRESS.test(text) ||
    HOURS.test(text) ||
    SCHEDULE.test(text) ||
    DAY_IS.test(text) ||
    DAY_NIGHT.test(text) ||
    RECURRING.test(text) ||
    ADDRESS_LINE.test(text) ||
    CHAIN.test(text) ||
    GUIDES.test(text) ||
    ADMISSION.test(text)
  );
}

// `min` is the target the surfaces aim for; it's documentation only, since
// a thin place returns what it has. `max` caps the list.
export function factBullets(landmark, { max = 5 } = {}) {
  const facts = Array.isArray(landmark?.facts) ? landmark.facts : [];
  const sources = landmark?.factSources || {};
  const seen = new Set();
  const sourced = [];
  const rest = [];
  for (const raw of facts) {
    if (!isCleanFact(raw)) continue;
    const text = raw.trim();
    const key = text.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    // Shown without the name as its subject (bulletText). The rewrite only
    // rewords: which facts show is decided on the stored text (owner, keep
    // every fact).
    (sources[raw] || sources[text] ? sourced : rest).push(bulletText(text, landmark));
  }
  return [...sourced, ...rest].slice(0, max);
}

// Bullets without the place's name as their subject (owner, 2026-12-14).
// The name is already the card's title, so "Bill Baggs Cape Florida State
// Park is home to the lighthouse" shows as "Home to the lighthouse". Display
// only: the stored fact keeps naming its place (factRules, factSources keyed
// by the exact text, Mapr and search all read the raw fact). Only the
// leading subject changes: it is dropped, or becomes It/Its/They, and the
// first letter is capitalised. A sentence that only has the name inside a
// longer subject ("The Village Pub in Woodside opened ...") stays as is.

// Adverbs that can sit between the subject and its verb: "is also known as",
// "first opened in".
const ADVERB = new Set(
  'also now still first originally later once long often officially briefly previously formerly again recently currently only then partly fully largely mostly widely locally formally commonly traditionally permanently typically likely usually primarily mainly sometimes soon newly jointly privately publicly'.split(' ')
);
// Past participles that don't end in -ed, after is/was: "was built by".
const PARTICIPLE = new Set(
  'built rebuilt run known held made set laid begun given shown written drawn taken sold kept hidden grown chosen done seen struck worn sunk hung lit cast shut split dug fed led paid sent spent told won bound found ground wound born thought brought bought put cut hit sung spun stolen frozen overseen undertaken overrun undergone become come gone'.split(
    ' '
  )
);
// Past tense verbs that don't end in -ed: "began as", "stood on".
const PAST = new Set(
  'began became grew ran stood sat held took made won gave built drew rose fell saw set got sold lost left kept brought came went spent paid led met put sent told found shut split struck threw wrote sank broke chose burnt burned bought stole hid fought sought taught underwent overcame withstood'.split(
    ' '
  )
);
// Verbs a plural name takes: "The Twelve Apostles lie on ...".
const PLURAL_VERB = new Set(
  'are were have rise descend cover offer serve sit stand include feature line date lie host hold form run connect surround contain come fall honor mark flank face overlook span stretch'.split(' ')
);
// Parts of the place: "The Vesuvio Cafe building was designed ..." reads as
// "Its building was designed ...". Not restaurant/museum/cafe: those name the
// place itself.
const PART = /^(?:building|buildings|collection|collections|menu|site|summit|route|spire|entrance|grounds|interior|facade|façade|features|tours|murals|stalls|starters|trees|statues|headquarters|exhibits)$/;
const BE = /^(?:is|was|are|were)$/;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The forms a fact may use for the place's name, longest first: the full
// name, without a trailing "(...)" or ", suffix" or " - suffix", each with
// or without a leading "The". Curly and straight apostrophes match.
function nameForms(name) {
  if (typeof name !== 'string' || !name.trim()) return [];
  const full = name.trim();
  const forms = new Set();
  for (const n of [full, full.replace(/\s*\([^)]*\)\s*$/, ''), full.replace(/,\s*[^,]+$/, ''), full.replace(/\s+[-–]\s+.+$/, '')]) {
    const bare = n.trim().replace(/^the\s+/i, '');
    if (bare.length >= 2) forms.add(bare);
  }
  return [...forms].sort((a, b) => b.length - a.length);
}

function nameRe(name) {
  const forms = nameForms(name);
  if (!forms.length) return null;
  const alts = forms.map((f) => escapeRe(f).replace(/['’]/g, "['’]"));
  return new RegExp(`^(?:the\\s+)?(?:${alts.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

// True when `text` opens with the place's name as its subject: the name then
// "'s", a comma, a bracket, the end, or a lowercase verb. The guard tests use
// this, so it errs wide (any lowercase -s/-ed word counts as a verb).
export function startsWithName(text, name) {
  const re = nameRe(name);
  if (typeof text !== 'string' || !re) return false;
  const m = text.match(re);
  if (!m) return false;
  const rest = text.slice(m[0].length);
  if (/^\s*$|^['’]s\b|^\s*[,(.;:]/.test(rest)) return true;
  const w = (rest.match(/^\s+([a-z][\w-]*)/) || [])[1];
  if (!w) return false;
  if (PART.test(w)) return false;
  return BE.test(w) || /^(?:has|have|had)$/.test(w) || ADVERB.has(w) || PAST.has(w) || PLURAL_VERB.has(w) || /(?:[^s]s|ed)$/.test(w);
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const words = (s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const isVerb = (w) => /^(?:has|have|had)$/.test(w) || PAST.has(w) || PLURAL_VERB.has(w) || /(?:[^su]s|ed)$/.test(w);
const isParticiple = (w) => PARTICIPLE.has(w) || (w.length >= 5 && /ed$/.test(w));

// Rewrites the leading subject. Returns [preferred, fallback] or null when
// the fact doesn't open with the name as its subject.
function rewrite(rest) {
  // "X's gardens ..." -> "Its gardens ..."
  let m = rest.match(/^['’]s\s+(.*)$/s);
  if (m) return ['Its ' + m[1]];
  // "X, designed by Y, opened in 1978." -> "Designed by Y, it opened in 1978."
  // "X, the main settlement, was founded ..." -> "It is the main settlement
  // and was founded ...".
  if (/^,\s/.test(rest)) {
    // The appositive ends at the first comma followed by a verb; with no
    // verb found the fact isn't rewritten.
    const commas = [...rest.matchAll(/,\s+/g)].slice(1);
    for (const c of commas) {
      const lead = rest.slice(1, c.index).trim();
      const tail = rest.slice(c.index + c[0].length);
      const tokens = tail.split(/\s+/);
      let i = 0;
      while (ADVERB.has(tokens[i]) && i < tokens.length - 1) i++;
      if (!/^[a-z]/.test(tokens[i]) || !(BE.test(tokens[i]) || isVerb(tokens[i]))) continue;
      const pron = /^(?:are|were|have)$/.test(tokens[i]) || (PLURAL_VERB.has(tokens[i]) && !/s$/.test(tokens[i])) ? 'they' : 'it';
      // "X, or GAM, is ..." -> "It (GAM) is ...": "Or GAM, it is" reads wrong.
      if (/^or\s/.test(lead)) return [`${cap(pron)} (${lead.replace(/^or\s+/, '')}) ${tail}`];
      if (/^and\s/.test(lead)) return [`${cap(pron)}, ${lead}, ${tail}`];
      // A noun phrase ("the transit center's rooftop park", "Milan's Museo
      // delle Culture", "a garden beside ...") describes the place now:
      // "It is the transit center's rooftop park and includes ...". The main
      // verb stays as written.
      if (/^(?:the|a|an)\s|^[\p{L}\p{N}.&-]+['’]s\s/iu.test(lead)) return [`${cap(pron)} ${pron === 'they' ? 'are' : 'is'} ${lead} and ${tail}`];
      return [`${cap(lead)}, ${pron} ${tail}`];
    }
    return null;
  }
  m = rest.match(/^\s+(.*)$/s);
  if (!m) return null;
  const body = m[1];
  const tokens = body.split(/\s+/);
  const first = tokens[0];
  if (!/^[a-z]/.test(first)) return null;
  // "Robben Island tours include ..." -> "Its tours include ..."
  if (PART.test(first) && tokens[1] && (BE.test(tokens[1]) || isVerb(tokens[1]) || ADVERB.has(tokens[1]))) return ['Its ' + body];
  let i = 0;
  while (ADVERB.has(tokens[i]) && i < tokens.length - 1) i++;
  const verb = tokens[i];
  const plural = /^(?:are|were|have)$/.test(verb) || (PLURAL_VERB.has(verb) && !/s$/.test(verb));
  const pronoun = (plural ? 'They ' : 'It ') + body;
  if (BE.test(verb)) {
    const after = tokens.slice(i + 1);
    const adverbs = tokens.slice(0, i);
    let j = 0;
    while (ADVERB.has(after[j]) && j < after.length - 1) j++;
    const next = after[j];
    const present = verb === 'is' || verb === 'are';
    // "is a seafood restaurant" -> "A seafood restaurant"; "is home to",
    // "is one of". Past tense keeps "It was a ..." so the tense stays.
    const nounLead = /^(?:a|an|the)$/.test(next) || (next === 'home' && after[j + 1] === 'to') || (next === 'one' && after[j + 1] === 'of');
    // A second verb joined by "and" needs the subject back: "It was
    // completed in 1993 and was initially named ...".
    const joined = /\band (?:is|was|are|were|has|have|had)\b/.test(after.join(' '));
    if (present && nounLead && !joined) return [cap([...adverbs, ...after].join(' ')), pronoun];
    // "is named for", "was built in", "is also known as".
    if (isParticiple(next) && !joined) return [cap([...adverbs, ...after].join(' ')), pronoun];
    return [pronoun];
  }
  if (!isVerb(verb) && !ADVERB.has(first)) return null;
  if (!isVerb(verb)) return null;
  // "covers about 400 acres" -> "Covers about 400 acres"; a plural name
  // keeps "They": "They lie on the Atlantic side".
  return plural ? [pronoun] : [cap(body), pronoun];
}

// The fact as a bullet under the place's name. Falls back to the fact as
// written when the rewrite would leave under 3 words.
export function bulletText(fact, landmark) {
  if (typeof fact !== 'string') return fact;
  const text = fact.trim();
  const re = nameRe(landmark?.name);
  const m = re && text.match(re);
  if (!m) return text;
  const options = rewrite(text.slice(m[0].length)) || [];
  return options.find((o) => words(o) >= 3) || text;
}
