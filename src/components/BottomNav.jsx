import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import MaprTabIcon from './MaprTabIcon';
import { useAuth } from '../lib/AuthContext';
import useTestAccess from '../lib/useTestAccess';
import { useFeedCity } from '../lib/useFeedGate';
import { useItineraryCoach } from '../lib/itineraryCoach';
import { TabCoachRing } from './itineraryCoach/CoachVisuals';
import useSlidingPill from '../lib/useSlidingPill';
import useBarBend from '../lib/useBarBend';

// 5 tabs -- Setup is no longer one of them (trips are built with the +
// on the Itinerary tab now). Mapr sits dead center: it's the app's home
// screen, the one thing people open every day, so it gets the "create"
// position instead of an end slot.
export const NAV_ITEMS = [
  { to: '/', label: 'Map', icon: '\u{1F310}', end: true },
  { to: '/landmarks', label: 'Landmarks', icon: '\u{1F4CD}' },
  // The Landmark Hunters logo in a squircle (owner, 2026-11-14; was a brain).
  { to: '/mapr', label: 'Mapr', icon: <MaprTabIcon /> },
  { to: '/itinerary', label: 'Itinerary', icon: '\u{1F5FA}\u{FE0F}', tab: 'itinerary' },
  { to: '/profile', label: 'Profile', icon: '\u{1F3C6}' },
];

// The Feed tab (Phase 6), first in the bar, only in a city past the
// density gate.
const FEED_TAB = { to: '/feed', label: 'Feed', icon: '\u{1F4F0}' };

// Sandbox for trying out sign-up/onboarding (screens/OnboardingLab).
// Only the owner and his dad see it, as the server decides
// (api/test-access.js, owner, 2026-12-25; was the owner only, 2026-11-14).
const TEST_TAB = { to: '/test', label: 'Test', icon: '\u{1F9EA}' };

// The active-tab highlight is one pill that springs from tab to tab
// (docs/design-language.md §8). While it travels it stretches toward the
// next tab, at most 35% wider, and is back to its own width as it lands
// (owner's stretch-then-snap, an exception to "no overshoot"). The lead
// stays under 1/omega for the 0.32 s spring so the leading edge never runs
// past the tab it is going to.
const PILL_STRETCH = { max: 0.35, lead: 0.035 };

// Plain-anchor stand-in, shown by App's boundary if BottomNav itself crashes:
// without it the user has no way off the current screen except a reload.
// Uses hash links so it needs nothing from the router or any context.
export function BottomNavFallback() {
  return (
    <nav className="bottom-nav" aria-label="Main">
      <span className="bottom-nav-surface" aria-hidden="true" />
      {/* Same track as the real bar so it lays out the same; no pill,
          since nothing here knows which tab is open. */}
      <div className="bottom-nav-track">
        {NAV_ITEMS.map((item) => (
          <a key={item.to} href={`#${item.to}`}>
            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}

export default function BottomNav() {
  const navRef = useRef(null);
  const trackRef = useRef(null);
  const pillRef = useRef(null);
  const surfaceRef = useRef(null);
  const { pathname } = useLocation();
  const { user } = useAuth();
  const feedCity = useFeedCity();
  const base = feedCity ? [FEED_TAB, ...NAV_ITEMS] : NAV_ITEMS;
  const testAccess = useTestAccess();
  const tabs = testAccess.allowed ? [...base, TEST_TAB] : base;
  // The Itinerary coach's first step (lib/itineraryCoach.js): a gold ring
  // pulses around the Itinerary icon until the tab is opened. Decorative
  // only; it never blocks a tap.
  const coachStage = useItineraryCoach(user?.uid);
  // Keyed off the route: the link navigates on tap as always, and the pill
  // follows whichever NavLink React Router marked active. A tab added or
  // removed (Feed, Test) jumps it into place instead of sliding.
  useSlidingPill(trackRef, pillRef, pathname, {
    selector: 'a.active',
    layoutKey: tabs.map((t) => t.to).join('|'),
    stretch: PILL_STRETCH,
  });
  // Pressing a tab bends the bar's background toward the finger and
  // springs it back on release. Only the surface moves, never the links.
  useBarBend(trackRef, surfaceRef);

  // If the page is zoomed anyway (pinch), position: fixed sticks to the
  // unzoomed layout viewport on iOS and the bar lands mid-screen. The
  // visual viewport API says where the visible area actually is; shift
  // the bar by the difference so it stays on the visible bottom edge.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = navRef.current;
    if (!vv || !el) return;
    const update = () => {
      // Only when actually zoomed in. At scale 1 iOS (especially the
      // home-screen app) can report the visible area a few dozen px
      // shorter than the window, which would nudge the bar up for no
      // reason and leave a gap under it.
      if (vv.scale <= 1.02) {
        el.style.transform = '';
        return;
      }
      const shift = Math.round(vv.offsetTop + vv.height - window.innerHeight);
      el.style.transform = shift ? `translateY(${shift}px) translateZ(0)` : '';
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  return (
    <nav className="bottom-nav" ref={navRef} aria-label="Main">
      {/* The bar's look (background, hairline, shadow) lives on this
          surface, which bends on press (useBarBend). The nav itself
          carries the pinch-zoom transform above, so every animated
          transform lives on its children. */}
      <span className="bottom-nav-surface" ref={surfaceRef} aria-hidden="true" />
      <div className="bottom-nav-track" ref={trackRef}>
        <span className="bottom-nav-pill" ref={pillRef} aria-hidden="true" />
        {tabs.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            data-tab={item.tab}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            <span className="nav-icon" aria-hidden="true">
              {item.icon}
              {item.tab === 'itinerary' && coachStage === 'tab' && <TabCoachRing spotlight />}
            </span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
