import { communityLabel, formatRatings, hasCommunity } from '../../lib/ratingSources';

// The app's own rating (landmark_ratings average) in the landmark page's
// Ratings section. `agg` is { avg, count } from RatingsContext; no network
// call. Each rating is a tier stored as stars (I loved it 5, Ok 3, Not for
// me 1), so the average is out of 5 and the note says how it's counted.
export default function LandmarkHuntersRatingRow({ agg }) {
  if (!hasCommunity(agg)) return null;
  return (
    <div className="ratings-row ratings-row-lh" data-source="landmarkHunters">
      <div className="ratings-row-head" role="img" aria-label={communityLabel(agg)}>
        <span className="ratings-source-name">Landmark Hunters</span>
        <span className="ratings-score">
          <span className="ratings-star">{'★'}</span>
          {agg.avg.toFixed(1)}
        </span>
        <span className="ratings-count">({formatRatings(agg.count)})</span>
      </div>
      <p className="ratings-note">Out of 5: I loved it counts as 5, Ok as 3, Not for me as 1.</p>
    </div>
  );
}
