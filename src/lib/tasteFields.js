// What Mapr learned about a traveler's taste, and how it's reset or
// corrected from Profile's "What Mapr learned" (pre-launch, 2026-12-31).
// Pure: the app, Mapr's ranking and the api routes all read it.
//
// users/{uid} keeps:
//   tasteResetAt       ms of the last "Reset what Mapr learned". Ratings and
//                      check-ins saved before it stay on the profile, but no
//                      Mapr surface learns from them any more.
//   tasteRemovedKinds  kinds of place the traveler said Mapr got wrong
//                      ("you love pizza": not true). Their pull is zero on
//                      every surface until a reset clears the list.

// Every taste field on users/{uid} a reset removes (api/taste-reset.js).
// Category scores, their answers and notes, the quick picks, the onboarding
// swipes and the taste intro; place_scores, taste_history and
// mapr_taste/{uid} go too.
export const TASTE_USER_FIELDS = [
  'tagScores',
  'tagScoresAt',
  'tagCounts',
  'capAnswers',
  'capNotes',
  'tagBoosts',
  'tagNotes',
  'tasteBaseline',
  'tasteBaselineNotes',
  'tasteBaselineCategoryNotes',
  'tasteIntro',
  'swipeAnswers',
  'tasteRemovedKinds',
];

// When a rating (or check-in) was last saved, in ms, or null.
export function savedAtMs(r) {
  const t = r?.updatedAt ?? r?.createdAt;
  if (typeof t?.toMillis === 'function') return t.toMillis();
  if (Number.isFinite(t?.seconds)) return t.seconds * 1000;
  if (Number.isFinite(t?._seconds)) return t._seconds * 1000;
  if (Number.isFinite(r?.updatedAtMs)) return r.updatedAtMs;
  if (Number.isFinite(r?.createdAtMs)) return r.createdAtMs;
  if (Number.isFinite(r?.ratedAt)) return r.ratedAt;
  return null;
}

// Still something Mapr learns from: saved after the last reset. One with
// no time on it is kept (nothing says it's older).
export function learnedSinceReset(r, resetAt) {
  if (!Number.isFinite(resetAt)) return true;
  const t = savedAtMs(r);
  return t == null || t > resetAt;
}

// A { [id]: review } map (or a list) without what came before the reset.
export function reviewsSinceReset(myReviews, resetAt) {
  if (!Number.isFinite(resetAt)) return myReviews;
  if (Array.isArray(myReviews)) return myReviews.filter((r) => learnedSinceReset(r, resetAt));
  return Object.fromEntries(Object.entries(myReviews || {}).filter(([, r]) => learnedSinceReset(r, resetAt)));
}

export const removedKindsOf = (profile) =>
  new Set((Array.isArray(profile?.tasteRemovedKinds) ? profile.tasteRemovedKinds : []).filter((k) => typeof k === 'string'));
