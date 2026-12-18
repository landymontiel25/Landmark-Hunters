import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMap } from 'react-leaflet';
import { prefersReducedMotion } from '../lib/fluidSpring';
import { FULL_FIT_MAX_ZOOM, coarsePointer, fullPadding, restoreScroll, routeView, saveScroll } from '../lib/fullScreenMap';
import './FullScreenMap.css';

// Full screen on every trip map (owner, 2026-12-16): the plan's map (Your
// First Trip, the Itinerary's + builder, the Test tab) and the Itinerary's
// own map. A button in the map's top corner opens it over the whole screen;
// "Exit full screen" (top, clear of the notch) or Escape closes it.
//
// It's the same map, never a second one: the map lives in one DOM node (the
// host) that moves between its place on the page and <body>, the way the
// Test tab's onboarding goes full screen (OfficialOnboardingLab.jsx). On
// <body> no transformed screen, onboarding's fit-to-screen zoom or scroll
// box can trap the fixed overlay. React never remounts anything, so the
// Leaflet map, the picks, the starting point and every other choice on the
// screen stay as they are. The empty slot keeps its size on the page, so
// nothing below it moves.
//
// Opening fits the whole route, every numbered pin and the start
// (FullScreenView, inside the MapContainer). Closing puts back the view the
// map had and every scroll position around it (the page, onboarding's step
// body), so you land where you were. Reduce Motion: no zoom animation.
//
// cooperative (the plan's map, which sits in a page that scrolls): on a
// phone, one finger scrolls the page past the map and two fingers move and
// zoom it, as on map embeds; a one-finger drag on it says so for a moment.
// In full screen there's no page to scroll, so one finger moves the map.
//
// className: the slot's class (the map's box on the page). hostClass: on
// the map's own box, which goes full screen; rules for what's inside the map
// (its pins, Leaflet's container) belong on it, since the slot is left
// behind. label: the map's description for VoiceOver, as an image (only
// for a map with nothing to tap inside: the Itinerary's pins open popups
// with buttons, so it has none).

const FullScreenContext = createContext({ full: false, cooperative: false });

function ExpandIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CollapseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// What Tab can reach inside the overlay: Exit and the map's own controls
// (zoom buttons, the credit's links).
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

// While full screen is up it's a modal dialog: everything else on <body>
// is inert and hidden from VoiceOver, and put back as it was after.
function shutOthers(keep) {
  const shut = [];
  for (const el of document.body.children) {
    if (el === keep || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    shut.push({ el, inert: el.inert === true || el.hasAttribute('inert'), hidden: el.getAttribute('aria-hidden') });
    el.inert = true;
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  }
  return () => {
    for (const { el, inert, hidden } of shut) {
      if (!inert) {
        el.inert = false;
        el.removeAttribute('inert');
      }
      if (hidden == null) el.removeAttribute('aria-hidden');
      else el.setAttribute('aria-hidden', hidden);
    }
  };
}

// How long "Use two fingers" stays after a one-finger drag on the map.
const HINT_MS = 1500;

export default function FullScreenMap({ className = '', hostClass = '', label, cooperative = false, children }) {
  const [full, setFull] = useState(false);
  // Made once, only ever moved, never replaced: the map inside lives on.
  const [host] = useState(() => {
    const node = document.createElement('div');
    node.className = 'map-fs-host';
    return node;
  });
  const slotRef = useRef(null);
  const enterRef = useRef(null);
  const exitRef = useRef(null);
  const scroll = useRef(null);
  const wasFull = useRef(false);
  const hintTimer = useRef(0);
  const [touch] = useState(() => cooperative && coarsePointer());
  const [hint, setHint] = useState(false);

  // The host goes into the slot before the map inside it is made (the slot
  // comes first, so its ref runs first), so Leaflet measures a real box.
  const slot = useCallback(
    (node) => {
      slotRef.current = node;
      if (node && !host.parentNode) node.appendChild(host);
    },
    [host]
  );
  useLayoutEffect(() => {
    const target = full ? document.body : slotRef.current;
    if (target && host.parentNode !== target) target.appendChild(host);
  }, [full, host]);
  useEffect(() => () => host.remove(), [host]);

  // Back on the page: every scroll position as it was, and focus on the
  // button that opened it (without scrolling to it). The positions are put
  // back once the map is in its slot again, then again on the next two
  // frames, after the page has laid itself out with it (a scroll box set
  // before its content is back can be clamped to 0), and after the page
  // stops being inert.
  const settle = useRef(0);
  const putBack = () => {
    const saved = scroll.current || [];
    restoreScroll(saved);
    cancelAnimationFrame(settle.current);
    settle.current = requestAnimationFrame(() => {
      restoreScroll(saved);
      settle.current = requestAnimationFrame(() => restoreScroll(saved));
    });
  };
  useEffect(() => () => cancelAnimationFrame(settle.current), []);
  useLayoutEffect(() => {
    if (full) {
      wasFull.current = true;
      return;
    }
    if (!wasFull.current) return;
    putBack();
    enterRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  useEffect(() => {
    if (!full) return undefined;
    exitRef.current?.focus({ preventScroll: true });
    // Escape closes the map, not whatever full-screen view is under it (the
    // Test tab's onboarding): caught first, on the way down. Tab and
    // Shift-Tab go round the overlay's own controls, never behind it.
    const onKey = (e) => {
      if (e.key === 'Tab') {
        const box = exitRef.current?.closest('.map-fs');
        const all = box ? [...box.querySelectorAll(FOCUSABLE)] : [];
        if (!all.length) return;
        const first = all[0];
        const last = all[all.length - 1];
        const at = document.activeElement;
        if (e.shiftKey && (at === first || !box.contains(at))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (at === last || !box.contains(at))) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      setFull(false);
    };
    window.addEventListener('keydown', onKey, true);
    const reopen = shutOthers(host);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('map-fs-open');
    return () => {
      window.removeEventListener('keydown', onKey, true);
      reopen();
      document.body.style.overflow = overflow;
      document.body.classList.remove('map-fs-open');
      // Again once the page can scroll, in case unlocking it moved it, and
      // focus back on the button that opened it now the page isn't inert.
      putBack();
      enterRef.current?.focus({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  useEffect(() => () => clearTimeout(hintTimer.current), []);

  const enter = () => {
    scroll.current = saveScroll(slotRef.current);
    setHint(false);
    setFull(true);
  };
  const onTouchMove = (e) => {
    if (!touch || full || e.touches?.length !== 1) return;
    setHint(true);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(false), HINT_MS);
  };

  return (
    <>
      <div ref={slot} className={`map-fs-slot ${className}`.trim()} />
      {createPortal(
        <div
          className={`map-fs ${hostClass}${full ? ' is-full' : ''}`.trim()}
          role={full ? 'dialog' : undefined}
          aria-modal={full ? 'true' : undefined}
          aria-label={full ? 'Map, full screen' : undefined}
          onTouchMove={touch ? onTouchMove : undefined}
        >
          <div className="map-fs-map" role={label ? 'img' : undefined} aria-label={label}>
            <FullScreenContext.Provider value={{ full, cooperative: touch }}>{children}</FullScreenContext.Provider>
          </div>
          {full ? (
            <button type="button" className="map-fs-exit" ref={exitRef} onClick={() => setFull(false)}>
              <CollapseIcon />
              <span>Exit full screen</span>
            </button>
          ) : (
            <button type="button" className="map-fs-enter" ref={enterRef} onClick={enter} aria-label="Show the map full screen">
              <ExpandIcon />
            </button>
          )}
          {touch && !full && (
            <p className={`map-fs-hint${hint ? ' is-on' : ''}`} aria-hidden="true">
              Use two fingers to move the map
            </p>
          )}
        </div>,
        host
      )}
    </>
  );
}

// Inside the MapContainer: opening full screen re-reads the map's new size
// and fits the whole route (points: every pin, the start included);
// closing re-reads it and puts back the view from before. onOwnMove is
// called just before each move of ours, so a map that tells your pans from
// its own (PlanMap) doesn't count these as yours.
export function FullScreenView({ points = [], onOwnMove }) {
  const map = useMap();
  const { full, cooperative } = useContext(FullScreenContext);
  const saved = useRef(null);
  const latest = useRef(points);
  latest.current = points;
  const own = useRef(onOwnMove);
  own.current = onOwnMove;
  const seen = useRef(full);
  useEffect(() => {
    if (seen.current === full) return;
    seen.current = full;
    if (full) {
      saved.current = { center: map.getCenter(), zoom: map.getZoom() };
      map.invalidateSize(false);
      const view = routeView(latest.current);
      if (!view) return;
      const animate = !prefersReducedMotion();
      own.current?.();
      if (view.bounds) map.fitBounds(view.bounds, { ...fullPadding(map.getSize()), maxZoom: FULL_FIT_MAX_ZOOM, animate });
      else map.setView(view.center, view.zoom, { animate });
      return;
    }
    map.invalidateSize(false);
    if (saved.current) {
      own.current?.();
      map.setView(saved.current.center, saved.current.zoom, { animate: false });
    }
    saved.current = null;
  }, [full, map]);
  // Cooperative gestures (see above): one finger moves the map only in
  // full screen.
  useEffect(() => {
    if (!cooperative || !map.dragging) return;
    if (full) map.dragging.enable();
    else map.dragging.disable();
  }, [cooperative, full, map]);
  return null;
}
