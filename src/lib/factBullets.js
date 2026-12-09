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
// "Free admission" stays.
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
// Brunch services and weekly or monthly runs are schedules too: "Sunday
// brunch", "weekend brunch", "weekday breakfast", "weekly open mic", "pop-ups
// every month", "live music every day and night".
const RECURRING = /\bbrunch\b|\bweek(?:ends?|days?|nights?)\b|\bweekly\b|\bevery (?:day|week|month)\b/i;
// A street address reads as directions and goes stale: "Located at 285
// Aragon Avenue", "sits at 401 Biscayne Blvd", "at 240 North Miami Avenue",
// "The museum's address is ...". A street named without a number ("on
// Watson Island", "on Brickell Avenue") stays, and so does a year before a
// name ("In 1947 Rickenbacker Causeway ...").
const STREET_ADDRESS =
  /(?<!\b(?:[Ii]n|[Ss]ince|[Uu]ntil|[Bb]y|[Ff]rom|[Oo]f|[Tt]o|[Bb]efore|[Aa]fter|[Aa]round|[Cc]irca)\s)\b\d{1,5}(?:\s*(?:and|&)\s*\d{1,5})?\s+(?:(?:[NSEW]{1,2}\.?|North|South|East|West)\s+)?(?:\d{1,3}(?:st|nd|rd|th)|[A-Z][\w'.]*)(?:\s+[A-Z][\w'.]*){0,2}\s+(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Way|Ct|Court|Pl|Place|Ter|Terrace|Hwy|Highway|Causeway|Plaza|Lane|Ln|Trail|Circle|Parkway|Pkwy|Run|Mile)\b/;
const ADDRESS_WORDS = /\baddress is\b|\blocated at \d/i;
// A line about the chain, brand or restaurant group rather than this place:
// "The chain's menu ...", "the brand's original recipe", "Brickell outpost
// of ...", "branch of", "sister company", "franchisee", "V&E Restaurant
// Group", "growing to seven locations". "A chain of islands" stays.
const CHAIN =
  /\bthe chain\b|\bchain's\b|\bthe brand\b|\bbrand's\b|\boutposts? of\b|\bbranch of\b|\bthis branch\b|\bsister (?:company|restaurant|brand)\b|\bfranchis\w*|\b(?:Hospitality|Restaurants?|Culinary|Food|Dining) Group\b|\blocations\b/i;
// Guide and review sites rank places: "Listed in the Michelin Guide", "a
// Bib Gourmand", "Listed on Yelp", "award-winning".
const GUIDES = /\bmichelin\b|\bbib gourmand\b|\byelp\b|\btripadvisor\b|\bzagat\b|\baward-winning\b/i;
// Paid or varying admission is a price; "Free admission" stays.
const ADMISSION = /\badmission\b/i;
const FREE = /\bfree\b/i;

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
    STREET_ADDRESS.test(text) ||
    ADDRESS_WORDS.test(text) ||
    CHAIN.test(text) ||
    GUIDES.test(text) ||
    (ADMISSION.test(text) && !FREE.test(text))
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
