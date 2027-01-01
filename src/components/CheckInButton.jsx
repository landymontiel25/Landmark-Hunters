import { useGeo } from '../lib/GeoContext';
import { checkinBlockReason, radiusFor } from '../lib/checkinRules';
import { checksInAnywhere } from '../lib/admins';
import IconSwap from './IconSwap';

// Opens the rate + post prompt (CheckInReview) — the check-in itself isn't
// registered until Post is tapped there. Gated on GPS: you must be within
// the landmark's radius (checkInRadiusMeters, default CHECKIN_RADIUS_METERS)
// of its real coordinates -- a photo alone was never real proof you went.
// Reads location itself via useGeo() rather than taking it as a prop: the
// marker lists that render this are memoized to skip rebuilding on every GPS
// tick (avoids the open popup flashing/closing), so a coords prop would go
// stale right when it matters most -- mid check-in.
//
// The GPS gate is the one switch REQUIRE_GPS_CHECKIN in maprConstants.js
// (off by default); rules live in checkinRules.js. CheckInContext enforces
// the same rule again when Post is tapped.

// plain (the itinerary stop card, owner 2026-11-14): sentence case, no emoji.
// disabled (onboarding's check-in, owner 2026-12-16): off while you've
// drifted away from the place; the host says why beside it (describedBy,
// the id of that line). The words stay "Check In", so the button keeps its
// size and place.
export default function CheckInButton({ landmark, user, firebaseEnabled, claimedMap, checkingIn, onCheckIn, className = '', plain = false, disabled = false, describedBy }) {
  const { coords, refresh } = useGeo();
  if (!firebaseEnabled) return null;

  // "Visited before" is just a badge now, not a lock -- unlimited repeat
  // check-ins are allowed (see leaderboard.js's taperedPoints/home-radius),
  // so a prior visit never disables the button.
  const alreadyVisited = !!claimedMap[landmark.id];
  const busy = checkingIn === landmark.id;
  const radius = radiusFor(landmark);
  const hasPosition = landmark.lat != null && landmark.lng != null;
  const reason = hasPosition ? checkinBlockReason(coords, landmark, { anywhere: checksInAnywhere(user) }) : null;
  const noLocation = reason === 'no-location' || reason === 'weak-signal';
  const tooFar = reason === 'too-far';

  // No fix yet (pre-launch sweep, 2026-12-31): the button stays tappable
  // and asks for location now (GeoContext refresh: a fresh fix, and the OS
  // ask if it hasn't been answered), instead of sitting disabled.
  const handleClick = () => {
    if (user && noLocation && !busy && !disabled) {
      refresh?.();
      return;
    }
    if (!user || busy || noLocation || tooFar || disabled) return;
    onCheckIn(landmark);
  };

  // While the server confirms the claim, say so in words (not a bare
  // "…") -- the server is still what decides whether it counted.
  // The pin and the hourglass are one IconSwap, so going busy and back
  // crossfades the icon; the words still change at once.
  const ready = user && !noLocation && !tooFar;
  // "Check in again" (and its "Checking in…") is solid done green with
  // white words everywhere (owner, 2027-01-01; new-ui-live.css
  // .checkin-again). Off (saying why, or switched off by the host), it
  // keeps its own look.
  const again = alreadyVisited && (ready || busy) && !disabled;
  const icon = busy ? 'busy' : ready && !plain ? 'pin' : null;
  const label = busy
    ? 'Checking in…'
    : !user
    ? 'Sign in to Check In'
    : noLocation
    ? 'Enable location to check in'
    : tooFar
    ? 'Get closer to check in'
    : plain
    ? alreadyVisited
      ? 'Check in again'
      : 'Check in'
    : alreadyVisited
    ? 'Check In Again'
    : 'Check In';

  return (
    <button
      type="button"
      className={`btn btn-sm checkin-btn ${alreadyVisited ? 'btn-success' : 'btn-primary'} ${again ? 'checkin-again' : ''} ${busy ? 'is-busy' : ''} ${className}`}
      disabled={!user || busy || tooFar || disabled}
      aria-busy={busy}
      aria-describedby={describedBy}
      title={!user ? 'Sign in to check in' : noLocation ? 'Tap to turn on location' : tooFar ? `You need to be within ${radius}m of this spot` : 'Check in'}
      onClick={handleClick}
    >
      {icon ? (
        <>
          <IconSwap state={icon} icons={{ pin: '\u{1F4CD}', busy: '\u{23F3}' }} /> {label}
        </>
      ) : (
        label
      )}
    </button>
  );
}
