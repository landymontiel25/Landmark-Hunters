// Asks the app answers itself, before Mapr (owner, 2026-12-29).

// The one line Mapr says when Plan Your Trip opens for you (the chat
// prompt, api/_lib/maprReplyStyle.js, has Mapr say the same).
export const OPENING_PLANNER = 'Opening Plan Your Trip for you.';

// "Plan my trip for me", "plan our trip", "can you plan a trip for us":
// open Plan Your Trip instead of answering in chat. Never "plan my day",
// an afternoon or a night (those are Mapr's itinerary answers), and never
// a "don't". Plan Your Trip's own message ("Plan a trip for me. I'm in the
// mood...") is sent with { planner: true } and never comes here.
export const PLAN_MY_TRIP = /\bplan (?:my|our|a|the) (?:whole )?trip(?: for (?:me|us))?\b/i;
const NOT_THIS = /\b(?:don['’]?t|do not|never|not)\b[^.?!]{0,20}\bplan\b/i;

export function asksToPlanTrip(text) {
  const t = String(text || '').trim();
  return t.length <= 160 && PLAN_MY_TRIP.test(t) && !NOT_THIS.test(t);
}
