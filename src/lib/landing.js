import { haversineMeters } from './haversine.js';

// Landing at a major airport (owner, 2026-12-25): one prompt per landing,
// "You landed in Utah. Check in at Salt Lake City International Airport
// for its points plus 10 extra.", and the +10 is paid by the server once
// for that landing (api/_lib/landingBonus.js, paid inside
// api/_lib/checkinPayout.js). This file is the shared, pure logic: which
// places count as major airports, what counts as a landing rather than
// living nearby or driving in, and the on-device state machine that asks
// once and then stays quiet while you sit in the terminal. The prompt is
// components/LandingPrompt.jsx; the server re-judges the same evidence in
// evaluateLandingEvidence before it creates the one pending bonus, so a
// phone that merely claims "I landed" gets nothing.
//
// Honest limits: nothing here runs while the app is closed. There is no
// local-notifications plugin and no background location in the current
// build (ALWAYS_LOCATION_ON is off and the background plugin is not
// installed), so the prompt and the server push can only fire when the
// app is open or comes back to the foreground at the airport. The prior
// fix is the phone's own last fix from before the trip, kept on the
// device; the server checks its distance, age and implied speed, the
// current fix against the airport's real radius, the saved-home radius
// and a per-airport cooldown, and pays the +10 once. A spoofed GPS can
// still fake a fix, the same limit verified check-ins already have.

export const LANDING_BONUS_POINTS = 10;
export const LANDING_STATE_KEY = 'lh-landing-state';
// How long a server-confirmed landing stays claimable by a check-in.
export const LANDING_CLAIM_WINDOW_MS = 12 * 60 * 60 * 1000;
// One landing bonus per airport per this long, however often the phone
// re-enters the radius. A real return flight inside a day is the cost.
export const LANDING_COOLDOWN_MS = 24 * 60 * 60 * 1000;
// The prior fix must be this fresh at most: a fix from last week at home
// says nothing about how you reached this airport today.
export const LANDING_PRIOR_MAX_AGE_MS = 48 * 60 * 60 * 1000;
// A rough fix can put you kilometers off, enough to fake an airport.
export const LANDING_MAX_ACCURACY_METERS = 500;
export const LANDING_PRIOR_MAX_ACCURACY_METERS = 3000;
// The "flew here" evidence: the last fix before this airport was far
// away, long enough ago for a flight, at no more than plane speed. A
// drive in updates the last outside fix along the road (stepLanding), so
// the fix before entry is near the airport and this never fires.
export const LANDING_FAR_METERS = 250 * 1000;
export const LANDING_FAR_MIN_ELAPSED_MS = 45 * 60 * 1000;
// The "watched it happen" evidence: the app stayed open through descent,
// so consecutive fixes jump at plane speed into the airport. Nobody
// drives the last stretch at 180 km/h.
export const LANDING_FAST_MIN_METERS = 12 * 1000;
export const LANDING_FAST_MIN_KMH = 180;
export const LANDING_FAST_MAX_ELAPSED_MS = 45 * 60 * 1000;
export const LANDING_MAX_SPEED_KMH = 950;

// Salt Lake City International Airport is not in the catalog yet (the
// airports piece adds it). Until it lands, this one fallback descriptor
// lets the Utah landing work end to end: detection, the prompt, the
// check-in and its points (api/_lib/loadPlace.js resolves it server
// side). It is not a catalog entry and never shows in lists or on the
// map. mergeAirportPlaces drops it the moment a catalog airport with
// the same id, the same name, or a matching name within a few km
// exists, so the catalog version always wins and there is never a
// duplicate prompt. Address and identity from OpenStreetMap way
// 33005585 (3920 West Terminal Drive, Salt Lake City, UT 84122, IATA
// SLC); the point is the airport center from that OpenStreetMap way,
// and the 2.5 km radius covers the terminal either way. Remove this
// fallback in the merge that adds SLC to the catalog.
export const FALLBACK_AIRPORTS = [
  {
    id: 'osm-w33005585',
    name: 'Salt Lake City International Airport',
    region: 'park-city',
    regionId: 'park-city',
    lat: 40.7889,
    lng: -111.9799,
    categories: ['airports'],
    topic: 'airport',
    checkInRadiusMeters: 2500,
    osmUrl: 'https://www.openstreetmap.org/way/33005585',
    landingFallback: true,
  },
];

// Names that are in the airports category but are not a place a
// traveler lands at on an airline flight.
const NOT_MAJOR_RE = /\b(seaplane|heliport|helipad|airfield|airstrip|glider|ultralight|private)\b/i;
const AIRPORT_NAME_RE = /\bairport\b/i;
const AIRPORT_ID_RE = /(^|[-_])airport($|[-_])/i;

// A major airport place, however the catalog filed it: the airports
// category, an airport/aerodrome topic, or airport in the name or id.
// Generic on purpose, so airports the catalog gains later (a pack chunk,
// a hand-written landmark) are landing places with no code change.
export function isMajorAirportPlace(place) {
  if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return false;
  const name = typeof place.name === 'string' ? place.name : '';
  const id = typeof place.id === 'string' ? place.id : '';
  const topic = typeof place.topic === 'string' ? place.topic.toLowerCase() : '';
  if (NOT_MAJOR_RE.test(name) || NOT_MAJOR_RE.test(topic)) return false;
  const cats = Array.isArray(place.categories) ? place.categories : place.category ? [place.category] : [];
  if (cats.includes('airports')) return true;
  if (topic === 'airport' || topic === 'aerodrome' || topic === 'international airport') return true;
  return AIRPORT_NAME_RE.test(name) || AIRPORT_ID_RE.test(id);
}

export const airportRegionId = (place) => place?.regionId || place?.region || null;
export const airportKey = (place) => `${airportRegionId(place) || ''}/${place?.id || ''}`;
// The server ledger doc for one account and airport (landing_bonuses/).
export const landingBonusId = (uid, region, landmarkId) => `${uid}_${region}_${landmarkId}`;

// The radius that counts as "at this airport" for a landing. The
// place's own check-in area when it has one, held between 1.5 and
// 3.5 km: an airport is big, but a whole city is not the airport.
export function landingRadiusMeters(place) {
  const own = Number.isFinite(place?.checkInRadiusMeters) && place.checkInRadiusMeters > 0 ? place.checkInRadiusMeters : 2000;
  return Math.min(3500, Math.max(1500, own));
}

// Well past the radius before you count as having left, so GPS jitter
// and the drive to a hotel near the airport never re-arm the prompt.
export const landingExitMeters = (place) => Math.max(8000, landingRadiusMeters(place) * 3);

const normName = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// The catalog's major airports plus any fallback the catalog does not
// cover yet. A fallback is covered by a catalog airport with the same
// id, the same normalized name in the same region, or a name that
// contains the other's distinctive words within 5 km (the catalog may
// file it as "Salt Lake City Intl Airport"). Catalog entries keep
// their own regionId; the caller enriches state/city for the prompt.
export function mergeAirportPlaces(places, fallbacks = FALLBACK_AIRPORTS) {
  const catalog = (places || []).filter(isMajorAirportPlace);
  const extra = (fallbacks || []).filter(
    (f) =>
      isMajorAirportPlace(f) &&
      !catalog.some((p) => {
        if (p.id === f.id) return true;
        if (airportRegionId(p) !== airportRegionId(f)) return false;
        const a = normName(p.name);
        const b = normName(f.name);
        if (a === b) return true;
        const near = haversineMeters(p.lat, p.lng, f.lat, f.lng) <= 5000;
        if (!near) return false;
        const words = (s) => new Set(s.split(' ').filter((w) => w.length > 2 && w !== 'airport' && w !== 'international' && w !== 'intl'));
        const aw = words(a);
        const bw = words(b);
        return [...bw].every((w) => aw.has(w)) || [...aw].every((w) => bw.has(w));
      })
  );
  return [...catalog, ...extra];
}

export function fallbackAirport(regionId, landmarkId) {
  return FALLBACK_AIRPORTS.find((f) => f.regionId === regionId && f.id === landmarkId) || null;
}

// "You landed in Utah." The region's state when it has one (Utah,
// Florida, Pennsylvania), else its city or name. The airport itself is
// named separately in the prompt and the push.
export function landingPlaceName(place, region) {
  return region?.state || region?.city || region?.name || place?.name || 'a new place';
}

export function landingMessage(place, region) {
  return `You landed in ${landingPlaceName(place, region)}. Check in at ${place.name} for its points plus ${LANDING_BONUS_POINTS} extra.`;
}

const validPoint = (fix) =>
  !!fix &&
  Number.isFinite(fix.lat) &&
  Number.isFinite(fix.lng) &&
  Math.abs(fix.lat) <= 90 &&
  Math.abs(fix.lng) <= 180 &&
  Number.isFinite(fix.timestamp);

// The server's judgment, shared with the phone so the prompt only asks
// when the bonus can pay. fix: the current fix at the airport.
// priorFix: the last fix from before this airport (the phone's stored
// last outside fix, or its saved last fix from before the flight).
// home: the account's saved home, server side only; an airport within
// the home radius never pays, the same anti-farming rule check-in
// points already use, passed in as homeRadiusMeters.
export function evaluateLandingEvidence({ place, fix, priorFix, nowMs = Date.now(), home = null, homeRadiusMeters = 0 } = {}) {
  const no = (reason, extra = {}) => ({ ok: false, reason, ...extra });
  if (!isMajorAirportPlace(place)) return no('not-airport');
  if (!validPoint(fix) || fix.mocked === true) return no('no-location');
  if (!Number.isFinite(fix.accuracy) || fix.accuracy > LANDING_MAX_ACCURACY_METERS) return no('weak-signal');
  if (nowMs - fix.timestamp > 5 * 60 * 1000 || fix.timestamp - nowMs > 60 * 1000) return no('stale-fix');
  const distanceMeters = Math.round(haversineMeters(fix.lat, fix.lng, place.lat, place.lng));
  if (distanceMeters > landingRadiusMeters(place)) return no('too-far', { distanceMeters });
  if (home && Number.isFinite(home.lat) && Number.isFinite(home.lng) && homeRadiusMeters > 0) {
    if (haversineMeters(home.lat, home.lng, place.lat, place.lng) <= homeRadiusMeters) return no('near-home', { distanceMeters });
  }
  if (!validPoint(priorFix) || priorFix.mocked === true) return no('no-prior-fix', { distanceMeters });
  if (Number.isFinite(priorFix.accuracy) && priorFix.accuracy > LANDING_PRIOR_MAX_ACCURACY_METERS) return no('weak-prior-fix', { distanceMeters });
  const elapsedMs = fix.timestamp - priorFix.timestamp;
  if (elapsedMs <= 0 || elapsedMs > LANDING_PRIOR_MAX_AGE_MS) return no('stale-prior-fix', { distanceMeters });
  const priorDistanceMeters = Math.round(haversineMeters(priorFix.lat, priorFix.lng, place.lat, place.lng));
  const speedKmh = priorDistanceMeters / 1000 / (elapsedMs / 3600000);
  const measured = { distanceMeters, priorDistanceMeters, elapsedMs, speedKmh: Math.round(speedKmh) };
  if (speedKmh > LANDING_MAX_SPEED_KMH) return no('impossible-travel', measured);
  if (priorDistanceMeters >= LANDING_FAR_METERS && elapsedMs >= LANDING_FAR_MIN_ELAPSED_MS) {
    return { ok: true, reason: null, evidence: 'far', ...measured };
  }
  if (priorDistanceMeters >= LANDING_FAST_MIN_METERS && elapsedMs <= LANDING_FAST_MAX_ELAPSED_MS && speedKmh >= LANDING_FAST_MIN_KMH) {
    return { ok: true, reason: null, evidence: 'fast', ...measured };
  }
  return no('not-a-landing', measured);
}

export function readLandingState() {
  try {
    const v = JSON.parse(localStorage.getItem(LANDING_STATE_KEY) || 'null');
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return { lastOutsideFix: v.lastOutsideFix || null, airports: v.airports && typeof v.airports === 'object' ? v.airports : {} };
    }
  } catch {
    /* private mode */
  }
  return { lastOutsideFix: null, airports: {} };
}

export function saveLandingState(state) {
  try {
    localStorage.setItem(LANDING_STATE_KEY, JSON.stringify(state));
  } catch {
    /* private mode */
  }
}

const cleanFix = (fix) => ({
  lat: fix.lat,
  lng: fix.lng,
  accuracy: Number.isFinite(fix.accuracy) ? fix.accuracy : null,
  timestamp: fix.timestamp,
});

// stepLanding(fix, state, { airports, now }) -> { state, candidate }
// Pure. candidate is { airport, fix, priorFix } on the one fix that
// transitions into an airport with landing evidence, else null. The
// airport is marked inside on entry whether or not it prompts (a
// resident driving in is inside too), and only counts as left past the
// exit radius, so sitting, reopening and jitter never re-ask. While
// outside every airport's exit radius the last outside fix follows
// you, which is what makes a drive in read as a drive: the fix before
// entry is down the road, not in another state. Each airport keeps
// its own approach fix, the last fix at least LANDING_FAST_MIN_METERS
// from that airport, so a descent watched live still has a fix from
// 12 km out to measure the speed against, and living 11 km from Miami
// International does not freeze the prior fix for Salt Lake City.
// While inside an airport neither fix moves, so the departure fix
// survives the flight.
export function stepLanding(fix, state = { lastOutsideFix: null, airports: {} }, { airports = [], now = Date.now() } = {}) {
  const base = {
    lastOutsideFix: state?.lastOutsideFix || null,
    airports: state?.airports && typeof state.airports === 'object' ? state.airports : {},
  };
  if (!validPoint(fix)) return { state: base, candidate: null };
  if (Number.isFinite(fix.accuracy) && fix.accuracy > LANDING_PRIOR_MAX_ACCURACY_METERS) return { state: base, candidate: null };

  let nextAirports = base.airports;
  const setAirport = (key, entry) => {
    nextAirports = { ...nextAirports, [key]: entry };
  };

  let insideAirport = null;
  let insideDistance = Infinity;
  let nearestDistance = Infinity;
  for (const airport of airports) {
    const d = haversineMeters(fix.lat, fix.lng, airport.lat, airport.lng);
    nearestDistance = Math.min(nearestDistance, d);
    if (d <= landingRadiusMeters(airport) && d < insideDistance) {
      insideAirport = airport;
      insideDistance = d;
    }
    const key = airportKey(airport);
    const prev = nextAirports[key] || base.airports[key] || {};
    let entry = prev;
    if (prev.inside && d > landingExitMeters(airport)) entry = { ...entry, inside: false, lastExitAt: now };
    if (d >= LANDING_FAST_MIN_METERS) {
      const last = entry.approachFix;
      const moved = !last || haversineMeters(fix.lat, fix.lng, last.lat, last.lng) > 5000;
      const aged = !last || fix.timestamp - (last.timestamp || 0) > 30 * 60 * 1000;
      if (moved || aged) entry = { ...entry, approachFix: cleanFix(fix) };
    }
    if (entry !== prev) setAirport(key, entry);
  }

  if (!insideAirport) {
    if (nearestDistance <= 3500) return { state: { lastOutsideFix: base.lastOutsideFix, airports: nextAirports }, candidate: null };
    const last = base.lastOutsideFix;
    const moved = !last || haversineMeters(fix.lat, fix.lng, last.lat, last.lng) > 1000;
    const aged = !last || fix.timestamp - (last.timestamp || 0) > 5 * 60 * 1000;
    return {
      state: { lastOutsideFix: moved || aged ? cleanFix(fix) : last, airports: nextAirports },
      candidate: null,
    };
  }

  const key = airportKey(insideAirport);
  const prev = nextAirports[key] || base.airports[key] || {};
  if (prev.inside) return { state: { lastOutsideFix: base.lastOutsideFix, airports: nextAirports }, candidate: null };

  const priorFix = prev.approachFix || base.lastOutsideFix;
  const verdict = evaluateLandingEvidence({ place: insideAirport, fix, priorFix, nowMs: now });
  const cooled = now - (prev.lastPromptAt || 0) >= LANDING_COOLDOWN_MS;
  const candidate = verdict.ok && cooled ? { airport: insideAirport, fix: cleanFix(fix), priorFix } : null;
  setAirport(key, { ...prev, inside: true, ...(candidate ? { lastPromptAt: now } : {}) });
  return { state: { lastOutsideFix: base.lastOutsideFix, airports: nextAirports }, candidate };
}
