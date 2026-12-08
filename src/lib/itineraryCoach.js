import { useSyncExternalStore } from 'react';

// The Itinerary coach (owner, 2026-12-06): when onboarding ends, a gold
// pulse rings the Itinerary tab; opening the tab moves it to the + that
// builds a trip; building one, or closing the builder with its X (owner,
// 2026-12-07), ends it for good. Nothing is forced: the pulse is
// decorative and the user can tap anywhere.
//
// Stages, per account (uid), on this device:
//   'off'  -- never started (the default), nothing shows
//   'tab'  -- pulse on the Itinerary tab
//   'plus' -- pulse, arrows and a label on the Itinerary +
//   'done' -- a trip was built with +, or the builder was closed; never
//             comes back
const STAGES = ['off', 'tab', 'plus', 'done'];
const keyFor = (uid) => `itineraryCoach.v1.${uid}`;

// localStorage can throw (private mode, quota, blocked storage); the coach
// is a nicety, so a failure just means no pulse.
function read(uid) {
  if (!uid) return 'off';
  try {
    const v = localStorage.getItem(keyFor(uid));
    return STAGES.includes(v) ? v : 'off';
  } catch {
    return 'off';
  }
}

const listeners = new Set();

function write(uid, stage) {
  if (!uid || read(uid) === stage) return;
  try {
    localStorage.setItem(keyFor(uid), stage);
  } catch {
    return;
  }
  listeners.forEach((fn) => fn());
}

export function getCoachStage(uid) {
  return read(uid);
}

// Onboarding calls this when it ends. A finished coach stays finished.
export function startItineraryCoach(uid) {
  if (read(uid) !== 'done') write(uid, 'tab');
}

// The Itinerary screen calls this on mount: the tab pulse hands over to +.
export function coachOpenedItinerary(uid) {
  if (read(uid) === 'tab') write(uid, 'plus');
}

// The coach is over, for good, on this device for this account.
function finishCoach(uid) {
  write(uid, 'done');
}

// A trip was built with +: the coach is over, for good.
export function coachBuiltTrip(uid) {
  finishCoach(uid);
}

// The + builder was closed with its X: the user has seen it, so the coach
// is over, for good, the same as building a trip.
export function coachDismissedBuilder(uid) {
  finishCoach(uid);
}

export function subscribeItineraryCoach(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// The live stage for this account; re-renders whenever it changes.
export function useItineraryCoach(uid) {
  const get = () => read(uid);
  return useSyncExternalStore(subscribeItineraryCoach, get, get);
}
