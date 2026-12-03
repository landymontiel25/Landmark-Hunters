// Pure, framework-free rules for when to offer the Hometown Transition --
// the nudge back to someone's home city once a trip is over, either because
// they've physically left the area they were visiting or because they've
// worked through an itinerary there. Deliberately takes plain data (trip
// state, a claimed map, raw coords) rather than context hooks, so it can be
// unit tested without React or Firebase and reused anywhere those are
// already assembled (see src/lib/TripContext.jsx).

import { getRegion } from '../data/regions';
import { haversineMeters } from './haversine';
import { nearestAttributableRegionId } from './geo';
import { itineraryPhase } from './itineraryStatus';

// Profile field (Firestore) and localStorage key for "has this device/user
// already seen the Hometown Transition" -- callers gate shouldShowHometown's
// result on one of these before acting on it, and set it right after.
export const HOMETOWN_SHOWN_FIELD = 'hometownTransitionShownAt';
export const hometownSeenKey = (uid) => `lh-hometown-shown-${uid}`;

// Regions the user actually visited on a trip: a non-empty itinerary
// (byRegion) with at least one of its stops checked into (claimedMap).
// Skips ids the catalog doesn't know (REGION_ALIASES already resolve via
// getRegion) and worldwide catalogs like Formula 1 Circuits, which aren't a
// place anyone can "be in" or "leave".
export function tripAreas(byRegion, claimedMap) {
  const areas = [];
  for (const [regionId, landmarkIds] of Object.entries(byRegion || {})) {
    if (!landmarkIds?.length) continue;
    if (!landmarkIds.some((id) => !!claimedMap?.[id])) continue;
    const region = getRegion(regionId);
    if (!region || region.worldwide) continue;
    areas.push(region);
  }
  return areas;
}

// True once coords are both outside a region's box and far enough past its
// edge to not just be a GPS wobble or a stop right at the city line --
// distance here is to the nearest point ON the box, not its center, so a
// margin reads the same on a huge region (Switzerland) as a tiny one
// (Villanova).
export function isOutsideArea(region, coords, marginMeters = 25000) {
  if (!coords || !region?.viewbox) return false;
  const { lat, lng } = coords;
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  const { minLat, minLng, maxLat, maxLng } = region.viewbox;
  const inside = lat >= minLat && lat <= maxLat && lng >= minLng && lng <= maxLng;
  if (inside) return false;
  const nearestLat = Math.min(Math.max(lat, minLat), maxLat);
  const nearestLng = Math.min(Math.max(lng, minLng), maxLng);
  return haversineMeters(lat, lng, nearestLat, nearestLng) > marginMeters;
}

// First trip area the coords have left, if any -- a different country is
// necessarily outside that area's (city-sized) box, so this also covers
// "flew home" without any special-casing.
export function leftTripArea(byRegion, claimedMap, coords) {
  for (const region of tripAreas(byRegion, claimedMap)) {
    if (isOutsideArea(region, coords)) return { region };
  }
  return null;
}

// First itinerary that's run its course -- every one of its catalog
// landmarks checked into, or a manual "Move to Past" override
// (itineraryStatus.js's existing definition of done). An itinerary with
// stops but zero check-ins was simply never visited, not finished.
export function usedFirstItinerary(byRegion, claimedMap, overrides) {
  for (const [regionId, landmarkIds] of Object.entries(byRegion || {})) {
    if (!landmarkIds?.length) continue;
    const region = getRegion(regionId);
    if (!region || region.worldwide) continue;
    if (itineraryPhase(regionId, landmarkIds, claimedMap, overrides) === 'past') return { region };
  }
  return null;
}

// The single entry point: null once already shown (never re-prompt),
// otherwise the first reason that fires -- leaving the trip area beats an
// itinerary being used up, since someone who's already left is the clearer
// signal. Missing coords simply take leaving-the-area out of the running;
// the itinerary trigger still works without GPS.
export function shouldShowHometown({ alreadyShown, byRegion, claimedMap, overrides, coords }) {
  if (alreadyShown) return null;
  const left = leftTripArea(byRegion, claimedMap, coords);
  if (left) return { reason: 'left-trip-area', region: left.region };
  const used = usedFirstItinerary(byRegion, claimedMap, overrides);
  if (used) return { reason: 'itinerary-used', region: used.region };
  return null;
}

// Which city to show as "home" in the transition. The account's own saved
// home location wins whenever there is one -- it's the one unambiguous
// answer, and the only one that still makes sense even while the user is
// still standing in one of their trip cities. Without a saved home, fall
// back to the curated city the user is currently in, but ONLY when that
// city isn't one the account has a non-empty itinerary for (tripRegionIds
// -- every such city would otherwise just repeat "home is where you're on
// vacation", not just the one that happened to trigger this). Returns null
// -- never a guess -- when neither resolves to a supported city; callers
// should wait and re-check rather than show something wrong.
export function pickHomeRegion({ homeCoords, coords, tripRegionIds }) {
  if (homeCoords && typeof homeCoords.lat === 'number' && typeof homeCoords.lng === 'number') {
    return nearestAttributableRegionId(homeCoords.lat, homeCoords.lng);
  }
  if (coords && typeof coords.lat === 'number' && typeof coords.lng === 'number') {
    const id = nearestAttributableRegionId(coords.lat, coords.lng);
    const excluded = tripRegionIds instanceof Set ? tripRegionIds : new Set(tripRegionIds || []);
    if (id && !excluded.has(id)) return id;
  }
  return null;
}
