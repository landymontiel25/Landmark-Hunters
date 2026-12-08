import { useState, useRef, useEffect } from 'react';
import { usePlacePhoto } from '../lib/usePlacePhoto';
import { usePhotoSwap } from '../lib/usePhotoSwap';
import PlacePhotoCredit from './PlacePhotoCredit';
import CommonsCredit, { commonsCreditFor as creditFor } from './CommonsCredit';
import { placePhotoKey } from '../lib/placePhoto';
import { usePhotoAttempts } from '../lib/usePhotoAttempts';

// swipeable: renders a horizontal scroll-snap gallery with dot indicators
// when the landmark has more than one photo. Non-swipeable contexts (list
// rows, popups, itinerary stops) just show the first photo as a static
// thumbnail so swipe gestures there don't fight the surrounding scroll.
//
// myPhotos: the signed-in viewer's own check-in photo(s) for this landmark,
// if any -- put first, ahead of the landmark's regular photos, so your own
// shot becomes the cover picture just for you. onImageClick (if given) opens
// a photo full-screen instead of just displaying it inline.
//
// A photo that fails to load is dropped from the set (so a gallery never
// shows a broken-image icon); if none load, the colored category card shows
// instead. Photos shimmer softly until they arrive. A Wikimedia photo is
// tried once more through Special:FilePath before it counts as failed, and a
// full-size original loads that way from the start (2026-12-08: Wikimedia
// throttles hotlinked originals; usePhotoAttempts). Photos keep their stored
// URL for credits and the lightbox.
//
// With nothing stored, the landmark's `fallbackImage` -- an openly licensed
// photo of the street around it -- shows with its credit at once, while
// Google is still being asked (or is paused, or found nothing); a Google
// photo that arrives later fades in over it (2026-12-08: never blank). Only
// with no street photo either does it shimmer while Google is asked, and say
// "No photo yet" if Google has none. The street photo says what it is:
// "Street near <name>" to a screen reader, and "Nearby view · " ahead of its
// caption, or a small "Nearby" pill where there's no caption (sm, or no
// credit entry).
export default function LandmarkPostcard({ landmark, size = 'md', rotate = 'l', swipeable = false, myPhotos, onImageClick }) {
  // The landmark page's photo (lg) fills the width up to 640px by 460px
  // (owner, 2026-10-18: "make the picture bigger"). A phone can't go wider,
  // so there it grows taller instead (0.9 of its width).
  const dims =
    size === 'sm' ? { width: 150, height: 105 } : size === 'lg' ? { width: 640, height: 460 } : { width: 220, height: 150 };
  // Never wider than the page (minus its border), or a small phone scrolls sideways.
  if (size === 'lg') dims.height = `min(${dims.height}px, calc((100vw - 60px) * 0.9))`;
  dims.width = `min(${dims.width}px, calc(100vw - 60px))`;
  const attempts = usePhotoAttempts();
  const [loaded, setLoaded] = useState(() => new Set());
  const allImages = [...(myPhotos || []), ...(landmark.images || [])].filter((src) => !attempts.isFailed(src));
  const images = allImages.length ? allImages : null;
  // No photo of its own, or every one of them failed to load -> lazily try a
  // Google Places photo.
  const place = usePlacePhoto(landmark, { enabled: !images });
  const gallery = !!images && swipeable && images.length > 1;
  // The best photo there is right now: stored, else Google's, else the
  // street fallback; a better one swaps in without a blank frame.
  const fallback = landmark.fallbackImage;
  const fallbackOk = !!fallback && !attempts.isFailed(fallback);
  const googleUrl = !images && place.photo ? place.photo.url : null;
  const target = images?.[0] || googleUrl || (fallbackOk ? fallback : null);
  const usable = (src) => !attempts.isFailed(src) && (allImages.includes(src) || src === googleUrl || (src === fallback && fallbackOk));
  const swap = usePhotoSwap(placePhotoKey(landmark) || landmark.id || landmark.name, gallery ? null : target, usable);
  const shown = gallery ? images[0] : swap.shown;
  const isGoogle = !!shown && shown === googleUrl;
  const showFallback = !!shown && !isGoogle && shown === fallback && !allImages.includes(shown);
  const isStored = !!shown && !isGoogle && !showFallback;
  const fallbackCredit = showFallback && size !== 'sm' ? creditFor(landmark, fallback) : null;
  // The landmark page's photo (lg) is the first thing on it: loaded at once.
  const eager = size === 'lg';
  const loadAttrs = { loading: eager ? 'eager' : 'lazy', fetchPriority: eager ? 'high' : undefined };
  const [activeIdx, setActiveIdx] = useState(0);
  const scrollRef = useRef(null);
  // A dropped photo shrinks the set: keep the dot indicator in range and snap
  // the strip back to the (clamped) active slide so it never rests between slides.
  const shownIdx = Math.min(activeIdx, Math.max(0, (images?.length || 1) - 1));
  const imageCount = images?.length || 0;
  useEffect(() => {
    setActiveIdx((cur) => (cur > imageCount - 1 ? Math.max(0, imageCount - 1) : cur));
    const el = scrollRef.current;
    if (el && el.clientWidth) el.scrollLeft = Math.min(activeIdx, Math.max(0, imageCount - 1)) * el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageCount]);
  const imgProps = (src) => ({
    src: attempts.urlFor(src),
    className: `postcard-photo ${loaded.has(src) ? '' : 'img-loading'}`,
    onLoad: () => {
      setLoaded((cur) => new Set(cur).add(src));
      swap.onShownLoad(src);
    },
    onError: () => attempts.fail(src, attempts.urlFor(src)),
  });

  const handleScroll = (e) => {
    const idx = Math.round(e.target.scrollLeft / e.target.clientWidth);
    setActiveIdx(idx);
  };

  let body;
  if (gallery) {
    body = (
      <div className="postcard-gallery" style={{ width: dims.width, height: dims.height }}>
        <div className="postcard-gallery-scroll" ref={scrollRef} onScroll={handleScroll}>
          {images.map((src, i) => (
            <img
              key={src}
              alt={`${landmark.name} photo ${i + 1} of ${images.length}`}
              {...imgProps(src)}
              style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
              {...(i === 0 ? loadAttrs : { loading: 'lazy' })}
              onClick={onImageClick ? () => onImageClick(src) : undefined}
            />
          ))}
        </div>
        <div className="postcard-gallery-dots">
          {images.map((_, i) => (
            <span key={i} className={`postcard-gallery-dot ${i === shownIdx ? 'active' : ''}`} />
          ))}
        </div>
      </div>
    );
  } else if (isGoogle) {
    body = (
      <img
        src={place.photo.url}
        alt={landmark.name}
        className="postcard-photo"
        style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
        {...loadAttrs}
        referrerPolicy="no-referrer"
        onLoad={() => swap.onShownLoad(place.photo.url)}
        onClick={onImageClick ? () => onImageClick(place.photo.url) : undefined}
        onError={place.onError}
      />
    );
  } else if (shown) {
    body = (
      <img
        alt={showFallback ? `Street near ${landmark.name}` : landmark.name}
        {...imgProps(shown)}
        style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
        {...loadAttrs}
        onClick={onImageClick ? () => onImageClick(shown) : undefined}
      />
    );
  } else {
    // Only with no stored or street photo at all: a shimmer while Google is
    // asked, "No photo yet" once it has answered with none (a retry after a
    // pause still due included; a photo found then still shows).
    const none = place.missing || place.answered || !placePhotoKey(landmark);
    body = (
      <div
        ref={place.ref}
        className={`postcard-photo photo-tile ${none ? 'is-none' : 'is-pending'}`}
        style={{
          width: dims.width,
          height: dims.height,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {none && <span className="no-image-label">No photo yet</span>}
      </div>
    );
  }

  // The better photo, loading hidden over the one on screen until it can
  // fade in (usePhotoSwap). Decorative while it does.
  if (swap.incoming) {
    body = (
      <span className="postcard-swap">
        {body}
        <img
          src={swap.incoming === googleUrl ? swap.incoming : attempts.urlFor(swap.incoming)}
          alt=""
          aria-hidden="true"
          className={`postcard-photo photo-incoming ${swap.entering ? 'is-in' : ''}`}
          style={{ width: dims.width, height: dims.height }}
          loading="eager"
          decoding="async"
          referrerPolicy={swap.incoming === googleUrl ? 'no-referrer' : undefined}
          onLoad={swap.onIncomingLoad}
          onError={() => (swap.incoming === googleUrl ? place.onError() : attempts.fail(swap.incoming, attempts.urlFor(swap.incoming)))}
        />
      </span>
    );
  }

  return (
    <div className={`postcard ${rotate === 'r' ? 'rot-r' : ''}`}>
      {body}
      {isStored && size !== 'sm' && creditFor(landmark, gallery ? images[shownIdx] : shown) && (
        <CommonsCredit credit={creditFor(landmark, gallery ? images[shownIdx] : shown)} className="place-photo-credit-caption" />
      )}
      {fallbackCredit && (
        <span className="place-photo-credit place-photo-credit-caption">
          {'Nearby view · '}
          <CommonsCredit credit={fallbackCredit} className="place-photo-credit-inline" />
        </span>
      )}
      {showFallback && !fallbackCredit && (
        <span className="photo-nearby-pill" aria-hidden="true">
          Nearby
        </span>
      )}
      {isGoogle && <PlacePhotoCredit photo={place.photo} className="place-photo-credit-caption" />}
    </div>
  );
}

// Kept importable from here for existing callers.
export { CommonsCredit };
