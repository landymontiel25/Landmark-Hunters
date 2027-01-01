import './PlaceGlance.css';
import { useGeo } from '../lib/GeoContext';
import { formatDistance, resolveUnits, useUnitsIfAny } from '../lib/UnitsContext';
import { haversineMeters } from '../lib/haversine';
import { BLOCK_MESSAGES, checkinBlockReason, radiusFor } from '../lib/checkinRules';
import { CHECKIN_POINTS_BY_VISIT } from '../lib/checkinPoints';
import { checksInAnywhere } from '../lib/admins';

// A place's page, under its rating (owner, 2026-12-31): how far it is from
// you and what checking in here pays and needs, in words (never color
// alone). The distance only once there's a GPS fix; nothing is guessed. The
// points are the server's rule (checkinPoints.js): paid only for a visit it
// verifies, and never near your saved home, so the line says "verified".
// There are no opening hours in the app's data (the import rules leave
// hours out), so there's no open or closed line.
export function glanceLines({ coords, landmark, units = 'imperial', user = null }) {
  const hasPlace = Number.isFinite(landmark?.lat) && Number.isFinite(landmark?.lng);
  const hasFix = Number.isFinite(coords?.lat) && Number.isFinite(coords?.lng);
  const distance = hasPlace && hasFix ? `${formatDistance(haversineMeters(coords.lat, coords.lng, landmark.lat, landmark.lng), units)} away` : null;
  const [first, second, third] = CHECKIN_POINTS_BY_VISIT;
  const points = `${first} points for your first verified check-in here, then ${second}, then ${third}.`;
  const reason = hasPlace ? checkinBlockReason(coords, landmark, { anywhere: checksInAnywhere(user) }) : null;
  const eligibility =
    reason === 'too-far'
      ? `Check in within ${formatDistance(radiusFor(landmark), units)} of this place.`
      : reason
        ? BLOCK_MESSAGES[reason]
        : hasPlace
          ? "You're close enough to check in."
          : null;
  return { distance, points, eligibility };
}

export default function PlaceGlance({ landmark, user }) {
  const { coords } = useGeo();
  // Outside UnitsProvider (isolated renders), the device's own locale.
  const unitsCtx = useUnitsIfAny();
  const units = unitsCtx?.units || resolveUnits({ mode: 'auto' });
  const { distance, points, eligibility } = glanceLines({ coords, landmark, units, user });
  return (
    <div className="place-glance" data-glance>
      {distance && (
        <p className="place-glance-line" data-glance="distance">
          {distance}
        </p>
      )}
      <p className="place-glance-line" data-glance="points">
        {points}
        {eligibility && <> {eligibility}</>}
      </p>
    </div>
  );
}
