import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PICKABLE_INTERESTS } from '../data/regions';
import { SHORT_CATEGORY } from '../data/categoryLabels';
import { springEasing, supportsLinearEasing } from '../lib/spring';

// Select All's one-time zoom (owner, 2026-11-22): when the Map opens with
// no landmarks showing, the button grows really big, holds a beat, then
// springs back to its size; the chip then pulses three times. On its own
// it plays once per install (frequency of use: a big move is for a rare
// moment, not every Map open), and never after Select All has been used.
// A tap on the map while nothing is picked still replays it. Since the Map
// opens on Select All (owner, 2026-12-30), it never fires on a normal open,
// and clearing Select All doesn't start it: only the next time the bar
// mounts with nothing chosen, or a nudge. A copy of the button does the zoom over everything (the bar
// scrolls and would clip the real one); taps go through to the real button.
const USED_KEY = 'lh.selectAllUsed';
export function selectAllUsed() {
  try {
    return localStorage.getItem(USED_KEY) === '1';
  } catch {
    return false;
  }
}
function markSelectAllUsed() {
  try {
    localStorage.setItem(USED_KEY, '1');
  } catch {
    /* private mode: it just plays again next time */
  }
}
const ZOOM_DELAY_MS = 0; // no wait before it starts
const ZOOM_HOLD_MS = 150;
// Set the first time the zoom plays by itself; it never plays by itself again.
const SEEN_KEY = 'lh.selectAllZoomSeen';
export function selectAllZoomSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}
function markSelectAllZoomSeen() {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* private mode: it may play again next time */
  }
}

// Whether the zoom plays. Pure, for the tests. openedEmpty: the Map opened
// with nothing picked and it hasn't played this open. nudged: a tap on the
// map while nothing is picked. force: a landmark is showing but can't be
// tapped. used: Select All was used before. seen: it has played by itself
// on this install.
export function shouldPlaySelectAllZoom({ needsPick, openedEmpty, nudged, force, used, seen, reduced }) {
  if (!needsPick || reduced) return false;
  if (!force && used) return false;
  if (nudged) return true;
  return openedEmpty && !seen;
}
const GROW = { damping: 1, response: 0.35 };
const SETTLE = { damping: 0.6, response: 0.5 }; // the spring back, with a little bounce
const SPRING_FALLBACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';

// The zoom's size and shift for a button at `r` (DOMRect): about 70% of the
// screen wide, at most 3x, and kept 16 px inside the screen.
export function zoomTarget(r, vw, vh) {
  const scale = Math.max(1.6, Math.min(3, (vw * 0.7) / r.width));
  const w = r.width * scale;
  const h = r.height * scale;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const clamp = (c, half, size) => Math.min(Math.max(c, 16 + half), size - 16 - half);
  return { scale, dx: clamp(cx, w / 2, vw) - cx, dy: clamp(cy, h / 2, vh) - cy };
}

// force: play even after Select All has been used (a landmark is showing
// but can't be tapped yet). nudge: a number that replays it when it goes up
// (a tap on the map while nothing is picked).
function useSelectAllZoom(btnRef, needsPick, { force = false, nudge = 0 } = {}) {
  // Only when the bar mounts with nothing chosen (or a nudge), never on a
  // later change, so clearing Select All doesn't start it.
  const openedEmpty = useRef(needsPick);
  const lastNudge = useRef(nudge);
  useEffect(() => {
    const nudged = nudge !== lastNudge.current;
    lastNudge.current = nudge;
    if (typeof window === 'undefined') return undefined;
    const play = shouldPlaySelectAllZoom({
      needsPick,
      openedEmpty: openedEmpty.current,
      nudged,
      force,
      used: !force && selectAllUsed(),
      seen: selectAllZoomSeen(),
      reduced: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    });
    if (!play) return undefined;
    let clone = null;
    let anim = null;
    let stopped = false;
    const stop = () => {
      stopped = true;
      anim?.cancel();
      clone?.remove();
    };
    const timer = setTimeout(async () => {
      const btn = btnRef.current;
      if (!btn?.animate) return;
      const r = btn.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return;
      openedEmpty.current = false; // once per Map open
      if (!nudged) markSelectAllZoomSeen(); // and on its own, once per install
      document.querySelectorAll('.map-cat-all-zoom').forEach((n) => n.remove());
      clone = btn.cloneNode(true);
      clone.removeAttribute('aria-pressed');
      clone.setAttribute('aria-hidden', 'true');
      clone.tabIndex = -1;
      clone.classList.add('map-cat-all-zoom');
      if (force) clone.classList.add('map-cat-all-zoom-loud');
      Object.assign(clone.style, {
        position: 'fixed',
        left: `${r.left}px`,
        top: `${r.top}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
        margin: '0',
        zIndex: '5000',
        pointerEvents: 'none',
        transformOrigin: 'center',
      });
      document.body.appendChild(clone);
      const { scale, dx, dy } = zoomTarget(r, window.innerWidth, window.innerHeight);
      const big = `translate(${dx}px, ${dy}px) scale(${scale})`;
      const linear = supportsLinearEasing();
      const grow = springEasing(GROW);
      const settle = springEasing(SETTLE);
      try {
        anim = clone.animate([{ transform: 'none' }, { transform: big }], { duration: grow.ms, easing: linear ? grow.easing : 'ease-out', fill: 'forwards' });
        await anim.finished;
        if (stopped) return;
        await new Promise((res) => setTimeout(res, ZOOM_HOLD_MS));
        if (stopped) return;
        anim = clone.animate([{ transform: big }, { transform: 'none' }], { duration: linear ? settle.ms : 600, easing: linear ? settle.easing : SPRING_FALLBACK, fill: 'forwards' });
        await anim.finished;
      } catch {
        /* cancelled: Select All was tapped mid-zoom */
      }
      clone?.remove();
      clone = null;
    }, nudged ? 0 : ZOOM_DELAY_MS);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [btnRef, needsPick, force, nudge]);
}

// urgent: the name of a landmark that's showing on the map but can't be
// tapped until something is picked (opened from the Landmarks tab; owner,
// 2026-11-23). Then the zoom plays even after Select All was used before,
// replays on `nudge`, and a callout says exactly what to do.
// What the Map opens on (owner, 2026-12-30): Select All. Used to be null
// (nothing), which is still where clearing Select All lands.
export const MAP_CATEGORIES_DEFAULT = 'all';

// The sheet's line while Select All is on (the Map opens this way; owner,
// 2026-12-30): says the other choices are there.
export const ALL_HINT = 'Showing all categories. Tap one to see only that kind.';

// My Itinerary (owner, 2026-12-31): the chip right after Select All. On,
// the map shows only the stops of your itinerary for the city you're in,
// numbered in the same visit order as the Itinerary screen
// (lib/useItineraryOrder.js). It's exclusive: it's a list of places, not
// a kind of place, so it never mixes with categories. Turning it on turns
// Select All and every category off; tapping a category from it narrows
// to just that category, the same as from Select All.
export const MY_ITINERARY = 'itinerary';
export const ITIN_HINT = 'Showing your itinerary, numbered in visit order.';
export const itineraryChipLabel = (n) => `My Itinerary, ${n} ${n === 1 ? 'stop' : 'stops'}`;

// The My Itinerary chip's glyph: a route between two stops, and a check
// while it's on, so being on never rests on color alone.
const ROUTE_GLYPH = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="6" cy="18" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
  </svg>
);
const CHECK_GLYPH = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

// itineraryCount: how many stops My Itinerary would show (null hides the
// chip). onAddPlaces: the empty itinerary's "Add places" button.
export default function MapCategoryBar({ value, onChange, className = '', urgent = null, nudge = 0, itineraryCount = null, onAddPlaces = null }) {
  const all = value === 'all';
  const itin = value === MY_ITINERARY;
  const picked = Array.isArray(value) ? value : [];
  const toggle = (id) => {
    // From Select All or My Itinerary, an emoji narrows to just that category.
    if (all || itin) return onChange([id]);
    const next = picked.includes(id) ? picked.filter((c) => c !== id) : [...picked, id];
    onChange(next.length ? next : null);
  };
  const needsPick = value == null;
  const allRef = useRef(null);
  useSelectAllZoom(allRef, needsPick, { force: !!urgent, nudge });
  const inSheet = className.includes('map-cat-bar-sheet');
  const loud = needsPick && !!urgent;
  // My Itinerary on with nothing in it: a note under the bar says how to add.
  const itinEmpty = itin && itineraryCount === 0;
  const callout = loud || itinEmpty;
  // Over the map, the callout sits just under the bar, wherever the bar is.
  const barRef = useRef(null);
  const [calloutTop, setCalloutTop] = useState(null);
  useLayoutEffect(() => {
    if (!callout || inSheet || !barRef.current) return undefined;
    const place = () => setCalloutTop(Math.round(barRef.current.getBoundingClientRect().bottom + 12));
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [callout, inSheet]);
  return (
    <>
    {inSheet && (
      <p className={`map-cat-prompt ${needsPick ? 'needs-pick' : ''}`} role={needsPick ? 'status' : undefined}>
        {needsPick ? 'Choose Select All or a category to see places on the map' : all ? ALL_HINT : itin ? ITIN_HINT : 'Swipe up for picks near you'}
      </p>
    )}
    <div ref={barRef} className={`map-cat-bar ${className} ${needsPick ? 'needs-pick' : ''} ${loud ? 'needs-pick-loud' : ''}`.trim()} role="group" aria-label="Show on the map">
      <button
        ref={allRef}
        type="button"
        className={`map-cat-chip map-cat-all ${all ? 'on' : ''}`}
        aria-pressed={all}
        onClick={() => {
          if (!all) markSelectAllUsed();
          onChange(all ? null : 'all');
        }}
      >
        Select All
      </button>
      {itineraryCount != null && (
        <button
          type="button"
          className={`map-cat-chip map-cat-itin ${itin ? 'on' : ''}`}
          aria-pressed={itin}
          aria-label={itineraryChipLabel(itineraryCount)}
          onClick={() => onChange(itin ? null : MY_ITINERARY)}
        >
          {itin ? CHECK_GLYPH : ROUTE_GLYPH}
          <span className="map-cat-name" aria-hidden="true">
            My Itinerary
          </span>
        </button>
      )}
      {PICKABLE_INTERESTS.map((i) => {
        // While Select All is on, the categories stay plain (not lit): they
        // read as choices to narrow to, and Select All is the one that's on.
        const on = picked.includes(i.id);
        return (
          <button
            key={i.id}
            type="button"
            className={`map-cat-chip ${on ? 'on' : ''}`}
            aria-pressed={on}
            aria-label={i.label}
            title={i.label}
            onClick={() => toggle(i.id)}
          >
            <span aria-hidden="true">{i.icon}</span>
            {/* Every icon has its name beside it (owner, 2026-11-14). */}
            <span className="map-cat-name" aria-hidden="true">
              {SHORT_CATEGORY[i.id] || i.label}
            </span>
          </button>
        );
      })}
    </div>
    {loud && (
      <div className={`map-cat-urgent ${inSheet ? 'in-sheet' : ''}`.trim()} role="alert" style={!inSheet && calloutTop != null ? { top: calloutTop } : undefined}>
        <strong>Tap Select All or a category</strong> to open {urgent} and the places around it.
      </div>
    )}
    {itinEmpty && !loud && (
      <div className={`map-cat-itin-empty ${inSheet ? 'in-sheet' : ''}`.trim()} role="status" style={!inSheet && calloutTop != null ? { top: calloutTop } : undefined}>
        <p>Your itinerary here is empty. Add places and they show up on the map, numbered in the order you'll visit them.</p>
        {onAddPlaces && (
          <button type="button" className="btn btn-primary btn-sm" onClick={onAddPlaces}>
            Add places
          </button>
        )}
      </div>
    )}
    </>
  );
}

// Whether a landmark shows for the bar's value. My Itinerary isn't a
// category: the map draws its numbered stops itself (MapExplore), so no
// landmark passes here while it's on.
export function passesMapCategories(value, landmark) {
  if (value === 'all') return true;
  if (!Array.isArray(value) || !value.length) return false;
  return (landmark.categories || []).some((c) => value.includes(c));
}
