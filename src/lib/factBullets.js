// The fact bullets under a landmark (owner, 2026-12-09): 3 to 5 of the
// place's own facts, no heading. Shown in an itinerary stop's Show more
// (StopCard) and in the trip builder's quick look (LandmarkSummarySheet).
// Only facts already in the catalog: a fact that breaks the copy rules is
// skipped, never rewritten, and a place with fewer clean facts than `min`
// shows what it has (never padded, never made up). Facts that cite a page
// (`factSources[text]`) come first, each group in its original order.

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
    (sources[raw] || sources[text] ? sourced : rest).push(text);
  }
  return [...sourced, ...rest].slice(0, max);
}
