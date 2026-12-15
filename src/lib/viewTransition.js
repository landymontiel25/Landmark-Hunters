// The tapped element becomes the next screen (design-language §8, "Expand
// the same element"): a landmark card's photo grows into the landmark
// page's hero photo with the View Transitions API. The app routes with
// HashRouter, so React Router's own viewTransition prop (data routers only)
// isn't available; this wraps a plain navigate() instead.
//
// One name at a time: only the tapped photo carries it while the old
// screen is captured, and it moves to the new page's hero (useHeroTarget)
// while the new screen is captured. Two elements with the same name make
// the transition throw, so any failure falls back to a plain navigate.
// Unsupported browsers and Reduce Motion get the plain navigate too.

import { useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { prefersReducedMotion } from './fluidSpring';

export const HERO_NAME = 'lm-hero';
// On <html> while a transition runs: the page's own fade-in steps aside
// (the root crossfade already does that job).
export const RUNNING_CLASS = 'vt-expand';

// The name the incoming page should claim, set only between the old
// screen's capture and the end of the transition.
let pending = null;
// Elements that took the name on the new page, cleared when it's done.
const claimed = new Set();

export function pendingHeroName() {
  return pending;
}

function clearClaimed() {
  claimed.forEach((el) => {
    el.style.viewTransitionName = '';
  });
  claimed.clear();
}

export function navigateWithTransition(navigate, to, { name = HERO_NAME, el = null, options } = {}) {
  const go = () => (options === undefined ? navigate(to) : navigate(to, options));
  const doc = typeof document !== 'undefined' ? document : null;
  if (!el || !doc || typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    go();
    return;
  }
  let navigated = false;
  const goOnce = () => {
    if (navigated) return;
    navigated = true;
    go();
  };
  const reset = () => {
    el.style.viewTransitionName = '';
    pending = null;
    clearClaimed();
    doc.documentElement.classList.remove(RUNNING_CLASS);
  };
  try {
    // A transition still running from a quick earlier tap gives up its name.
    clearClaimed();
    el.style.viewTransitionName = name;
    doc.documentElement.classList.add(RUNNING_CLASS);
    const t = doc.startViewTransition(() => {
      // The old screen is captured: the name leaves the card (it may stay
      // mounted on a kept tab) before the hero takes it.
      el.style.viewTransitionName = '';
      pending = name;
      flushSync(goOnce);
    });
    // Whatever happens to the animation, the page still opens, once.
    t?.updateCallbackDone?.catch?.(goOnce);
    const done = t?.finished;
    if (done && typeof done.finally === 'function') done.finally(reset).catch(() => {});
    else reset();
  } catch {
    reset();
    goOnce();
  }
}

// The incoming page's hero: takes the pending name for the length of the
// transition (read on mount, so it's in place when the new screen is
// captured). ref points at the element that should grow out of the card.
export function useHeroTarget(ref, name = HERO_NAME) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || pending !== name) return undefined;
    el.style.viewTransitionName = name;
    claimed.add(el);
    return () => {
      el.style.viewTransitionName = '';
      claimed.delete(el);
    };
  }, [ref, name]);
}
