import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useGeo } from '../lib/GeoContext';
import { useTrip } from '../lib/TripContext';
import { useCheckIn } from '../lib/useCheckIn';
import { markHometownShown } from '../lib/friends';
import { hasCompletedOnboardingLocally } from '../lib/onboarding';
import { shouldShowHometown, pickHomeRegion, HOMETOWN_SHOWN_FIELD, hometownSeenKey } from '../lib/hometownTrigger';
import './HometownTransitionGate.css';

// Lazy: HometownTransition.jsx pulls in react-leaflet/Leaflet (otherwise
// only loaded by the Map screens), and this shows at most once per account
// -- no reason for every app launch to ship it in the main bundle. (A named
// export, so `lazy` needs its own default-wrapping loader.)
const HometownScreen = lazy(() => import('../screens/HometownTransition').then((m) => ({ default: m.Hometown })));

// Real-app surface for the Hometown Transition (owner, 2026-12-02): the
// screen itself is unchanged (HometownTransition.jsx's <Hometown>, also
// used by the Test tab's own subtab) -- this only decides WHEN to show it,
// full-screen, over whatever tab is open, the first time it fires, once
// per account. Always mounted (see App.jsx's other overlays) and renders
// nothing until then.

// Private mode / storage disabled: the Firestore field still gates it on
// the next load, this is only the instant, same-device guard.
function seenLocally(uid) {
  try {
    return localStorage.getItem(hometownSeenKey(uid)) === '1';
  } catch {
    return false;
  }
}
function markSeenLocally(uid) {
  try {
    localStorage.setItem(hometownSeenKey(uid), '1');
  } catch {
    /* storage unavailable -- the Firestore write below still gates it */
  }
}

// Never over the onboarding flow itself, and never over the Test tab (whose
// own "Hometown Transition" subtab previews this same screen on purpose).
const HIDDEN_ROUTE_RE = /^\/(onboarding|test)(\/|$)/;

export default function HometownTransitionGate() {
  const { user } = useAuth();
  const { myProfile } = useFriends();
  const { coords, lastKnown } = useGeo();
  const { trip } = useTrip();
  const { claimedMap } = useCheckIn();
  const { pathname } = useLocation();
  // null | { coords, data: { home, cats, ... whatever Hometown's own `set`
  // patches in, e.g. homeSaved/homePicks from its pretend "Save" buttons } }.
  const [session, setSession] = useState(null);

  const uid = user?.uid;
  const fix = coords ?? lastKnown;

  // Re-read every render so the effects below -- which fire on specific
  // events, not on every state change -- always act on the latest profile,
  // trip, check-in and location data instead of whatever was current when
  // that effect's listener was first attached.
  const latest = useRef();
  latest.current = () => {
    if (session) return; // never show twice in the same session either
    if (!uid || !myProfile) return;
    const onboardingDone = !!myProfile.onboardingCompleted || hasCompletedOnboardingLocally(uid);
    if (!onboardingDone) return;
    if (HIDDEN_ROUTE_RE.test(pathname)) return;
    if (myProfile[HOMETOWN_SHOWN_FIELD] || seenLocally(uid)) return;
    // No location at all yet: wait for one rather than deciding without it
    // (the itinerary-finished trigger would otherwise fire with no idea
    // what "home" even is).
    if (!fix) return;
    const result = shouldShowHometown({
      byRegion: trip.byRegion,
      claimedMap,
      overrides: trip.itineraryStatus,
      coords: fix,
    });
    if (!result) return;
    const tripRegionIds = Object.entries(trip.byRegion || {})
      .filter(([, landmarkIds]) => landmarkIds?.length)
      .map(([regionId]) => regionId);
    const home = pickHomeRegion({ homeCoords: myProfile.homeCoords, coords: fix, tripRegionIds });
    // No supported home city to show yet (no saved home, and either still
    // in the trip city or somewhere uncurated) -- don't show, and don't
    // mark shown, so this re-checks on the next app open / foreground /
    // location update instead of silently never firing for this account.
    if (!home) return;
    // Set the moment it fires, before the screen even renders, so this can
    // never show twice for this account -- a second coords update or
    // visibilitychange landing before the Firestore write settles would
    // otherwise race this same check again.
    markSeenLocally(uid);
    markHometownShown(uid).catch(() => {});
    setSession({ coords: fix, data: { home, cats: trip.savedInterests || [] } });
  };

  // (a) app open.
  useEffect(() => {
    latest.current();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // (b) app comes to the foreground.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') latest.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // (c) a location update.
  useEffect(() => {
    latest.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords?.lat, coords?.lng]);

  if (!session) return null;

  const close = () => setSession(null);
  // Local only -- Hometown's "Save to <list>" buttons are still pretend
  // (docs/open-work.md), so this just lets its own checkmark state show;
  // nothing is written anywhere.
  const set = (patch) => setSession((s) => (s ? { ...s, data: { ...s.data, ...patch } } : s));

  return (
    <div className="modal-backdrop hometown-gate-overlay" onClick={close}>
      {/* Set directly (role, aria-modal, aria-label) rather than left for
          modalA11y.js's usual auto-decoration -- the lazy screen's own
          heading isn't in the DOM yet on first paint, which is what that
          auto-decoration would otherwise read the dialog's name from.
          modalA11y.js still adds the focus trap, Escape-to-close and
          returning focus to whatever opened this, same as every other
          modal in the app. */}
      <div
        className="hometown-gate-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Hometown"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hometown's own UI has no close control of its own (just the
            "Show me my city" primary button, which finishes it the same
            way) -- this is the only one. */}
        <button type="button" className="hometown-gate-close" onClick={close} aria-label="Close">
          {'×'}
        </button>
        <Suspense fallback={null}>
          <HometownScreen
            data={session.data}
            set={set}
            coords={session.coords}
            note={() => {}}
            visited={Object.keys(claimedMap || {})}
            onDone={close}
          />
        </Suspense>
      </div>
    </div>
  );
}
