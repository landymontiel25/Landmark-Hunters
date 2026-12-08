import { useEffect, useState } from 'react';
import { getUserCheckins, isRealCheckin } from '../../lib/leaderboard';
import { oneVisitPerDay } from '../../lib/realCheckin';
import { ensurePlacePacks, isPlacePackId } from '../../lib/placePacks';
import { canonicalRegionId, getLandmark, getRegion } from '../../data/regions';

// Someone's real visits, newest first, one per place per day (the same rows
// My Memories and the check-ins page use). reloadKey: anything that should
// read them again (your claimedMap after a check-in). rows is null while
// loading; failed is true when the read was refused or the phone is offline.
export function useCheckinRows(uid, reloadKey = null) {
  const [state, setState] = useState({ uid: null, rows: null, failed: false });
  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    getUserCheckins(uid)
      .then(async (all) => {
        const real = all.filter(isRealCheckin);
        // Imported places only resolve to a name and a spot once their packs load.
        if (real.some((c) => isPlacePackId(c.landmarkId))) await ensurePlacePacks().catch(() => false);
        const rows = oneVisitPerDay(real).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        if (!cancelled) setState({ uid, rows, failed: false });
      })
      .catch(() => !cancelled && setState({ uid, rows: [], failed: true }));
    return () => {
      cancelled = true;
    };
  }, [uid, reloadKey]);
  return state.uid === uid ? state : { uid, rows: null, failed: false };
}

// A visit as the lifelog shows it.
export function describeCheckin(c) {
  const lm = getLandmark(c.region, c.landmarkId);
  const sec = c.createdAt?.seconds;
  return {
    id: c.id,
    regionId: c.region,
    landmarkId: c.landmarkId,
    name: c.landmarkName || lm?.name || 'A place',
    city: (c.region && getRegion(canonicalRegionId(c.region))?.name) || '',
    date: sec ? new Date(sec * 1000) : null,
  };
}

// Every place visited at least once, with where it is, for the map: the
// newest visit of each, skipping a place the catalog no longer knows.
export function visitedPlaces(rows = []) {
  const seen = new Set();
  const out = [];
  for (const c of rows) {
    if (!c.landmarkId || seen.has(c.landmarkId)) continue;
    seen.add(c.landmarkId);
    const lm = getLandmark(c.region, c.landmarkId);
    if (!Number.isFinite(lm?.lat) || !Number.isFinite(lm?.lng)) continue;
    out.push({ id: c.landmarkId, regionId: c.region, name: c.landmarkName || lm.name, lat: lm.lat, lng: lm.lng });
  }
  return out;
}
