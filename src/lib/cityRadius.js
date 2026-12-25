import { distanceMeters } from './geo';
import { getRegion } from '../data/regions';

// How far from a city's center (src/data/regions.js REGIONS[].center) still
// counts as being in that city, for the "Test your <City> knowledge?" prompt
// on arriving (owner, 2026-12-25). Only cities with a city quiz
// (scripts/trivia/<cityId>.questions.json) get one; a city without a quiz
// file never prompts even with a radius here (cityEntry.js checks
// showsCityTrivia).
export const CITY_RADIUS_KM = {
  // The metro, not just downtown: Miami Beach, Coral Gables and Miami
  // International Airport all sit within about 25 km of the center.
  miami: 25,
  // The town plus Deer Valley, Canyons Village and Kimball Junction, all
  // within about 15 km of the center.
  'park-city': 15,
};

export const cityRadiusMeters = (cityId) => (Object.hasOwn(CITY_RADIUS_KM, cityId) ? CITY_RADIUS_KM[cityId] * 1000 : null);

// Meters from the fix to the city's center, or null for a city with no
// radius or a fix with no coordinates.
export function distanceToCityMeters(fix, cityId) {
  const center = getRegion(cityId)?.center;
  if (!center || !Number.isFinite(fix?.lat) || !Number.isFinite(fix?.lng)) return null;
  return distanceMeters(fix.lat, fix.lng, center.lat, center.lng);
}

// True when the fix is within the city's radius (the edge counts as in).
// `scale` widens it: cityEntry.js uses 1.2 to decide you've left.
export function inCityRadius(fix, cityId, scale = 1) {
  const r = cityRadiusMeters(cityId);
  const d = distanceToCityMeters(fix, cityId);
  return r != null && d != null && d <= r * scale;
}
