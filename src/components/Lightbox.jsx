import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PlacePhotoCredit from './PlacePhotoCredit';
import CommonsCredit from './CommonsCredit';
import { Spring, SPRING, edgeResist, prefersReducedMotion } from '../lib/fluidSpring';
import { closeTarget, flipClip, flipTransform, mixView, viewTransform } from '../lib/lightboxFlip';

// Full-screen photo viewer: solid black, above everything (header and nav
// hidden), and the page behind it can't scroll while it's open. Pinch to zoom
// in and out (owner, 2026-11-18), drag to look around once zoomed, double-tap
// to zoom in or back out. The ✕ closes it; so does a tap beside the photo
// while it isn't zoomed. `credit` is a Google photo's { attributions } (its
// "via Google Maps" line has to show wherever the photo does);
// `commonsCredit` is a stored Wikimedia Commons photo's credit (CommonsCredit),
// shown as its "Photo: <author>, <license>" line.
//
// It opens by growing out of the thumbnail that was tapped (`origin`: that
// element, or a DOMRect) and closes by flying back into it if it's still on
// screen, else it fades (design-language §8, "Expand the same element").
// One spring (damping 1, response 0.34) carries the photo and the black
// behind it; a close or reopen mid-flight turns it around from where it is.
// Closing never blocks a tap: the page is back at once and the photo on its
// way home takes no touches. Reduce Motion: a 150 ms opacity crossfade.

export const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;
// A finger that moves less than this is a tap, not a drag.
const TAP_SLOP = 10;

// Past a bound the photo follows the fingers less and less (Apple's rubber
// band, the shared fluidSpring curve), so the edge reads as "nothing more
// here", not a hard stop. With Reduce Motion it is a hard stop.
function rubber(value, min, max, dim) {
  if (value < min) return min - edgeResist(min - value, dim);
  if (value > max) return max + edgeResist(value - max, dim);
  return value;
}

const FADE_MS = 150;

// Where the thumbnail is now: an element is measured each time (it may have
// moved or left the page), a rect is taken as given.
function originRect(origin) {
  if (!origin) return null;
  if (typeof origin.getBoundingClientRect === 'function') return origin.isConnected === false ? null : origin.getBoundingClientRect();
  return origin;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export default function Lightbox({ src, alt = 'Photo', credit = null, commonsCredit = null, origin = null, onClose }) {
  // A photo that can't load says so in words instead of a broken-image icon
  // on a black screen.
  const [failedSrc, setFailedSrc] = useState(null);
  // Bumped by Try again: a new key remounts the <img>, so it asks again.
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Held in a ref so a parent passing a fresh inline onClose each render
  // doesn't tear down and re-lock the page (and jump the scroll) every time.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // The photo's place: scale and offset (px from centered). `settling` turns
  // on the CSS spring for the animated moves (release, double tap).
  const [view, setView] = useState({ s: 1, x: 0, y: 0, settling: false });
  const viewRef = useRef(view);
  viewRef.current = view;
  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const gesture = useRef({ pointers: new Map(), start: null, moved: false, lastTap: 0 });

  // Lock the page: iOS ignores overflow:hidden on body, so pin the body
  // in place at the current scroll offset and put it back on close.
  // ('lightbox-open' says a lightbox is up, for modalA11y. The header and tab
  // bar are hidden by 'lightbox-covered' instead, only while the photo fully
  // covers the page: hiding the sticky header reflows the page 76 px, which
  // the flight to and from the thumbnail must never see.)
  useEffect(() => {
    if (!src) return;
    const y = window.scrollY;
    const { position, top, width, overflow } = document.body.style;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${y}px`;
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
    document.body.classList.add('lightbox-open');
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current?.();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.position = position;
      document.body.style.top = top;
      document.body.style.width = width;
      document.body.style.overflow = overflow;
      document.body.classList.remove('lightbox-open', 'lightbox-covered');
      window.removeEventListener('keydown', onKey);
      window.scrollTo(0, y);
    };
  }, [src]);

  // What's on screen: the open photo, or one on its way back after src went
  // away (closing). Its words and thumbnail are kept for the trip home.
  const last = useRef({ alt, credit, commonsCredit, origin });
  if (src) last.current = { alt, credit, commonsCredit, origin };
  const [shownSrc, setShownSrc] = useState(src);
  const [closing, setClosing] = useState(false);
  if (src && src !== shownSrc) {
    // A new photo starts unzoomed.
    setShownSrc(src);
    setView({ s: 1, x: 0, y: 0, settling: false });
    setClosing(false);
  } else if (src && closing) {
    // Opened again on its way out: it turns around.
    setClosing(false);
  } else if (!src && shownSrc && !closing) {
    setClosing(true);
  }

  const rootRef = useRef(null);
  // The open/close flight: p 0 (at the thumbnail, nothing behind) to 1
  // (centered, black behind). from: the photo's place at p 0 (null: no
  // thumbnail to grow from, so it fades); end: its place at p 1.
  // clip: flipClip for `from`. open: heading for (or at) p 1.
  const flight = useRef({ p: 1, from: null, clip: null, end: { x: 0, y: 0, s: 1 }, spring: null, waiting: false, fade: null, open: false });
  const setFrom = (thumb, layout, target) => {
    const f = flight.current;
    f.from = target;
    f.clip = target ? flipClip(thumb, layout, target.s) : null;
  };
  const cover = (on) => document.body.classList.toggle('lightbox-covered', on);
  const paint = (p) => {
    const f = flight.current;
    f.p = p;
    const k = Math.min(1, Math.max(0, p));
    rootRef.current?.style.setProperty('--lb-p', String(k));
    if (k >= 1 && f.open) cover(true);
    const img = imgRef.current;
    if (!img) return;
    img.style.transform = viewTransform(f.from ? mixView(f.from, f.end, p) : f.end);
    img.style.opacity = f.from || k >= 1 ? '' : String(k);
    img.style.clipPath = f.from && f.clip && k < 1 ? `inset(${f.clip.y * (1 - k)}px ${f.clip.x * (1 - k)}px)` : '';
  };
  const springFor = () => {
    const f = flight.current;
    if (!f.spring) f.spring = new Spring(f.p, paint);
    return f.spring;
  };
  // The photo's laid-out (untransformed) rect: centered on the stage.
  const layoutRect = () => {
    const img = imgRef.current;
    const stage = stageRef.current;
    if (!img || !stage || !img.offsetWidth || !img.offsetHeight) return null;
    const r = stage.getBoundingClientRect();
    const w = img.offsetWidth;
    const h = img.offsetHeight;
    return { left: r.left + r.width / 2 - w / 2, top: r.top + r.height / 2 - h / 2, width: w, height: h };
  };
  const finishClose = () => {
    flight.current.fade = null;
    setShownSrc(null);
    setClosing(false);
  };
  // The photo's size is known once it has loaded: grow it from the
  // thumbnail if the flight is still early enough to show it.
  const onImgLoad = () => {
    const f = flight.current;
    if (!f.waiting) return;
    f.waiting = false;
    if (f.p < 0.5) {
      const thumb = originRect(last.current.origin);
      const layout = layoutRect();
      setFrom(thumb, layout, flipTransform(thumb, layout));
      paint(f.p);
    }
  };

  // Open (src arrives), close (src goes) and turning around mid-flight.
  useLayoutEffect(() => {
    const f = flight.current;
    const root = rootRef.current;
    f.open = !!src;
    // Closing: the page goes back to the layout the thumbnail was measured
    // in before anything is measured again.
    if (!src) cover(false);
    if (prefersReducedMotion()) {
      f.spring?.stop();
      setFrom(null, null, null);
      f.fade?.cancel?.();
      f.fade = null;
      if (src) {
        // The header hides once the fade has covered the page.
        f.open = false;
        paint(1);
        f.open = true;
        const a = root?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out' });
        if (a) a.onfinish = () => f.open && cover(true);
        else cover(true);
      } else if (root && typeof root.animate === 'function') {
        const a = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' });
        f.fade = a;
        a.onfinish = () => f.fade === a && finishClose();
      } else if (root) {
        finishClose();
      }
      return;
    }
    if (!root) return;
    const spring = springFor();
    if (src) {
      if (f.p >= 1 || !f.spring.frame) {
        // A fresh open: from the thumbnail if the photo has a size yet,
        // else as soon as it loads.
        f.end = { x: 0, y: 0, s: 1 };
        const to = layoutRect();
        const thumb = originRect(last.current.origin);
        setFrom(thumb, to, flipTransform(thumb, to));
        f.waiting = !to;
        spring.set(0);
      }
      spring.to(1, { ...SPRING.sheet, done: () => paint(1) });
    } else {
      // Back into the thumbnail if it's on screen, else fade where it is.
      f.waiting = false;
      f.end = { x: viewRef.current.x, y: viewRef.current.y, s: viewRef.current.s };
      const thumb = originRect(last.current.origin);
      const layout = layoutRect();
      setFrom(thumb, layout, closeTarget(thumb, layout, window.innerWidth, window.innerHeight));
      spring.to(0, { ...SPRING.sheet, done: finishClose });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  useEffect(
    () => () => {
      flight.current.spring?.stop();
      document.body.classList.remove('lightbox-covered');
    },
    []
  );

  if (!shownSrc) return null;
  const cur = src ? { src, alt, credit, commonsCredit } : { src: shownSrc, ...last.current };

  // How far the photo may move at scale s: half of how much it overflows the
  // screen on each axis (0 when it fits).
  const limits = (s) => {
    const img = imgRef.current;
    const stage = stageRef.current;
    if (!img || !stage) return { mx: 0, my: 0, w: 1, h: 1 };
    const w = img.offsetWidth || 1;
    const h = img.offsetHeight || 1;
    return { mx: Math.max(0, (w * s - stage.clientWidth) / 2), my: Math.max(0, (h * s - stage.clientHeight) / 2), w: stage.clientWidth, h: stage.clientHeight };
  };
  const center = () => {
    const r = stageRef.current?.getBoundingClientRect();
    return r ? { cx: r.left + r.width / 2, cy: r.top + r.height / 2 } : { cx: 0, cy: 0 };
  };
  // Back inside the bounds (and to 1x if pinched below it), animated.
  const settle = (v = viewRef.current) => {
    const s = clamp(v.s, 1, MAX_ZOOM);
    const { mx, my } = limits(s);
    setView({ s, x: s === 1 ? 0 : clamp(v.x, -mx, mx), y: s === 1 ? 0 : clamp(v.y, -my, my), settling: true });
  };
  // Zoom to `s` keeping the screen point (px, py) still.
  const zoomAround = (s, px, py, from = viewRef.current) => {
    const { cx, cy } = center();
    const k = s / from.s;
    return { s, x: px - cx - (px - cx - from.x) * k, y: py - cy - (py - cy - from.y) * k };
  };

  const onPointerDown = (e) => {
    // A touch while it's still growing lands it, so the fingers get the photo.
    const f = flight.current;
    if (f.spring?.frame != null && src) {
      f.spring.set(1);
      paint(1);
    }
    const g = gesture.current;
    // No pointer capture: the stage already fills the screen, and capture
    // would retarget a tap on the photo to the stage (which closes it).
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    g.moved = false;
    const pts = [...g.pointers.values()];
    const v = viewRef.current;
    if (pts.length === 2) {
      const [a, b] = pts;
      g.start = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, view: v };
    } else {
      g.start = { kind: 'pan', px: e.clientX, py: e.clientY, view: v };
    }
    if (v.settling) setView({ ...v, settling: false });
  };

  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId) || !g.start) return;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...g.pointers.values()];
    const st = g.start;
    if (st.kind === 'pinch' && pts.length >= 2) {
      const [a, b] = pts;
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      // Softly resists past 1x and MAX_ZOOM instead of stopping dead.
      const raw = st.view.s * (dist / st.dist);
      const s = raw < 1 ? 1 - edgeResist(1 - raw, 1) : raw > MAX_ZOOM ? MAX_ZOOM + edgeResist(raw - MAX_ZOOM, MAX_ZOOM) : raw;
      const z = zoomAround(s, st.mx, st.my, st.view);
      g.moved = true;
      setView({ s, x: z.x + (mx - st.mx), y: z.y + (my - st.my), settling: false });
      return;
    }
    if (st.kind === 'pan' && pts.length === 1) {
      const dx = e.clientX - st.px;
      const dy = e.clientY - st.py;
      if (!g.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
      g.moved = true;
      // Unzoomed, a drag does nothing: the photo already fits.
      if (st.view.s <= 1) return;
      const { mx, my, w, h } = limits(st.view.s);
      setView({ s: st.view.s, x: rubber(st.view.x + dx, -mx, mx, w), y: rubber(st.view.y + dy, -my, my, h), settling: false });
    }
  };

  const onPointerUp = (e) => {
    const g = gesture.current;
    g.pointers.delete(e.pointerId);
    if (g.pointers.size === 1) {
      // One finger left after a pinch: keep panning from here.
      const [p] = [...g.pointers.values()];
      g.start = { kind: 'pan', px: p.x, py: p.y, view: viewRef.current };
      return;
    }
    if (g.pointers.size) return;
    const wasGesture = g.moved;
    g.start = null;
    if (wasGesture) {
      settle();
      return;
    }
    // A tap: a second one soon after zooms in there, or back out.
    const now = Date.now();
    if (now - g.lastTap < DOUBLE_TAP_MS) {
      g.lastTap = 0;
      const v = viewRef.current;
      if (v.s > 1.01) setView({ s: 1, x: 0, y: 0, settling: true });
      else {
        const z = zoomAround(DOUBLE_TAP_ZOOM, e.clientX, e.clientY, v);
        const { mx, my } = limits(DOUBLE_TAP_ZOOM);
        setView({ s: DOUBLE_TAP_ZOOM, x: clamp(z.x, -mx, mx), y: clamp(z.y, -my, my), settling: true });
      }
      return;
    }
    g.lastTap = now;
  };

  // A tap beside the photo closes it, but never the end of a pinch or drag,
  // and never while zoomed in (that tap was most likely meant for the photo).
  const onStageClick = (e) => {
    if (e.target !== e.currentTarget || gesture.current.moved || viewRef.current.s > 1.01) return;
    onClose?.();
  };

  const zoomed = view.s > 1.01;
  return createPortal(
    <div
      ref={rootRef}
      className={`lightbox ${zoomed ? 'is-zoomed' : ''} ${closing ? 'is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={cur.alt}
      aria-hidden={closing || undefined}
    >
      <div className="lightbox-backdrop" aria-hidden="true" />
      <div
        ref={stageRef}
        className="lightbox-stage"
        onClick={onStageClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onTouchMove={(e) => e.preventDefault()}
      >
        {failedSrc === cur.src ? (
          <div className="lightbox-error" role="alert">
            <p>{'\u{1F4F7}'} This photo couldn't load. Check your connection and try again.</p>
            <button
              type="button"
              className="lightbox-retry"
              onClick={() => {
                setFailedSrc(null);
                setLoadAttempt((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : (
          <img
            key={loadAttempt}
            ref={imgRef}
            src={cur.src}
            alt={cur.alt}
            draggable={false}
            referrerPolicy="no-referrer"
            className={view.settling ? 'is-settling' : ''}
            style={{ transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.s})` }}
            onLoad={onImgLoad}
            onError={() => setFailedSrc(cur.src)}
            onTransitionEnd={() => viewRef.current.settling && setView((v) => ({ ...v, settling: false }))}
          />
        )}
      </div>
      {cur.credit && <PlacePhotoCredit photo={cur.credit} className="lightbox-credit" />}
      {!cur.credit && cur.commonsCredit && <CommonsCredit credit={cur.commonsCredit} className="lightbox-credit" />}
      <button type="button" className="lightbox-close" onClick={onClose} aria-label="Close">
        {'\u{2715}'}
      </button>
    </div>,
    document.body
  );
}
