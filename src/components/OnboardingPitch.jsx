import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ensurePlacePacks, usePlacePacksVersion } from '../lib/placePacks';
import { MaprBubble } from './MaprTutorial';
import TripBuiltAroundYou from './TripBuiltAroundYou';
import { PITCH_SCREENS } from './onboardingPitchScreens';
import { RouteMap } from './RouteMap';
import { GoBackRow } from './GoBack';
import { loadOnboardingRoutes } from '../lib/onboardingRoutes';
import { useFitPhase } from '../lib/useFitToScreen';
import { CITIES, introDay } from '../screens/officialOnboardingSteps';
import { cityPlaces } from '../screens/officialOnboardingHometown';
import './OnboardingPitch.css';

// The onboarding pitch (problem + solution): three screens, one at a time,
// each with Mapr's line, a picture and Next. The real onboarding opens with
// it, and the Test tab's Official Onboarding Act 1 shows the same component.
// It works for a guest: nothing is saved, and the map only reads the place
// packs. onDone runs after the last screen. onHaveAccount, when given, adds
// an "I already have an account" link on the first screen. Every screen but
// the first has Go Back, left of Next (owner, 2026-12-11). initialScreen
// opens on another screen (the flow's Go Back from the planner lands on
// the last one).
export default function OnboardingPitch({ onDone, onHaveAccount = null, initialScreen = 0 }) {
  const [i, setI] = useState(() => Math.min(Math.max(0, initialScreen), PITCH_SCREENS.length - 1));
  // Screen 3's road routes (lib/onboardingRoutes.js, their own chunk) start
  // loading now, so they're usually in before the map shows: no swap from
  // the bent line. Offline, the map keeps the bent line.
  useEffect(() => {
    loadOnboardingRoutes().catch(() => {});
  }, []);
  // Each picture is its own screen for the fit-to-screen net.
  useFitPhase(`pitch-${i}`);
  const screen = PITCH_SCREENS[i];
  const last = i === PITCH_SCREENS.length - 1;
  return (
    <div className="onb-pitch">
      <MaprBubble>{screen.say}</MaprBubble>
      <div key={i} className={`onb-pitch-card ${screen.vector ? 'onb-pitch-vector' : ''}`}>
        <PitchVisual screen={screen} />
      </div>
      <PageDots at={i} count={PITCH_SCREENS.length} />
      <GoBackRow onBack={i > 0 ? () => setI(i - 1) : null}>
        <button type="button" className="btn btn-primary btn-block fr-tap" onClick={() => (last ? onDone?.() : setI(i + 1))}>
          {screen.button} {'\u{2192}'}
        </button>
      </GoBackRow>
      {i === 0 && onHaveAccount && (
        <button type="button" className="onb-pitch-account" onClick={onHaveAccount}>
          I already have an account
        </button>
      )}
    </div>
  );
}

// One screen's picture: the vector scene, the photo, or the real map.
export function PitchVisual({ screen }) {
  if (screen.vector) return <TripBuiltAroundYou label={screen.alt} />;
  // Its size is reserved (width and height, plus the CSS aspect-ratio), so
  // the photo loading never moves the screen.
  if (screen.image) return <img className={`oo-intro-img ${screen.photo ? 'photo' : ''}`} src={screen.image} alt={screen.alt} width={screen.width} height={screen.height} decoding="async" />;
  if (screen.map) return <IntroMap />;
  return null;
}

// iOS-style page dots: where you are in the three screens, read out as
// "Page 1 of 3".
function PageDots({ at, count }) {
  return (
    <div className="onb-pitch-dots" role="img" aria-label={`Page ${at + 1} of ${count}`}>
      {Array.from({ length: count }, (_, k) => (
        <span key={k} className={`onb-pitch-dot ${k === at ? 'on' : ''}`} />
      ))}
    </div>
  );
}

// Screen 3: the real map (satellite, the city's places as pins) with a
// sample Miami Beach day of four stops, numbered in order along the road
// route (introDay, owner 2026-12-11), drawn in the map's own blue (owner,
// 2026-11-14: was gold).
export function IntroMap() {
  const packs = usePlacePacksVersion();
  useEffect(() => {
    ensurePlacePacks();
  }, []);
  const city = CITIES[0];
  // The four stops are catalog places, there before the packs load.
  const stops = useMemo(() => introDay(), []);
  const others = useMemo(() => {
    if (stops.length < 2) return [];
    const box = L.latLngBounds(stops.map((st) => [st.lat, st.lng])).pad(0.6);
    const ids = new Set(stops.map((st) => st.id));
    return cityPlaces(city).filter((l) => !ids.has(l.id) && box.contains([l.lat, l.lng])).slice(0, 120);
  }, [stops, packs]); // eslint-disable-line react-hooks/exhaustive-deps
  if (stops.length < 2) return null;
  // One you-are-here dot (owner, 2026-12-03), at a fixed sample point just
  // before stop 1, on the far side from stop 2, so the day starts where you
  // stand. Nothing here asks for location, and your real spot is rarely in
  // the sample city.
  const [a, b] = stops;
  const you = [a.lat + (a.lat - b.lat) * 0.35, a.lng + (a.lng - b.lng) * 0.35];
  return (
    <div className="oo-intro-map" role="img" aria-label={`A sample Mapr day in Miami Beach, ${stops.length} stops: ${stops.map((st) => st.name).join(', then ')}`}>
      <RouteMap stops={stops} others={others} color="#0a84ff" className="intro-map oo-intro-map-inner" untangle you={you} onOpen={() => {}} />
    </div>
  );
}
