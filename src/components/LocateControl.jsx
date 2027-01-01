import { useMap } from 'react-leaflet';
import { flyMap } from '../lib/mapMotion';

// The map's locate-me button (moved out of MapExplore.jsx, 2026-12-31).
// With a fix it flies to you; without one it is always tappable and asks
// for location again (onRetry, GeoContext refresh).
export default function LocateControl({ coords, radiusMiles, zoomFor, locationOff, onRetry }) {
  const map = useMap();
  // Location off: the button stays tappable and asks for location again,
  // instead of a greyed-out "Locating…" (owner, 2026-11-14).
  // Still waiting on the first fix: tappable too, and a tap asks for a
  // fresh fix (pre-launch sweep, 2026-12-31), so it never sits stuck.
  const label = coords ? 'Center on my location' : locationOff ? 'Location is off. Tap to try again' : 'Locating… Tap to try again';
  return (
    <button
      type="button"
      className={`map-locate-btn ${locationOff && !coords ? 'is-off' : ''}`}
      title={label}
      aria-label={label}
      onClick={() => (coords ? flyMap(map, [coords.lat, coords.lng], zoomFor(map, coords.lat, radiusMiles)) : onRetry?.())}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" transform="rotate(45 12 12)" />
      </svg>
    </button>
  );
}
