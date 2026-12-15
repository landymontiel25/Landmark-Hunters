// The Itinerary coach's look (lib/itineraryCoach.js), on its own: the gold
// ring on the Itinerary tab, and on the + its ring, three arrows and the
// label. Presentational only, no storage: the host decides when to show
// them (BottomNav and Itinerary from the real coach stage; a preview can
// show them as it likes). All decorative: hidden from VoiceOver, never in
// the way of a tap. Styles: .itin-coach-* in styles/new-ui-live.css.
//
// spotlight (the live app's rings, not a drawn preview): a soft, still dim
// over the rest of the screen with a clear circle around the ring, so the
// eye goes to it (styles/motion-focus.css). It never takes a tap and hides
// while a sheet or dialog is up.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { spotlightCenter } from '../../lib/focusStage';

// The words next to the + (owner, 2026-12-07).
export const COACH_PLUS_LABEL = 'You can build';

// The pulse around the Itinerary tab's icon. Goes inside the icon.
export function TabCoachRing({ spotlight = false }) {
  const ref = useRef(null);
  return (
    <>
      <span ref={ref} className="itin-coach-tab-ring" aria-hidden="true" />
      {spotlight && <CoachSpotlight targetRef={ref} />}
    </>
  );
}

// The pulse around the +. Goes inside the + button.
export function PlusCoachRing({ spotlight = false }) {
  const ref = useRef(null);
  return (
    <>
      <span ref={ref} className="itin-coach-ring" aria-hidden="true" />
      {spotlight && <CoachSpotlight targetRef={ref} />}
    </>
  );
}

// The dim with its clear circle, on <body> so no transformed ancestor (the
// tab bar moves on pinch zoom) clips it. One screen-sized layer with a
// radial gradient, no mask and no blur: it paints once, and again only when
// the ring itself has moved (resize, pinch zoom, the page scrolling the +).
// The dim never animates.
export function CoachSpotlight({ targetRef }) {
  const ref = useRef(null);
  const [host, setHost] = useState(null);
  useEffect(() => setHost(document.body), []);

  useLayoutEffect(() => {
    const el = ref.current;
    const target = targetRef?.current;
    if (!el || !target) return undefined;
    // A screen drawn small inside the tutorial's phone: no page-wide dim.
    if (target.closest('.tut-screen')) {
      el.hidden = true;
      return undefined;
    }
    let frame = 0;
    let last = '';
    const place = () => {
      frame = 0;
      const c = spotlightCenter(target.getBoundingClientRect());
      const key = c ? `${c.x},${c.y}` : '';
      if (key === last) return;
      last = key;
      el.hidden = !c;
      if (!c) return;
      el.style.setProperty('--spot-x', `${c.x}px`);
      el.style.setProperty('--spot-y', `${c.y}px`);
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    place();
    window.addEventListener('resize', soon, { passive: true });
    window.addEventListener('scroll', soon, { passive: true, capture: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', soon);
    vv?.addEventListener('scroll', soon);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', soon);
      window.removeEventListener('scroll', soon, { capture: true });
      vv?.removeEventListener('resize', soon);
      vv?.removeEventListener('scroll', soon);
    };
  }, [host, targetRef]);

  if (!host) return null;
  return createPortal(<div ref={ref} className="coach-spotlight" aria-hidden="true" />, host);
}

// One small arrow pointing right; CSS turns it to point at the +.
export function CoachArrow({ dir }) {
  return (
    <svg className={`itin-coach-arrow itin-coach-arrow--${dir}`} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M2 8h10M8 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The three arrows and the label, next to the + (a sibling of the button,
// inside the + wrapper).
export function PlusCoachHint({ label = COACH_PLUS_LABEL }) {
  return (
    <span className="itin-coach-hint" aria-hidden="true">
      <CoachArrow dir="above" />
      <CoachArrow dir="left" />
      <CoachArrow dir="below" />
      <span className="itin-coach-label">{label}</span>
    </span>
  );
}
