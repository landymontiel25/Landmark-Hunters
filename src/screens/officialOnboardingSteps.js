// Test tab "Official Onboarding" (owner, 2026-11-11): the words and the pure
// pieces of the Planner-first flow (OfficialOnboardingLab.jsx). Edit the
// words here. Nothing in the test is saved.
import { createElement } from 'react';
import { ALL_LANDMARKS, INTERESTS, PICKABLE_INTERESTS, PICKABLE_REGIONS } from '../data/regions';
import MaprTabIcon from '../components/MaprTabIcon';
import { distanceMeters } from '../lib/geo';
import { SWIPE_DELTAS } from '../lib/onboardingCards';

// The owner's steps in order, three acts (owner, 2026-11-11). The screens
// after sign-up that used to pitch Mapr's return home moved out to their
// own Test-tab subtab (owner, 2026-12-02; HometownTransitionLab.jsx, built
// from HometownTransition.jsx) and are no longer part of this simulation.
export const OO_STEPS = [
  { id: 'intro', label: 'Problem + solution', act: 1 },
  { id: 'city', label: 'City', act: 1 },
  // Categories replaced the taste pick (owner, 2026-11-15).
  { id: 'categories', label: 'Categories', act: 1 },
  { id: 'reflect', label: 'Reflection', act: 2 },
  { id: 'route', label: 'First Mapr pick', act: 2 },
  { id: 'checkin', label: 'First check-in', act: 2 },
  { id: 'commit', label: 'Summary', act: 3 },
  { id: 'signup', label: 'Sign up', act: 3 },
  // Owner, 2026-11-14: onboarding only asks where home is, so Mapr knows
  // it for later. No pitch here.
  { id: 'home', label: 'Hometown', act: 3 },
  // The real onboarding's last question, before "You're all set" (owner,
  // 2026-12-02). Same screen as the real step; here it saves nothing.
  { id: 'heard', label: 'How did you hear', act: 3 },
];

export const CHECKIN_POINTS = 100;

// The three intro screens, three taps.
export const INTRO = [
  {
    // "A trip built around you", drawn in vector (TripBuiltAroundYou.jsx).
    // It replaced the owner's raster infographic, which read as childish
    // (owner, 2026-12-03). `alt` is the drawing's screen-reader label.
    vector: 'trip-built-around-you',
    alt: 'A trip built around you: your interests, your time and your adventure go into Mapr, which turns them into your personalized itinerary.',
    say: "Hi, I'm Mapr, your personal travel planner and guide. Together, we'll create a trip built around you, your interests, your time, and your sense of adventure. Let's do it!",
    button: 'Next',
  },
  {
    // The owner's photo of a young traveler lost in a city (owner, 2026-11-14).
    image: '/onboarding/onboarding-confused-traveler.jpg',
    alt: 'A young traveler in a city street, holding a paper map and a phone, unsure where to go.',
    photo: true,
    say: 'You land somewhere new and waste hours figuring out where to go, and still end up at the tourist traps.',
    button: 'Next',
  },
  {
    // The real Landmark Hunters map with a real route (owner, 2026-11-14).
    map: true,
    say: "I build your day from what you like. Tell me what you're into, I'll line up the places.",
    button: "Let's build my day",
  },
];

// The city picker. `regions` are the app cities a pick covers.
export const CITIES = [
  { id: 'miami', label: 'Miami', regions: ['miami'] },
  { id: 'philly', label: 'Villanova / Philly', regions: ['villanova', 'philly'] },
  { id: 'milan', label: 'Milan / Monza', regions: ['milan'] },
  { id: 'lake-como', label: 'Lake Como', regions: ['lake-como'] },
  { id: 'abacos', label: 'Abacos', regions: ['abacos'] },
  { id: 'park-city', label: 'Park City', regions: ['park-city'] },
];
const LISTED = new Set(CITIES.flatMap((c) => c.regions));
export const OTHER_CITIES = PICKABLE_REGIONS.filter((r) => !LISTED.has(r.id)).map((r) => ({ id: r.id, label: r.city || r.name, regions: [r.id] }));
export const cityById = (id) => CITIES.find((c) => c.id === id) || OTHER_CITIES.find((c) => c.id === id) || null;
// What the real flow would save as the city every tab opens on: the Map,
// Landmarks, Mapr and Itinerary all read this one scope key (lib/cityScope.js).
export const cityScopeKey = (city) => (city ? `r:${city.regions[0]}` : 'all');
export const cityName = (city) => (city ? city.label.split(' / ').pop() : 'your city');

export const tasteLabel = (id) => INTERESTS.find((i) => i.id === id)?.label || id;

// "every time" in bold, wherever Mapr says it (owner, 2026-12-03): emphasis,
// never all caps.
export const emphasizeEveryTime = (text) =>
  text.split(/(every time)/i).map((part, i) => (/^every time$/i.test(part) ? createElement('strong', { key: i, className: 'oo-every' }, part) : part));

export const SAY = {
  city: ['Where are you exploring?'],
  // Owner, 2026-11-12: categories instead of rating 10 places, because a
  // traveler in a new city doesn't know the places yet.
  categories: ["Categories you'd like to visit.", "Tap every one that sounds good. You don't need to know the city, I'll find the places for each."],
  notes: ["Anything else you love or hate that the cards didn't cover?"],
  // Always location (owner, 2026-11-11): Mapr needs to know where you are
  // all the time. iOS never offers Always on its first prompt, so the flow is
  // primer → While Using → iOS's own "Change to Always Allow" right after.
  primer: [
    'Allow location Always so I can verify you’re here, give you the points, and tell you when you pass a place worth a stop.',
  ],
  promptFirst: ["This is the iPhone's own question. Pick Allow While Using App. Always comes on the next screen."],
  promptAlways: ["Now pick Change to Always Allow, so I can find you even with the app closed."],
  checkinWin: [`First check-in! +${CHECKIN_POINTS}.`],
  // The review ask at the peak, right after the first check-in (owner,
  // 2026-11-15). It never asks for five stars by name: App Store rules.
  review: ["You're on a roll. You just checked in for the first time and I've got your day planned. If you're loving it so far, would you leave us a review? It really helps other travelers find us."],
  reviewThanks: ['Thank you. That really helps.'],
  // Test only: on the web there's no system prompt to show.
  reviewPreviewNote: "On iPhone, this opens Apple's own review prompt right here. A preview can't show it, and Apple decides when it appears.",
  signup: ['Save your 100 points + your day. It takes 20 seconds.'],
  // Owner, 2026-12-03: Mapr stresses tapping the place on the map every
  // single time; "every time" is set in bold (emphasizeEveryTime), never caps.
  everyTime: ["Every time you're at a place, tap it on the map and choose an option: check in, rate, or save. Every time. That's how I learn what you like."],
  // Owner, 2026-12-03: a short note at sign-up, in the owner's words. The
  // notification and the screen behind it are never shown in this simulation.
  homeRider: "When you go back to your hometown, you'll get a back-home notification.",
  // Owner, 2026-12-03 (was "See you tomorrow, traveler..."). Exactly this.
  hook: ['Start your journey now!'],
  home: ["One last thing. Where's home? I'll remember it, so when you get back from a trip I can help you there too."],
  done: ["You're all set. Start your journey now!"],
};

// The summary's traveler questions (owner, 2026-11-14), one per page
// (owner, 2026-12-03). "When are you traveling?" is gone: it told Mapr
// nothing about the day. Every answer sets one of Mapr's day settings
// (MAPR_DEFAULTS), and `shapes` says how, in Mapr's words:
//   kind -> lean: the kind of place Mapr leans the stops toward
//   day  -> mix: which places come first (most visited, lesser known, a
//           different kind at every stop, or a mix)
//   pace -> stops + maxHop: how many stops and the longest walk between two
// In this test the settings live in memory only and re-plan the sim's day
// (planDay); nothing is saved.
export const TRAVELER_QUESTIONS = [
  {
    id: 'kind',
    ask: 'What kind of traveler are you?',
    options: [
      { label: 'Explorer', set: { lean: 'history-culture' }, shapes: 'I lean your stops toward Art & Culture.' },
      { label: 'Foodie', set: { lean: 'food' }, shapes: 'I lean your stops toward Food.' },
      { label: 'Chill', set: { lean: 'parks-nature' }, shapes: 'I lean your stops toward Parks & Nature.' },
      { label: 'Adventurer', set: { lean: 'sports' }, shapes: 'I lean your stops toward Sports.' },
    ],
  },
  {
    id: 'day',
    ask: 'How do you like to spend a day in a new city?',
    options: [
      { label: 'Wander and see what happens', set: { mix: 'variety' }, shapes: 'Every stop is a different kind of place.' },
      { label: 'Plan every stop', set: { mix: 'popular' }, shapes: 'I start with the places travelers visit most.' },
      { label: 'Follow what locals do', set: { mix: 'local' }, shapes: 'I pick lesser-known places over the busy ones.' },
      { label: 'A bit of both', set: { mix: 'balanced' }, shapes: 'I mix well-known places with a lesser-known one.' },
    ],
  },
  {
    id: 'pace',
    ask: "What's your ideal pace?",
    options: [
      { label: 'Slow and relaxed', set: { stops: 2, maxHop: 1600 }, shapes: '2 stops, close together.' },
      { label: 'See as much as possible', set: { stops: 4, maxHop: 8000 }, shapes: '4 stops, and I go farther for them.' },
      { label: 'A bit of both', set: { stops: 3, maxHop: 3200 }, shapes: '3 stops, a short ride or walk apart.' },
    ],
  },
];

// Mapr's day settings before any answer: the first Mapr pick's shape.
export const MAPR_DEFAULTS = { lean: null, mix: 'balanced', stops: 3, maxHop: 8000 };

const optionOf = (q, label) => q.options.find((o) => o.label === label) || null;

// The answers as Mapr's day settings: { lean, mix, stops, maxHop }.
export function maprPrefs(traveler = {}) {
  return TRAVELER_QUESTIONS.reduce((p, q) => ({ ...p, ...(optionOf(q, traveler[q.id])?.set || {}) }), { ...MAPR_DEFAULTS });
}

// One line per answer: "Foodie: I lean your stops toward Food."
export function shapeLines(traveler = {}) {
  return TRAVELER_QUESTIONS.filter((q) => optionOf(q, traveler[q.id])).map((q) => ({ id: q.id, ask: q.ask, answer: traveler[q.id], shapes: optionOf(q, traveler[q.id]).shapes }));
}

// What each order means, as something Mapr does.
const MIX_SAYS = {
  variety: 'make every stop a different kind of place',
  popular: 'start with the places travelers visit most',
  local: 'pick lesser-known places over the busy ones',
  balanced: 'mix well-known places with a lesser-known one',
};

// Mapr's follow-up once the questions are answered, from the settings:
// "Got it. I'll plan 2 stops a day within 1 mi of each other, lean toward
// Food, and pick lesser-known places over the busy ones."
//   fmt: formats meters in the traveler's units.
export function maprFollowUp(traveler = {}, fmt = (m) => `${Math.round(m)} m`) {
  const p = maprPrefs(traveler);
  const bits = [`plan ${p.stops} stops a day${traveler.pace ? ` within ${fmt(p.maxHop)} of each other` : ''}`];
  if (p.lean) bits.push(`lean toward ${tasteLabel(p.lean)}`);
  if (traveler.day) bits.push(MIX_SAYS[p.mix]);
  return `Got it. I'll ${listOf(bits)}.`;
}

// The tab tour after sign-up: every tab in the bar (owner, 2026-11-14), in
// the app's order, with the app's emojis and Mapr's logo.
export const OO_TABS = [
  { tab: 'Map', path: '/', live: true, tryIt: 'Try it: tap a pin.', icon: '\u{1F310}', say: "Tap a pin to see the place and check in when you're there." },
  { tab: 'Landmarks', path: '/landmarks', icon: '\u{1F4CD}', say: "Every place in your city lives here. Add the ones you like to your day." },
  { tab: 'Mapr', path: '/mapr', icon: createElement(MaprTabIcon), say: "That's me. Ask me where to eat, what to see this afternoon, or how the app works." },
  { tab: 'Itinerary', path: '/itinerary', icon: '\u{1F5FA}\u{FE0F}', say: "Your day lives here. I can fill a day with places you'll like." },
  { tab: 'Profile', path: '/profile', icon: '\u{1F3C6}', say: "Your points, streaks and check-ins live here. You're at 100 already." },
];

// "Not yet" on the review ask holds for the whole browser session: no
// nagging, even after Restart (owner, 2026-11-15). Test only.
export const REVIEW_DECLINED_KEY = 'oo-review-declined';
export function reviewDeclined() {
  try {
    return sessionStorage.getItem(REVIEW_DECLINED_KEY) === '1';
  } catch {
    return false;
  }
}
export function setReviewDeclined(on) {
  try {
    if (on) sessionStorage.setItem(REVIEW_DECLINED_KEY, '1');
    else sessionStorage.removeItem(REVIEW_DECLINED_KEY);
  } catch {
    // Private mode: the run's own state still stops the ask.
  }
}

const regionOf = (l) => l.regionId || l.region;
const inCity = (city) => (l) => city.regions.includes(regionOf(l));
const HIDE_KINDS = new Set(['airports', 'benches']);
// Each picked category counts as a "love it" on that kind of place (+10).
export const CATEGORY_DELTA = SWIPE_DELTAS.love;

// The categories the app has places for in this city, with how many, in the
// app's own order and with its own icons.
export function cityCategories(city, landmarks = ALL_LANDMARKS) {
  if (!city) return [];
  const counts = {};
  for (const l of landmarks.filter(inCity(city))) for (const c of new Set(l.categories || [])) counts[c] = (counts[c] || 0) + 1;
  return PICKABLE_INTERESTS.filter((i) => counts[i.id]).map((i) => ({ id: i.id, label: i.label, icon: i.icon, count: counts[i.id] }));
}

// The categories as "love it" answers, the shape the results screen and the
// tagScores math already read.
export const answersFromCats = (cats = []) =>
  cats.map((id) => ({
    card: { word: tasteLabel(id), icon: INTERESTS.find((i) => i.id === id)?.icon || '', tag: id, photos: [], photoPages: [] },
    answer: 'love',
  }));

const joinAnd = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

// Mapr repeats the picks back: "Okay, you want food, parks & nature and art
// & culture. Got it."
export function reflectLine(cats = []) {
  if (!cats.length) return "Okay, I'll start with the places most people love here. Got it.";
  return `Okay, you want ${joinAnd(cats.map((c) => tasteLabel(c).toLowerCase()))}. Got it.`;
}

const near = (a, b) => distanceMeters(a.lat, a.lng, b.lat, b.lng);

// The first Mapr pick, a 1-day route of 3 stops from the ratings and taste
// picks: 1 the most popular place they loved (else the top place of a picked
// kind), 2 a food pick (else the next picked kind) close to it, 3 a hidden
// gem: a less-known place of a picked kind close to the last stop. Places
// rated "Don't like it" never go on it.
export function buildDay(city, chips = [], answers = [], landmarks = ALL_LANDMARKS) {
  if (!city) return [];
  const disliked = new Set(answers.filter((a) => a.answer === 'dislike').map((a) => a.card.place?.id));
  const all = landmarks.filter(inCity(city)).filter((l) => !disliked.has(l.id) && !HIDE_KINDS.has(l.categories?.[0]) && Number.isFinite(l.lat));
  // Stops with a photo, so every pin on the map has one, when the city has enough.
  const withPhoto = all.filter((l) => l.images?.length);
  const pool = withPhoto.length >= 3 ? withPhoto : all;
  if (!pool.length) return [];
  const kinds = chips.length ? chips : [...new Set(answers.filter((a) => a.answer === 'love').map((a) => a.card.tag).filter(Boolean))];
  const ofKind = (l, k) => (l.categories || []).includes(k);
  const pop = (a, b) => (b.popularity || 0) - (a.popularity || 0);
  const loved = answers.filter((a) => a.answer === 'love').map((a) => pool.find((l) => l.id === a.card.place?.id)).filter(Boolean);
  const first = [...loved].sort(pop)[0] || pool.filter((l) => kinds.some((k) => ofKind(l, k))).sort(pop)[0] || [...pool].sort(pop)[0];
  const used = new Set([first.id]);
  const closest = (list, to) => list.filter((l) => !used.has(l.id)).sort((a, b) => near(a, to) - near(b, to))[0];
  const secondKind = kinds.includes('food') || !kinds.length ? 'food' : kinds.find((k) => !ofKind(first, k)) || kinds[0];
  const second = closest(pool.filter((l) => ofKind(l, secondKind) && (l.popularity || 0) >= 5), first) || closest(pool.filter((l) => ofKind(l, secondKind)), first) || closest(pool, first);
  if (second) used.add(second.id);
  const last = second || first;
  const gemKinds = kinds.length ? kinds : [first.categories?.[0]];
  const gems = pool.filter((l) => gemKinds.some((k) => ofKind(l, k)) && (l.popularity || 0) <= 6);
  const third = closest(gems.filter((l) => near(l, last) < 8000), last) || closest(gems, last) || closest(pool, last);
  return [first, second, third].filter(Boolean).map((l) => ({ ...l, regionId: regionOf(l) }));
}

// The day re-planned with the traveler answers' settings (maprPrefs): as
// many stops as the pace asks for, each within `maxHop` of the last when
// the city allows, leaning toward `lean`, ordered by `mix`. In memory only.
export function planDay(city, cats = [], prefs = {}, landmarks = ALL_LANDMARKS) {
  if (!city) return [];
  const p = { ...MAPR_DEFAULTS, ...prefs };
  const all = landmarks.filter(inCity(city)).filter((l) => !HIDE_KINDS.has(l.categories?.[0]) && Number.isFinite(l.lat));
  const withPhoto = all.filter((l) => l.images?.length);
  const pool = withPhoto.length >= p.stops ? withPhoto : all;
  if (!pool.length) return [];
  const ofKind = (l, k) => (l.categories || []).includes(k);
  const kinds = [...new Set([p.lean, ...cats].filter(Boolean))];
  const fits = (l) => !kinds.length || kinds.some((k) => ofKind(l, k));
  const popular = (a, b) => (b.popularity || 0) - (a.popularity || 0);
  const lesser = (a, b) => (a.popularity || 0) - (b.popularity || 0);
  // 'balanced' ends on a lesser-known place; the rest keep one order.
  const order = (i) => (p.mix === 'local' || (p.mix === 'balanced' && i === p.stops - 1 && i > 0) ? lesser : popular);
  const leaned = p.lean ? pool.filter((l) => ofKind(l, p.lean)) : [];
  const first = [...(leaned.length ? leaned : pool.filter(fits))].sort(order(0))[0] || [...pool].sort(order(0))[0];
  const stops = [first];
  const used = new Set([first.id]);
  while (stops.length < p.stops) {
    const last = stops[stops.length - 1];
    const seen = new Set(stops.map((st) => st.categories?.[0]));
    const free = pool.filter((l) => !used.has(l.id));
    if (!free.length) break;
    const close = free.filter((l) => near(l, last) <= p.maxHop);
    const fresh = (l) => !seen.has(l.categories?.[0]);
    // 'variety' wants a new kind of place more than a picked one.
    const tries = p.mix === 'variety' ? [close.filter((l) => fits(l) && fresh(l)), close.filter(fresh), close.filter(fits), close] : [close.filter(fits), close];
    const pick = tries.map((list) => [...list].sort(order(stops.length))[0]).find(Boolean) || free.sort((a, b) => near(a, last) - near(b, last))[0];
    stops.push(pick);
    used.add(pick.id);
  }
  return stops.map((l) => ({ ...l, regionId: regionOf(l) }));
}

export function routeMeters(stops) {
  let total = 0;
  for (let i = 1; i < stops.length; i++) total += near(stops[i - 1], stops[i]);
  return total;
}

// "Your Miami day: 1. Wynwood Walls → 2. Joe's → 3. The Kampong."
export function dayLine(city, stops) {
  return `Your ${cityName(city)} day: ${stops.map((s, i) => `${i + 1}. ${s.name}`).join(' → ')}`;
}

// The stop on the route closest to where they are, with its distance.
export function nearestStop(stops, coords) {
  if (!stops.length) return null;
  if (!coords || !Number.isFinite(coords.lat)) return { place: stops[0], meters: null };
  return stops.map((place) => ({ place, meters: near(coords, place) })).sort((a, b) => a.meters - b.meters)[0];
}

// "Food, Parks & Nature, and Art & Culture".
const listOf = (items) => (items.length < 3 ? items.join(' and ') : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`);

// The summary (owner, 2026-11-14): built from what they actually picked and
// loved. Never "you picked nothing", never "I guessed".
//   city: the trip's city; cats: their categories; loved: names of places
//   they loved; stops: the day Mapr built.
export function summaryLines({ city, chips = [], loved = [], stops = [] }) {
  const where = cityName(city);
  const n = stops.length || 3;
  const picked = chips.map(tasteLabel);
  const from = picked.length
    ? `Based on what you picked (${listOf(picked)})${loved.length ? ` and the places you loved (${listOf(loved)})` : ''}, I built your ${where} day around you.`
    : loved.length
      ? `Based on the places you loved (${listOf(loved)}), I built your ${where} day around you.`
      : `I built your ${where} day around the places travelers love most here.`;
  return [
    `${from} ${n} stops, picked for you, in one afternoon. ${picked.length || loved.length ? "This isn't a guess. It's built from your picks." : "Pick a few categories and I'll build the next one from your picks."}`,
    "That's a day planned in 2 minutes, instead of hours of searching.",
  ];
}
