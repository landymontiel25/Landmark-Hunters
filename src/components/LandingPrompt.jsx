import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { isLocationAskHeld } from '../lib/locationPrimer';
import { useAuth } from '../lib/AuthContext';
import { useGeo } from '../lib/GeoContext';
import { useCheckIn } from '../lib/useCheckIn';
import { ALL_LANDMARKS, getRegion } from '../data/regions';
import { usePlacePacksVersion } from '../lib/placePacks';
import {
  airportKey,
  airportRegionId,
  landingMessage,
  landingRadiusMeters,
  mergeAirportPlaces,
  readLandingState,
  saveLandingState,
  stepLanding,
} from '../lib/landing';
import { haversineMeters } from '../lib/haversine';
import { reportLandingArrival } from '../lib/landingArrival';
import { useOnboardingOpen } from './CityQuizPrompt';
import './CityQuizPrompt.css';

// "You landed in Utah. Check in at Salt Lake City International Airport
// for its points plus 10 extra." (owner, 2026-12-25). Mounted once in
// App.jsx, next to CityQuizPrompt and in the same card style. It runs
// while the app is open, on every live fix (GeoContext) and on coming
// back to the foreground (Capacitor App 'resume'). Nothing here can run
// while the app is closed: that needs native geofencing and local
// notifications, which the app does not have yet, so a landing with the
// app closed is only noticed when the app next opens at the airport.
// lib/landing.js decides when a transition into an airport is a
// landing; the server re-judges it (api/landing-arrival.js) and only a
// server-confirmed landing shows this card, because only then is the
// +10 actually pending. A report that fails (no signal in the
// terminal) is kept and retried while the player is still there.

const PENDING_KEY = 'lh-landing-pending';
const PENDING_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function readPending() {
  try {
    const v = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null');
    return v && v.airport && v.fix && v.priorFix && Date.now() - (v.at || 0) < PENDING_MAX_AGE_MS ? v : null;
  } catch {
    return null;
  }
}
// Only what the prompt and the check-in sheet need, not the whole
// catalog entry with its photos and facts.
const slimAirport = (a) => ({
  id: a.id,
  name: a.name,
  region: a.region,
  regionId: a.regionId,
  lat: a.lat,
  lng: a.lng,
  categories: a.categories,
  topic: a.topic,
  checkInRadiusMeters: a.checkInRadiusMeters,
});

function savePending(v) {
  try {
    if (v) localStorage.setItem(PENDING_KEY, JSON.stringify(v));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    /* private mode */
  }
}

export default function LandingPrompt() {
  const { user } = useAuth();
  const { coords, lastKnown } = useGeo();
  const { checkIn, justCheckedIn } = useCheckIn();
  const { pathname } = useLocation();
  const onboarding = useOnboardingOpen();
  const packsVersion = usePlacePacksVersion();
  const [prompt, setPrompt] = useState(null);
  const reportingRef = useRef(null);
  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Every major airport in the catalog (hand-written and place packs),
  // plus the SLC fallback until the catalog has it. Recomputed when a
  // pack lands, so an airport added to a pack is a landing place with
  // no code change.
  const airports = useMemo(() => mergeAirportPlaces(ALL_LANDMARKS), [packsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const airportsRef = useRef(airports);
  useEffect(() => {
    airportsRef.current = airports;
  }, [airports]);

  const report = useCallback(async (candidate) => {
    const key = airportKey(candidate.airport);
    if (reportingRef.current === key) return;
    reportingRef.current = key;
    try {
      const out = await reportLandingArrival({
        region: airportRegionId(candidate.airport),
        landmarkId: candidate.airport.id,
        fix: candidate.fix,
        priorFix: candidate.priorFix,
      });
      if (!out) {
        // No answer yet: keep the candidate and retry (online, resume,
        // the minute tick below) while it is still fresh.
        savePending({ airport: slimAirport(candidate.airport), fix: candidate.fix, priorFix: candidate.priorFix, at: Date.now(), uid: userRef.current?.uid || null });
        return;
      }
      savePending(null);
      if (out.landing) setPrompt(candidate.airport);
    } finally {
      if (reportingRef.current === key) reportingRef.current = null;
    }
  }, []);

  const step = useCallback(
    (fix) => {
      const state = readLandingState();
      // First run after a flight: the saved last fix from before the
      // trip is the prior fix, until a live outside fix replaces it.
      if (!state.lastOutsideFix && lastKnown && Number.isFinite(lastKnown.t)) {
        state.lastOutsideFix = { lat: lastKnown.lat, lng: lastKnown.lng, accuracy: null, timestamp: lastKnown.t };
      }
      const { state: next, candidate } = stepLanding(fix, state, { airports: airportsRef.current, now: Date.now() });
      saveLandingState(next);
      if (candidate && userRef.current) report(candidate);
      else if (candidate) {
        // Signed out or still signing in as a guest: keep the landing
        // and report it once an account exists, while still there.
        savePending({ airport: slimAirport(candidate.airport), fix: candidate.fix, priorFix: candidate.priorFix, at: Date.now(), uid: null });
      }
    },
    [lastKnown, report]
  );

  useEffect(() => {
    if (!coords) return;
    step({ lat: coords.lat, lng: coords.lng, accuracy: coords.accuracy, timestamp: Date.now() });
  }, [coords, step]);

  // A landing whose report never got through: retry it when the app
  // comes back, when the connection returns, and once a minute, but
  // only while the player is still at that airport.
  const coordsRef = useRef(coords);
  useEffect(() => {
    coordsRef.current = coords;
  }, [coords]);
  const retryPending = useCallback(() => {
    const pending = readPending();
    if (!pending || !userRef.current) return;
    if (pending.uid && pending.uid !== userRef.current.uid) {
      savePending(null);
      return;
    }
    const here = coordsRef.current;
    if (here && haversineMeters(here.lat, here.lng, pending.airport.lat, pending.airport.lng) > landingRadiusMeters(pending.airport) * 2) {
      savePending(null);
      return;
    }
    report({ airport: pending.airport, fix: { ...pending.fix, timestamp: Date.now() }, priorFix: pending.priorFix });
  }, [report]);

  useEffect(() => {
    retryPending();
    const tick = setInterval(retryPending, 60 * 1000);
    // user: a guest sign-in finishing after the landing retries it.
    window.addEventListener('online', retryPending);
    return () => {
      clearInterval(tick);
      window.removeEventListener('online', retryPending);
    };
  }, [retryPending, user]);

  // Back from the background: GeoContext's watch can take a while to
  // report, so ask for a fix now (the landing case: the app was closed
  // or backgrounded for the flight and opens in the terminal).
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let handle = null;
    let gone = false;
    App.addListener('resume', () => {
      retryPending();
      // Not while the location ask waits for its primer (locationPrimer.js).
      if (isLocationAskHeld()) return;
      Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 60 * 1000 })
        .then((pos) =>
          step({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, timestamp: pos.timestamp || Date.now() })
        )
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
  }, [step, retryPending]);

  // Waits (rather than drops) while onboarding, a quiz or the check-in
  // sheet is on screen.
  if (!prompt || onboarding || justCheckedIn || pathname.startsWith('/trivia/')) return null;

  const region = getRegion(airportRegionId(prompt));
  const take = () => {
    setPrompt(null);
    checkIn(prompt);
  };

  return (
    <div className="city-quiz-prompt" role="dialog" aria-labelledby="landing-prompt-title">
      <p id="landing-prompt-title" className="city-quiz-prompt-text">
        {landingMessage(prompt, region)}
      </p>
      <div className="city-quiz-prompt-actions">
        <button type="button" className="city-quiz-prompt-btn city-quiz-prompt-btn--primary" onClick={take}>
          Check in
        </button>
        <button type="button" className="city-quiz-prompt-btn" onClick={() => setPrompt(null)}>
          Not now
        </button>
      </div>
    </div>
  );
}
