import { useLayoutEffect, useRef, useState } from 'react';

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
// toasts live outside the box and never shrink. Leaflet only re-reads its
// box on a window resize, so a change of zoom with a map inside sends one.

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

// boxRef: the step (zoomed). probeRef: an element whose height is the room
// (outside the box, so the zoom never changes it). `watch` re-measures when
// it changes (the step id). Returns the zoom applied.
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
    const measure = () => {
      frame = 0;
      box.style.zoom = '';
      const natural = Math.max(box.scrollHeight, box.getBoundingClientRect().height);
      const available = fitRoom(probe.getBoundingClientRect().height, roomBelow(box));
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
        box.style.zoom = String(z);
      }
      if (z === applied) return;
      const was = applied ?? 1;
      applied = z;
      setZoom(z);
      if (z !== was && box.querySelector('.leaflet-container')) window.dispatchEvent(new Event('resize'));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();

    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    ro?.observe(box);
    ro?.observe(probe);
    // A banner coming or going above the step moves it without resizing
    // it; the page's own height changes with it.
    ro?.observe(document.body);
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
            if (onRoute()) schedule();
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
            if (onRoute()) schedule();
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
            if (records.some(outsideMaps)) schedule();
          });
    mo?.observe(box, { childList: true, subtree: true, characterData: true });
    // A picture that loads after the step shows (not a map tile: those
    // load all the time and never change the step's height).
    const onLoad = (e) => {
      if (!e.target?.closest?.('.leaflet-container')) schedule();
    };
    box.addEventListener('load', onLoad, true);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      mo?.disconnect();
      above?.disconnect();
      parents?.disconnect();
      box.removeEventListener('load', onLoad, true);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      box.style.zoom = '';
    };
  }, [enabled, watch]);

  return { boxRef, probeRef, zoom };
}
