// @vitest-environment jsdom
// The tab bar's sliding active pill (item 23, owner 2026-12-15): one pill
// under the active tab that springs to the next one, stretching toward it
// on the way and snapping back to its own width as it lands. The link
// navigates at once; the pill never delays it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const auth = { user: { uid: 'me', email: 'me@example.com' } };
const feed = { city: null };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/useFeedGate', () => ({ useFeedCity: () => feed.city }));

import BottomNav, { BottomNavFallback } from './BottomNav';
import { stretchScale } from '../lib/useSlidingPill';

const TAB_W = 70;

// jsdom does no layout: give every tab a 70 px box, side by side.
const protoDescs = {};
function fakeLayout() {
  const P = HTMLElement.prototype;
  for (const k of ['offsetLeft', 'offsetTop', 'offsetWidth', 'offsetHeight']) protoDescs[k] = Object.getOwnPropertyDescriptor(P, k);
  const tabIndex = (el) => [...el.parentElement.children].filter((c) => c.tagName === 'A').indexOf(el);
  Object.defineProperty(P, 'offsetWidth', {
    configurable: true,
    get() {
      if (this.tagName === 'A') return TAB_W;
      if (this.classList.contains('bottom-nav-track')) return TAB_W * 7;
      return 0;
    },
  });
  Object.defineProperty(P, 'offsetHeight', { configurable: true, get() { return this.tagName === 'A' ? 56 : 0; } });
  Object.defineProperty(P, 'offsetTop', { configurable: true, get() { return 0; } });
  Object.defineProperty(P, 'offsetLeft', { configurable: true, get() { return this.tagName === 'A' ? tabIndex(this) * TAB_W : 0; } });
}
function restoreLayout() {
  for (const [k, d] of Object.entries(protoDescs)) if (d) Object.defineProperty(HTMLElement.prototype, k, d);
}

// Drive requestAnimationFrame by hand, 60 frames a second.
let tick;
function frames() {
  let now = 0;
  const queue = [];
  vi.stubGlobal('requestAnimationFrame', (fn) => queue.push(fn));
  vi.stubGlobal('cancelAnimationFrame', () => queue.splice(0));
  return (n = 1) => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      for (const fn of queue.splice(0)) fn(now);
    }
  };
}

let container;
let root;
let seenPath;
function Probe() {
  seenPath = useLocation().pathname;
  return null;
}

beforeEach(() => {
  fakeLayout();
  tick = frames();
  feed.city = null;
  delete window.matchMedia;
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
  restoreLayout();
  vi.unstubAllGlobals();
  delete window.matchMedia;
});

function ui(path) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <BottomNav />
      <Probe />
    </MemoryRouter>
  );
}
function render(path = '/') {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(ui(path)));
  return container;
}
const pill = (el) => el.querySelector('.bottom-nav-pill');
const link = (el, label) => [...el.querySelectorAll('a')].find((a) => a.textContent.includes(label));
const tx = (el) => Number(/translateX\(([-\d.]+)px\)/.exec(pill(el).style.transform)?.[1]);
const sx = (el) => Number(/scaleX\(([\d.]+)\)/.exec(pill(el).style.transform)?.[1] ?? 1);

describe('BottomNav sliding pill', () => {
  it('puts one decorative pill inside the track, under the active tab, without animating on first mount', () => {
    const el = render('/landmarks');
    const nav = el.querySelector('nav.bottom-nav');
    const track = nav.querySelector(':scope > .bottom-nav-track');
    expect(track).not.toBeNull();
    expect(el.querySelectorAll('.bottom-nav-pill')).toHaveLength(1);
    expect(pill(el).parentElement).toBe(track);
    expect(pill(el).getAttribute('aria-hidden')).toBe('true');
    expect(link(el, 'Landmarks').classList.contains('active')).toBe(true);
    // Landmarks is the second tab: already there, no frames needed.
    expect(pill(el).style.transform).toBe(`translateX(${TAB_W}px)`);
    expect(pill(el).style.width).toBe(`${TAB_W}px`);
    expect(pill(el).style.height).toBe('56px');
    // The nav's own transform is left to the pinch-zoom code.
    expect(nav.style.transform).toBe('');
  });

  it('navigates synchronously on click; the pill then springs, stretches toward the tab and lands at scale 1', () => {
    const el = render('/');
    expect(tx(el)).toBe(0);
    act(() => link(el, 'Itinerary').click());
    // The route changed in the same tick as the tap, before any frame.
    expect(seenPath).toBe('/itinerary');
    expect(link(el, 'Itinerary').classList.contains('active')).toBe(true);
    expect(tx(el)).toBe(0);
    let maxScale = 1;
    for (let i = 0; i < 12; i++) {
      tick();
      maxScale = Math.max(maxScale, sx(el));
      // Stretching to the right: grows from the trailing (left) edge, and
      // the leading edge never runs past the destination tab.
      if (sx(el) > 1) {
        expect(pill(el).style.transformOrigin).toBe('left center');
        expect(tx(el) + TAB_W * sx(el)).toBeLessThanOrEqual(3 * TAB_W + TAB_W + 0.01);
      }
    }
    expect(maxScale).toBeGreaterThan(1.1);
    expect(maxScale).toBeLessThanOrEqual(1.35);
    tick(120);
    expect(pill(el).style.transform).toBe(`translateX(${3 * TAB_W}px)`);
  });

  it('stretches from the right edge when moving left, and retargets mid-slide from where it is', () => {
    const el = render('/profile');
    expect(tx(el)).toBe(4 * TAB_W);
    act(() => link(el, 'Map').click());
    tick(4);
    expect(pill(el).style.transformOrigin).toBe('right center');
    const mid = tx(el);
    expect(mid).toBeLessThan(4 * TAB_W);
    expect(mid).toBeGreaterThan(0);
    // Second tap mid-slide: no jump, carries on from the current spot.
    act(() => link(el, 'Itinerary').click());
    expect(seenPath).toBe('/itinerary');
    expect(tx(el)).toBe(mid);
    tick(120);
    expect(pill(el).style.transform).toBe(`translateX(${3 * TAB_W}px)`);
  });

  it('reduced motion: the pill moves instantly, with no stretch', () => {
    window.matchMedia = (q) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} });
    const el = render('/');
    act(() => link(el, 'Profile').click());
    expect(seenPath).toBe('/profile');
    expect(pill(el).style.transform).toBe(`translateX(${4 * TAB_W}px)`);
  });

  it('jumps into place without sliding when the number of tabs changes', () => {
    const el = render('/');
    expect(tx(el)).toBe(0);
    feed.city = 'philadelphia';
    act(() => root.render(ui('/')));
    // Feed is now first, so Map is the second tab: there at once.
    expect(link(el, 'Feed')).toBeTruthy();
    expect(pill(el).style.transform).toBe(`translateX(${TAB_W}px)`);
  });

  it('hides the pill on a route that is no tab, and jumps (not slides) when a tab is active again', () => {
    const el = render('/settings');
    expect(pill(el).style.opacity).toBe('0');
    act(() => link(el, 'Itinerary').click());
    expect(pill(el).style.opacity).toBe('');
    expect(pill(el).style.transform).toBe(`translateX(${3 * TAB_W}px)`);
  });

  it('the crash fallback shares the track layout but has no pill', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<BottomNavFallback />));
    expect(container.querySelector('nav.bottom-nav > .bottom-nav-track')).not.toBeNull();
    expect(container.querySelector('.bottom-nav-pill')).toBeNull();
    expect(container.querySelectorAll('.bottom-nav-track a').length).toBeGreaterThan(0);
  });
});

describe('stretchScale', () => {
  it('is 1 at rest or without stretch, and capped at max', () => {
    expect(stretchScale(0, 70, { max: 0.35, lead: 0.035 })).toBe(1);
    expect(stretchScale(500, 70, null)).toBe(1);
    expect(stretchScale(-100000, 70, { max: 0.35, lead: 0.035 })).toBe(1.35);
    expect(stretchScale(400, 70, { max: 0.35, lead: 0.035 })).toBeCloseTo(1.2, 5);
  });
});
