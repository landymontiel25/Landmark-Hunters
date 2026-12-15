import { useEffect } from 'react';
import { Spring, prefersReducedMotion } from './fluidSpring';

// The tab bar gives under the finger (item 22, owner 2026-12-15;
// docs/design-language.md §8): on touch-down the bar's background surface
// widens a hair and dips toward the touch, follows the finger while held,
// and springs back on release from wherever it is. Only the decorative
// surface moves; the links (the hit targets) never do, so a tap always
// lands where it was aimed and navigates as before.
//
// trackRef: the element that holds the links (pointerdown is read there).
// surfaceRef: the absolutely positioned background layer that bends.
//
// The track's box is measured once per press, never per frame; moves only
// update transform-origin, once per animation frame. Listeners are passive
// and never preventDefault, so the click, page scroll and pinch-zoom go on
// as before. Reduced motion: no bend at all; the pressed link still gets
// its data-pressed attribute for the CSS press feedback.

// 1 = fully pressed. Tiny on purpose: 1.5% wider, the top edge down about
// 2 px on the 68 px bar (scaleY from the bottom edge).
export const BEND = {
  scaleX: 0.015,
  scaleY: 0.03,
  // In about as fast as the design-language press (90 ms), no overshoot.
  press: { damping: 1, response: 0.16 },
  // A physical release: a hint of give (damping 0.8) on a tiny amplitude.
  release: { damping: 0.8, response: 0.32 },
};

export function bendTransform(p) {
  if (!p) return '';
  return `scale(${1 + BEND.scaleX * p}, ${1 - BEND.scaleY * p})`;
}

// Where the touch is across the bar: -1 left edge, 0 middle, 1 right edge.
export function touchOffset(clientX, rect) {
  if (!rect || !rect.width) return 0;
  const u = ((clientX - rect.left) / rect.width) * 2 - 1;
  return Math.max(-1, Math.min(1, u));
}

export function bendOrigin(u) {
  return `${(u + 1) * 50}% 100%`;
}

const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(() => fn(Date.now()), 16));
const caf = (id) => (typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(id) : clearTimeout(id));
const PASSIVE = { passive: true };

export default function useBarBend(trackRef, surfaceRef) {
  useEffect(() => {
    const track = trackRef.current;
    const surface = surfaceRef.current;
    if (!track || !surface) return undefined;
    let pointerId = null;
    let rect = null;
    let pressed = null;
    let pendingX = null;
    let frame = null;
    const spring = new Spring(0, (p) => {
      surface.style.transform = bendTransform(p);
    });
    const setOrigin = (clientX) => {
      surface.style.transformOrigin = bendOrigin(touchOffset(clientX, rect));
    };
    const onMove = (e) => {
      if (e.pointerId !== pointerId || !rect) return;
      pendingX = e.clientX;
      if (frame != null) return;
      frame = raf(() => {
        frame = null;
        setOrigin(pendingX);
      });
    };
    const unlisten = () => {
      window.removeEventListener('pointermove', onMove, PASSIVE);
      window.removeEventListener('pointerup', onUp, PASSIVE);
      window.removeEventListener('pointercancel', onUp, PASSIVE);
    };
    function onUp(e) {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      unlisten();
      if (frame != null) caf(frame);
      frame = null;
      pressed?.removeAttribute('data-pressed');
      pressed = null;
      if (!rect) return;
      rect = null;
      // From wherever it is now, so a quick tap never jumps.
      spring.to(0, {
        ...BEND.release,
        done: () => {
          surface.style.transform = '';
          surface.style.willChange = '';
        },
      });
    }
    const onDown = (e) => {
      if (pointerId != null || e.isPrimary === false) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pointerId = e.pointerId;
      window.addEventListener('pointermove', onMove, PASSIVE);
      window.addEventListener('pointerup', onUp, PASSIVE);
      window.addEventListener('pointercancel', onUp, PASSIVE);
      const link = e.target?.closest?.('a');
      if (link && track.contains(link)) {
        pressed = link;
        link.setAttribute('data-pressed', '');
      }
      if (prefersReducedMotion()) return;
      rect = track.getBoundingClientRect();
      surface.style.willChange = 'transform';
      setOrigin(e.clientX);
      spring.to(1, BEND.press);
    };
    track.addEventListener('pointerdown', onDown, PASSIVE);
    return () => {
      track.removeEventListener('pointerdown', onDown, PASSIVE);
      unlisten();
      if (frame != null) caf(frame);
      spring.stop();
      pressed?.removeAttribute('data-pressed');
    };
  }, [trackRef, surfaceRef]);
}
