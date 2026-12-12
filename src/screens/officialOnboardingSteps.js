// The Official Onboarding's words and pure pieces (owner, 2026-11-11;
// planner-first since 2026-12-06). One flow (OfficialOnboardingFlow.jsx)
// runs both the real onboarding (Onboarding.jsx) and the Test tab's
// simulation (OfficialOnboardingLab.jsx, which saves nothing). Edit the
// words here.
import { createElement } from 'react';
import { ALL_LANDMARKS, INTERESTS, PICKABLE_INTERESTS, PICKABLE_REGIONS } from '../data/regions';
import MaprTabIcon from '../components/MaprTabIcon';
import { distanceMeters } from '../lib/geo';
import { roadMeters } from '../lib/onboardingRoutes';
import { SWIPE_DELTAS } from '../lib/onboardingCards';
import { POINTS_PER_CHECKIN } from '../lib/checkinPoints';

// The owner's steps in order, three acts (owner, 2026-11-11). Steps 2 to 5
// are the trip plan builder's four screens (owner's dad's design,
// 2026-12-06; components/planBuilder/PlanBuilder.jsx): city, categories,
// the landmarks and the plan. The planner picks the stops, not Mapr.
export const OO_STEPS = [
  { id: 'intro', label: 'Problem + solution', act: 1 },
  { id: 'city', label: 'City', act: 1 },
  { id: 'categories', label: 'Categories', act: 1 },
  { id: 'reflect', label: 'Pick landmarks', act: 2 },
  { id: 'route', label: 'Your First Trip', act: 2 },
  { id: 'checkin', label: 'First check-in', act: 2 },
  { id: 'commit', label: 'Summary', act: 3 },
  // Guests only (iPhone app first run); a signed-in account skips it.
  { id: 'signup', label: 'Sign up', act: 3 },
  // Owner, 2026-11-14: onboarding only asks where home is. No pitch here.
  { id: 'home', label: 'Hometown', act: 3 },
  // The last question before the map (owner, 2026-12-02).
  { id: 'heard', label: 'How did you hear', act: 3 },
  // Mapr Pro's three screens (owner, 2026-12-09), after everything above
  // and right before the map. Only for a signed-in account that hasn't seen
  // them and has no Pro (lib/monetizationOnboarding.js); the reminder ask
  // only without notification permission. Not counted in any progress bar
  // (the planner's bar counts its own four screens).
  { id: 'proTrial', label: 'Free trial', act: 3 },
  { id: 'proPush', label: 'Trial reminder', act: 3 },
  { id: 'proPaywall', label: 'Mapr Pro plans', act: 3 },
];

export const PRO_OO_IDS = ['proTrial', 'proPush', 'proPaywall'];

// The planner's screens (PlanBuilder's PLAN_STEPS) as onboarding steps.
export const PLAN_TO_OO = { city: 'city', categories: 'categories', pick: 'reflect', plan: 'route' };
export const PLAN_OO_IDS = Object.values(PLAN_TO_OO);

// The steps one run goes through: sign-up only for a guest; Mapr Pro's
// screens only with withProOffer, the trial and its reminder ask only with
// withProTrial too (no free trial left: just the plans), and the reminder
// ask only with withProPush too.
export const flowSteps = ({ withSignup = true, withProOffer = false, withProTrial = true, withProPush = true } = {}) =>
  OO_STEPS.map((s) => s.id).filter(
    (id) =>
      (withSignup || id !== 'signup') &&
      (withProOffer || !PRO_OO_IDS.includes(id)) &&
      (withProTrial || (id !== 'proTrial' && id !== 'proPush')) &&
      (withProPush || id !== 'proPush')
  );

// Where a saved run picks up (users/{uid}.onboardingProgress). The check-in
// and the summary need the planner's trip; without one the planner starts
// again.
// A saved step this run skips (sign-up, for a guest who linked and then
// restarted) goes on to the next one it has.
export function resumeStep(progress, steps) {
  const saved = progress?.step;
  const order = OO_STEPS.map((s) => s.id);
  if (saved && !steps.includes(saved) && order.includes(saved)) return steps.find((id) => order.indexOf(id) > order.indexOf(saved)) || steps[0];
  if (!saved || !steps.includes(saved)) return steps[0];
  if (['checkin', 'commit'].includes(saved) && !progress?.trip?.stops?.length) return 'city';
  return saved;
}

export const CHECKIN_POINTS = POINTS_PER_CHECKIN;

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
export const cityName = (city) => (city ? city.label.split(' / ').pop() : 'your city');

export const tasteLabel = (id) => INTERESTS.find((i) => i.id === id)?.label || id;

// "every time" in bold, wherever Mapr says it (owner, 2026-12-03): emphasis,
// never all caps.
export const emphasizeEveryTime = (text) =>
  text.split(/(every time)/i).map((part, i) => (/^every time$/i.test(part) ? createElement('strong', { key: i, className: 'oo-every' }, part) : part));

// Mapr's lines and the flow's words. Contractions, no em dashes, Mapr in
// the first person, and Mapr never says it's missing something.
export const SAY = {
  city: ['Where are you exploring?'],
  checkinTitle: 'Your first check-in',
  checkinHead: (name) => `Head to ${name}. When you're there, check in and you'll earn your first ${POINTS_PER_CHECKIN} points!`,
  checkinHere: (name) => `You're at ${name}. Check in now.`,
  checkinWin: 'Checked In!',
  compete: 'Compete on the Leaderboard',
  guestRanks: `Sign up next to lock in your ${POINTS_PER_CHECKIN} points and your spot on the leaderboard.`,
  // The review ask at the peak, right after the first check-in (owner,
  // 2026-11-15). Apple's own prompt only, and it never names a star count:
  // App Store rules.
  review: "You just checked in for the first time and your day's planned. If you're enjoying it, would you leave a review? It helps other travelers find us.",
  reviewThanks: 'Thank you. That really helps.',
  // Test only: on the web there's no system prompt to show.
  reviewPreviewNote: "On iPhone, this opens Apple's own review prompt right here. A preview can't show it, and Apple decides when it appears.",
  commit: (city) => `We built your ${city} day around you.`,
  commitSaved: "It's in your Itinerary, stop by stop.",
  commitAdded: (name) => `I added its stops to your ${name} itinerary.`,
  // Sign-up, as it was (owner, 2026-12-06: kept as is).
  signup: ['Save your 100 points + your day. It takes 20 seconds.'],
  // The real flow's version (2026-12-06): the points only when this run
  // earned or holds some.
  signupReal: (points) => (points > 0 ? `Save your ${points} points + your day. It takes 20 seconds.` : 'Save your day. It takes 20 seconds.'),
  // The tour's Profile line, lab and real flow: "You're at 100 already" only
  // once this run holds a check-in's worth of points.
  profileTab: (points) =>
    points >= POINTS_PER_CHECKIN
      ? `Your points, streaks and check-ins live here. You're at ${points} already.`
      : `Your points, streaks and check-ins live here. Check in to earn your first ${POINTS_PER_CHECKIN} points.`,
  // Owner, 2026-12-03: Mapr stresses tapping the place on the map every
  // single time; "every time" is set in bold (emphasizeEveryTime), never caps.
  everyTime: ["Every time you're at a place, tap it on the map and choose an option: check in, rate, or save. Every time. That's how I learn what you like."],
  // Owner, 2026-12-03 (was "See you tomorrow, traveler..."). Exactly this.
  hook: ['Start your journey now!'],
  // HomeAsk's default line (HometownTransition.jsx and its own Test-tab subtab).
  // Owner, 2026-12-07: exactly this, here and in onboarding.
  home: ["One last thing. What city do you live in? I'll have a few gems for you to explore when you get back."],
  // Onboarding's question: no promise here. The real flow saves the pick
  // (homeCity on the private doc, src/lib/homeCity.js) and only once that
  // save lands does Mapr say homeSaved; a failed save (or the lab, which
  // saves nothing) moves on without it.
  homeOnboarding: ["One last thing. What city do you live in? I'll have a few gems for you to explore when you get back."],
  homeSaved: ["Got it. I'll remember it, so when you get back from a trip I can help you there too."],
  // Mapr's reply under the city search, once a city is picked (owner,
  // 2026-12-07, exactly these): one already in the app, or one that isn't
  // yet (saved as a city request, never as the hometown).
  homeSupported: "Your city's already in Landmark Hunters! Head home and I'll line up places near you that fit your taste perfectly!",
  homeRequested: "Your city isn't in Landmark Hunters yet but we're adding new cities all the time. We'll let you know when yours arrives!",
  done: ["You're all set. Start your journey now!"],
};

// The tab tour after sign-up: every tab in the bar (owner, 2026-11-14), in
// the app's order, with the app's emojis and Mapr's logo. Profile's line
// here is the no-points one; the flow swaps in SAY.profileTab(points).
export const OO_TABS = [
  { tab: 'Map', path: '/', live: true, tryIt: 'Try it: tap a pin.', icon: '\u{1F310}', say: "Tap a pin to see the place and check in when you're there." },
  { tab: 'Landmarks', path: '/landmarks', icon: '\u{1F4CD}', say: "Every place in your city lives here. Add the ones you like to your day." },
  { tab: 'Mapr', path: '/mapr', icon: createElement(MaprTabIcon), say: "That's me. Ask me where to eat, what to see this afternoon, or how the app works." },
  { tab: 'Itinerary', path: '/itinerary', icon: '\u{1F5FA}\u{FE0F}', say: "Your day lives here. I can fill a day with places you'll like." },
  { tab: 'Profile', path: '/profile', icon: '\u{1F3C6}', say: SAY.profileTab(0) },
];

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

// The pitch's sample day (OnboardingPitch's IntroMap, screen 3; owner,
// 2026-12-11): four Miami Beach places from the catalog
// (data/landmarks.miami.js, their stored coordinates), north up Ocean Drive
// to Española Way, each one farther along the route than the one before and
// about evenly spaced. buildDay's three stops doubled back (News Café past
// the Colony Hotel). Stop 2 was News Café until the photo audit took its
// only photo off (2026-12-11); every stop here needs a verified photo.
// Change these and re-run scripts/build-onboarding-routes.mjs for the
// road legs.
export const INTRO_DAY_IDS = ['south-beach', 'colony-hotel', 'the-villa-casa-casuarina', 'espanola-way'];
export function introDay(landmarks = ALL_LANDMARKS) {
  const byId = new Map(landmarks.map((l) => [l.id, l]));
  return INTRO_DAY_IDS.map((id) => byId.get(id))
    .filter((l) => l && Number.isFinite(l.lat))
    .map((l) => ({ ...l, regionId: regionOf(l) }));
}

// The day's length along real roads: each leg's walking meters stored in
// the app (`routes`: data/onboardingRoutes.json, lib/onboardingRoutes.js,
// owner 2026-12-03), else the straight line for a leg that isn't stored.
// The Lab passes the table in (useOnboardingRoutes); importing it here
// would ship it with the real app's onboarding and HometownTransition.
export const routeMeters = (stops, routes = {}) => roadMeters(stops, routes);

// The stop on the route closest to where they are, with its distance.
export function nearestStop(stops, coords) {
  if (!stops.length) return null;
  if (!coords || !Number.isFinite(coords.lat)) return { place: stops[0], meters: null };
  return stops.map((place) => ({ place, meters: near(coords, place) })).sort((a, b) => a.meters - b.meters)[0];
}
