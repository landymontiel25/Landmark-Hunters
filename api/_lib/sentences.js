// Mapr's one sentence splitter (moved from api/plan-ai.js, PR #1139
// review): the length cap, the unbacked-place pass and the line keeper
// (api/_lib/maprFormat.js throughLines) all cut sentences the same way, so a
// name like "St. Augustine Pier" is never split.
// Sentence split that doesn't cut at "e.g." or "Mr.", at "a.m."/"p.m." when
// the sentence goes on ("9 a.m. to 5 p.m. daily"), or at "St."/"Mt."/"Dr."
// in a name ("Climb Mt. Rainier", "St. Augustine Pier", "Head to St. Louis", "5 Main St. at noon").
// After a street name that isn't the sentence's first word ("on Main St.
// Great tacos.") it is a sentence end.
const ALWAYS_ABBR = /(?:^|\s)(?:Mr|Mrs|Ms|Jr|Sr|vs|e\.g|i\.e|approx|No|est)\.$/i;
const NAME_ABBR = /(?:^|\s)(St|Mt|Dr|Ft|Ave)\.$/;
const TIME_ABBR = /(?:^|\s)[ap]\.m\.$/i;
// A capital initial in a name ("F. M. Kirby Auditorium", "John F. Kennedy").
const INITIAL = /(?:^|\s)[A-Z]\.$/;
function glues(prev, part) {
  if (ALWAYS_ABBR.test(prev)) return true;
  if (INITIAL.test(prev) && /^[A-Z]/.test(part)) return true;
  if (TIME_ABBR.test(prev)) return /^[a-z0-9]/.test(part);
  if (!NAME_ABBR.test(prev)) return false;
  if (/^[a-z0-9]/.test(part)) return true;
  const words = prev.split(/\s+/);
  const before = words.length >= 2 ? words[words.length - 2] : '';
  return !before || words.length === 2 || /^[a-z]/.test(before) || before.endsWith(',');
}
export function splitSentences(text) {
  const parts = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const out = [];
  for (const part of parts) {
    const prev = out[out.length - 1];
    if (prev && glues(prev, part)) out[out.length - 1] = `${prev} ${part}`;
    else out.push(part);
  }
  return out;
}
