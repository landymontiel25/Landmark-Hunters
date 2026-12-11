import { useLayoutEffect, useSyncExternalStore } from 'react';

// Screens that keep the "Where I am" row (WhereAmI.jsx) off the page while
// they show (2026-12-10): the onboarding flow (Onboarding.jsx) and the Test
// tab's Official Onboarding (OfficialOnboardingLab.jsx). The row sits in the
// page flow above the step, and its "Check in" pill comes and goes as GPS
// drifts across the 30 m line near a landmark (QUICK_CHECKIN_METERS). Each
// time it moved the step 36px and the fit-to-screen net (useFitToScreen.js)
// re-zoomed it, so the city picker shifted under your finger. Held, the row
// isn't rendered at all and --whereami-h is cleared, so nothing above the
// step changes.
//
// A count, not a flag: the hold is set in a layout effect, before the
// first paint, and released on unmount, so two screens never fight over it.
let holds = 0;
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const subscribe = (cb) => {
  subs.add(cb);
  return () => subs.delete(cb);
};
const held = () => holds > 0;

// Keeps the row off while `active` (and mounted).
export function useHideWhereAmI(active = true) {
  useLayoutEffect(() => {
    if (!active) return undefined;
    holds += 1;
    emit();
    return () => {
      holds -= 1;
      emit();
    };
  }, [active]);
}

// True while any screen holds the row off.
export function useWhereAmIHidden() {
  return useSyncExternalStore(subscribe, held, held);
}
