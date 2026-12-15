import { useEffect, useRef, useState } from 'react';
import { Spring, VelocityTracker, edgeResist, project } from '../screens/newUISpring';
import './SwipeableRow.css';

// Swipe a row left to show its actions, as in Mail and Messages
// (docs/design-language.md section 8, the apple-motion rules):
// - the row follows the finger 1:1 from wherever it was grabbed, even
//   mid-spring, and rubber-bands past its last button (stops there with
//   Reduce Motion; a full swipe still runs, from the finger's travel);
// - on release the flick's projected landing point decides: past the
//   full-swipe line it runs the first action, past half the buttons it
//   stays open, otherwise it springs shut, keeping the finger's speed;
// - 10 px of slop and a direction lock first, so a vertical drag is the
//   page's own scroll (touch-action: pan-y) and a tap is still a tap.
// One row is open at a time; a tap anywhere else closes it. Only the
// row's transform moves. With reduced motion it lands at once.
//
//   actions: [{ label, onAction, tone: 'destructive' | 'neutral', ariaLabel }]
//     The first one is the full-swipe action and sits at the far right.
//   style: the row's margin and --swipe-radius (its card's corners) go
//     here, on the row, with the card's own margin set to 0.
//   accessibleActions: the actions stay reachable by keyboard and
//     VoiceOver while the row is shut (focusing one opens the row). Leave it
//     off when the row already has a visible button for the same thing.

const ACTION_W = 80;
const SLOP = 10;
const SNAP = { damping: 1, response: 0.32 };
// Elements inside a row that keep their own pointer gestures.
const IGNORE = '.drag-handle, [data-swipe-ignore], input, textarea, select';

// The row that's open (or being dragged) right now, so opening another
// closes it.
let current = null;

export default function SwipeableRow({ actions = [], disabled = false, accessibleActions = false, className = '', style, children }) {
  const rootRef = useRef(null);
  const contentRef = useRef(null);
  const actionsRef = useRef(null);
  const spring = useRef(null);
  const gesture = useRef(null);
  const swallowClick = useRef(false);
  const [open, setOpen] = useState(false);
  const self = useRef({});
  const reveal = ACTION_W * actions.length;
  const off = disabled || !actions.length;

  // Under half a pixel from shut is shut: no transform left behind at rest.
  const paint = (v) => {
    const x = Math.abs(v) < 0.5 ? 0 : v;
    const content = contentRef.current;
    if (content) content.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
    rootRef.current?.classList.toggle('is-active', x !== 0);
  };
  const springOf = () => {
    if (!spring.current) spring.current = new Spring(0, paint);
    return spring.current;
  };

  const settle = (to, velocity = 0) => {
    setOpen(to !== 0);
    if (to !== 0) {
      if (current && current !== self.current) current.close();
      current = self.current;
    } else if (current === self.current) {
      current = null;
    }
    springOf().to(to, { ...SNAP, velocity });
  };
  self.current.close = () => settle(0);

  useEffect(
    () => () => {
      spring.current?.stop();
      if (current === self.current) current = null;
    },
    []
  );

  // While open, a touch anywhere outside the row closes it.
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => {
      if (!rootRef.current?.contains(e.target)) settle(0);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Turning the row off (Edit List, say) shuts it.
  useEffect(() => {
    if (off && springOf().value !== 0) settle(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [off]);

  // The full-swipe line: half the row, and well past the buttons.
  const fullAt = (width) => Math.max(reveal + 60, width * 0.5);
  const banded = (raw, width) => {
    if (raw > 0) return edgeResist(raw, width);
    if (raw < -reveal) return -reveal + edgeResist(raw + reveal, width);
    return raw;
  };

  const run = (action) => {
    settle(0);
    action?.onAction?.();
  };
  // Let go without a swipe: a spring that was caught mid-flight carries on
  // to where it was going.
  const resume = () => {
    const s = springOf();
    const to = open ? -reveal : 0;
    if (s.value !== to) settle(to);
  };

  const onPointerDown = (e) => {
    if (off) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest?.(IGNORE)) return;
    // Events from a portal (a sheet a row's button opened) bubble through
    // React to here, but they aren't on the row.
    if (!rootRef.current?.contains(e.target)) return;
    const s = springOf();
    // Grabbed mid-flight: it stops where it is, and the finger takes it.
    s.stop();
    const tracker = new VelocityTracker();
    tracker.add(e.clientX, 0, e.timeStamp);
    gesture.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      from: s.value,
      raw: s.value,
      dragging: false,
      width: rootRef.current?.offsetWidth || 320,
      tracker,
    };
  };

  const onPointerMove = (e) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    if (!g.dragging) {
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (Math.hypot(dx, dy) < SLOP) return;
      // Mostly vertical: it's a scroll, not a swipe. A shut row has nothing
      // to its left, so a right swipe on it is left alone too.
      if (Math.abs(dy) >= Math.abs(dx) || (g.from === 0 && dx > 0)) {
        gesture.current = null;
        resume();
        return;
      }
      g.dragging = true;
      // Track from here, so the slop doesn't make the row jump.
      g.x = e.clientX;
      rootRef.current?.setPointerCapture?.(e.pointerId);
      rootRef.current?.classList.add('is-dragging');
      if (current && current !== self.current) current.close();
      current = self.current;
    }
    g.tracker.add(e.clientX, 0, e.timeStamp);
    g.raw = g.from + (e.clientX - g.x);
    springOf().set(banded(g.raw, g.width));
    rootRef.current?.classList.toggle('is-armed', g.raw <= -fullAt(g.width));
  };

  const onPointerEnd = (e) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    gesture.current = null;
    if (!g.dragging) {
      resume();
      return;
    }
    const root = rootRef.current;
    root?.classList.remove('is-dragging', 'is-armed');
    if (root?.hasPointerCapture?.(e.pointerId)) root.releasePointerCapture(e.pointerId);
    // The click that ends a drag isn't a tap on the row.
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 0);
    const cancelled = e.type === 'pointercancel';
    g.tracker.add(e.clientX, 0, e.timeStamp);
    const vx = cancelled ? 0 : g.tracker.get().x;
    // Where the flick would come to rest (UIScrollView's fast rate).
    const landing = g.raw + project(vx, 0.99);
    const full = -fullAt(g.width);
    if (!cancelled && (g.raw <= full || (vx < 0 && landing <= full))) {
      run(actions[0]);
      return;
    }
    settle(landing < -reveal / 2 ? -reveal : 0, vx);
  };

  // A tap on an open row closes it instead of opening the row.
  const onClickCapture = (e) => {
    if (!rootRef.current?.contains(e.target)) return;
    const onAction = actionsRef.current?.contains(e.target);
    if (swallowClick.current) {
      swallowClick.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (open && !onAction) {
      e.preventDefault();
      e.stopPropagation();
      settle(0);
    }
  };

  const reachable = open || accessibleActions;

  return (
    <div
      ref={rootRef}
      className={`swipe-row${off ? ' swipe-row-off' : ''} ${className}`.trim()}
      style={{ ...style, '--swipe-reveal': `${reveal}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={onClickCapture}
      onBlur={(e) => {
        if (open && !rootRef.current?.contains(e.relatedTarget)) settle(0);
      }}
    >
      <div ref={contentRef} className="swipe-row-content">
        {children}
        {!off && (
          <div ref={actionsRef} className={`swipe-row-actions swipe-row-${actions[0].tone || 'neutral'}`} aria-hidden={reachable ? undefined : 'true'}>
            {actions.map((a, i) => (
              <button
                key={a.label}
                type="button"
                className={`swipe-row-action swipe-row-${a.tone || 'neutral'}${i === 0 ? ' swipe-row-action-full' : ''}`}
                aria-label={a.ariaLabel}
                tabIndex={reachable ? 0 : -1}
                onClick={() => run(a)}
                onFocus={() => {
                  // A clip never scrolls, but undo it if a browser did.
                  if (rootRef.current) rootRef.current.scrollLeft = 0;
                  if (accessibleActions && !open) settle(-reveal);
                }}
              >
                <span className="swipe-row-action-label">{a.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
