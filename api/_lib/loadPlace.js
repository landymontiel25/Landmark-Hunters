import { getLandmark, canonicalLandmarkId } from '../../src/data/regions.js';
import { ensureServerPlacePacks } from './placePacks.js';
import { isApprovedLandmark } from '../../src/lib/landmarkApproval.js';
import { fallbackAirport } from '../../src/lib/landing.js';

// The place as the server knows it: catalog and place packs first, then
// the one landing fallback airport (Salt Lake City International, until
// the catalog has it; src/lib/landing.js), then a user-added landmark.
// A pending user-added place counts only once the owner approved it (or
// it was grandfathered). The fallback is what lets a landing check-in
// there verify and pay before the catalog entry lands; the catalog
// version wins the moment it exists, because it is checked first.
export async function loadPlace(db, region, landmarkId) {
  await ensureServerPlacePacks();
  const id = canonicalLandmarkId(landmarkId, region);
  const known = (region && getLandmark(region, id)) || null;
  if (known) return known;
  const fallback = region ? fallbackAirport(region, id) : null;
  if (fallback) return fallback;
  const snap = await db.collection('custom_landmarks').doc(landmarkId).get();
  return snap.exists && isApprovedLandmark(snap.data()) ? snap.data() : null;
}
