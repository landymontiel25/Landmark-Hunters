import { useLandmarkRatings } from '../../lib/useLandmarkRatings';
import { RATINGS_FLAGS, GOOGLE_SIGNED_OUT_TEXT, hasCommunity, hasRating } from '../../lib/ratingSources';
import { Skeleton } from '../Skeleton';
import GoogleRatingRow from './GoogleRatingRow';
import LandmarkHuntersRatingRow from './LandmarkHuntersRatingRow';

// The detail screen's "Ratings" section: one row per source with data, each
// in its own bordered box (Google requires its content set apart from other
// sources'). Google's part: its row when Google has a rating, or "Sign in to
// see Google reviews" when you're signed out (nothing was asked). When Google
// has no rating or its lookup failed, nothing for Google (owner, 2026-12-14:
// no empty-state or error text where a rating goes). The Landmark Hunters
// row shows when the app's own users rated it. With nothing to show once it
// has loaded, the section isn't drawn at all. While Google loads, the
// Landmark Hunters row already shows, with a placeholder for Google's.
// `lhAgg` is the app's own { avg, count } from RatingsContext (the landmark
// page and an itinerary stop card pass it in).
// `outside` (optional): a useLandmarkRatings result the page already has,
// so the section doesn't make its own call.
export default function RatingsSection({ landmark, lhAgg = null, flags = RATINGS_FLAGS, outside = null }) {
  const own = useLandmarkRatings(landmark, { detail: true, lazy: false, enabled: !outside });
  const { status, sources } = outside || own;
  const lh = flags.landmarkHunters && hasCommunity(lhAgg);
  const loading = status === 'loading' || status === 'idle';
  const done = status === 'done' && !!sources;
  const google = done && hasRating(sources.google) ? sources.google : null;
  const signedOut = done && !google && !sources.failed && !!sources.signedOut;
  if (!loading && !google && !signedOut && !lh) return null;

  return (
    <div className="card section ratings-section" aria-busy={loading ? 'true' : undefined}>
      <h3>Ratings</h3>
      {loading && (
        <>
          <span className="visually-hidden" role="status">
            Loading ratings
          </span>
          <Skeleton height={18} width="70%" />
          {!lh && <Skeleton height={18} width="55%" style={{ marginTop: 10 }} />}
        </>
      )}
      {google && <GoogleRatingRow data={google} />}
      {signedOut && (
        <p className="ratings-google-empty ratings-none" data-source="signedOut">
          {GOOGLE_SIGNED_OUT_TEXT}
        </p>
      )}
      {lh && <LandmarkHuntersRatingRow agg={lhAgg} />}
    </div>
  );
}
