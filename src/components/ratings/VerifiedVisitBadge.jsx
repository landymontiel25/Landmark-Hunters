import { isVerifiedVisit } from '../../lib/verifiedVisitSort';
import './VerifiedVisitBadge.css';
import { visitBadge } from '../../lib/visitProof';

// "Verified visit" on a rating or review: shown only when the review doc
// carries verifiedVisit === true, a field only the server writes (Admin SDK)
// when the author has a verified check-in at that place. Never worked out
// from anything else on the client (visited, presence, ratingOnly): no flag,
// no badge. Anything other than the boolean true (a "true" string, 1) shows
// nothing too.
// Its words follow the check-in radius (visitProof.js): "Checked in" while
// check-ins run on the honor system, "Verified visit" when the radius is on.
export default function VerifiedVisitBadge({ review, className = '', proven }) {
  if (!isVerifiedVisit(review)) return null;
  const label = visitBadge(proven);
  return (
    <span className={`verified-visit-badge${className ? ` ${className}` : ''}`} role="img" aria-label={label} data-verified-visit="true">
      <span aria-hidden="true">{'✓'} {label}</span>
    </span>
  );
}
