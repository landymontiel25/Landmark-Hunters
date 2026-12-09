import { useLandmarkRatings } from '../../lib/useLandmarkRatings';
import { RATINGS_FLAGS, NO_RATINGS_TEXT, GOOGLE_EMPTY_TEXT, GOOGLE_SIGNED_OUT_TEXT, hasCommunity, hasRating } from '../../lib/ratingSources';
import { Skeleton } from '../Skeleton';
import GoogleRatingRow from './GoogleRatingRow';
import LandmarkHuntersRatingRow from './LandmarkHuntersRatingRow';

// The detail screen's "Ratings" section: one row per source with data, each
// in its own bordered box (Google requires its content set apart from other
// sources'). It always shows once it has loaded (owner, 2026-12-08: never a
// vanishing section). Google's part: its row when Google has a rating, else
// "No Google reviews yet" (GOOGLE_EMPTY_TEXT, the same as every other
// surface), "Sign in to see Google reviews" when you're signed out (nothing
// was asked), or a short note when its lookup failed. The Landmark Hunters
// row shows when the app's own users rated it; "No ratings yet" only when
// there's no Google answer to show and no Landmark Hunters row either. While
// Google loads, the Landmark Hunters row already shows, with a placeholder
// for Google's.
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
  const failed = done && !google && !!sources.failed;
  const signedOut = done && !google && !failed && !!sources.signedOut;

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
      {done && !google && !failed && (
        <p className="ratings-google-empty ratings-none" data-source={signedOut ? 'signedOut' : 'none'}>
          {signedOut ? GOOGLE_SIGNED_OUT_TEXT : GOOGLE_EMPTY_TEXT}
        </p>
      )}
      {lh && <LandmarkHuntersRatingRow agg={lhAgg} />}
      {/* A failed lookup shows only its note, never "No ratings yet" too. */}
      {failed && <p className="ratings-note ratings-failed">Google Maps ratings couldn't load. Try again later.</p>}
      {!loading && !done && !lh && <p className="ratings-empty ratings-none">{NO_RATINGS_TEXT}</p>}
    </div>
  );
}
