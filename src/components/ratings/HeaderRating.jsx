import { RATINGS_FLAGS, communityLabel, formatCommunity, googleLineProps, hasCommunity } from '../../lib/ratingSources';
import GoogleRatingLine from './GoogleRatingLine';

// The rating under a landmark page's title, the same as its card (owner,
// 2026-12-08): Google's line (GoogleRatingLine: "⭐ 3.9 (7,398 reviews)
// Google Maps", or a placeholder while it loads), and beside it the app's
// own average when its users rated it ("⭐ 4.3 · 12 Landmark Hunters
// ratings"). Nothing for Google when it has no rating or its lookup failed
// (owner, 2026-12-14), or for a place with no lookup (status 'off', e.g. no
// region); signed out (nothing asked), "Sign in to see Google reviews". `outside` is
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
