import { useLocation } from 'react-router-dom';
import { useGeo } from '../lib/GeoContext';
import './LocationPrimer.css';

// The one-line location ask (pre-launch sweep, 2026-12-31;
// src/lib/locationPrimer.js). Shown only when location was never asked,
// floating above the tab bar so the screen under it keeps working: browse
// and plan without it. Allow asks iOS now; Not now hides it for a while.
// Not during onboarding, which has its own asks, so two never stack.
export const LOCATION_PRIMER_TEXT = 'Allow location to see places near you. You can browse and plan without it.';

export default function LocationPrimer() {
  const { locationPrimer, allowLocation, dismissLocationPrimer } = useGeo();
  const { pathname } = useLocation();
  if (!locationPrimer || pathname.startsWith('/onboarding')) return null;
  return (
    <section className="loc-primer" role="region" aria-label="Location">
      <p className="loc-primer-text">{LOCATION_PRIMER_TEXT}</p>
      <div className="loc-primer-actions">
        <button type="button" className="loc-primer-btn" onClick={dismissLocationPrimer}>
          Not now
        </button>
        <button type="button" className="loc-primer-btn loc-primer-btn-allow" onClick={allowLocation}>
          Allow location
        </button>
      </div>
    </section>
  );
}
