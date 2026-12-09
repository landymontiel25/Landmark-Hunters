import { formatReviews } from '../../lib/ratingSources';
import GoogleAttribution from './GoogleAttribution';
import GoogleReviewExcerpts from './GoogleReviewExcerpts';
import { safeHref } from '../../lib/safeHref';

// One source row in the detail screen's Ratings section: Google's rating and
// count, then a few recent review excerpts (GoogleReviewExcerpts).
export default function GoogleRatingRow({ data }) {
  return (
    <div className="ratings-row ratings-row-google" data-source="google">
      <div className="ratings-row-head">
        <GoogleAttribution />
        <span className="ratings-score">
          <span className="ratings-star" aria-hidden="true">
            {'★'}
          </span>
          {data.rating.toFixed(1)}
        </span>
        <span className="ratings-count">({formatReviews(data.count)})</span>
      </div>
      <GoogleReviewExcerpts snippets={data.snippets} />
      <a className="ratings-see-all" href={safeHref(data.url)} target="_blank" rel="noopener noreferrer">
        See reviews
      </a>
    </div>
  );
}
