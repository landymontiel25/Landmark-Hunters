import { memo } from 'react';
import { useLandmarkRatings } from '../../lib/useLandmarkRatings';
import { RATINGS_FLAGS, NO_RATINGS_TEXT, communityLabel, formatCommunity, formatReviews, hasCommunity, hasRating } from '../../lib/ratingSources';
import { Skeleton } from '../Skeleton';
import GoogleAttribution from './GoogleAttribution';

// A landmark card's ratings, as tags in the card's meta row (owner,
// 2026-12-08: every card, search result included, shows a rating line):
// - Google's: "⭐ 4.6 (23,757 reviews) Google Maps", in its own tag with
//   Google's credit (Google's content set apart from other content).
// - The app's own: "⭐ 4.3 · 12 Landmark Hunters ratings" (`community`, the
//   landmark_ratings { avg, count } from RatingsContext; no network call).
// - While Google's lookup is on its way (`pending`, or this card's own
//   lookup), a small placeholder where Google's tag goes, never a blank.
// - Neither: "No ratings yet". A failed or paused lookup ends here too.
// `fetchOwn: false` (the Landmarks list): the card never looks itself up, it
// only shows what the list preloaded for the current and next page.
// `preloaded`: sources the list already fetched, shown as-is with no second call.
function RatingsCardLine({ landmark, community = null, pending = false, flags = RATINGS_FLAGS, preloaded = null, fetchOwn = true }) {
  const googleOn = flags.cardLine;
  const live = useLandmarkRatings(landmark, { enabled: googleOn && !preloaded && fetchOwn });
  const { ref } = live;
  const sources = googleOn && preloaded ? preloaded : live.status === 'done' ? live.sources : null;
  const google = sources && hasRating(sources.google) ? sources.google : null;
  const loading = googleOn && !sources && (pending || live.status === 'loading' || live.status === 'idle');
  const lh = flags.landmarkHunters && hasCommunity(community) ? community : null;
  return (
    <span ref={ref} className="ratings-inline">
      {google ? (
        <span className="tag rating-tag ratings-chip-google" data-source="google">
          {'⭐'} {google.rating.toFixed(1)} <span className="ratings-count">({formatReviews(google.count)})</span> <GoogleAttribution />
        </span>
      ) : (
        loading && (
          <span className="ratings-pending" data-source="pending">
            <span className="visually-hidden">Loading Google Maps rating</span>
            <Skeleton width={120} height={14} />
          </span>
        )
      )}
      {lh && (
        <span className="tag rating-tag ratings-chip-lh" data-source="landmarkHunters" role="img" aria-label={communityLabel(lh)}>
          {'⭐'} {formatCommunity(lh)}
        </span>
      )}
      {!google && !lh && !loading && (
        <span className="tag rating-tag ratings-none" data-source="none">
          {NO_RATINGS_TEXT}
        </span>
      )}
    </span>
  );
}

export default memo(RatingsCardLine);
