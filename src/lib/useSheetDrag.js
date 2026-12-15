import { useRef } from 'react';
import { VelocityTracker, project, edgeResist } from '../screens/newUISpring';

// Swipe a sheet down to close it, the way the Map tab's picks sheet does
// (PicksBottomSheet), as one hook any sheet can use. Two ways to grab it:
//   grabberProps: the grabber strip on top (touch-action: none). Pointer
//     capture, so a mouse drag that leaves the strip still lands.
//   bodyProps: pulling down on the sheet's own content while it is scrolled
//     to the top (touch only; scrolling up works as before).
// The sheet follows the finger 1:1 (onMove gets the offset, rubber-banded
// past the top, or held at the top with Reduce Motion), and on release the flick's projected landing point decides
// (settleSheet): past half the sheet closes, short of it springs back. The
// release speed goes to onEnd so it carries into the spring.

// Finger travel before a press turns into a drag.
const SLOP_PX = 6;

// Where a drag at `offset` (px, + is down) lands on screen: 1:1 downward,
// soft resistance upward (a hard stop at 0 with Reduce Motion).
export function dragOffset(offset, size) {
  return offset >= 0 ? offset : edgeResist(offset, Math.max(1, size));
}

// Close or spring back, from where the sheet is and how fast it was moving
// (px/s, + is down). The projected point decides, as on iOS: a short, fast
// flick closes; a long, slow drag that stops short of half springs back.
export function settleSheet({ offset, velocity = 0, size }) {
  const projected = offset + project(velocity);
  return { close: offset > 0 && projected > Math.max(1, size) * 0.5, projected };
}

export function useSheetDrag({ onStart, onMove, onEnd, scrollRef, enabled = true }) {
  const drag = useRef(null); // { y0, started, tracker, pointerId }
  const cb = useRef({});
  cb.current = { onStart, onMove, onEnd };

  const begin = (y) => {
    const tracker = new VelocityTracker();
    tracker.add(0, y);
    drag.current = { y0: y, started: false, tracker };
  };
  const move = (y) => {
    const d = drag.current;
    if (!d) return false;
    d.tracker.add(0, y);
    const dy = y - d.y0;
    if (!d.started) {
      if (Math.abs(dy) < SLOP_PX) return false;
      d.started = true;
      cb.current.onStart?.();
    }
    cb.current.onMove?.(dy);
    return true;
  };
  const end = (y, cancelled = false) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.started) return;
    if (y != null) d.tracker.add(0, y);
    const velocity = cancelled ? 0 : d.tracker.get().y;
    cb.current.onEnd?.({ dy: y == null ? 0 : y - d.y0, velocity, cancelled });
  };

  const grabberProps = {
    'data-sheet-grabber': '',
    onPointerDown: (e) => {
      if (!enabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
      begin(e.clientY);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    },
    onPointerMove: (e) => move(e.clientY),
    onPointerUp: (e) => end(e.clientY),
    onPointerCancel: () => end(null, true),
  };

  const bodyProps = {
    onTouchStart: (e) => {
      if (!enabled || e.touches.length !== 1) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // The grabber has its own (pointer) drag.
      if (e.target?.closest?.('[data-sheet-grabber]')) return;
      // One scroll position read per touch, not per frame.
      if ((scrollRef?.current?.scrollTop ?? 0) > 0) return;
      begin(e.touches[0].clientY);
    },
    onTouchMove: (e) => {
      const d = drag.current;
      if (!d) return;
      const y = e.touches[0].clientY;
      // Scrolling the content up: leave it be.
      if (!d.started && y - d.y0 < -SLOP_PX / 2) {
        drag.current = null;
        return;
      }
      d.lastY = y;
      move(y);
    },
    onTouchEnd: () => {
      const d = drag.current;
      end(d?.lastY ?? d?.y0 ?? null);
    },
    onTouchCancel: () => end(null, true),
  };

  return { grabberProps, bodyProps };
}
