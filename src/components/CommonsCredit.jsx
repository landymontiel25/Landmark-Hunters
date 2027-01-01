import { IMAGE_CREDITS } from '../data/imageCredits';
import { safeHref } from '../lib/safeHref';

// Imported places carry their own credits; the catalog's live in IMAGE_CREDITS.
export const commonsCreditFor = (landmark, src) => (src && (IMAGE_CREDITS[src] || landmark?.imageCredits?.[src])) || null;

function commonsCreditText(credit, subject = null) {
  return `Photo: ${subject ? `${subject}, by ` : ''}${credit.author || 'Wikimedia Commons'}${credit.license ? `, ${credit.license}` : ''}`;
}

function openCredit(e, url) {
  // Often rendered inside a card-wide button (list rows, popups): don't
  // trigger that button, and open the page ourselves (a link nested in a
  // button isn't reliably followed), as PlacePhotoCredit does.
  e.stopPropagation();
  e.preventDefault();
  const href = safeHref(url);
  if (href) window.open(href, '_blank', 'noopener,noreferrer');
}

// "Photo: <author>, <license>" under a stored Wikimedia Commons photo; the
// author links to the file page and the license to its terms. `compact`
// (tiny thumbnails, like PlacePhotoCredit's) shows just a small (c) badge
// linking to the file page, whose title carries the full credit.
// subject: what the photo shows when it isn't the place itself (a ski run
// showing its lift, src/lib/photoFrom.js): "Photo: Thaynes lift, by <author>".
// note: what was changed, after the license ("..., CC BY 3.0, cropped").
export default function CommonsCredit({ credit, compact = false, className = '', subject = null, note = null }) {
  if (!credit) return null;
  if (compact) {
    const text = commonsCreditText(credit, subject);
    return (
      <a
        className={`place-photo-credit place-photo-credit-compact ${className}`}
        href={safeHref(credit.pageUrl)}
        target="_blank"
        rel="noopener noreferrer"
        title={text}
        aria-label={text}
        onClick={(e) => openCredit(e, credit.pageUrl)}
      >
        {'©'}
      </a>
    );
  }
  return (
    <span className={`place-photo-credit ${className}`}>
      Photo:{' '}
      {subject && `${subject}, by `}
      {credit.pageUrl ? (
        <a href={safeHref(credit.pageUrl)} target="_blank" rel="noopener noreferrer" onClick={(e) => openCredit(e, credit.pageUrl)}>
          {credit.author || 'Wikimedia Commons'}
        </a>
      ) : (
        credit.author || 'Wikimedia Commons'
      )}
      {credit.license && (
        <>
          {', '}
          {credit.licenseUrl ? (
            <a href={safeHref(credit.licenseUrl)} target="_blank" rel="noopener noreferrer" onClick={(e) => openCredit(e, credit.licenseUrl)}>
              {credit.license}
            </a>
          ) : (
            credit.license
          )}
        </>
      )}
      {note && `, ${note}`}
    </span>
  );
}
