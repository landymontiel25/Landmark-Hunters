import './PlaceGlance.css';
import { useGeo } from '../lib/GeoContext';
import { resolveUnits, useUnits } from '../lib/UnitsContext';
import { glanceLines } from '../lib/placeGlance';

// The two lines under a place's rating (lib/placeGlance.js says what they say).
export default function PlaceGlance({ landmark, user }) {
  const { coords } = useGeo();
  // Outside UnitsProvider (isolated renders), the device's own locale.
  const unitsCtx = useUnits({ optional: true });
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
