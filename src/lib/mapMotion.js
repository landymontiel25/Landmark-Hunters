// Map moves the traveler triggers again and again (locate, the radius menu,
// a search result): a short 0.4 s flight instead of Leaflet's default
// (about 0.25 s per zoom level, often well over a second), and no flight
// at all under Reduce Motion, where the map jumps straight there.
import { prefersReducedMotion } from './fluidSpring';

export const MAP_FLY_S = 0.4;

export function mapFlyOptions(reduced = prefersReducedMotion()) {
  return reduced ? { animate: false } : { duration: MAP_FLY_S };
}

export function flyMap(map, latlng, zoom, reduced = prefersReducedMotion()) {
  map?.flyTo(latlng, zoom, mapFlyOptions(reduced));
}

// For setView/panTo that animate: animate unless Reduce Motion is on.
export function mapAnimate(reduced = prefersReducedMotion()) {
  return !reduced;
}
