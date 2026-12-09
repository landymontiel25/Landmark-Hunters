import { RATINGS_FLAGS, communityLabel, formatCommunity, googleLineProps, hasCommunity } from '../../lib/ratingSources';
import GoogleRatingLine from './GoogleRatingLine';

// The rating under a landmark page's title, the same as its card (owner,
// 2026-12-08): Google's line (GoogleRatingLine: "⭐ 3.9 (7,398 reviews)
// Google Maps", a placeholder while it loads, or "No Google reviews yet"),
// and beside it the app's own average when its users rated it ("⭐ 4.3 · 12
// Landmark Hunters ratings"). When Google's lookup failed, "Google Maps
// rating couldn't load" instead of claiming there are none; signed out
// (nothing asked), "Sign in to see Google reviews"; nothing for a place
// with no lookup (status 'off', e.g. no region). `outside` is
// useLandmarkRatings' result, shared with the Ratings section below so the
// page makes one call. `agg` is the app's own { avg, count } from
// RatingsContext.
export default function HeaderRating({ outside, agg = null, flags = RATINGS_FLAGS }) {
  const line = outside ? googleLineProps(outside) : { status: 'off', google: null };
  const lh = flags.landmarkHunters && hasCommunity(agg) ? agg : null;
  return (
    <span className="header-ratings">
      <GoogleRatingLine {...line} className="header-google-rating" />
      {lh && (
        <span className="header-google-rating header-lh-rating" data-source="landmarkHunters" role="img" aria-label={communityLabel(lh)}>
          <span className="ratings-star">{'⭐'}</span>
          <span>{formatCommunity(lh)}</span>
        </span>
      )}
    </span>
  );
}
