// A review counts as a verified visit only when its doc has verifiedVisit ===
// true, a field only the server writes (Admin SDK) when the author has a
// verified check-in at that place. Never worked out from other client fields.
export function isVerifiedVisit(review) {
  return review?.verifiedVisit === true;
}

// Reviews with a verified visit go first; everything else keeps the order it
// came in. Stable, and returns a new array (the input is left as it was).
export function sortReviewsVerifiedFirst(reviews) {
  if (!Array.isArray(reviews)) return [];
  const verified = [];
  const rest = [];
  for (const r of reviews) (isVerifiedVisit(r) ? verified : rest).push(r);
  return [...verified, ...rest];
}
