import { useEffect } from 'react';
import { useAuth } from './AuthContext';
import { useTrip } from './TripContext';
import { getRegion } from '../data/regions';
import { saveTripSnapshots } from './tripSnapshot';

// Every change to the trip, while online and signed in, refreshes the
// signed-in account's saved copy of it (tripSnapshot.js) for airplane mode.
// Catalog stops and places Mapr found; the opened Itinerary adds user-added
// places and favorite notes on top. Offline nothing new can load, so the
// copy keeps what was last known.
export function useTripSnapshotSync() {
  const { user } = useAuth();
  const { trip } = useTrip();
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!uid || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    try {
      saveTripSnapshots(uid, trip, (r) => {
        const ids = new Set(trip.byRegion?.[r] || []);
        const catalog = (getRegion(r)?.landmarks || []).filter((l) => ids.has(l.id));
        const places = (trip.placesByRegion?.[r] || []).map((p) => ({ ...p, external: true }));
        return [...catalog, ...places];
      });
    } catch {
      /* the copy is a convenience: it never breaks the trip */
    }
  }, [uid, trip]);
}
