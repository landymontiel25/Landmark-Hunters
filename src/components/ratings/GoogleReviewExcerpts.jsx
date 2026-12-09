import { safeHref } from '../../lib/safeHref';
import { MAX_SNIPPETS } from '../../lib/ratingSources';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// A few recent Google reviews under the Google row (owner, 2026-12-08: a few,
// not a feed). The server sends the newest 3; MAX_SNIPPETS caps it again in
// case.

// Google's rules for reviews: name, photo and profile link of each author; a
// link to the review on Google Maps; a note on how reviews are ordered; the
// visit date for places in France (Google sends it only then). Nothing here
// is stored: the reviews come fresh from api/landmark-ratings.js.
export default function GoogleReviewExcerpts({ snippets }) {
  const list = Array.isArray(snippets) ? snippets.slice(0, MAX_SNIPPETS) : [];
  if (!list.length) return null;
  return (
    <>
      <ul className="ratings-snippets">
        {list.map((s, i) => (
          <li key={i} className="ratings-snippet">
            <div className="ratings-snippet-head">
              <a className="ratings-author" href={safeHref(s.authorUrl || s.url)} target="_blank" rel="noopener noreferrer">
                {s.authorPhotoUrl && <img src={s.authorPhotoUrl} alt="" className="ratings-avatar" referrerPolicy="no-referrer" />}
                <span>{s.author}</span>
              </a>
              {typeof s.rating === 'number' && <Stars rating={s.rating} />}
              {s.when && <span className="ratings-when">{s.when}</span>}
            </div>
            <q className="ratings-quote">{s.text}</q>
            <div className="ratings-snippet-foot">
              {s.visitDate && (
                <span className="ratings-when">
                  Visited {s.visitDate.month ? `${MONTHS[s.visitDate.month - 1]} ` : ''}
                  {s.visitDate.year}
                </span>
              )}
              {s.translated && <span className="ratings-when">Translated by Google</span>}
              <a className="ratings-review-link" href={safeHref(s.url)} target="_blank" rel="noopener noreferrer">
                Read on Google Maps
              </a>
            </div>
          </li>
        ))}
      </ul>
      <p className="ratings-note">
        Newest of Google&apos;s most relevant reviews. Google doesn&apos;t verify reviews.{' '}
        <a href="https://support.google.com/contributionpolicy/answer/7422880" target="_blank" rel="noopener noreferrer">
          Learn more
        </a>
      </p>
    </>
  );
}

// The reviewer's stars, read as one image: "Rated 4 out of 5".
function Stars({ rating }) {
  const n = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <span className="ratings-snippet-stars" role="img" aria-label={`Rated ${n} out of 5`}>
      <span aria-hidden="true">{'★'.repeat(n)}</span>
      <span aria-hidden="true" className="ratings-snippet-stars-off">
        {'★'.repeat(5 - n)}
      </span>
    </span>
  );
}
