import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { friendlyGeoError, isLocationDenied } from './geoError';
import { distanceMeters } from './geo';
import { LAST_FIX_KEY, readLastFix } from './lastFix';
import { dismissPrimer, notAskedYet, primerDismissedRecently, setLocationAskHeld } from './locationPrimer';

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
  const started = useRef(false);
  const cancelledRef = useRef(false);
  // The location ask is held until a tap (src/lib/locationPrimer.js):
  // 'primer' shows the one-line ask, 'quiet' holds it after Not now.
  const [held, setHeld] = useState(null);

  const start = useCallback(() => {
    if (started.current || cancelledRef.current) return;
    started.current = true;
    setLocationAskHeld(false);
    setHeld(null);
    setState((s) => (s.coords ? s : { ...s, loading: true }));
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
        if (!cancelledRef.current && validPos(pos)) setState((s) => (s.coords ? s : { coords: readPos(pos), error: null, loading: false }));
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
        if (cancelledRef.current) Geolocation.clearWatch({ id });
        else watchId.current = id;
      })
      .catch((err) => onError(err));
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    // Never asked yet: hold the ask for the primer (or quietly, after a
    // recent Not now) and let everything else run without a fix. Granted,
    // denied, or a platform that can't say: start as before (a denial
    // asks nothing and just reports itself).
    let checking;
    try {
      checking = Promise.resolve(Geolocation.checkPermissions?.());
    } catch {
      checking = Promise.resolve(null);
    }
    checking
      .catch(() => null)
      .then((perm) => {
        if (cancelledRef.current) return;
        if (notAskedYet(perm?.location)) {
          setLocationAskHeld(true);
          setHeld(primerDismissedRecently() ? 'quiet' : 'primer');
          setState((s) => ({ ...s, loading: false }));
        } else start();
      });
    return () => {
      cancelledRef.current = true;
      started.current = false;
      setLocationAskHeld(false);
      if (watchId.current != null) Geolocation.clearWatch({ id: watchId.current });
      watchId.current = null;
    };
  }, [start]);

  // The primer's two buttons. Allow asks iOS now; Not now remembers the
  // time so the line doesn't come back for a while.
  const allowLocation = useCallback(() => start(), [start]);
  const dismissLocationPrimer = useCallback(() => {
    dismissPrimer();
    setHeld((h) => (h ? 'quiet' : h));
  }, []);

  // Force a brand-new GPS fix (maximumAge: 0) — used by the header Refresh button.
  // A tap, so with the ask held it asks now (that's the point of need).
  const refresh = useCallback(() => {
    setRefreshing(true);
    if (!started.current) start();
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
  }, [start]);

  const value = useMemo(
    () => ({ ...state, lastKnown, refresh, refreshing, locationPrimer: held === 'primer', locationHeld: !!held, allowLocation, dismissLocationPrimer }),
    [state, lastKnown, refresh, refreshing, held, allowLocation, dismissLocationPrimer]
  );
  return <GeoContext.Provider value={value}>{children}</GeoContext.Provider>;
}

export function useGeo() {
  const ctx = useContext(GeoContext);
  if (!ctx) throw new Error('useGeo must be used inside GeoProvider');
  return ctx;
}
