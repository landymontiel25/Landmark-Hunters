import { useLocation } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { useGeo } from '../lib/GeoContext';
import { openLocationSettings } from '../lib/locationPrimer';
import './LocationPrimer.css';

// The one-line location primer (pre-launch sweep, 2026-12-31;
// src/lib/locationPrimer.js). Only when location is denied or unavailable:
// the app still asks on open as before, so this never stacks with that ask.
// It floats above the tab bar so the screen under it keeps working: browse
// and plan without it. Not during onboarding, which has its own screens.
export const LOCATION_PRIMER_DENIED_TEXT = 'Location is off for Landmark Hunters. Turn it on in Settings to see places near you. You can browse and plan without it.';
export const LOCATION_PRIMER_DENIED_WEB_TEXT = "Location is off for this site. Allow it in your browser's site settings to see places near you. You can browse and plan without it.";
export const LOCATION_PRIMER_UNAVAILABLE_TEXT = "We can't find your location right now. You can browse and plan without it.";

export default function LocationPrimer() {
  const { locationPrimer, dismissLocationPrimer, refresh } = useGeo();
  const { pathname } = useLocation();
  if (!locationPrimer || pathname.startsWith('/onboarding')) return null;
  const native = Capacitor.isNativePlatform();
  const denied = locationPrimer === 'denied';
  const text = denied ? (native ? LOCATION_PRIMER_DENIED_TEXT : LOCATION_PRIMER_DENIED_WEB_TEXT) : LOCATION_PRIMER_UNAVAILABLE_TEXT;
  return (
    <section className="loc-primer" role="region" aria-label="Location">
      <p className="loc-primer-text">{text}</p>
      <div className="loc-primer-actions">
        <button type="button" className="loc-primer-btn" onClick={dismissLocationPrimer}>
          Not now
        </button>
        {denied && native && (
          <button type="button" className="loc-primer-btn loc-primer-btn-allow" onClick={() => openLocationSettings({ native })}>
            Open Settings
          </button>
        )}
        {!denied && (
          <button type="button" className="loc-primer-btn loc-primer-btn-allow" onClick={() => refresh?.()}>
            Try again
          </button>
        )}
      </div>
    </section>
  );
}
