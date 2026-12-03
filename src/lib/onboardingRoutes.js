// Official Onboarding's route maps follow real roads (owner, 2026-12-03):
// the walking route for each leg a day can have was fetched once from
// OpenStreetMap's FOSSGIS router by scripts/build-onboarding-routes.mjs and
// ships in src/data/onboardingRoutes.json, keyed "fromId>toId". Nothing is
// asked of a router at runtime. A leg that isn't stored keeps the old line.
// The half-megabyte table is never imported statically: the real app's
// onboarding pitch (components/OnboardingPitch.jsx) and HometownTransition
// screen reach this file, so the JSON loads in its own chunk
// (loadOnboardingRoutes / useOnboardingRoutes) and is passed in to the
// functions below. Until it arrives, every leg is the old line.
import { useEffect, useState } from 'react';
import { distanceMeters } from './geo';
import { untangledRoute } from './untangleRoute';

export const ROUTES_CREDIT = 'Routes © OpenStreetMap contributors';

// A stored route whose ends are farther than this from its stops isn't used
// (the place moved in the catalog), so no long straight piece joins a pin to
// its road. The build script drops routes past the same limit.
export const STALE_M = 250;

let table = null;
let loading = null;
// The stored routes, fetched once in their own chunk. A failed load
// (offline) is tried again on the next call.
export function loadOnboardingRoutes() {
  if (!loading)
    loading = import('../data/onboardingRoutes.json').then(
      (m) => (table = m.default),
      (e) => {
        loading = null;
        throw e;
      }
    );
  return loading;
}
// The stored routes table, or null until it has loaded.
export function useOnboardingRoutes() {
  const [routes, setRoutes] = useState(table);
  useEffect(() => {
    if (routes) return undefined;
    let live = true;
    loadOnboardingRoutes().then(
      (t) => live && setRoutes(t),
      () => {}
    );
    return () => {
      live = false;
    };
  }, [routes]);
  return routes;
}

// The stored road route from stop a to stop b, or null: { points: [[lat,
// lng], ...], meters, seconds }. The reverse leg is stored once and read
// backwards.
export function storedLeg(a, b, routes = {}) {
  if (!a?.id || !b?.id) return null;
  let r = routes[`${a.id}>${b.id}`];
  let points = r?.p;
  if (!r) {
    r = routes[`${b.id}>${a.id}`];
    points = r?.p && [...r.p].reverse();
  }
  if (!points?.length) return null;
  const [s, e] = [points[0], points[points.length - 1]];
  if (distanceMeters(s[0], s[1], a.lat, a.lng) > STALE_M || distanceMeters(e[0], e[1], b.lat, b.lng) > STALE_M) return null;
  return { points, meters: r.m, seconds: r.s };
}

// The line RouteMap draws through `points` (the pins, maybe spread apart):
// each leg's stored road route, joined to its two pins by a short straight
// piece (the router starts on the nearest road, and spreadPoints may have
// moved a pin), else that leg of the old line: untangledRoute's bend when
// `untangle`, else straight. Returns the line and how many legs are roads.
export function routeLine(stops, points, { untangle = false, routes = {} } = {}) {
  if (points.length < 2) return { line: points, roads: 0 };
  const curve = untangle ? untangledRoute(points) : null;
  const line = [points[0]];
  let roads = 0;
  for (let i = 1; i < points.length; i++) {
    const leg = storedLeg(stops[i - 1], stops[i], routes);
    if (leg) {
      roads += 1;
      line.push(...leg.points, points[i]);
    } else if (curve) {
      // untangledRoute puts 16 points per leg after the first.
      line.push(...curve.slice(1 + 16 * (i - 1), 1 + 16 * i));
    } else {
      line.push(points[i]);
    }
  }
  return { line, roads };
}

// The day's length: each stored leg's walking meters along the roads, and
// the straight line for a leg that isn't stored.
export function roadMeters(stops, routes = {}) {
  let total = 0;
  for (let i = 1; i < stops.length; i++) {
    const [a, b] = [stops[i - 1], stops[i]];
    total += storedLeg(a, b, routes)?.meters ?? distanceMeters(a.lat, a.lng, b.lat, b.lng);
  }
  return total;
}
