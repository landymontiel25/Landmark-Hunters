import { useLayoutEffect, useRef, useState } from 'react';
import { distanceMeters } from './geo';
import { maxAccuracyFor, measureCheckin, radiusFor } from './checkinRules';

// "You're at the place", held steady for the onboarding check-in (owner,
// 2026-12-16). A phone's fix drifts 15 to 40 m every second near a place,
// and its accuracy comes and goes, so a hard cut at the radius made the
// Check In button come and go under the finger. Here it takes the same
// test to arrive (inside the radius with a usable fix, isNearEnough), but
// leaving takes a clear move away that lasts: more than LEAVE_EXTRA_METERS
// past the radius, or accuracy more than LEAVE_EXTRA_ACCURACY_METERS past
// its limit, for LEAVE_AFTER_MS or more. Anything less is drift.
export const LEAVE_EXTRA_METERS = 20;
export const LEAVE_EXTRA_ACCURACY_METERS = 25;
export const LEAVE_AFTER_MS = 3000;

// Is this fix a clear move away from `place`? No fix counts as away.
export function clearlyAway(coords, place) {
  const { distanceMeters: d, gpsAccuracyMeters: a } = measureCheckin(coords, place);
  if (d == null || a == null) return true;
  return d > radiusFor(place) + LEAVE_EXTRA_METERS || a > maxAccuracyFor(place) + LEAVE_EXTRA_ACCURACY_METERS;
}

// One step of the state, pure. state: { place, here, awaySince } (place is
// the last place you were at, kept after you leave). find(coords): the place
// you've arrived at, or null. away(coords, place): a clear move away.
export function stepPresence(state, coords, { find, away = clearlyAway, now = Date.now() }) {
  const s = state || { place: null, here: false, awaySince: null };
  if (s.here) {
    if (!away(coords, s.place)) return s.awaySince == null ? s : { ...s, awaySince: null };
    const since = s.awaySince ?? now;
    if (now - since >= LEAVE_AFTER_MS) return { place: s.place, here: false, awaySince: null };
    return since === s.awaySince ? s : { ...s, awaySince: since };
  }
  const found = find(coords);
  if (found) return { place: found, here: true, awaySince: null };
  return s;
}

// The hook: the steady state for these coords. `key` names what find and
// away depend on (the mode, the trip's stops), so a new trip starts over.
// A clear move away is checked again when its time is up, even if no new
// fix comes (a still phone sends none).
export function useSteadyPresence(coords, { find, away = clearlyAway, key = '' }) {
  const [state, setState] = useState(null);
  const fns = useRef({ find, away });
  // The latest find and away, before the effect below reads them.
  useLayoutEffect(() => {
    fns.current = { find, away };
  });
  const current = useRef(null);
  const keyRef = useRef(key);
  useLayoutEffect(() => {
    if (keyRef.current !== key) {
      keyRef.current = key;
      current.current = null;
    }
    let timer = 0;
    const run = () => {
      const next = stepPresence(current.current, coords, { ...fns.current, now: Date.now() });
      if (next !== current.current) {
        current.current = next;
        setState(next);
      }
      if (next.awaySince != null) {
        timer = setTimeout(run, Math.max(0, next.awaySince + LEAVE_AFTER_MS - Date.now()));
      }
    };
    run();
    return () => clearTimeout(timer);
  }, [coords, key]);
  return state || { place: null, here: false, awaySince: null };
}

// Where a route or a plan is measured from: the fix, kept until you've
// really moved (more than `meters` from it), so GPS drift never asks again
// or rebuilds anything. Grid rounding still flips at a cell's edge; this
// never does.
export function useSteadyOrigin(coords, meters = 250) {
  const [kept, setKept] = useState(null);
  const ok = !!coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lng);
  let next = kept;
  if (!ok) next = null;
  else if (!kept || distanceMeters(kept.lat, kept.lng, coords.lat, coords.lng) > meters) next = { lat: coords.lat, lng: coords.lng };
  // Kept from the last render (React's "adjusting state while rendering").
  if (next !== kept) setKept(next);
  return next;
}
