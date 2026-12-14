import { safeHref } from '../lib/safeHref';
// "Photo: <author> via Google Maps" credit that Google Maps Platform requires
// wherever a Places photo is shown. The author name links to their Google
// Maps profile. `compact` (tiny thumbnails) shows just a small (c) badge whose
// link/title carries the full credit; use the full form wherever there's room.
// subject: what the photo shows when it isn't the place itself (a ski run
// showing its lift, src/lib/photoFrom.js): "Photo: Thaynes lift, by <author>
// via Google Maps".
export function creditText(photo, subject = null) {
  const names = (photo?.attributions || []).map((a) => a.name).filter(Boolean);
  return `Photo: ${subject ? `${subject}, by ` : ''}${names.length ? names.join(', ') : 'Google Maps contributor'} via Google Maps`;
}

function openAuthor(e, uri) {
  // Often rendered inside a card-wide button: don't trigger that button, and
  // open the profile ourselves (a link nested in a button isn't reliably followed).
  e.stopPropagation();
  e.preventDefault();
  const href = safeHref(uri);
  if (href) window.open(href, '_blank', 'noopener,noreferrer');
}

export default function PlacePhotoCredit({ photo, compact = false, className = '', subject = null }) {
  if (!photo) return null;
  // A photo a user chose to share carries no Google credit.
  if (photo.community) {
    if (compact) return null;
    return <span className={`place-photo-credit ${className}`}>{subject ? `Photo: ${subject}, shared by a Landmark Hunters user` : 'Photo shared by a Landmark Hunters user'}</span>;
  }
  const first = photo.attributions?.[0];
  const text = creditText(photo, subject);
  if (compact) {
    return (
      <a
        className={`place-photo-credit place-photo-credit-compact ${className}`}
        href={safeHref(first?.uri)}
        target="_blank"
        rel="noopener noreferrer"
        title={text}
        aria-label={text}
        onClick={(e) => openAuthor(e, first?.uri)}
      >
        {'©'}
      </a>
    );
  }
  return (
    <span className={`place-photo-credit ${className}`}>
      Photo:{' '}
      {subject && `${subject}, by `}
      {(photo.attributions || []).length === 0 && 'Google Maps contributor'}
      {(photo.attributions || []).map((a, i) => (
        <span key={`${a.name}-${i}`}>
          {i > 0 && ', '}
          {a.uri ? (
            <a href={safeHref(a.uri)} target="_blank" rel="noopener noreferrer" onClick={(e) => openAuthor(e, a.uri)}>
              {a.name}
            </a>
          ) : (
            a.name
          )}
        </span>
      ))}{' '}
      via Google Maps
    </span>
  );
}
