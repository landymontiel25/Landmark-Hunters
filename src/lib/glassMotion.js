import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Spring, SPRING, prefersReducedMotion } from '../screens/newUISpring';
import { dragOffset, settleSheet, useSheetDrag } from './useSheetDrag';

// Motion for the short-lived glass surfaces (docs/design-language.md, sections
// 8 and 10): the account menu and the modal sheets. Each one slides in and
// leaves along the same path on a spring (damping 1, response 0.34) that
// starts from wherever it is, so a second tap mid-flight reverses it.
// Transform and opacity only; will-change only while something moves.
// Reduced motion: a short opacity cross-fade, nothing slides.

export const FADE_MS = 150;
// If frames stop (a hidden tab pauses requestAnimationFrame), close anyway.
export const EXIT_FALLBACK_MS = 700;

// The reduced-motion fade runs on the Web Animations API: the app's global
// reduced-motion rule (theme.css) cuts every CSS transition to 0.01ms,
// which would turn this calm fade into a hard swap. Opacity only, from
// wherever the last fade left it. Without element.animate it just swaps.
const fades = new WeakMap();
function fade(els, to) {
  for (const el of els) {
    if (!el) continue;
    const running = fades.get(el);
    let from = el.style.opacity === '' ? 1 : Number(el.style.opacity);
    if (running) {
      from = Number(getComputedStyle(el).opacity);
      running.cancel();
    }
    el.style.opacity = String(to);
    if (typeof el.animate !== 'function') continue;
    const anim = el.animate([{ opacity: from }, { opacity: to }], { duration: FADE_MS, easing: 'linear' });
    fades.set(el, anim);
    const forget = () => fades.get(el) === anim && fades.delete(el);
    anim.onfinish = forget;
    anim.oncancel = forget;
  }
}

// Sheets sliding out right now. A sheet that opens finishes them at once,
// so there is only ever one dialog (and the old one never takes focus).
const closingSheets = new Set();

function hint(els, on) {
  for (const el of els) if (el) el.style.willChange = on ? 'transform, opacity' : '';
}

// A popover that stays mounted while it leaves. Render {mounted && <div
// ref={ref} />}; it grows from its transform-origin (set it at the trigger)
// and shrinks back into it.
export function useGlassPopover(open) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const ref = useRef(null);
  const m = useRef({ spring: null, timer: null, exiting: false, shown: false });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!mounted) return;
    // Gone without leaving (the owner swapped it out, e.g. on sign-out):
    // nothing to animate, just forget it.
    if (!el) {
      if (!open) setMounted(false);
      return;
    }
    const s = m.current;
    clearTimeout(s.timer);
    s.exiting = !open;
    const finishExit = () => {
      if (!s.exiting) return;
      s.exiting = false;
      clearTimeout(s.timer);
      s.spring?.stop();
      s.spring = null;
      s.shown = false;
      setMounted(false);
    };

    if (prefersReducedMotion()) {
      el.style.transform = '';
      if (open) {
        if (!s.shown) el.style.opacity = '0';
        s.shown = true;
        fade([el], 1);
      } else {
        fade([el], 0);
        s.timer = setTimeout(finishExit, FADE_MS);
      }
      return;
    }

    const paint = (p) => {
      if (p >= 1) {
        el.style.opacity = '';
        el.style.transform = '';
      } else {
        el.style.opacity = String(Math.max(0, p));
        el.style.transform = `translate3d(0, ${(1 - p) * -6}px, 0) scale(${0.92 + 0.08 * p})`;
      }
      // Invisible already: don't wait out the spring's last fraction.
      if (s.exiting && p < 0.02) finishExit();
    };
    if (!s.spring) {
      s.spring = new Spring(0, paint);
      paint(0);
    } else s.spring.onChange = paint;
    s.shown = true;
    hint([el], true);
    if (!open) s.timer = setTimeout(finishExit, EXIT_FALLBACK_MS);
    s.spring.to(open ? 1 : 0, {
      ...SPRING.sheet,
      done: () => {
        hint([el], false);
        if (!open) finishExit();
      },
    });
  }, [open, mounted]);

  useEffect(
    () => () => {
      clearTimeout(m.current.timer);
      m.current.spring?.stop();
    },
    []
  );

  return { mounted, closing: mounted && !open, ref };
}

// A key for a glass sheet's call site, bumped on every open. A tap on the
// opener while the sheet is still sliding out then mounts a fresh sheet
// (the leaving one unmounts and its late onClose never runs) instead of the
// tap being lost to a state that is already "open".
//   const [sheetKey, reopen] = useReopenKey();
//   onClick={() => { setOpen(true); reopen(); }}  ...  <Sheet key={sheetKey} />
export function useReopenKey() {
  const [key, setKey] = useState(0);
  const bump = useCallback(() => setKey((k) => k + 1), []);
  return [key, bump];
}

// A modal sheet that slides up from the bottom edge, swipes down to close,
// and slides back down before it tells its parent to unmount it.
//   const { backdropRef, cardRef, scrimRef, dismiss, grabberProps, bodyProps } = useGlassSheet(onClose);
//   dismiss() animates out, then calls onClose; dismiss(fn) calls fn instead.
//   Pass { scrollRef } when the content scrolls inside the card, not the card.
export function useGlassSheet(onClose, { scrollRef } = {}) {
  const backdropRef = useRef(null);
  const cardRef = useRef(null);
  const scrimRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  // travel: how far down the card is fully off screen; size: its height.
  const m = useRef({ spring: null, travel: 0, offscreen: 0, size: 0, reduced: false, closing: false, finish: null, timer: null, base: 0 });

  const paint = useCallback((y) => {
    const s = m.current;
    const card = cardRef.current;
    if (card) card.style.transform = y === 0 ? '' : `translate3d(0, ${y}px, 0)`;
    const scrim = scrimRef.current;
    if (scrim && s.offscreen > 0) scrim.style.opacity = String(Math.min(1, Math.max(0, 1 - y / s.offscreen)));
    // Off screen already: hand back without waiting out the spring's tail.
    if (s.closing && s.finish && y >= s.offscreen) s.finish();
  }, []);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return undefined;
    const s = m.current;
    for (const finish of [...closingSheets]) finish();
    s.reduced = prefersReducedMotion();
    // One layout read per open, none per frame.
    const rect = card.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    s.size = rect.height || 400;
    s.offscreen = Math.max(s.size, vh - rect.top);
    // A little extra so the shadow leaves too.
    s.travel = s.offscreen + 24;
    if (s.reduced) {
      s.spring = new Spring(0, paint);
      card.style.opacity = '0';
      if (scrimRef.current) scrimRef.current.style.opacity = '0';
      fade([card, scrimRef.current], 1);
    } else {
      s.spring = new Spring(s.travel, paint);
      paint(s.travel);
      hint([card, scrimRef.current], true);
      s.spring.to(0, { ...SPRING.sheet, done: () => hint([cardRef.current, scrimRef.current], false) });
    }
    return () => {
      s.spring?.stop();
      clearTimeout(s.timer);
      if (s.finish) closingSheets.delete(s.finish);
    };
  }, [paint]);

  const dismiss = useCallback((after, velocity) => {
    const s = m.current;
    if (s.closing) return;
    s.closing = true;
    const cb = typeof after === 'function' ? after : () => onCloseRef.current?.();
    // From the moment it starts leaving it is no longer a dialog: taps go
    // through to the page, it is inert and hidden from assistive tech, and
    // modalA11y skips it (data-closing) for Escape and Tab.
    const backdrop = backdropRef.current;
    const card = cardRef.current;
    if (backdrop) {
      backdrop.classList.add('is-closing');
      backdrop.setAttribute('data-closing', '');
      backdrop.setAttribute('aria-hidden', 'true');
      backdrop.inert = true;
    }
    if (card) {
      card.removeAttribute('role');
      card.removeAttribute('aria-modal');
      if (card.contains(document.activeElement)) document.activeElement.blur?.();
    }
    let called = false;
    const finish = () => {
      if (called) return;
      called = true;
      closingSheets.delete(finish);
      clearTimeout(s.timer);
      hint([cardRef.current, scrimRef.current], false);
      cb();
    };
    s.finish = finish;
    closingSheets.add(finish);
    s.timer = setTimeout(s.finish, EXIT_FALLBACK_MS);
    if (s.reduced || !s.spring) {
      fade([cardRef.current, scrimRef.current], 0);
      clearTimeout(s.timer);
      s.timer = setTimeout(s.finish, FADE_MS);
      return;
    }
    hint([cardRef.current, scrimRef.current], true);
    s.spring.to(s.travel, { ...SPRING.sheet, velocity, done: s.finish });
  }, []);

  const { grabberProps, bodyProps } = useSheetDrag({
    // The pull-down starts only with the content at its top.
    scrollRef: scrollRef || cardRef,
    onStart: () => {
      const s = m.current;
      if (s.closing || !s.spring) return;
      s.spring.stop(); // grab it mid-flight, from where it is
      s.base = s.spring.value;
      hint([cardRef.current, scrimRef.current], true);
    },
    onMove: (dy) => {
      const s = m.current;
      if (s.closing || !s.spring) return;
      s.spring.set(dragOffset(s.base + dy, s.size));
    },
    onEnd: ({ velocity }) => {
      const s = m.current;
      if (s.closing || !s.spring) return;
      if (settleSheet({ offset: s.spring.value, velocity, size: s.size }).close) {
        dismiss(undefined, velocity);
        return;
      }
      const flicked = Math.abs(velocity) > 500;
      s.spring.to(0, { ...(flicked ? SPRING.sheetFlick : SPRING.sheet), velocity, done: () => hint([cardRef.current, scrimRef.current], false) });
    },
  });

  return { backdropRef, cardRef, scrimRef, dismiss, grabberProps, bodyProps };
}
