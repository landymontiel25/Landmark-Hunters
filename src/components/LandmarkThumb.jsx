import { useEffect, useState } from 'react';
import { usePlacePhoto } from '../lib/usePlacePhoto';
import { usePhotoSwap } from '../lib/usePhotoSwap';
import PlacePhotoCredit from './PlacePhotoCredit';
import CommonsCredit, { commonsCreditFor } from './CommonsCredit';
import { isPermanentlyClosed } from '../lib/closedPlace';
import { placePhotoKey } from '../lib/placePhoto';
import { usePhotoAttempts } from '../lib/usePhotoAttempts';

// Compact, non-swipeable thumbnail for dense contexts (list rows, itinerary
// stops, map popups) where the decorative postcard frame doesn't fit.
//
// myPhoto: the signed-in viewer's own check-in photo for this landmark, if
// any -- shown instead of the landmark's default photo, just for them.
//
// A photo that fails to load (deleted upload, dead link, offline) falls
// through to the next one, then to Google's photo -- never the browser's
// broken-image icon or a category icon. It shimmers softly while loading.
// A Wikimedia photo is tried once more through Special:FilePath first, and a
// full-size original is loaded that way from the start (2026-12-08:
// Wikimedia throttles hotlinked originals; usePhotoAttempts).
//
// A landmark with no photo left to show (none stored, or every one failed)
// asks for a Google Places photo as soon as it renders (see docs/photos.md),
// shown with its required "Photo: <author> via Google Maps" credit. Until it
// arrives (or when Google is paused or has none), the landmark's
// `fallbackImage` shows: an openly licensed photo of the street around it,
// credited the same way, so the tile is never blank; a Google photo that
// arrives later fades in over it. A stored Wikimedia Commons photo with a
// known author and license (imageCredits.js, or the landmark's own
// imageCredits) carries the same "Photo: <author>, <license>" credit as the
// postcard, as a small (c) badge on tiny tiles. Only a landmark with nothing
// stored and no street fallback shimmers while Google is asked, and says
// "No photo yet" if Google has none. The street photo says what it is:
// "Street near <name>" to a screen reader, and "Nearby view · " ahead of its
// credit, or a small "Nearby" pill where the credit is only a badge; tiles
// under 96px say it only in their alt text.
// priority: a first-screen tile; its photo loads at once, at high priority.
// creditPlacement="badge-top" is for tiles that lay their own text over the
// photo's bottom edge (the plan builder's city tiles): the Commons credit is
// always the (c) badge, in the top-right corner, clear of that text.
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
// Smallest tile that shows the "Nearby" cue on a street fallback photo.
const NEARBY_MIN = 96;

function Thumb({ landmark, size = 52, width, height, myPhoto, creditPlacement = 'strip', priority = false }) {
  const attempts = usePhotoAttempts();
  const [loaded, setLoaded] = useState(null);
  const [imgNode, setImgNode] = useState(null);
  const [onScreen, setOnScreen] = useState(null);
  const stored = [myPhoto, ...(landmark.images || [])].filter(Boolean);
  const image = stored.find((src) => !attempts.isFailed(src));
  // Imported places look up their Google photo in lists too (owner,
  // 2026-11-08: photos must be there before you tap), and the server's
  // place-ID cache keeps repeat views off the Text Search quota
  // (docs/photos.md). Since 2026-11-15 also when every stored photo failed,
  // not only when there are none: no landmark is left on a placeholder when
  // Google has a photo.
  const place = usePlacePhoto(landmark, { enabled: !image });
  // The tile's photo is also the hint that moves its lookup up the queue.
  useEffect(() => {
    if (imgNode) place.ref?.(imgNode);
    // place.ref is a state setter: stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgNode]);
  const w = width ?? size;
  const h = height ?? size;
  const style = { width: w, height: h };
  const fail = (src) => attempts.fail(src, attempts.urlFor(src));

  // The best photo there is right now (2026-12-08): stored, else Google's,
  // else the street around it, shown while Google is still being asked (or
  // is paused, or found nothing). A Google photo that arrives later swaps in
  // over it (usePhotoSwap), so the tile is never blank while it waits.
  const fallback = landmark.fallbackImage;
  const fallbackOk = !!fallback && !attempts.isFailed(fallback);
  const googleUrl = !image && place.photo ? place.photo.url : null;
  const target = image || googleUrl || (fallbackOk ? fallback : null);
  const usable = (src) => !attempts.isFailed(src) && (stored.includes(src) || src === googleUrl || (src === fallback && fallbackOk));
  const swap = usePhotoSwap(placePhotoKey(landmark) || landmark.id || landmark.name, target, usable);
  const shown = swap.shown;
  const isGoogle = !!shown && shown === googleUrl;
  const isFallback = !!shown && !isGoogle && shown === fallback && !stored.includes(shown);
  // The photo the stall timer watches: a stored one or the street fallback.
  const watched = isGoogle ? null : shown;
  // The URL it is loading now: a retry through FilePath restarts the timer.
  const watchedUrl = watched ? attempts.urlFor(watched) : null;

  // A lazy photo isn't requested until it nears the screen, so the stall
  // timer starts only once it's there (owner, 2026-11-15). Before, the 8 s
  // ran from the moment the row rendered: photos further down a list or an
  // itinerary timed out before the browser ever asked for them, one by one,
  // and the card fell back to an icon (Bayfront Park, Zoo Miami, Hard Rock
  // Stadium all have photos). A first-screen photo (priority) loads at once,
  // so its timer starts at once too.
  useEffect(() => {
    if (!imgNode || !watched || NO_IO || priority) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setOnScreen(watched);
          io.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    io.observe(imgNode);
    return () => io.disconnect();
  }, [imgNode, watched, priority]);

  // A photo on screen still loading after 12 s (a stalled host) gives way to
  // its FilePath retry, then the next one, then Google's or the street
  // fallback, so a row is never a blank box (owner, 2026-11-14).
  useEffect(() => {
    if (!watched || loaded === watched || (!NO_IO && !priority && onScreen !== watched)) return undefined;
    const t = setTimeout(() => attempts.fail(watched, watchedUrl), STUCK_MS);
    return () => clearTimeout(t);
    // attempts.fail only sets state: stable in effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched, watchedUrl, loaded, onScreen, priority]);

  const loading = priority ? 'eager' : 'lazy';
  const fetchPriority = priority ? 'high' : undefined;
  const onShownLoad = (src) => {
    setLoaded(src);
    swap.onShownLoad(src);
  };

  // The better photo, loading hidden over the one on screen until it can
  // fade in. Decorative while it does: the shown photo carries the alt text.
  const incoming = swap.incoming && (
    <img
      key="incoming"
      src={swap.incoming === googleUrl ? swap.incoming : attempts.urlFor(swap.incoming)}
      alt=""
      aria-hidden="true"
      className={`landmark-thumb photo-incoming ${swap.entering ? 'is-in' : ''}`}
      style={style}
      loading="eager"
      decoding="async"
      width={w}
      height={h}
      referrerPolicy={swap.incoming === googleUrl ? 'no-referrer' : undefined}
      onLoad={swap.onIncomingLoad}
      onError={() => (swap.incoming === googleUrl ? place.onError() : fail(swap.incoming))}
    />
  );

  // A stored Commons photo, or the street fallback (nearby), with its credit.
  const credited = (src, img, nearby = false) => {
    const credit = commonsCreditFor(landmark, src);
    // A tile with its own text over the bottom edge wears only the (c) badge.
    const badgeTop = creditPlacement === 'badge-top';
    // The credit strip says "Nearby view"; where there's no strip, a pill does.
    const pill = nearby && w >= NEARBY_MIN && (!credit || badgeTop || w < 160);
    if (!credit && !pill && !incoming) return img;
    return (
      <span className="landmark-thumb-wrap" style={style}>
        {img}
        {incoming}
        {pill && (
          <span className="photo-nearby-pill" aria-hidden="true">
            Nearby
          </span>
        )}
        {credit &&
          (badgeTop ? (
            <CommonsCredit credit={credit} compact className="landmark-thumb-credit-top" />
          ) : w < 160 ? (
            <CommonsCredit credit={credit} compact />
          ) : (
            <>
              {/* A strip over the photo's bottom edge; where a screen shrinks a
                  big thumb to a small circle (route steps), the (c) badge
                  stands in for it (theme.css). */}
              {nearby ? (
                <span className="place-photo-credit landmark-thumb-credit">
                  {'Nearby view · '}
                  <CommonsCredit credit={credit} className="place-photo-credit-inline" />
                </span>
              ) : (
                <CommonsCredit credit={credit} className="landmark-thumb-credit" />
              )}
              <CommonsCredit credit={credit} compact className="landmark-thumb-credit-badge" />
            </>
          ))}
      </span>
    );
  };

  if (isGoogle) {
    return (
      <span className="landmark-thumb-wrap" style={style}>
        <img
          ref={setImgNode}
          src={place.photo.url}
          alt={landmark.name}
          className="landmark-thumb"
          style={style}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding="async"
          width={w}
          height={h}
          referrerPolicy="no-referrer"
          onLoad={() => onShownLoad(place.photo.url)}
          onError={place.onError}
        />
        {incoming}
        <PlacePhotoCredit photo={place.photo} compact={w < 160} />
      </span>
    );
  }

  if (shown) {
    return credited(
      shown,
      <img
        ref={setImgNode}
        src={attempts.urlFor(shown)}
        alt={isFallback ? `Street near ${landmark.name}` : landmark.name}
        className={`landmark-thumb ${loaded === shown ? '' : 'img-loading'}`}
        style={style}
        loading={loading}
        fetchPriority={fetchPriority}
        decoding="async"
        width={w}
        height={h}
        onLoad={() => onShownLoad(shown)}
        onError={() => fail(shown)}
      />,
      isFallback
    );
  }

  // No category icon, ever (owner, 2026-11-16): a quiet shimmer while the
  // photo is on its way, and only when there's nothing at all to show (no
  // stored photo, no street fallback) and Google has none either, a plain
  // "No photo yet". The shimmer stops once Google has answered, even while
  // a retry after a pause is due (2026-12-08: a tile waiting out Google's
  // daily cap shimmered for hours); a photo it finds later still shows.
  const none = place.missing || place.answered || !placePhotoKey(landmark);
  return (
    <div ref={place.ref} className={`landmark-thumb landmark-thumb-fallback photo-tile ${none ? 'is-none' : 'is-pending'}`} style={style}>
      {none && w >= 96 && <span className="no-image-label">No photo yet</span>}
    </div>
  );
}
