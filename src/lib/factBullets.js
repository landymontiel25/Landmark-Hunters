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
  'also now still first originally later once long often officially briefly previously formerly again recently currently only then partly fully largely mostly widely locally formally commonly traditionally permanently typically likely usually primarily mainly sometimes soon newly jointly privately publicly regularly together'.split(
    ' '
  )
);
// Words that never start a verb or a noun phrase.
const FUNC = new Set(
  'the a an of and or but nor in on at near to with for by from its their his her this that these those as into onto over under about than which who whose where when while after before since until per no not it they there here so opposite beside behind between across along above below inside outside up down out off around through within among next'.split(
    ' '
  )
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
  'are were have rise descend cover offer serve sit stand include feature line date lie host hold form run connect surround contain come fall honor mark flank face overlook span stretch pass climb wind lead follow display remain show'.split(
    ' '
  )
);
const MODAL = /^(?:can|may|will|could|would|should|must|might)$/;
const BE = /^(?:is|was|are|were)$/;
// Plural parts of a place: "The Coit Tower murals depict ..." reads "Its
// murals depict ...".
const PLURAL_PART = new Set(
  'murals galleries apartments students holdings outlets trails rooms gardens buildings collections stalls grounds features tours exhibits statues trees starters cruises walls windows cells lanes fields slopes lifts shops stores restaurants vendors members residents visitors pools beaches courts towers bells cannons paintings works rides runs exhibitions boats cars dishes menus classes programs offerings walks'.split(
    ' '
  )
);
// Nouns that are also verbs ("Rubell Museum features works by ..."): read as
// the noun only when a clear plural verb follows ("features include").
const AMBIG = new Set('features exhibits tours runs works programs offerings shows walks rides stores shops boats lifts courts walls lanes fields menus classes'.split(' '));
// Words for a kind of place before a word for a place: "apartment
// building", "concert hall", "art museum".
const TYPE_WORD = new Set('apartment museum concert art music office hotel restaurant theater theatre opera symphony arts'.split(' '));
// Nouns ending in -s that take either verb: "Its headquarters was opened".
const EITHER = new Set('headquarters series premises species grounds'.split(' '));
// A noun for the place itself: "The First Time run leads ..." is "It leads
// ...", "The Casa Mira shop has ..." is "Has ...".
const SELF = new Set('run trail lift road street building restaurant museum cafe café bar shop store park hotel venue complex room theater theatre pub'.split(' '));

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The forms a fact may use for the place's name, longest first: the full
// name, without a trailing "(...)" or ", suffix" or " - suffix", each with
// or without a leading "The". Curly and straight apostrophes match.
function baseForms(name) {
  if (typeof name !== 'string' || !name.trim()) return [];
  const full = name.trim();
  const forms = new Set();
  for (const n of [full, full.replace(/\s*\([^)]*\)\s*$/, ''), full.replace(/,\s*[^,]+$/, ''), full.replace(/\s+[-–]\s+.+$/, '')]) {
    const bare = n.trim().replace(/^the\s+/i, '');
    if (bare.length >= 2) forms.add(bare);
  }
  return [...forms];
}

// Words for a kind of business or building that a fact often drops from a
// joined name: "High West Distillery & Saloon" is "High West Saloon" or
// "High West" in its own facts.
const GENERIC = new Set(
  'distillery saloon restaurant bar grill cafe café brewery brewing tavern pub kitchen bistro lounge hotel inn lodge spa museum center centre shop store company co.'.split(' ')
);
const JOIN = /\s+(?:&|and)\s+/i;

// The shorter forms of a joined name ("X & Y", "X and Y"), longest first
// (owner, 2026-12-16): "&" and "and" swapped, and, when the first part ends
// in a generic word, the "& Y" tail dropped ("High West Distillery"), that
// word swapped for each later part ("High West Saloon"), and, when every
// later part is generic too, the name without them ("High West"). Each form has 2 words and 6
// letters at least, so a single word or a short pair never counts as the
// name. Names without "&" or "and" have none. The guard test
// (bulletNames.test.js) checks every place against these too.
export function nameVariants(name) {
  const out = new Set();
  const base = baseForms(name);
  const ok = (s) => s.split(/\s+/).filter(Boolean).length >= 2 && s.replace(/[^\p{L}]/gu, '').length >= 6;
  for (const b of base) {
    if (!JOIN.test(b)) continue;
    const add = (s) => {
      const f = s.trim().replace(/\s+/g, ' ').replace(/^the\s+/i, '');
      if (ok(f) && !base.includes(f)) out.add(f);
    };
    add(b.replace(/\s+&\s+/g, ' and '));
    add(b.replace(/\s+and\s+/gi, ' & '));
    const parts = b.split(JOIN);
    const head = parts[0].split(/\s+/);
    // Only when the first part ends in a generic word: "Saints Peter and
    // Paul Church" never gives "Saints Peter".
    if (head.length > 1 && GENERIC.has(head[head.length - 1].toLowerCase())) {
      add(parts[0]);
      for (const p of parts.slice(1)) add(`${head.slice(0, -1).join(' ')} ${p}`);
      // Without its generic words, when every later part is generic: "High
      // West". Only that one word goes from the first part, so "United
      // States Hotel Bar & Grill" never gives "United States".
      if (parts.slice(1).every((p) => p.split(/\s+/).every((w) => GENERIC.has(w.toLowerCase())))) add(head.slice(0, -1).join(' '));
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

// Places whose facts already opened with one of these shorter forms when
// they were added (2026-12-16). The owner asked for High West only ("Do not
// rewrite other places' bullets in this item"), so their bullets show as
// before: pre-existing, owner to review. The guard test lists each line.
// Keyed by region and id, as in "miami:south-beach".
export const VARIANT_HOLD = new Set([
  'miami:new-world-center',
  'abacos:tranquil-turtle-beach-bar',
  'abacos:abaco-beach-resort',
  'park-city:no-name-saloon',
  'miami:osm-n14190528506',
]);
const held = (landmark) => VARIANT_HOLD.has(`${landmark?.regionId || landmark?.region || ''}:${landmark?.id || ''}`);

function nameForms(name, variants = true) {
  return [...new Set([...baseForms(name), ...(variants ? nameVariants(name) : [])])].sort((a, b) => b.length - a.length);
}

const formRe = (forms, flags) =>
  forms.length ? new RegExp(`^(?:[Tt]he\\s+)?(?:${forms.map((f) => escapeRe(f).replace(/['’]/g, "['’]")).join('|')})(?![\\p{L}\\p{N}])`, flags) : null;

// The name's forms as a matcher with a `match(text)` like a RegExp's. The
// full-name forms match in any case; the shorter nameVariants only with the
// name's own capitals, so "No name was ever painted" or "United States
// troops" never read as "No Name Saloon & Grill" or "United States ...".
// The longer match wins.
function nameRe(name, variants = true) {
  const full = formRe(nameForms(name, false), 'iu');
  const short = variants ? formRe(nameVariants(name), 'u') : null;
  if (!full && !short) return null;
  return {
    test: (text) => !!(full?.test(text) || short?.test(text)),
    match: (text) => {
      const a = full && text.match(full);
      const b = short && text.match(short);
      return a && b ? (b[0].length > a[0].length ? b : a) : a || b;
    },
  };
}

// True when `text` opens with the place's name, in any of its forms, as a
// whole word ("Vizcayan" doesn't count). The guard test uses this literal
// check, with an allow-list for a different thing that opens with the name
// ("The Golden Gate Bridge Welcome Center ...").
export function startsWithName(text, name) {
  const re = nameRe(name);
  return typeof text === 'string' && !!re && re.test(text.trim());
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const words = (s) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const lower = (w) => typeof w === 'string' && /^[a-z]/.test(w);
const isEd = (w) => lower(w) && w.length >= 4 && /ed$/.test(w);
// A third-person -s verb: "covers", "sits". Not "pass", "focus", "its".
const isSVerb = (w) => lower(w) && /^[a-z-]+$/.test(w) && /[^su']s$/.test(w) && !FUNC.has(w);
const isParticiple = (w) => PARTICIPLE.has(w) || (w?.length >= 5 && /ed$/.test(w));
// The verb after a singular subject: "is", "has", "covers", "opened".
const isSingVerb = (w) => lower(w) && (/^(?:is|was|has|had)$/.test(w) || MODAL.test(w) || PAST.has(w) || isEd(w) || isSVerb(w));
// The verb after a plural subject, strictly: "are", "include", "opened".
const isPlurVerb = (w) => lower(w) && (/^(?:are|were|have|had)$/.test(w) || MODAL.test(w) || PAST.has(w) || isEd(w) || PLURAL_VERB.has(w));
// Any base form: "depict", "fill". Only after a noun known to be plural.
const isBaseForm = (w) => lower(w) && /^[a-z-]+$/.test(w) && !/(?:s|ly)$/.test(w) && !FUNC.has(w) && !ADVERB.has(w) && !isEd(w) && !PAST.has(w) && !MODAL.test(w) && !BE.test(w) && !/^(?:have|had)$/.test(w);
const isVerb = (w) => /^(?:has|have|had)$/.test(w) || PAST.has(w) || PLURAL_VERB.has(w) || isEd(w) || isSVerb(w);
// A word that can be part of a noun phrase: "penguin colony", "wine cellar".
const nounish = (w) =>
  lower(w) && /^[a-z-]+$/.test(w) && !FUNC.has(w) && !ADVERB.has(w) && !BE.test(w) && !MODAL.test(w) && !/^(?:has|have|had)$/.test(w) && !PAST.has(w) && !isEd(w) && !/ly$/.test(w);
// After a plural noun rather than a verb: "and funds from", "and traditions
// of", "and seats carved", "and arts institutions".
const NOUN_NEXT = (n) => {
  const w = (n || '').replace(/[.,;:]$/, '');
  return !w || /[,;:]$/.test(n) || /^(?:of|from|who|which|that|and|or)$/.test(w) || isEd(w) || /ing$/.test(w) || nounish(w);
};
// A second finite verb joined by "and": "and stands opposite", "and is a".
const JOINED = (after) =>
  after.some(
    (w, k) =>
      k > 0 &&
      after[k - 1] === 'and' &&
      (BE.test(w) || /^(?:has|have|had)$/.test(w) || (PAST.has(w) && !PARTICIPLE.has(w)) || (isSVerb(w) && !NOUN_NEXT(after[k + 1])))
  );

// Rewrites what follows the name. Returns [preferred, fallback] or null when
// the fact doesn't open with the name as its subject. `plural`: the name
// looks plural ("Filbert Steps").
function rewrite(rest, plural, region = '') {
  // "X's gardens ..." / "Vizcaya Museum and Gardens' rooms ..." -> "Its ..."
  let m = rest.match(/^['’]s\s+(.*)$/s) || rest.match(/^['’]\s+(.*)$/s);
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
      if (!lower(tokens[i]) || !(BE.test(tokens[i]) || isVerb(tokens[i]))) continue;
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
  if (!lower(first)) return null;
  const they = (v) => /^(?:are|were|have)$/.test(v) || (PLURAL_VERB.has(v) && !/s$/.test(v)) || (plural && !isSingVerb(v));

  // "X no longer houses ..." -> "It no longer houses ..."; "X can be
  // reached ..." -> "It can be reached ...".
  if ((first === 'no' && tokens[1] === 'longer') || MODAL.test(first)) return [`${plural ? 'They' : 'It'} ${body}`];

  // "The de Young Museum in Golden Gate Park is named for ...": the place
  // phrase runs to the first verb.
  if (/^(?:in|on|at|near)$/.test(first)) {
    for (let v = 2; v < Math.min(tokens.length, 10); v++) {
      const w = tokens[v - 1];
      if (/[,;:]$/.test(w)) return null;
      // "Elmwood Park Zoo in Norristown officially opened": the adverb
      // starts the predicate.
      const t = ADVERB.has(tokens[v]) && lower(tokens[v + 1]) && (isSingVerb(tokens[v + 1]) || isPlurVerb(tokens[v + 1])) ? tokens[v + 1] : tokens[v];
      const verb = BE.test(t) || isSingVerb(t) || isPlurVerb(t) || (t === 'no' && tokens[v + 1] === 'longer') || (plural && isBaseForm(t) && !nounish(tokens[v + 1]));
      if (!lower(t) || !verb || FUNC.has(t) && t !== 'no') continue;
      const phrase = tokens.slice(0, v).join(' ');
      const tail = tokens.slice(v).join(' ');
      // The place's own city adds nothing under its name: "St George's
      // Cathedral in Cape Town was designed by ..." -> "Designed by ...".
      if (ownCity(tokens.slice(1, v), region)) return rewrite(' ' + tail, plural, region);
      // Anywhere else stays, as "It is in X and ...": "It is in Golden Gate
      // Park and is named for ...", "They are on Steiner Street and stand ...".
      const pron = plural ? (/^(?:is|was|has)$/.test(t) || isSVerb(t) ? 'it' : 'they') : they(t) ? 'they' : 'it';
      return [`${pron === 'they' ? 'They are' : 'It is'} ${phrase} and ${tail}`];
    }
    return null;
  }

  // A noun after the name: "The Coit Tower murals depict ..." -> "Its murals
  // depict ...", "Kalk Bay harbour has ..." -> "Its harbour has ...", "The
  // First Time run leads ..." -> "It leads ..." (the run is the place).
  if (!(plural && PLURAL_VERB.has(first))) {
    for (let h = 0; h < 3 && h < tokens.length - 1; h++) {
      const head = tokens[h].replace(/,$/, '');
      if (!nounish(head)) break;
      const pluralHead = /[^su']s$/.test(head) && !EITHER.has(head);
      // An -s word that isn't a known plural part is the verb ("stands on").
      if (pluralHead && !PLURAL_PART.has(head)) {
        if (h === 0) break;
      }
      const self = SELF.has(head) && !pluralHead;
      // "The Groote Kerk pulpit, by Anton Anreith ..., was inaugurated" ->
      // "Its pulpit, by Anton Anreith ..., was inaugurated".
      const verbLike = AMBIG.has(head) || PLURAL_VERB.has(head);
      if (tokens[h] !== head && !verbLike) {
        const after = tokens.slice(h + 1).join(' ');
        const c = [...after.matchAll(/,\s+([a-z]+)/g)].find((x) => BE.test(x[1]) || isVerb(x[1]));
        if (!c) break;
        if (self && h === 0) return rewrite(', ' + after, false, region);
        return ['Its ' + body];
      }
      // "La Colombe restaurant in Constantia is located ..." -> "In
      // Constantia, it is located ..."; "The Gornergrat rack railway from
      // Zermatt to the ridge opened ..." -> "Its rack railway from ...".
      // "COSACOSA art at large" is a name, not a part.
      if (/^(?:in|on|at|near|from|by|beside|along|of)$/.test(tokens[h + 1]) && !verbLike && tokens[h + 2] !== 'large') {
        const k = tokens.findIndex((t, x) => x > h + 2 && x < h + 12 && (BE.test(t) || isSingVerb(t) || /^(?:are|were|have)$/.test(t)) && !/[,;:]/.test(tokens.slice(h + 1, x).join(' ')));
        if (k < 0) break;
        if (self && h === 0 && /^(?:in|on|at|near)$/.test(tokens[h + 1])) return rewrite(' ' + tokens.slice(h + 1).join(' '), false, region);
        return ['Its ' + body];
      }
      let v = h + 1;
      while (ADVERB.has(tokens[v]) && v < tokens.length - 1) v++;
      const verb = tokens[v];
      let isNoun;
      if (EITHER.has(head)) isNoun = isSingVerb(verb) || isPlurVerb(verb);
      else if (pluralHead) {
        // A plural noun, or a verb ("features works by ...").
        if (PLURAL_PART.has(head)) isNoun = AMBIG.has(head) ? isPlurVerb(verb) : isPlurVerb(verb) || isBaseForm(verb);
        else isNoun = h > 0 && isPlurVerb(verb);
      } else isNoun = BE.test(verb) ? /^(?:is|was)$/.test(verb) : isSingVerb(verb);
      // A plural word that isn't a noun here is the verb: "offers tram tours".
      if (!isNoun && pluralHead) break;
      if (!isNoun) continue;
      // "The Dakota apartment building", "The Fondation Louis Vuitton art
      // museum": a kind of place plus a word for a place is the place too.
      const selfPair = h === 1 && TYPE_WORD.has(tokens[0]) && (SELF.has(head) || /^(?:hall|centre|center|house)$/.test(head));
      if ((self && h === 0) || selfPair) return rewrite(' ' + tokens.slice(h + 1).join(' '), false, region);
      return ['Its ' + body];
    }
  }

  let i = 0;
  while (ADVERB.has(tokens[i]) && i < tokens.length - 1) i++;
  const verb = tokens[i];
  // "The Filbert Steps pass through ..." -> "They pass through ...".
  if (plural && (isBaseForm(verb) || /ss$/.test(verb)) && !PARTICIPLE.has(verb) && !nounish(tokens[i + 1]) && tokens[i + 1] !== 'of') return [`They ${body}`];
  const pronoun = (they(verb) ? 'They ' : 'It ') + body;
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
    // A second verb joined by "and" needs the subject back: "It is the seat
    // of the Archdiocese and stands opposite ...", "It was completed in 1952
    // and occupies ...".
    const joined = JOINED(after);
    if (present && nounLead && !joined) return [cap([...adverbs, ...after].join(' ')), pronoun];
    // "is named for", "was built in", "is also known as".
    if (isParticiple(next) && !joined) return [cap([...adverbs, ...after].join(' ')), pronoun];
    return [pronoun];
  }
  if (!isVerb(verb)) return null;
  // "covers about 400 acres" -> "Covers about 400 acres"; a plural name
  // keeps "They": "They lie on the Atlantic side".
  return they(verb) ? [pronoun] : [cap(body), pronoun];
}

// The name's last word looks plural: "Filbert Steps", "Rhine Falls". Not
// "Place des Vosges" (a square), "Bal Harbour Shops" counts.
function looksPlural(matched) {
  const last = matched.trim().split(/\s+/).pop() || '';
  return /^[A-Z][a-z]+[^su'’]s$/.test(last) && !EITHER.has(last.toLowerCase()) && !/^(?:des|les|los|las|dos|das)$/i.test(matched.trim().split(/\s+/).slice(-2, -1)[0] || '');
}

// "Alcatraz Milano", "Civico Museo Archeologico di Milano": the name with its
// city after it. The city is the place's region ("milan"), so it isn't news.
const regionOf = (landmark) => String(landmark?.regionId || landmark?.region || '').replace(/[^a-z]/gi, '').toLowerCase();

// True when the words name the place's own region: "Cape Town" for
// cape-town, "Milano" for milan, "Philadelphia" for philly, "Como" for
// lake-como. Every word capitalised, three at most.
//
// A street is never the city: "on Park Avenue" stays for park-city.
const STREET_END = new RegExp(`^${STREET_SUFFIX}$`);
function ownCity(ws, region) {
  if (region.length < 4 || !ws.length || ws.length > 3 || !ws.every((w) => /^\p{Lu}[\p{L}]+$/u.test(w))) return false;
  if (ws.length > 1 && STREET_END.test(ws[ws.length - 1])) return false;
  const letters = ws.join('').normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
  if (letters.length < 4) return false;
  return letters === region || region.endsWith(letters) || (ws.length <= 2 && letters.slice(0, 4) === region.slice(0, 4));
}

function citySuffix(rest, landmark) {
  const m = rest.match(/^\s+(?:(?:di|de|del|of)\s+)?(\p{Lu}[\p{L}]+)(?=['’]s\s|\s+[a-z])/u);
  return m && ownCity([m[1]], regionOf(landmark)) ? m[0] : '';
}

// The fact as a bullet under the place's name. Falls back to the fact as
// written when the rewrite would leave under 3 words.
export function bulletText(fact, landmark) {
  if (typeof fact !== 'string') return fact;
  const text = fact.trim();
  const re = nameRe(landmark?.name, !held(landmark));
  const m = re && re.match(text);
  if (!m) return text;
  let rest = text.slice(m[0].length);
  rest = rest.slice(citySuffix(rest, landmark).length);
  const options = rewrite(rest, looksPlural(m[0]), regionOf(landmark)) || [];
  return options.find((o) => words(o) >= 3) || text;
}
