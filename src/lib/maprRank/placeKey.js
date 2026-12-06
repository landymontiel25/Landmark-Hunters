import { canonicalLandmarkId, canonicalRegionId } from '../../data/regions.js';
import { aspectBoost } from './aspectTaste.js';

// "<canonical region>/<landmarkId>": the key the nightly job writes under:
// mapr_models/aspects every night (runDaily), mapr_models/signals' visits and
// trending every week (runWeekly). One helper for the job, the phone and the
// server, so the keys can't drift; catalog places already carry a canonical
// region and current id, so readers' `${regionId}/${id}` keys match. Null
// without both parts.
// Legacy ids (renamed SF landmarks) map to the current id.
export const placeKey = (region, landmarkId) => (region && landmarkId ? `${canonicalRegionId(region)}/${canonicalLandmarkId(landmarkId, region)}` : null);

// "Never again: never pick a place like it", "Probably not: strongly avoid
// places like it". The aspect boost may only lift a place when its
// kind-of-place boost (placeKinds kindBoost) is >= 0 and the user hasn't
// turned against any of its main kinds (`blocked`, placeKinds comeBackBlocked:
// any "Never again" on that kind, or a net come-back answer below 0).
// Otherwise it can only push the place further down. A kind the user never
// rated still lifts.
export const clampAspectBoost = (boost, kind = 0, blocked = false) => (Number(kind) < 0 || blocked ? Math.min(boost, 0) : boost);

// A ranked place's aspect boost: its tally in `aspects` (models.aspects, the
// places map) against the user's own tally (aspectTally.js userAspectTally),
// clamped by the place's kind boost `kind` and `blocked` (clampAspectBoost).
// Every surface goes through this, so the rule can't drift.
export const placeAspectBoost = (aspects, l, userTally, kind = 0, blocked = false) => {
  if (!aspects || !userTally?.n) return 0;
  const key = placeKey(l?.regionId || l?.region, l?.id);
  return key ? clampAspectBoost(aspectBoost(aspects[key], userTally), kind, blocked) : 0;
};

// mapr_models/aspects -> its places map ({ "<region>/<id>": { n, loved, disliked } }).
export const aspectsFromDoc = (d) => (d?.places && typeof d.places === 'object' ? d.places : {});
