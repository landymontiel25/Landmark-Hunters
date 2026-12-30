// Asks the app answers itself, before Mapr (owner, 2026-12-29).

// The one line Mapr says when Plan Your Trip opens for you (the chat
// prompt, api/_lib/maprReplyStyle.js, has Mapr say the same).
export const OPENING_PLANNER = 'Opening Plan Your Trip for you.';

// "Plan my trip for me", "plan our trip", "can you plan my trip?", "help me
// plan a trip for us": open Plan Your Trip instead of answering in chat.
// Only when the message is essentially that command (PR #1139 review): once
// the phrase and the polite words around it are gone, at most 3 words may
// be left ("plan my trip to Rome") and no second sentence or question
// ("help me plan my trip to Park City in March, what's the snow like?" goes
// to Mapr). Never "plan my day", an afternoon or a night, and never a
// "don't". Plan Your Trip's own message ("Plan a trip for me. I'm in the
// mood...") is sent, and resent after an edit, with { planner: true } and
// never comes here.
export const PLAN_MY_TRIP = /\bplan (?:my|our|a|the) (?:whole )?trip(?: for (?:me|us))?\b/i;
const NOT_THIS = /\b(?:don['\u2019]?t|do not|never|not)\b[^.?!]{0,20}\bplan\b/i;
const POLITE = new Set(['can', 'could', 'would', 'will', 'you', 'please', 'help', 'me', 'us', 'just', 'hey', 'hi', 'mapr', 'i', 'we', 'want', 'wanna', 'to', 'need', 'like', 'go', 'ahead', 'and', 'now', 'for', 'ok', 'okay', 'thanks', 'id', 'i\'d', 'let\'s', 'lets']);
const LEFT_MAX = 3;

export function asksToPlanTrip(text) {
  const t = String(text || '').trim();
  if (!t || !PLAN_MY_TRIP.test(t) || NOT_THIS.test(t)) return false;
  // One sentence: a second one (or a question after a comma) is a different ask.
  if (t.replace(/[.!?\s]+$/, '').split(/[.!?]\s+|,\s*(?:what|how|is|are|does|do|can|where|when|which|who|why)\b/i).length > 1) return false;
  const left = t
    .replace(PLAN_MY_TRIP, ' ')
    .toLowerCase()
    .replace(/[^a-z'\u2019\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !POLITE.has(w.replace(/\u2019/g, "'")));
  return left.length <= LEFT_MAX;
}
