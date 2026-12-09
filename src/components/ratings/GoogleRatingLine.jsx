import { Skeleton } from '../Skeleton';
import { useLandmarkRatings } from '../../lib/useLandmarkRatings';
import { GOOGLE_EMPTY_TEXT, GOOGLE_FAILED_TEXT, GOOGLE_SIGNED_OUT_TEXT, formatReviews, googleLineProps, hasRating } from '../../lib/ratingSources';
import GoogleAttribution from './GoogleAttribution';
import './GoogleRatingLine.css';

// Google's line for a landmark, the same everywhere one shows (owner,
// 2026-12-08): "⭐ 4.6 (2,340 reviews) Google Maps", the rating never without
// its review count and always with Google's credit. While the lookup is on
// its way, a placeholder the size of the line (it never pops in or out);
// when Google has no rating, "No Google reviews yet"; when the lookup failed
// or was paused (or never answered), "Google Maps rating couldn't load";
// signed out, when nothing was asked, "Sign in to see Google reviews"
// (neither of those two says "No Google reviews yet", which would claim
// there are none). Never a made-up number. The Landmark Hunters average is its own
// line, next to this one where a screen shows it.
//
// google: { rating, count } or null. status: 'idle' or 'loading' (the
// placeholder), 'done' (the rating or the empty state), 'failed' (the
// couldn't-load line), 'signedOut' (the sign-in line), 'off' (nothing:
// no lookup for this place, e.g. a place found on the web). compact: one
// line at the meta size; when it's short of room the review count is cut
// with an ellipsis, never Google's credit (planner tiles, pick cards).

// True while a line is waiting on its answer.
const isLoading = (status) => status === 'idle' || status === 'loading';

export default function GoogleRatingLine({ google = null, status = 'done', compact = false, className = '', as: Tag = 'span', lineRef }) {
  if (status === 'off') return null;
  const cls = `google-rating-line${compact ? ' google-rating-line-compact' : ''}${className ? ` ${className}` : ''}`;
  const rated = !isLoading(status) && hasRating(google) ? google : null;
  if (rated) {
    return (
      <Tag ref={lineRef} className={cls} data-source="google">
        {/* Spaces between the parts read "⭐ 4.6 (2,340 reviews) Google Maps"
            as text; the flex gap does the spacing on screen. */}
        <span className="google-rating-star" aria-hidden="true">
          {'⭐'}
        </span>{' '}
        <strong className="google-rating-score">{rated.rating.toFixed(1)}</strong>{' '}
        <span className="ratings-count">({formatReviews(rated.count)})</span> <GoogleAttribution />
      </Tag>
    );
  }
  if (isLoading(status)) {
    return (
      <Tag ref={lineRef} className={`${cls} google-rating-pending`} data-source="pending">
        <span className="visually-hidden">Loading Google Maps rating</span>
        <Skeleton width={compact ? 110 : 140} height={12} />
      </Tag>
    );
  }
  const [source, text] = status === 'signedOut' ? ['signedOut', GOOGLE_SIGNED_OUT_TEXT] : status === 'failed' ? ['failed', GOOGLE_FAILED_TEXT] : ['none', GOOGLE_EMPTY_TEXT];
  return (
    <Tag ref={lineRef} className={`${cls} ratings-none`} data-source={source}>
      <span className="google-rating-text">{text}</span>
    </Tag>
  );
}

// One landmark's line that looks itself up (a stop card, a map popup, a
// Mapr reply's card). lazy: wait until it's near the screen.
export function LandmarkGoogleRatingLine({ landmark, lazy = true, enabled = true, ...rest }) {
  const result = useLandmarkRatings(landmark, { lazy, enabled });
  return <GoogleRatingLine {...rest} {...googleLineProps(result)} lineRef={result.ref} />;
}
