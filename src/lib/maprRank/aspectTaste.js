// "What made it great?" / "What let it down?" as a ranking term: favor places
// strong in the aspects this user loved, avoid places weak in the ones that
// let them down. Pure; the place tally (all users' reviews) and the user's own
// tally are built elsewhere.
//
//   placeAspects: { n, loved: { aspectId: count }, disliked: { aspectId: count } }
//   userTally:    { n, loved: { aspectId: weight }, disliked: { aspectId: weight } }
//
// Place strength per aspect s[a] = (loved[a] - disliked[a]) / n, in [-1, 1].
// raw = sum over user-loved a of userLoved[a] * s[a]
//     + sum over user-let-down a of userDisliked[a] * min(s[a], 0)
// scaled by confidence min(1, userTally.n / ASPECT_FULL_CONFIDENCE_RATINGS)
// so picks get more personal as the user rates more, then squashed to
// ASPECT_MAX_BOOST * tanh(raw) and rounded to 0.1 like tasteScorer.
import { ASPECT_FULL_CONFIDENCE_RATINGS, ASPECT_MAX_BOOST, ASPECT_MIN_PLACE_REVIEWS } from '../maprConstants.js';

const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export function aspectBoost(placeAspects, userTally) {
  const placeN = num(placeAspects?.n);
  const userN = num(userTally?.n);
  if (placeN < ASPECT_MIN_PLACE_REVIEWS || userN <= 0) return 0;

  const pLoved = placeAspects.loved || {};
  const pDisliked = placeAspects.disliked || {};
  const strength = (a) => Math.max(-1, Math.min(1, (num(pLoved[a]) - num(pDisliked[a])) / placeN));

  let raw = 0;
  for (const [a, w] of Object.entries(userTally.loved || {})) raw += num(w) * strength(a);
  for (const [a, w] of Object.entries(userTally.disliked || {})) raw += num(w) * Math.min(strength(a), 0);
  if (raw === 0) return 0;

  const confidence = Math.min(1, userN / ASPECT_FULL_CONFIDENCE_RATINGS);
  const boost = ASPECT_MAX_BOOST * Math.tanh(raw * confidence);
  return Math.round(boost * 10) / 10 || 0;
}
