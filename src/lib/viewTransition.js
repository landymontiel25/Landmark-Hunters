// The tapped element becomes the next screen (design-language §8, "Expand
// the same element"): a landmark card's photo grows into the landmark
// page's hero photo with the View Transitions API. The app routes with
// HashRouter, so React Router's own viewTransition prop (data routers only)
// isn't available; this wraps a plain navigate() instead.
//
// One name at a time: only the tapped photo carries it while the old
// screen is captured, and the new page's hero renders with it (useHeroName,
// read during render).
//
// HashRouter (React Router 7) applies every navigation inside
// React.startTransition, so flushSync can't make the new screen render
// before the update callback returns, and WebKit captures the new screen
// the moment it does. So the update waits: it resolves when the hero is
// committed (heroMounted, from the hero's layout effect) or after
// HERO_WAIT_MS, whichever is first. A timeout is just the crossfade.
// Two elements with the same name make the transition throw, so any
// failure falls back to a plain navigate. Unsupported browsers and Reduce
// Motion get the plain navigate too.

import { useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { prefersReducedMotion } from './fluidSpring';

export const HERO_NAME = 'lm-hero';
// On <html> while a transition runs: the page's own fade-in steps aside
// (the root crossfade already does that job).
export const RUNNING_CLASS = 'vt-expand';
// A second tap on the same place this soon is the same tap (plain path).
export const REPEAT_MS = 400;
// The longest the new screen's capture waits for its hero.
export const HERO_WAIT_MS = 200;

// The name the incoming page should render with, set from the old screen's
// capture to the end of the transition.
let pending = null;
// Which transition: a hero answers only to the one it was opened by, never
// to a later one (a page kept mounted on another tab must not take a name).
let gen = 0;
// A transition in flight: a second tap is ignored until it's done, or it
// would cut the first one short and open the page twice.
let running = false;
let runToken = null;
let lastPlain = { to: null, at: 0 };
// Heroes showing the name, told when it's over.
const listeners = new Set();
// The hero committed for this transition, and the update waiting for it.
let heroShown = null;
let heroWaiter = null;

// A hero with the name is in the DOM (call from a layout effect).
export function heroMounted(name) {
  heroShown = name;
  if (heroWaiter?.name === name) heroWaiter.done();
}

// Resolves once the hero is in the DOM, or after `ms` regardless. Never
// rejects: a page that has no hero (still loading, no photo) crossfades.
export function waitForHero(name = HERO_NAME, ms = HERO_WAIT_MS) {
  if (heroShown === name) return Promise.resolve();
  heroWaiter?.done();
  return new Promise((resolve) => {
    const w = { name, done: null };
    const timer = setTimeout(() => w.done(), ms);
    w.done = () => {
      clearTimeout(timer);
      if (heroWaiter === w) heroWaiter = null;
      resolve();
    };
    heroWaiter = w;
  });
}

export function pendingHeroName() {
  return pending;
}

function endPending() {
  pending = null;
  heroShown = null;
  heroWaiter?.done();
  listeners.forEach((fn) => fn());
}

// For tests: forget any transition state.
export function resetViewTransitionState() {
  running = false;
  runToken = null;
  lastPlain = { to: null, at: 0 };
  endPending();
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function navigateWithTransition(navigate, to, { name = HERO_NAME, el = null, options } = {}) {
  if (running) return;
  const go = () => (options === undefined ? navigate(to) : navigate(to, options));
  const doc = typeof document !== 'undefined' ? document : null;
  if (!el || !doc || typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    const t = now();
    if (lastPlain.to === to && t - lastPlain.at < REPEAT_MS) return;
    lastPlain = { to, at: t };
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
    running = false;
    el.style.viewTransitionName = '';
    endPending();
    doc.documentElement.classList.remove(RUNNING_CLASS);
  };
  try {
    running = true;
    el.style.viewTransitionName = name;
    doc.documentElement.classList.add(RUNNING_CLASS);
    const t = doc.startViewTransition(() => {
      // The old screen is captured: the name leaves the card (it may stay
      // mounted on a kept tab) before the hero renders with it.
      el.style.viewTransitionName = '';
      gen += 1;
      heroShown = null;
      pending = name;
      flushSync(goOnce);
      // The new screen is captured when this settles: once the hero is in.
      return waitForHero(name);
    });
    // Whatever happens to the animation, the page still opens, once.
    t?.updateCallbackDone?.catch?.(goOnce);
    // Never stuck: a transition that never reports back frees taps anyway.
    const token = {};
    runToken = token;
    setTimeout(() => {
      if (runToken === token) running = false;
    }, 2000);
    const done = t?.finished;
    if (done && typeof done.finally === 'function') done.finally(reset).catch(() => {});
    else reset();
  } catch {
    reset();
    goOnce();
  }
}

// The incoming page's hero: the name to render on it (style
// viewTransitionName) while the transition that opened it runs, else
// undefined. Read on the first render, inside the navigate's flushSync.
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const snapshot = () => (pending ? `${gen}:${pending}` : '');

export function useHeroName(name = HERO_NAME) {
  const [mine] = useState(() => (pending === name ? snapshot() : null));
  const current = useSyncExternalStore(subscribe, snapshot, () => '');
  return mine && current === mine ? name : undefined;
}
