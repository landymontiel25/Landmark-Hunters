// The one-line location ask (pre-launch sweep, 2026-12-31). When iOS (or
// the browser) hasn't been asked about location yet, the app doesn't ask on
// open. GeoProvider holds the ask, and LocationPrimer.jsx shows one line with
// "Allow location" and "Not now". Not now keeps everything else working
// (browse, plan, the map from the last known spot) and the line stays away
// for LOCATION_PRIMER_QUIET_DAYS. An action that needs location (check in,
// Refresh) still asks right then.
export const LOCATION_PRIMER_KEY = 'lh.locationPrimerDismissedAt';
export const LOCATION_PRIMER_QUIET_DAYS = 30;
const QUIET_MS = LOCATION_PRIMER_QUIET_DAYS * 24 * 60 * 60 * 1000;

export function primerDismissedAt() {
  try {
    const t = Number(localStorage.getItem(LOCATION_PRIMER_KEY));
    return Number.isFinite(t) && t > 0 ? t : null;
  } catch {
    return null;
  }
}

export function primerDismissedRecently(now = Date.now()) {
  const t = primerDismissedAt();
  return t != null && now - t < QUIET_MS;
}

export function dismissPrimer(now = Date.now()) {
  try {
    localStorage.setItem(LOCATION_PRIMER_KEY, String(now));
  } catch {
    /* private mode: it just shows again next launch */
  }
}

// True while the ask is held (never asked, primer not accepted). Screens
// that fetch a fix on their own without a tap (CityQuizPrompt and
// LandingPrompt on resume) skip it then, so they can't ask behind the
// primer's back.
let held = false;
export const isLocationAskHeld = () => held;
export function setLocationAskHeld(on) {
  held = !!on;
}

// iOS and the browser say 'prompt' (or 'prompt-with-rationale' on Android)
// until they've been asked once.
export const notAskedYet = (state) => state === 'prompt' || state === 'prompt-with-rationale';
