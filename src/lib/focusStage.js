import { useLayoutEffect } from 'react';
import { prefersReducedMotion } from './fluidSpring';

// Stage the focus (UI feel, principle 6): while a sheet, menu, dialog or
// celebration is up, the page behind it steps back so the eye goes to one
// place. One loud thing at a time.
//
// Every overlay opens the stage and closes it again; the stage is ref-counted,
// so nested overlays (a confirm over a sheet) keep it on until the last one
// goes, closing in any order, and the count never drops below zero. While it
// is on, <body> carries `stage-on` and styles/motion-focus.css recedes the
// page: .app-main scales to 0.985 (transform only, 200 ms), never on a screen
// with position: fixed pieces inside it (the map, a fixed action bar), since
// a transform there would re-anchor them. The dim itself is the overlay's own
// scrim (--stage-dim), which already covers the header and the tab bar.
//
// Two more body classes keep it honest:
//   stage-keep-main  an overlay lives inside .app-main (most dialogs do), so
//                    scaling .app-main would scale the overlay too; it
//                    doesn't recede.
//   stage-still      Reduce Motion: no scale at all, the dim alone.
//
// Who opens it: installFocusStage() (App.jsx) watches the DOM for the
// full-screen overlays (.modal-backdrop dialogs and glass sheets, the
// check-in blast, the mission celebration) so no dialog needs wiring; a
// glass sheet hands the stage back the moment it starts sliding away
// (data-closing). Anything else (the account menu) calls useFocusStage.

const open = new Map(); // token -> element (or null)
let seq = 0;

function body() {
  return typeof document === 'undefined' ? null : document.body;
}

function apply(wasOn) {
  const b = body();
  if (!b) return;
  const on = open.size > 0;
  if (on && !wasOn) {
    // Scale about the middle of what's on screen, not the middle of a long
    // page. One layout read per open, none per frame.
    const main = document.querySelector('.app-main');
    if (main) {
      const top = main.getBoundingClientRect().top;
      const h = window.innerHeight || 800;
      b.style.setProperty('--stage-origin-y', `${Math.round(h / 2 - top)}px`);
    }
  }
  let keepMain = false;
  for (const el of open.values()) if (el?.closest?.('.app-main')) keepMain = true;
  b.classList.toggle('stage-on', on);
  b.classList.toggle('stage-keep-main', on && keepMain);
  b.classList.toggle('stage-still', on && prefersReducedMotion());
}

// Opens the stage for one overlay. Returns its release, which is safe to call
// more than once (only the first call counts). Pass the overlay's element so
// the stage knows where it lives.
export function openStage(el = null) {
  const token = ++seq;
  const wasOn = open.size > 0;
  open.set(token, el);
  apply(wasOn);
  return () => {
    if (!open.delete(token)) return;
    apply(true);
  };
}

export function stageCount() {
  return open.size;
}

// For tests: forget every open overlay and clear the body classes.
export function resetFocusStage() {
  open.clear();
  const b = body();
  if (!b) return;
  b.classList.remove('stage-on', 'stage-keep-main', 'stage-still');
  b.style.removeProperty('--stage-origin-y');
}

// Holds the stage while `active` is true (and the component is mounted).
// ref: the overlay's element, so a menu inside the header or the page is
// placed right.
export function useFocusStage(active, ref) {
  useLayoutEffect(() => {
    if (!active) return undefined;
    return openStage(ref?.current || null);
  }, [active, ref]);
}

// The full-screen overlays the stage follows by itself.
export const STAGE_OVERLAYS = '.modal-backdrop, .checkin-blast, .mc-overlay';

export function installFocusStage(doc = document) {
  const held = new Map(); // element -> release
  const sync = () => {
    for (const [el, release] of held) {
      if (el.isConnected && !el.hasAttribute('data-closing')) continue;
      held.delete(el);
      release();
    }
    doc.querySelectorAll(STAGE_OVERLAYS).forEach((el) => {
      if (held.has(el) || el.hasAttribute('data-closing')) return;
      held.set(el, openStage(el));
    });
  };
  const mo = new MutationObserver(sync);
  mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-closing'] });
  sync();
  return () => {
    mo.disconnect();
    for (const release of held.values()) release();
    held.clear();
  };
}

// Where a coach mark's spotlight (CoachSpotlight in
// components/itineraryCoach/CoachVisuals.jsx) puts its clear circle: the
// middle of the target, in whole pixels. Null for a target with no box
// (hidden, or not laid out), which hides the dim.
export function spotlightCenter(rect) {
  if (!rect || (!rect.width && !rect.height)) return null;
  return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
}
