import { isVerifiedVisit } from '../../lib/verifiedVisitSort';
import './VerifiedVisitBadge.css';

// "Verified visit" on a rating or review: shown only when the review doc
// carries verifiedVisit === true, a field only the server writes (Admin SDK)
// when the author has a verified check-in at that place. Never worked out
// from anything else on the client (visited, presence, ratingOnly): no flag,
// no badge. Anything other than the boolean true (a "true" string, 1) shows
// nothing too.
export default function VerifiedVisitBadge({ review, className = '' }) {
  if (!isVerifiedVisit(review)) return null;
  return (
    <span className={`verified-visit-badge${className ? ` ${className}` : ''}`} role="img" aria-label="Verified visit" data-verified-visit="true">
      <span aria-hidden="true">{'✓'} Verified visit</span>
    </span>
  );
}
