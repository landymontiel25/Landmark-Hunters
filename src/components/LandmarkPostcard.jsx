import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { usePlacePhoto } from '../lib/usePlacePhoto';
import { usePhotoSwap } from '../lib/usePhotoSwap';
import PlacePhotoCredit from './PlacePhotoCredit';
import CommonsCredit, { commonsCreditFor as creditFor } from './CommonsCredit';
import { heroMounted } from '../lib/viewTransition';
import { placePhotoKey } from '../lib/placePhoto';
import { usePhotoAttempts } from '../lib/usePhotoAttempts';
import NoPhotoTile from './NoPhotoTile';
import { markPhotoSeen, revealPhoto, watchForReveal } from '../lib/maskReveal';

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
// With nothing stored it shimmers while Google is asked, shows Google's photo
// of the place if it has one, and says "No photo yet" if not. Never a photo
// of the street or neighborhood around the place (owner, 2026-12-11: every
// photo must show the place itself; the old `fallbackImage` street photos
// are gone and never rendered).
//
// Only ever a photo of the place itself (audit 2026-12-31): a ski run no
// longer borrows its lift's photo, and a place on the Google denylist
// (googlePhotoBlocked.js) never shows Google's. With nothing to show, the
// designed "No photo yet" tile (NoPhotoTile), never a blank grey box.
//
// The hero photo wipes in from the top the first time it loads on screen
// (maskReveal.js, 260 ms); a swap keeps its crossfade, a gallery's other
// slides and a photo that loads off screen just appear. A hero that opens
// the lightbox fades in instead, so every part of it takes the tap.
export default function LandmarkPostcard({ landmark, size = 'md', rotate = 'l', swipeable = false, myPhotos, onImageClick, heroName }) {
  // Committed with the name: the view transition may capture the new
  // screen now (viewTransition.js waits for this).
  const heroElRef = useRef(null);
  useLayoutEffect(() => {
    if (heroName && heroElRef.current) heroMounted(heroName);
  }, [heroName]);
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
  // The landmark page's photo (lg) asks first, ahead of any list prefetch.
  const place = usePlacePhoto(landmark, { enabled: !images, priority: size === 'lg' });
  const gallery = !!images && swipeable && images.length > 1;
  // The best photo there is right now: stored, else Google's; a better one
  // swaps in without a blank frame.
  const googleUrl = !images && place.photo ? place.photo.url : null;
  const target = images?.[0] || googleUrl;
  const usable = (src) => !attempts.isFailed(src) && (allImages.includes(src) || src === googleUrl);
  const swap = usePhotoSwap(placePhotoKey(landmark) || landmark.id || landmark.name, gallery ? null : target, usable);
  const shown = gallery ? images[0] : swap.shown;
  const isGoogle = !!shown && shown === googleUrl;
  const isStored = !!shown && !isGoogle;
  // The landmark page's photo (lg) is the first thing on it: loaded at once.
  const eager = size === 'lg';
  const loadAttrs = { loading: eager ? 'eager' : 'lazy', fetchPriority: eager ? 'high' : undefined };
  // The hero photo's element, watched for being on screen (first-load wipe).
  const [heroNode, setHeroNode] = useState(null);
  useEffect(() => watchForReveal(heroNode), [heroNode]);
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
    onLoad: (e) => {
      revealPhoto(e.currentTarget, src, { tappable: !!onImageClick });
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
              ref={i === 0 ? setHeroNode : undefined}
              alt={`${landmark.name} photo ${i + 1} of ${images.length}`}
              {...imgProps(src)}
              style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
              {...(i === 0 ? loadAttrs : { loading: 'lazy' })}
              onClick={onImageClick ? (e) => onImageClick(src, e.currentTarget) : undefined}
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
        ref={setHeroNode}
        src={place.photo.url}
        alt={landmark.name}
        className="postcard-photo"
        style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
        {...loadAttrs}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          revealPhoto(e.currentTarget, place.photo.url, { tappable: !!onImageClick });
          swap.onShownLoad(place.photo.url);
        }}
        onClick={onImageClick ? (e) => onImageClick(place.photo.url, e.currentTarget) : undefined}
        onError={place.onError}
      />
    );
  } else if (shown) {
    body = (
      <img
        ref={setHeroNode}
        alt={landmark.name}
        {...imgProps(shown)}
        style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
        {...loadAttrs}
        onClick={onImageClick ? (e) => onImageClick(shown, e.currentTarget) : undefined}
      />
    );
  } else {
    // Only with no stored photo at all: a shimmer while Google is
    // asked (a retry still due included, 2026-12-15), the designed "No
    // photo yet" tile once it has answered with none (2026-12-31,
    // NoPhotoTile); a photo found later still shows.
    const none = place.missing || !placePhotoKey(landmark);
    const tileStyle = { width: dims.width, height: dims.height };
    body = none ? (
      <NoPhotoTile tileRef={place.ref} landmark={landmark} className="postcard-photo" style={tileStyle} name={size !== 'sm'} />
    ) : (
      <div ref={place.ref} className="postcard-photo photo-tile is-pending" style={tileStyle} />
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
          onLoad={() => {
            markPhotoSeen(swap.incoming);
            swap.onIncomingLoad();
          }}
          onError={() => (swap.incoming === googleUrl ? place.onError() : attempts.fail(swap.incoming, attempts.urlFor(swap.incoming)))}
        />
      </span>
    );
  }

  return (
    // heroName: the view-transition-name a tapped card's photo grows into.
    <div ref={heroElRef} className={`postcard ${rotate === 'r' ? 'rot-r' : ''}`} style={heroName ? { viewTransitionName: heroName } : undefined}>
      {body}
      {isStored && size !== 'sm' && creditFor(landmark, gallery ? images[shownIdx] : shown) && (
        <CommonsCredit credit={creditFor(landmark, gallery ? images[shownIdx] : shown)} className="place-photo-credit-caption" />
      )}
      {isGoogle && <PlacePhotoCredit photo={place.photo} className="place-photo-credit-caption" />}
    </div>
  );
}

// Kept importable from here for existing callers.
export { CommonsCredit };
