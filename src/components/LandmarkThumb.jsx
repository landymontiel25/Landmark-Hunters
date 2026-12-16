import { useEffect, useMemo, useState } from 'react';
import { usePlacePhoto } from '../lib/usePlacePhoto';
import { usePhotoSwap } from '../lib/usePhotoSwap';
import PlacePhotoCredit from './PlacePhotoCredit';
import CommonsCredit, { commonsCreditFor } from './CommonsCredit';
import { isPermanentlyClosed } from '../lib/closedPlace';
import { placePhotoKey } from '../lib/placePhoto';
import { usePhotoAttempts } from '../lib/usePhotoAttempts';
import { photoFromPlace, photoFromSubject } from '../lib/photoFrom';
import { markPhotoSeen, revealPhoto, watchForReveal } from '../lib/maskReveal';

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
// arrives the tile shimmers, and says "No photo yet" if Google has none.
// Never a photo of the street or neighborhood around the place (owner,
// 2026-12-11: every photo must show the place itself; the old
// `fallbackImage` street photos are gone and never rendered). A stored
// Wikimedia Commons photo with a known author and license (imageCredits.js,
// or the landmark's own imageCredits) carries the same "Photo: <author>,
// <license>" credit as the postcard, as a small (c) badge on tiny tiles.
// priority: a first-screen tile; its photo loads at once, at high priority.
// creditPlacement="badge-top" is for tiles that lay their own text over the
// photo's bottom edge (the plan builder's city tiles): the Commons credit is
// always the (c) badge, in the top-right corner, clear of that text.
// A place closed for good wears a CLOSED band across its thumbnail.
// A ski run with no photo of its own shows its lift's (`photoFrom`, owner
// 2026-12-14), stored or Google's, credited "Photo: <lift> lift, by ..."
// (a caption, or the (c) badge's title on small tiles) and with the lift
// named in its alt text, so it never passes for the run.
// The first time a photo loads on screen it wipes in from the top
// (maskReveal.js, 260 ms); a swap keeps its crossfade, and a photo that
// loads off screen just appears. reveal={false}: no wipe, the photo just
// appears (the planner's city tiles, 2026-12-16: small, cached covers).
// storedOnly: only the stored photos, never Google's (the city tiles'
// covers ship with the app): no 12 s stall timeout, no Google lookup, and if
// every stored photo errors, the loading tint stays (never "No photo yet").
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

function Thumb({ landmark, size = 52, width, height, myPhoto, creditPlacement = 'strip', priority = false, reveal = true, storedOnly = false }) {
  const attempts = usePhotoAttempts();
  const [loaded, setLoaded] = useState(null);
  const [imgNode, setImgNode] = useState(null);
  const [onScreen, setOnScreen] = useState(null);
  // The place whose photo this tile shows: the landmark, or the lift a run
  // borrows from (photoFrom).
  const from = useMemo(() => photoFromPlace(landmark), [landmark]);
  const source = from || landmark;
  const subject = from ? photoFromSubject(from) : null;
  const stored = [myPhoto, ...(source.images || [])].filter(Boolean);
  const image = stored.find((src) => !attempts.isFailed(src));
  // Imported places look up their Google photo in lists too (owner,
  // 2026-11-08: photos must be there before you tap), and the server's
  // place-ID cache keeps repeat views off the Text Search quota
  // (docs/photos.md). Since 2026-11-15 also when every stored photo failed,
  // not only when there are none: no landmark is left on a placeholder when
  // Google has a photo.
  const place = usePlacePhoto(source, { enabled: !image && !storedOnly });
  // The tile's photo is also the hint that moves its lookup up the queue.
  useEffect(() => {
    if (imgNode) place.ref?.(imgNode);
    // place.ref is a state setter: stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgNode]);
  // On screen or not, for the first-load wipe.
  useEffect(() => watchForReveal(imgNode), [imgNode]);
  const w = width ?? size;
  const h = height ?? size;
  const style = { width: w, height: h };
  const fail = (src) => attempts.fail(src, attempts.urlFor(src));

  // The best photo there is right now: stored, else Google's. A better one
  // that arrives later swaps in over it (usePhotoSwap) without a blank frame.
  // Never a street or neighborhood photo (owner, 2026-12-11).
  const googleUrl = !image && place.photo ? place.photo.url : null;
  const target = image || googleUrl;
  const usable = (src) => !attempts.isFailed(src) && (stored.includes(src) || src === googleUrl);
  const swap = usePhotoSwap(placePhotoKey(landmark) || landmark.id || landmark.name, target, usable);
  const shown = swap.shown;
  const isGoogle = !!shown && shown === googleUrl;
  // The photo the stall timer watches: a stored one.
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
    if (!imgNode || !watched || NO_IO || priority || storedOnly) return undefined;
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
  }, [imgNode, watched, priority, storedOnly]);

  // A photo on screen still loading after 12 s (a stalled host) gives way to
  // its FilePath retry, then the next one, then Google's, so a row is never
  // a blank box (owner, 2026-11-14).
  useEffect(() => {
    if (storedOnly || !watched || loaded === watched || (!NO_IO && !priority && onScreen !== watched)) return undefined;
    const t = setTimeout(() => attempts.fail(watched, watchedUrl), STUCK_MS);
    return () => clearTimeout(t);
    // attempts.fail only sets state: stable in effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched, watchedUrl, loaded, onScreen, priority, storedOnly]);

  const alt = (src) => (subject && src !== myPhoto ? `${subject}, which serves ${landmark.name}` : landmark.name);
  const loading = priority ? 'eager' : 'lazy';
  const fetchPriority = priority ? 'high' : undefined;
  const onShownLoad = (src, e) => {
    if (reveal) revealPhoto(e?.currentTarget, src);
    else markPhotoSeen(src);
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
      onLoad={() => {
        markPhotoSeen(swap.incoming);
        swap.onIncomingLoad();
      }}
      onError={() => (swap.incoming === googleUrl ? place.onError() : fail(swap.incoming))}
    />
  );

  // A stored Commons photo with its credit.
  const credited = (src, img) => {
    const credit = commonsCreditFor(source, src);
    // A borrowed photo (not the viewer's own) names what it shows.
    const borrowed = subject && src !== myPhoto ? subject : null;
    // A tile with its own text over the bottom edge wears only the (c) badge.
    const badgeTop = creditPlacement === 'badge-top';
    if (!credit && !incoming && !borrowed) return img;
    return (
      <span className="landmark-thumb-wrap" style={style}>
        {img}
        {incoming}
        {credit &&
          (badgeTop ? (
            <CommonsCredit credit={credit} subject={borrowed} compact className="landmark-thumb-credit-top" />
          ) : w < 160 ? (
            <CommonsCredit credit={credit} subject={borrowed} compact />
          ) : (
            <>
              {/* A strip over the photo's bottom edge; where a screen shrinks a
                  big thumb to a small circle (route steps), the (c) badge
                  stands in for it (theme.css). */}
              <CommonsCredit credit={credit} subject={borrowed} className="landmark-thumb-credit" />
              <CommonsCredit credit={credit} subject={borrowed} compact className="landmark-thumb-credit-badge" />
            </>
          ))}
        {!credit && borrowed && w >= 160 && <span className="place-photo-credit landmark-thumb-credit">Photo: {borrowed}</span>}
      </span>
    );
  };

  if (isGoogle) {
    return (
      <span className="landmark-thumb-wrap" style={style}>
        <img
          ref={setImgNode}
          src={place.photo.url}
          alt={alt(place.photo.url)}
          className="landmark-thumb"
          style={style}
          loading={loading}
          fetchPriority={fetchPriority}
          decoding="async"
          width={w}
          height={h}
          referrerPolicy="no-referrer"
          onLoad={(e) => onShownLoad(place.photo.url, e)}
          onError={place.onError}
        />
        {incoming}
        <PlacePhotoCredit photo={place.photo} compact={w < 160} subject={subject} />
      </span>
    );
  }

  if (shown) {
    return credited(
      shown,
      <img
        ref={setImgNode}
        src={attempts.urlFor(shown)}
        alt={alt(shown)}
        className={`landmark-thumb ${loaded === shown ? '' : 'img-loading'}`}
        style={style}
        loading={loading}
        fetchPriority={fetchPriority}
        decoding="async"
        width={w}
        height={h}
        onLoad={(e) => onShownLoad(shown, e)}
        onError={() => fail(shown)}
      />
    );
  }

  // No category icon, ever (owner, 2026-11-16): a quiet shimmer while the
  // photo is on its way, and only when there's nothing at all to show (no
  // stored photo) and Google has none either, a plain "No photo yet".
  // 2026-12-15: a failure or a pause with a retry still due keeps the
  // shimmer (a real cap now pauses for minutes, not hours), so a busy
  // server never reads as "No photo yet".
  // The label only fits a tile 96px or wider. A width that isn't a number
  // ("100%", the planner's pick cards) fills its card, so it counts as wide;
  // before 2026-12-16 it never did, and a definite none there was a bare tile.
  const none = !storedOnly && (place.missing || !placePhotoKey(source));
  const wide = typeof w === 'number' ? w >= 96 : String(w).trim().endsWith('%') || !(parseFloat(w) < 96);
  return (
    <div ref={place.ref} className={`landmark-thumb landmark-thumb-fallback photo-tile ${none ? 'is-none' : 'is-pending'}`} style={style}>
      {none && wide && <span className="no-image-label">No photo yet</span>}
    </div>
  );
}
