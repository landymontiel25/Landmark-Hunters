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
// Mondays", "a jazz night on Thursdays", "Friday nights are Latin Fever".
// "TGI Fridays" is a name, not a schedule.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|(?<!\\bTGI\\s)\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\bnights\\s+are\\b`,
  'i'
);

// True when a fact can be shown as written.
export function isCleanFact(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  return !(OPINION.test(text) || DASH.test(text) || PRICE.test(text) || ADDRESS.test(text) || HOURS.test(text) || SCHEDULE.test(text));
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
