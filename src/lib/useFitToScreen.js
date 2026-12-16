import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';

// The onboarding's fit-to-screen safety net (owner, 2026-12-08). Every step
// is laid out to fit one phone screen (OnboardingPitch.css,
// OfficialOnboardingFlow.css, PlanBuilder.css), but a long landmark name, a
// larger text size or a phone shorter than the ones checked can still push
// the main button off it. When the step is taller than the room it has, the
// whole step is set smaller with CSS zoom (available / natural), so it fits
// with no scrolling; when it fits, zoom stays 1 and nothing changes.
//
// The room is read from a probe sized by the CSS: height var(--oo-avail-h,
// 0px), which is only set where the flow runs full screen (body.onboarding-
// open, new-ui-live.css; the Test tab's .oof-full). Anywhere else the probe
// is 0 tall and the net stays off. On the real route anything drawn above
// the step (the offline banner, the bonus error notice in Onboarding.jsx)
// pushes it down, which --oo-avail-h can't know about, so there the room is
// also capped at what is left below the step's top: the window's height
// less that top (in the page) and the bottom gap, --oo-pad-bottom. The
// window, not visualViewport: a pinch or the keyboard shrinks that one, and
// a step must not shrink with them. The Test tab's overlay has nothing
// above the step but its own bar, which --oo-avail-h already counts.
//
// The natural height is always measured at zoom 1 (zoom is cleared, read and
// set again in one go, before anything paints), so the result never feeds
// back into the next measurement. A zoomed step is also wider in its own
// pixels, so its text wraps less and it comes out shorter than the ratio
// alone predicts: from that first guess the zoom is raised again, in a few
// steps, to the largest that still fits (fitBetween). Portaled sheets and
// toasts live outside the box and never shrink. A change of zoom with a map
// inside sends FIT_ZOOM_EVENT, so the map re-reads its box.

// The zoom that fits `natural` into `available`: 1 when it already fits (or
// there is nothing to fit into), else the ratio rounded down to 3 places.
export function fitZoom(natural, available) {
  if (!(available > 0) || !(natural > 0)) return 1;
  // Sub-pixel rounding (dvh, fractional line heights) isn't an overflow.
  if (natural <= available + 0.5) return 1;
  return Math.floor((available / natural) * 1000) / 1000;
}

// The largest zoom in [low, 1] (to `step`) whose height, heightAt(zoom),
// is within `available`. `low` must fit; heightAt is assumed to grow with
// the zoom.
export function fitBetween(low, available, heightAt, step = 0.005) {
  let lo = low;
  let hi = 1;
  while (hi - lo > step) {
    const mid = Math.round(((lo + hi) / 2) * 1000) / 1000;
    if (mid <= lo || mid >= hi) break;
    if (heightAt(mid) <= available + 0.5) lo = mid;
    else hi = mid;
  }
  return lo;
}

// The room a step has: the probe's height (0, so off, when not full
// screen), capped at `below`, the room under the step's top, when that is
// known.
export function fitRoom(probe, below) {
  if (!(probe > 0) || !Number.isFinite(below)) return probe;
  return Math.max(0, Math.min(probe, below));
}

// A CSS length in px (a custom property holds the unresolved calc()), read
// off a throwaway box on the body, where the real route sets it. Marked, so
// the watch on the body's children (useFitToScreen) ignores it.
function cssPx(name) {
  const el = document.createElement('div');
  el.dataset.fitScratch = '';
  el.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;width:0;height:var(${name}, 0px)`;
  document.body.appendChild(el);
  const px = el.getBoundingClientRect().height || 0;
  el.remove();
  return px;
}

// On the real route (body.onboarding-open): the window's height less the
// box's top in the page and the bottom gap, in whole pixels (a banner's
// height is often fractional, and the page's height rounds up). Elsewhere:
// unknown (NaN).
function roomBelow(box) {
  if (!document.body.classList.contains('onboarding-open')) return Number.NaN;
  const top = box.getBoundingClientRect().top + (window.scrollY || 0);
  return Math.floor(window.innerHeight - top - cssPx('--oo-pad-bottom'));
}

// A zoom change with a map inside: Leaflet re-reads its box on this event
// (OnboardingFirstStopMap.jsx, PlanMap.jsx). It used to be a pretend window
// resize, which this hook also listens for, so each zoom asked for another
// measure.
export const FIT_ZOOM_EVENT = 'oo-fit-zoom';

// How long a step may settle (a picture with its size reserved loading, a
// map's file arriving) before its zoom is locked.
export const FIT_SETTLE_MS = 600;

// Is the step taller than its room at the zoom it has now? Measured as
// drawn, so the zoom never has to be cleared to ask.
const overflows = (box, zoom, available) => available > 0 && Math.max(box.scrollHeight * zoom, box.getBoundingClientRect().height) > available + 0.5;

// boxRef: the step (zoomed). probeRef: an element whose height is the room
// (outside the box, so the zoom never changes it). `watch` re-measures when
// it changes (the step id, and its sub-screen). Returns the zoom applied.
//
// Locked while you look (owner, 2026-12-16): a step is measured as it
// opens and while its pictures load, then, once they've settled or
// FIT_SETTLE_MS has passed, its zoom is LOCKED for as long as the step
// shows. After that only a real change of room re-fits it: the window's
// size or orientation, the text size, the room under the step (a banner
// above it on the real route), or a new step (`watch`). Changes inside the
// step (text, a map's tiles and markers, a picture loading) never change
// the zoom then, so nothing re-zooms under your finger. One exception
// keeps the main button on the screen: if the step grows past its room,
// the zoom steps down to fit (never up again until the step changes, so it
// can't bounce).
export function useFitToScreen({ enabled = true, watch } = {}) {
  const boxRef = useRef(null);
  const probeRef = useRef(null);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const probe = probeRef.current;
    if (!box) return undefined;
    if (!enabled || !probe) {
      box.style.zoom = '';
      setZoom(1);
      return undefined;
    }
    let applied = null;
    let frame = 0;
    let locked = false;
    let snap = null;
    // The text size, read off a 1em box in the probe (outside the step).
    const ruler = document.createElement('span');
    ruler.dataset.fitScratch = '';
    ruler.setAttribute('aria-hidden', 'true');
    ruler.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:1em;height:0;overflow:hidden';
    probe.appendChild(ruler);
    const fontNow = () => `${ruler.getBoundingClientRect().width}|${getComputedStyle(document.documentElement).fontSize}`;
    const roomNow = () => fitRoom(probe.getBoundingClientRect().height, roomBelow(box));
    const snapshot = () => ({ room: roomNow(), font: fontNow(), w: window.innerWidth, h: window.innerHeight });
    const roomChanged = (a, b) => !a || Math.abs(a.room - b.room) > 0.5 || a.font !== b.font || a.w !== b.w || a.h !== b.h;

    // cap: the largest zoom allowed (after the lock, a step that outgrew
    // its room only steps down).
    const measure = (cap = 1) => {
      box.style.zoom = '';
      const natural = Math.max(box.scrollHeight, box.getBoundingClientRect().height);
      const available = roomNow();
      let z = fitZoom(natural, available);
      if (z !== 1) {
        // The box's own scrollHeight is in its zoomed pixels, and whole
        // ones; its drawn height can be a fraction more.
        const heightAt = (zz) => {
          box.style.zoom = String(zz);
          return Math.max(box.scrollHeight * zz, box.getBoundingClientRect().height);
        };
        // The first guess almost always fits; if it doesn't, step down.
        while (z > 0.5 && heightAt(z) > available + 0.5) z = Math.floor(z * 970) / 1000;
        z = fitBetween(z, available, heightAt);
      }
      z = Math.min(z, cap);
      box.style.zoom = z === 1 ? '' : String(z);
      snap = snapshot();
      if (z === applied) return;
      const was = applied ?? 1;
      applied = z;
      setZoom(z);
      if (z !== was && box.querySelector('.leaflet-container')) window.dispatchEvent(new Event(FIT_ZOOM_EVENT));
    };
    // What the next frame does, as flags: MEASURE (before the lock, any
    // change), ROOM (after it, a possible change of room), GROWN (after it,
    // a change inside the step).
    const MEASURE = 1;
    const ROOM = 2;
    const GROWN = 4;
    let want = 0;
    let lockAfter = false;
    const flush = () => {
      frame = 0;
      const w = want;
      want = 0;
      if (!locked || w & MEASURE) measure();
      else if (w & ROOM && roomChanged(snap, snapshot())) measure();
      // A step that grew past its room (a long reply, a list that opened)
      // steps its zoom down so the main button stays on the screen;
      // anything else inside it changes nothing.
      else if (w & GROWN && overflows(box, applied ?? 1, roomNow())) measure(applied ?? 1);
      if (lockAfter) {
        lockAfter = false;
        locked = true;
      }
    };
    const ask = (flag) => {
      want |= flag;
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const content = () => ask(locked ? GROWN : MEASURE);
    const room = () => ask(locked ? ROOM : MEASURE);
    measure();

    // The lock: once the pictures that were loading have settled, or after
    // FIT_SETTLE_MS, whichever comes first.
    const waiting = [...box.querySelectorAll('img')].filter((img) => !img.closest('.leaflet-container') && !img.complete);
    const settle = setTimeout(() => {
      if (locked) return;
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        want = 0;
        measure();
      }
      locked = true;
    }, FIT_SETTLE_MS);

    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(content);
    ro?.observe(box);
    const roomWatch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(room);
    roomWatch?.observe(probe);
    roomWatch?.observe(ruler);
    // A banner coming or going above the step moves it without resizing
    // it; the page's own height changes with it.
    roomWatch?.observe(document.body);
    // ...but not always: on iOS Safari the body and #root are min-height
    // 100vh (theme.css), taller than the screen, so a notice of up to about
    // 80px (the bonus error, Onboarding.jsx; the offline banner, App level)
    // leaves the body's size alone. So on the real route, anything that can
    // move the step's top is watched directly: the children of every
    // ancestor up to the body (a notice or banner mounted or gone) and the
    // size of everything before the step or an ancestor (one grown or
    // shrunk). The zoom never moves the step's top, so this can't loop.
    const onRoute = () => document.body.classList.contains('onboarding-open');
    const chain = [];
    for (let n = box; n && n !== document.body && n.parentElement; n = n.parentElement) chain.push(n);
    const above =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (onRoute()) room();
          });
    const watchAbove = () => {
      if (!above) return;
      above.disconnect();
      for (const n of chain) {
        for (let s = n.previousElementSibling; s; s = s.previousElementSibling) above.observe(s);
      }
    };
    watchAbove();
    const scratch = (node) => node.nodeType === 1 && 'fitScratch' in node.dataset;
    const parents =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver((records) => {
            const real = records.some((r) => ![...r.addedNodes, ...r.removedNodes].every(scratch));
            if (!real) return;
            watchAbove();
            if (onRoute()) room();
          });
    for (const n of chain) parents?.observe(n.parentElement, { childList: true });
    // A sub-step swapped in, a list grown, text changed: capped columns
    // (max-height) don't change the box's own size, so watch the content
    // too. Leaflet's tiles and markers come and go all the time and never
    // change the step's height, so they're ignored.
    const mo =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver((records) => {
            const outsideMaps = (r) => {
              const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
              return !el?.closest('.leaflet-container');
            };
            if (records.some(outsideMaps)) content();
          });
    mo?.observe(box, { childList: true, subtree: true, characterData: true });
    // A picture that loads after the step shows (not a map tile: those
    // load all the time and never change the step's height). The last one
    // that was loading settles the step.
    const onLoad = (e) => {
      const el = e.target;
      if (el?.closest?.('.leaflet-container')) return;
      if (!locked && waiting.length && waiting.every((img) => img.complete || img === el)) {
        waiting.length = 0;
        lockAfter = true;
      }
      content();
    };
    box.addEventListener('load', onLoad, true);
    box.addEventListener('error', onLoad, true);
    window.addEventListener('resize', room);
    window.addEventListener('orientationchange', room);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(settle);
      ro?.disconnect();
      roomWatch?.disconnect();
      mo?.disconnect();
      above?.disconnect();
      parents?.disconnect();
      box.removeEventListener('load', onLoad, true);
      box.removeEventListener('error', onLoad, true);
      window.removeEventListener('resize', room);
      window.removeEventListener('orientationchange', room);
      ruler.remove();
      box.style.zoom = '';
    };
  }, [enabled, watch]);

  return { boxRef, probeRef, zoom };
}

// A step's own sub-screens (the check-in's win, sign-up's form, tour and
// photo, the pitch's three pictures) are new screens too: each one reports
// itself here, and the step's FitStep (OfficialOnboardingFlow.jsx) measures
// it fresh and locks it again. Outside onboarding there's no FitStep, and
// this does nothing.
export const FitPhaseContext = createContext(null);

export function useFitPhase(phase) {
  const set = useContext(FitPhaseContext);
  useLayoutEffect(() => {
    if (!set) return undefined;
    set(phase);
    return () => set(null);
  }, [set, phase]);
}
