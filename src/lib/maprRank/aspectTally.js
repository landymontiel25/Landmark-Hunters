// Rating aspects for Mapr ranking. A review's lovedOrder / dislikedOrder are
// aspect ids (ASPECT_SETS in src/lib/ratingFlow.js, max 4 each) in the order
// they were tapped. Pure and synchronous: the place tally runs in the nightly
// job (mapr_models/aspects), the user tally at rank time on the phone and
// the server.

// Places kept in mapr_models/aspects, most-rated first. A full entry is
// ~200 bytes, so the doc stays well under Firestore's 1 MB.
export const ASPECT_TALLY_LIMIT = 3000;

// A user's tap order: the first aspect tapped counts most.
export const ASPECT_WEIGHTS = [1, 0.75, 0.5, 0.25];

// Distinct string ids in tap order.
const aspectIds = (list) => {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  for (const id of list) if (typeof id === 'string' && id) seen.add(id);
  return [...seen];
};

// { [placeKey]: { n, loved: { id: count }, disliked: { id: count } } }.
// n = that place's reviews with any aspect. keyOf(review) gives the place
// key (null skips the review).
export function tallyPlaceAspects(reviews, keyOf, { limit = ASPECT_TALLY_LIMIT } = {}) {
  const places = new Map();
  for (const r of reviews || []) {
    if (!r) continue;
    const loved = aspectIds(r.lovedOrder);
    const disliked = aspectIds(r.dislikedOrder);
    if (!loved.length && !disliked.length) continue;
    const key = keyOf(r);
    if (!key) continue;
    if (!places.has(key)) places.set(key, { n: 0, loved: {}, disliked: {} });
    const t = places.get(key);
    t.n++;
    for (const id of loved) t.loved[id] = (t.loved[id] || 0) + 1;
    for (const id of disliked) t.disliked[id] = (t.disliked[id] || 0) + 1;
  }
  const ranked = [...places.entries()].sort((a, b) => b[1].n - a[1].n || (a[0] < b[0] ? -1 : 1));
  return Object.fromEntries(ranked.slice(0, limit));
}

// The user's own aspects, weighted by tap order: { n, loved, disliked }.
// myReviews: RatingsContext's { [landmarkId]: review } or an array.
export function userAspectTally(myReviews) {
  const out = { n: 0, loved: {}, disliked: {} };
  const list = Array.isArray(myReviews) ? myReviews : Object.values(myReviews || {});
  for (const r of list) {
    if (!r) continue;
    const loved = aspectIds(r.lovedOrder).slice(0, ASPECT_WEIGHTS.length);
    const disliked = aspectIds(r.dislikedOrder).slice(0, ASPECT_WEIGHTS.length);
    if (!loved.length && !disliked.length) continue;
    out.n++;
    loved.forEach((id, i) => (out.loved[id] = (out.loved[id] || 0) + ASPECT_WEIGHTS[i]));
    disliked.forEach((id, i) => (out.disliked[id] = (out.disliked[id] || 0) + ASPECT_WEIGHTS[i]));
  }
  return out;
}
