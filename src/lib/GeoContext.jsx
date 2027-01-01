import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { friendlyGeoError, isLocationDenied, LOCATION_DENIED_MESSAGE, LOCATION_UNAVAILABLE_MESSAGE } from './geoError';
import { distanceMeters } from './geo';
import { LAST_FIX_KEY, readLastFix } from './lastFix';
import { dismissPrimer, primerDismissedRecently } from './locationPrimer';

// One shared live location for the whole app, so a single "Refresh" control can
// update every distance on screen at once (instead of each screen watching alone).
// Geolocation goes through Capacitor's plugin rather than navigator.geolocation
// directly -- on iOS/Android that's the real native location API (falls back to
// the same browser API under the hood when running on the web).
const GeoContext = createContext(null);

const readPos = (pos) => ({
  lat: pos.coords.latitude,
  lng: pos.coords.longitude,
  accuracy: pos.coords.accuracy,
});
// A fix with a missing/NaN coordinate (a flaky device or plugin) would crash
// the map and distance math downstream -- treat it as "no fix", not a fix.
const validPos = (pos) =>
  Number.isFinite(pos?.coords?.latitude) &&
  Number.isFinite(pos?.coords?.longitude) &&
  Math.abs(pos.coords.latitude) <= 90 &&
  Math.abs(pos.coords.longitude) <= 180;

// The last fix, saved on this device so the Map can open where you are
// instantly -- a fresh GPS fix can take 10-15 s (longer on a laptop), and
// the map used to sit blank waiting for it.
// (lastFix.js: shared with screens that only need it once, like Directions.)
let lastSavedAt = 0;
// Exported so a background location fix (see useBackgroundLocationSync.js,
// which runs even when this provider's own watch isn't active) can warm the
// same cold-start cache a foreground fix would -- one instant-open location,
// whichever source produced it most recently.
export function cacheLastFix(c) {
  saveLastFix(c);
}
function saveLastFix(c) {
  if (Date.now() - lastSavedAt < 60 * 1000) return;
  lastSavedAt = Date.now();
  try {
    localStorage.setItem(LAST_FIX_KEY, JSON.stringify({ lat: c.lat, lng: c.lng, t: Date.now() }));
  } catch {
    /* private mode */
  }
}

// A high-accuracy watch reports about once a second even when you're standing
// still, and every report used to re-render every screen (the whole landmark
// list, every map marker) and warm the phone. Jitter under a few metres with
// the same accuracy carries no information, so it keeps the existing state.
const SAME_SPOT_METERS = 5;
const SAME_ACCURACY_METERS = 5;
export function isSameFix(a, b) {
  return (
    !!a &&
    !!b &&
    distanceMeters(a.lat, a.lng, b.lat, b.lng) < SAME_SPOT_METERS &&
    Math.abs((a.accuracy ?? 0) - (b.accuracy ?? 0)) < SAME_ACCURACY_METERS
  );
}

export function GeoProvider({ children }) {
  const [state, setState] = useState({ coords: null, error: null, loading: true });
  const [refreshing, setRefreshing] = useState(false);
  const [lastKnown] = useState(readLastFix);
  const watchId = useRef(null);

  // Asks on open, exactly as before (the approved onboarding flow relies on
  // it). resumeTick re-runs this same start when a resume finds location
  // allowed again after an error (pre-launch sweep, 2026-12-31).
  const [resumeTick, setResumeTick] = useState(0);
  const errorRef = useRef(null);
  errorRef.current = state.error;
  useEffect(() => {
    let cancelled = false;
    const onSuccess = (pos) => {
      if (!validPos(pos)) return onError({ code: 2, message: 'invalid position' });
      const coords = readPos(pos);
      saveLastFix(coords);
      setState((s) => (!s.error && !s.loading && isSameFix(s.coords, coords) ? s : { coords, error: null, loading: false }));
    };
    // A quick, rough fix (cached or Wi-Fi based) usually answers in well
    // under a second; the precise watch below then takes over.
    Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 4000, maximumAge: 10 * 60 * 1000 })
      .then((pos) => {
        if (!cancelled && validPos(pos)) setState((s) => (s.coords ? s : { coords: readPos(pos), error: null, loading: false }));
      })
      .catch(() => {});
    // A watch timeout while a good fix is already on screen isn't "location
    // unavailable" -- keep using the fix; only a denial is worth surfacing then.
    const onError = (err) =>
      setState((s) => ({
        ...s,
        error: s.coords && !isLocationDenied(err) ? null : friendlyGeoError(err),
        loading: false,
      }));
    Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }, (pos, err) => {
      if (err) onError(err);
      else if (pos) onSuccess(pos);
    })
      .then((id) => {
        if (cancelled) Geolocation.clearWatch({ id });
        else watchId.current = id;
      })
      .catch((err) => onError(err));
    return () => {
      cancelled = true;
      if (watchId.current != null) Geolocation.clearWatch({ id: watchId.current });
    };
  }, [resumeTick]);

  // Back from the background (say, from iOS Settings): if location now
  // reads granted and we have no live fix, start the watch again.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let handle = null;
    let gone = false;
    App.addListener('resume', () => {
      Promise.resolve(Geolocation.checkPermissions?.())
        .then((perm) => {
          if (!gone && perm?.location === 'granted' && errorRef.current) setResumeTick((t) => t + 1);
        })
        .catch(() => {});
    })
      .then((h) => {
        if (gone) h.remove();
        else handle = h;
      })
      .catch(() => {});
    return () => {
      gone = true;
      handle?.remove();
    };
  }, []);

  // The one-line primer (LocationPrimer.jsx), only when location is denied
  // or unavailable, never as the ask itself. Not now hides it for
  // LOCATION_PRIMER_QUIET_DAYS (src/lib/locationPrimer.js).
  const [primerDismissed, setPrimerDismissed] = useState(primerDismissedRecently);
  const dismissLocationPrimer = useCallback(() => {
    dismissPrimer();
    setPrimerDismissed(true);
  }, []);
  const primerKind =
    !state.coords && !primerDismissed
      ? state.error === LOCATION_DENIED_MESSAGE
        ? 'denied'
        : state.error === LOCATION_UNAVAILABLE_MESSAGE
        ? 'unavailable'
        : null
      : null;

  // Force a brand-new GPS fix (maximumAge: 0) — used by the header Refresh button.
  const refresh = useCallback(() => {
    setRefreshing(true);
    Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
      .then((pos) => {
        if (!validPos(pos)) throw new Error('invalid position');
        const coords = readPos(pos);
        saveLastFix(coords);
        setState({ coords, error: null, loading: false });
        setRefreshing(false);
      })
      .catch((err) => {
        setState((s) => ({ ...s, error: friendlyGeoError(err), loading: false }));
        setRefreshing(false);
      });
  }, []);

  const value = useMemo(
    () => ({ ...state, lastKnown, refresh, refreshing, locationPrimer: primerKind, dismissLocationPrimer }),
    [state, lastKnown, refresh, refreshing, primerKind, dismissLocationPrimer]
  );
  return <GeoContext.Provider value={value}>{children}</GeoContext.Provider>;
}

export function useGeo() {
  const ctx = useContext(GeoContext);
  if (!ctx) throw new Error('useGeo must be used inside GeoProvider');
  return ctx;
}
