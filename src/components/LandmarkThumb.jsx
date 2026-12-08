import { useEffect, useState } from 'react';
import { usePlacePhoto } from '../lib/usePlacePhoto';
import PlacePhotoCredit from './PlacePhotoCredit';
import CommonsCredit, { commonsCreditFor } from './CommonsCredit';
import { isPermanentlyClosed } from '../lib/closedPlace';
import { placePhotoKey } from '../lib/placePhoto';

// Compact, non-swipeable thumbnail for dense contexts (list rows, itinerary
// stops, map popups) where the decorative postcard frame doesn't fit.
//
// myPhoto: the signed-in viewer's own check-in photo for this landmark, if
// any -- shown instead of the landmark's default photo, just for them.
//
// A photo that fails to load (deleted upload, dead link, offline) falls
// through to the next one, then to Google's photo -- never the browser's
// broken-image icon or a category icon. It shimmers softly while loading.
//
// A landmark with no photo left to show (none stored, or every one failed)
// lazily asks for a Google Places photo once the tile scrolls into view (see
// docs/photos.md), shown with its required "Photo: <author> via Google Maps"
// credit; only when Google has none too does the colored tile stay. A stored
// Wikimedia Commons photo with a known author and license (imageCredits.js,
// or the landmark's own imageCredits) carries the same "Photo: <author>,
// <license>" credit as the postcard, as a small (c) badge on tiny tiles.
// A landmark with nothing stored whose Google lookup has settled on nothing
// (or can't run: no coordinates) shows its `fallbackImage`, an openly
// licensed photo of the street around it, credited the same way; if that
// fails too, "No photo yet". It never shows while the lookup is pending.
// A place closed for good wears a CLOSED band across its thumbnail.
export default function LandmarkThumb(props) {
  if (!isPermanentlyClosed(props.landmark)) return <Thumb {...props} />;
  return (
    <span className="landmark-thumb-wrap">
      <Thumb {...props} />
      <span className="landmark-thumb-closed">CLOSED</span>
    </span>
  );
}

// How long a photo on screen may stall before the next one is tried.
const STUCK_MS = 12000;
// No IntersectionObserver (old browsers, tests): every photo counts as on screen.
const NO_IO = typeof IntersectionObserver === 'undefined';

function Thumb({ landmark, size = 52, width, height, myPhoto }) {
  const [failed, setFailed] = useState(() => new Set());
  const [loaded, setLoaded] = useState(null);
  const [imgNode, setImgNode] = useState(null);
  const [onScreen, setOnScreen] = useState(null);
  const image = [myPhoto, ...(landmark.images || [])].find((src) => src && !failed.has(src));
  // Imported places look up their Google photo in lists too (owner,
  // 2026-11-08: photos must be there before you tap). Only tiles on or near
  // the screen ask (usePlacePhoto), and the server's place-ID cache keeps
  // repeat views off the Text Search quota (docs/photos.md). Since
  // 2026-11-15 also when every stored photo failed, not only when there are
  // none: no landmark is left on a placeholder when Google has a photo.
  const place = usePlacePhoto(landmark, { enabled: !image });
  const w = width ?? size;
  const h = height ?? size;
  const style = { width: w, height: h };

  // A lazy photo isn't requested until it nears the screen, so the stall
  // timer starts only once it's there (owner, 2026-11-15). Before, the 8 s
  // ran from the moment the row rendered: photos further down a list or an
  // itinerary timed out before the browser ever asked for them, one by one,
  // and the card fell back to an icon (Bayfront Park, Zoo Miami, Hard Rock
  // Stadium all have photos).
  useEffect(() => {
    if (!imgNode || !image || NO_IO) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setOnScreen(image);
          io.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    io.observe(imgNode);
    return () => io.disconnect();
  }, [imgNode, image]);

  // A photo on screen still loading after 12 s (a stalled host) gives way to
  // the next one, then Google's, so a row is never a blank box (owner,
  // 2026-11-14).
  useEffect(() => {
    if (!image || loaded === image || (!NO_IO && onScreen !== image)) return undefined;
    const t = setTimeout(() => setFailed((cur) => new Set(cur).add(image)), STUCK_MS);
    return () => clearTimeout(t);
  }, [image, loaded, onScreen]);

  // A stored Commons photo, or the street fallback, with its credit.
  const credited = (src, img) => {
    const credit = commonsCreditFor(landmark, src);
    if (!credit) return img;
    return (
      <span className="landmark-thumb-wrap" style={style}>
        {img}
        {w < 160 ? (
          <CommonsCredit credit={credit} compact />
        ) : (
          <>
            {/* A strip over the photo's bottom edge; where a screen shrinks a
                big thumb to a small circle (route steps), the (c) badge
                stands in for it (theme.css). */}
            <CommonsCredit credit={credit} className="landmark-thumb-credit" />
            <CommonsCredit credit={credit} compact className="landmark-thumb-credit-badge" />
          </>
        )}
      </span>
    );
  };

  if (image) {
    return credited(
      image,
      <img
        ref={setImgNode}
        src={image}
        alt={landmark.name}
        className={`landmark-thumb ${loaded === image ? '' : 'img-loading'}`}
        style={style}
        loading="lazy"
        decoding="async"
        width={w}
        height={h}
        onLoad={() => setLoaded(image)}
        onError={() => setFailed((cur) => new Set(cur).add(image))}
      />
    );
  }

  if (place.photo) {
    return (
      <span className="landmark-thumb-wrap" style={style}>
        <img
          src={place.photo.url}
          alt={landmark.name}
          className="landmark-thumb"
          style={style}
          loading="lazy"
          decoding="async"
          width={w}
          height={h}
          referrerPolicy="no-referrer"
          onError={place.onError}
        />
        <PlacePhotoCredit photo={place.photo} compact={w < 160} />
      </span>
    );
  }

  // Google has settled on nothing (or can't be asked): the street around it.
  const fallback = landmark.fallbackImage;
  const fallbackFailed = !!fallback && failed.has(fallback);
  if (fallback && !fallbackFailed && (place.missing || !placePhotoKey(landmark))) {
    return credited(
      fallback,
      <img
        src={fallback}
        alt={landmark.name}
        className={`landmark-thumb ${loaded === fallback ? '' : 'img-loading'}`}
        style={style}
        loading="lazy"
        decoding="async"
        width={w}
        height={h}
        onLoad={() => setLoaded(fallback)}
        onError={() => setFailed((cur) => new Set(cur).add(fallback))}
      />
    );
  }

  // No category icon, ever (owner, 2026-11-16): a quiet shimmer while the
  // photo is on its way, and only if neither Wikimedia nor Google has one,
  // a plain "No photo yet".
  return (
    <div ref={place.ref} className={`landmark-thumb landmark-thumb-fallback photo-tile ${place.missing || fallbackFailed ? 'is-none' : 'is-pending'}`} style={style}>
      {(place.missing || fallbackFailed) && w >= 96 && <span className="no-image-label">No photo yet</span>}
    </div>
  );
}
