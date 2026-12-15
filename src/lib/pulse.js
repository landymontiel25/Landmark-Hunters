import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from './fluidSpring';

// A success pulse (2026-12-15): the thing that just worked (a check-in line,
// a saved rating, a saved trip, a new friend) grows a little and settles,
// once. Never a loop, and it never waits on anything: pointer events stay
// live, so the next tap lands mid-pulse. Pair it with haptics success()
// where the success doesn't already buzz.
//
// It animates the individual `scale` property, a transform that composes
// with the element's own `transform` (a press scale stays put), through the
// Web Animations API so the reduced-motion path is explicit. Up fast with
// an ease-out to 1.08 at 35% of the time, then a soft settle to 1. Calling
// it again on the same element cancels the running pulse first.
//
// Reduce Motion: no scale. A calm 150 ms opacity dip (1 -> 0.7 -> 1) marks
// the change without anything moving.

export const PULSE_SCALE = 1.08;
export const PULSE_MS = 360;
export const PULSE_REDUCED_MS = 150;

const running = new WeakMap();

export function pulse(el, { scale = PULSE_SCALE, duration = PULSE_MS } = {}) {
  try {
    if (!el || typeof el.animate !== 'function') return null;
    const prev = running.get(el);
    if (prev) {
      try {
        prev.cancel();
      } catch {
        // Already gone.
      }
    }
    const anim = prefersReducedMotion()
      ? el.animate([{ opacity: 1 }, { opacity: 0.7 }, { opacity: 1 }], { duration: PULSE_REDUCED_MS, easing: 'ease-out' })
      : el.animate(
          [
            { scale: '1', easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
            { scale: String(scale), offset: 0.35, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
            { scale: '1' },
          ],
          { duration }
        );
    running.set(el, anim);
    const done = () => {
      if (running.get(el) === anim) running.delete(el);
    };
    if (anim) {
      anim.onfinish = done;
      anim.oncancel = done;
    }
    return anim;
  } catch {
    return null;
  }
}

// Pulses ref.current when `trigger` turns to a truthy value it wasn't
// before (false -> true, or a new success id). Not on first mount unless
// { onMount: true }.
export function usePulseOnChange(ref, trigger, { onMount = false, scale, duration } = {}) {
  const prev = useRef(onMount ? undefined : trigger);
  useEffect(() => {
    const was = prev.current;
    prev.current = trigger;
    if (trigger && trigger !== was) pulse(ref.current, { scale, duration });
  }, [trigger, ref, scale, duration]);
}
