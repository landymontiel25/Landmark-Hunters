// The one-line location primer (pre-launch sweep, 2026-12-31). The app
// still asks for location on open, as before; this line only shows when
// location is denied or unavailable (GeoProvider's error), says so, offers
// iOS Settings, and "Not now". Not now keeps everything else working
// (browse, plan, the map from the last known spot) and the line stays away
// for LOCATION_PRIMER_QUIET_DAYS, so a denial never nags.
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

// Opens this app's page in iOS Settings (Location lives there). The
// WebView hands the app-settings: URL to iOS. False where that can't run
// (the web), so the caller says where to look instead.
export function openLocationSettings({ native, win = typeof window === 'undefined' ? null : window } = {}) {
  if (!native || typeof win?.location?.assign !== 'function') return false;
  win.location.assign('app-settings:');
  return true;
}
