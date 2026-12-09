import { memo } from 'react';
import { useLandmarkRatings } from '../../lib/useLandmarkRatings';
import { RATINGS_FLAGS, NO_RATINGS_TEXT, communityLabel, formatCommunity, hasCommunity, hasRating } from '../../lib/ratingSources';
import GoogleRatingLine from './GoogleRatingLine';

// A landmark card's ratings, as tags in the card's meta row (owner,
// 2026-12-08: every card, search result included, shows a rating line):
// - Google's line (GoogleRatingLine, the same on every surface): "⭐ 4.6
//   (23,757 reviews) Google Maps" in its own tag with Google's credit
//   (Google's content set apart from other content); a small placeholder
//   while it's on its way (`pending`, or this card's own lookup), never a
//   blank, in the same tag box as the answer so nothing moves when it
//   lands; "No Google reviews yet" when Google has none; "Google Maps
//   rating couldn't load" when the lookup failed or was paused; "Sign in to
//   see Google reviews" when you're signed out (`signedOut`, or a lookup
//   that wasn't made for that reason).
// - The app's own: "⭐ 4.3 · 12 Landmark Hunters ratings" (`community`, the
//   landmark_ratings { avg, count } from RatingsContext; no network call),
//   its own tag beside Google's.
// - With Google's switch off and no average: "No ratings yet".
// `fetchOwn: false` (the Landmarks list): the card never looks itself up, it
// only shows what the list preloaded for the current and next page.
// `preloaded`: sources the list already fetched, shown as-is with no second call.
function RatingsCardLine({ landmark, community = null, pending = false, flags = RATINGS_FLAGS, preloaded = null, fetchOwn = true, signedOut = false }) {
  const googleOn = flags.cardLine;
  const live = useLandmarkRatings(landmark, { enabled: googleOn && !preloaded && fetchOwn && !signedOut });
  const { ref } = live;
  const sources = googleOn && preloaded ? preloaded : live.status === 'done' ? live.sources : null;
  const google = sources && hasRating(sources.google) ? sources.google : null;
  const loading = googleOn && !signedOut && !sources && (pending || live.status === 'loading' || live.status === 'idle');
  const status = signedOut || sources?.signedOut ? 'signedOut' : loading ? 'loading' : !google && sources?.failed ? 'failed' : 'done';
  const lh = flags.landmarkHunters && hasCommunity(community) ? community : null;
  return (
    <span ref={ref} className="ratings-inline">
      {googleOn && (
        <GoogleRatingLine
          google={google}
          status={status}
          className={google ? 'tag rating-tag ratings-chip-google' : loading ? 'tag rating-tag ratings-chip-google ratings-pending' : 'tag rating-tag'}
        />
      )}
      {lh && (
        <span className="tag rating-tag ratings-chip-lh" data-source="landmarkHunters" role="img" aria-label={communityLabel(lh)}>
          {'⭐'} {formatCommunity(lh)}
        </span>
      )}
      {!googleOn && !lh && (
        <span className="tag rating-tag ratings-none" data-source="none">
          {NO_RATINGS_TEXT}
        </span>
      )}
    </span>
  );
}

export default memo(RatingsCardLine);
