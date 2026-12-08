import { Skeleton } from '../Skeleton';
import { RATINGS_FLAGS, NO_RATINGS_TEXT, GOOGLE_FAILED_TEXT, communityLabel, formatCommunity, formatReviews, hasCommunity, hasRating } from '../../lib/ratingSources';
import GoogleAttribution from './GoogleAttribution';

// The rating under a landmark page's title, the same as its card (owner,
// 2026-12-08): Google's rating when Google has one ("⭐ 3.9 (7,398 reviews)
// Google Maps"), the app's own average when its users rated it ("⭐ 4.3 · 12
// Landmark Hunters ratings"), a placeholder while Google loads, and "No
// ratings yet" when there's neither ("Google Maps rating couldn't load" when
// the lookup failed and there's no average to show). `outside` is useLandmarkRatings' result,
// shared with the Ratings section below so the page makes one call. `agg` is
// the app's own { avg, count } from RatingsContext.
export default function HeaderRating({ outside, agg = null, flags = RATINGS_FLAGS }) {
  const loading = outside?.status === 'loading' || outside?.status === 'idle';
  const google = outside?.status === 'done' && hasRating(outside.sources?.google) ? outside.sources.google : null;
  const lh = flags.landmarkHunters && hasCommunity(agg) ? agg : null;
  if (!google && !lh) {
    if (loading) return <Skeleton width={140} height={18} />;
    // A failed lookup says so instead of claiming there are none.
    if (outside?.status === 'done' && outside.sources?.failed) return <span className="header-google-rating ratings-none">{GOOGLE_FAILED_TEXT}</span>;
    return <span className="header-google-rating ratings-none">{NO_RATINGS_TEXT}</span>;
  }
  return (
    <span className="header-ratings">
      {google ? (
        <span className="header-google-rating" data-source="google">
          <span className="ratings-star" aria-hidden="true">
            {'⭐'}
          </span>
          <strong>{google.rating.toFixed(1)}</strong> <span className="ratings-count">({formatReviews(google.count)})</span>{' '}
          <GoogleAttribution />
        </span>
      ) : (
        loading && <Skeleton width={140} height={18} />
      )}
      {lh && (
        <span className="header-google-rating header-lh-rating" data-source="landmarkHunters" role="img" aria-label={communityLabel(lh)}>
          <span className="ratings-star">{'⭐'}</span>
          <span>{formatCommunity(lh)}</span>
        </span>
      )}
    </span>
  );
}
