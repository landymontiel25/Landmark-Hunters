import { useState, useRef, useEffect } from 'react';
import { usePlacePhoto } from '../lib/usePlacePhoto';
import PlacePhotoCredit from './PlacePhotoCredit';
import CommonsCredit, { commonsCreditFor as creditFor } from './CommonsCredit';
import { placePhotoKey } from '../lib/placePhoto';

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
// instead. Photos shimmer softly until they arrive.
//
// With nothing stored and a Google lookup settled on nothing (or one that
// can't run: no coordinates), the landmark's `fallbackImage` -- an openly
// licensed photo of the street around it -- shows with its credit; if that
// fails too, "No photo yet". It says what it is: "Street near <name>" to a
// screen reader, and "Nearby view · " ahead of its caption, or a small
// "Nearby" pill where there's no caption (sm, or no credit entry).
export default function LandmarkPostcard({ landmark, size = 'md', rotate = 'l', swipeable = false, myPhotos, onImageClick }) {
  // The landmark page's photo (lg) fills the width up to 640px by 460px
  // (owner, 2026-10-18: "make the picture bigger"). A phone can't go wider,
  // so there it grows taller instead (0.9 of its width).
  const dims =
    size === 'sm' ? { width: 150, height: 105 } : size === 'lg' ? { width: 640, height: 460 } : { width: 220, height: 150 };
  // Never wider than the page (minus its border), or a small phone scrolls sideways.
  if (size === 'lg') dims.height = `min(${dims.height}px, calc((100vw - 60px) * 0.9))`;
  dims.width = `min(${dims.width}px, calc(100vw - 60px))`;
  const [failed, setFailed] = useState(() => new Set());
  const [loaded, setLoaded] = useState(() => new Set());
  const allImages = [...(myPhotos || []), ...(landmark.images || [])].filter((src) => !failed.has(src));
  const images = allImages.length ? allImages : null;
  // No photo of its own, or every one of them failed to load -> lazily try a
  // Google Places photo.
  const place = usePlacePhoto(landmark, { enabled: !images });
  const fallback = landmark.fallbackImage;
  const fallbackFailed = !!fallback && failed.has(fallback);
  const showFallback = !images && !place.photo && !!fallback && !fallbackFailed && (place.missing || !placePhotoKey(landmark));
  const fallbackCredit = showFallback && size !== 'sm' ? creditFor(landmark, fallback) : null;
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
    className: `postcard-photo ${loaded.has(src) ? '' : 'img-loading'}`,
    onLoad: () => setLoaded((cur) => new Set(cur).add(src)),
    onError: () => setFailed((cur) => new Set(cur).add(src)),
  });

  const handleScroll = (e) => {
    const idx = Math.round(e.target.scrollLeft / e.target.clientWidth);
    setActiveIdx(idx);
  };

  let body;
  if (images && swipeable && images.length > 1) {
    body = (
      <div className="postcard-gallery" style={{ width: dims.width, height: dims.height }}>
        <div className="postcard-gallery-scroll" ref={scrollRef} onScroll={handleScroll}>
          {images.map((src, i) => (
            <img
              key={src}
              src={src}
              alt={`${landmark.name} photo ${i + 1} of ${images.length}`}
              {...imgProps(src)}
              style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
              loading="lazy"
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
  } else if (images) {
    body = (
      <img
        src={images[0]}
        alt={landmark.name}
        {...imgProps(images[0])}
        style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
        loading="lazy"
        onClick={onImageClick ? () => onImageClick(images[0]) : undefined}
      />
    );
  } else if (place.photo) {
    body = (
      <img
        src={place.photo.url}
        alt={landmark.name}
        className="postcard-photo"
        style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
        loading="lazy"
        referrerPolicy="no-referrer"
        onClick={onImageClick ? () => onImageClick(place.photo.url) : undefined}
        onError={place.onError}
      />
    );
  } else if (showFallback) {
    body = (
      <img
        src={fallback}
        alt={`Street near ${landmark.name}`}
        {...imgProps(fallback)}
        style={{ width: dims.width, height: dims.height, cursor: onImageClick ? 'zoom-in' : undefined }}
        loading="lazy"
        onClick={onImageClick ? () => onImageClick(fallback) : undefined}
      />
    );
  } else {
    body = (
      <div
        ref={place.ref}
        className={`postcard-photo photo-tile ${place.missing || fallbackFailed ? 'is-none' : 'is-pending'}`}
        style={{
          width: dims.width,
          height: dims.height,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {(place.missing || fallbackFailed) && <span className="no-image-label">No photo yet</span>}
      </div>
    );
  }

  return (
    <div className={`postcard ${rotate === 'r' ? 'rot-r' : ''}`}>
      {body}
      {images && size !== 'sm' && creditFor(landmark, images[shownIdx]) && <CommonsCredit credit={creditFor(landmark, images[shownIdx])} className="place-photo-credit-caption" />}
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
      {!images && place.photo && <PlacePhotoCredit photo={place.photo} className="place-photo-credit-caption" />}
    </div>
  );
}

// Kept importable from here for existing callers.
export { CommonsCredit };
