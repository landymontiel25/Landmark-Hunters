// @vitest-environment jsdom
// Pressing a tab bends the bar (item 22, owner 2026-12-15): the bar's
// background surface widens a hair and dips toward the finger on
// touch-down, follows it while held, and springs back on release. Only the
// decorative surface moves: the links (hit targets) and the nav (which
// carries the pinch-zoom transform) never get a transform from it.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { readFileSync } from 'node:fs';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const auth = { user: { uid: 'me', email: 'me@example.com' } };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/useFeedGate', () => ({ useFeedCity: () => null }));

import BottomNav, { BottomNavFallback } from './BottomNav';
import { bendTransform, touchOffset, bendOrigin } from '../lib/useBarBend';

// The track sits 100..400 px across the screen.
const RECT = { left: 100, right: 400, top: 700, bottom: 768, width: 300, height: 68, x: 100, y: 700 };

// Drive requestAnimationFrame by hand, 60 frames a second.
let tick;
function frames() {
  let now = 0;
  let id = 0;
  const queue = new Map();
  vi.stubGlobal('requestAnimationFrame', (fn) => {
    queue.set(++id, fn);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (i) => queue.delete(i));
  return (n = 1) => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      const due = [...queue.values()];
      queue.clear();
      for (const fn of due) fn(now);
    }
  };
}

// jsdom may not ship PointerEvent; a MouseEvent with the pointer fields
// behaves the same for these listeners.
function pointer(type, target, { x = 0, id = 1, pointerType = 'touch', button = 0 } = {}) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button });
  Object.defineProperty(e, 'pointerId', { value: id });
  Object.defineProperty(e, 'pointerType', { value: pointerType });
  Object.defineProperty(e, 'isPrimary', { value: true });
  act(() => {
    target.dispatchEvent(e);
  });
  return e;
}

let container;
let root;
let seenPath;
function Probe() {
  seenPath = useLocation().pathname;
  return null;
}

beforeEach(() => {
  tick = frames();
  delete window.matchMedia;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    return this.classList.contains('bottom-nav-track') ? RECT : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
  });
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window.matchMedia;
});

function render(path = '/') {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <BottomNav />
        <Probe />
      </MemoryRouter>
    )
  );
  return container;
}
const surface = (el) => el.querySelector('.bottom-nav-surface');
const link = (el, label) => [...el.querySelectorAll('a')].find((a) => a.textContent.includes(label));
const scales = (el) => {
  const m = /scale\(([\d.]+), ([\d.]+)\)/.exec(surface(el).style.transform);
  return m ? [Number(m[1]), Number(m[2])] : [1, 1];
};
const reduceMotion = () => {
  window.matchMedia = (q) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} });
};

describe('BottomNav press bend', () => {
  it('has one decorative surface, a direct child of the nav behind the track, at rest with no transform', () => {
    const el = render('/');
    const nav = el.querySelector('nav.bottom-nav');
    expect(el.querySelectorAll('.bottom-nav-surface')).toHaveLength(1);
    expect(surface(el).parentElement).toBe(nav);
    expect(nav.firstElementChild).toBe(surface(el));
    expect(surface(el).getAttribute('aria-hidden')).toBe('true');
    expect(surface(el).style.transform).toBe('');
    expect(surface(el).style.willChange).toBe('');
  });

  it('bends on pointerdown with the origin at the touch x, follows the finger, and never prevents default', () => {
    const el = render('/');
    const nav = el.querySelector('nav.bottom-nav');
    // A quarter of the way across the bar: u = -0.5, origin 25%.
    const down = pointer('pointerdown', link(el, 'Landmarks'), { x: 175 });
    expect(down.defaultPrevented).toBe(false);
    expect(surface(el).style.transformOrigin).toBe('25% 100%');
    expect(surface(el).style.willChange).toBe('transform');
    tick(30);
    const [sx, sy] = scales(el);
    expect(sx).toBeCloseTo(1.015, 3);
    expect(sy).toBeCloseTo(0.97, 3);
    expect(link(el, 'Landmarks').hasAttribute('data-pressed')).toBe(true);
    // Moving the finger moves the origin, on the next frame.
    const move = pointer('pointermove', window, { x: 325 });
    expect(move.defaultPrevented).toBe(false);
    expect(surface(el).style.transformOrigin).toBe('25% 100%');
    tick();
    expect(surface(el).style.transformOrigin).toBe('75% 100%');
    // Links and the nav never carry a transform from the bend.
    for (const a of el.querySelectorAll('a')) expect(a.style.transform).toBe('');
    expect(nav.style.transform).toBe('');
    pointer('pointerup', window, { x: 325 });
  });

  it('springs back to identity on release, from where it is, and drops will-change', () => {
    const el = render('/');
    pointer('pointerdown', link(el, 'Map'), { x: 150 });
    tick(3);
    const [midX] = scales(el);
    expect(midX).toBeGreaterThan(1);
    const up = pointer('pointerup', window, { x: 150 });
    expect(up.defaultPrevented).toBe(false);
    expect(link(el, 'Map').hasAttribute('data-pressed')).toBe(false);
    // No jump on release.
    expect(scales(el)[0]).toBe(midX);
    let min = 1;
    for (let i = 0; i < 120; i++) {
      tick();
      min = Math.min(min, scales(el)[0]);
    }
    // A hint of give past rest at most, never a visible wobble.
    expect(min).toBeGreaterThan(0.998);
    expect(surface(el).style.transform).toBe('');
    expect(surface(el).style.willChange).toBe('');
  });

  it('pointercancel (the page took the touch to scroll) releases it too', () => {
    const el = render('/');
    pointer('pointerdown', link(el, 'Map'), { x: 150 });
    tick(10);
    pointer('pointercancel', window, { x: 150 });
    tick(120);
    expect(surface(el).style.transform).toBe('');
  });

  it('ignores a second finger and moves from other pointers', () => {
    const el = render('/');
    pointer('pointerdown', link(el, 'Map'), { x: 100, id: 1 });
    pointer('pointerdown', link(el, 'Profile'), { x: 400, id: 2 });
    expect(surface(el).style.transformOrigin).toBe('0% 100%');
    pointer('pointermove', window, { x: 400, id: 2 });
    tick();
    expect(surface(el).style.transformOrigin).toBe('0% 100%');
    pointer('pointerup', window, { id: 2 });
    tick(10);
    expect(surface(el).style.transform).not.toBe('');
    pointer('pointerup', window, { id: 1 });
    tick(120);
    expect(surface(el).style.transform).toBe('');
  });

  it('reduced motion: no bend at all, but the pressed tab is still marked for the press feedback', () => {
    reduceMotion();
    const el = render('/');
    pointer('pointerdown', link(el, 'Landmarks'), { x: 175 });
    tick(30);
    expect(surface(el).style.transform).toBe('');
    expect(surface(el).style.willChange).toBe('');
    expect(link(el, 'Landmarks').hasAttribute('data-pressed')).toBe(true);
    pointer('pointerup', window, { x: 175 });
    expect(link(el, 'Landmarks').hasAttribute('data-pressed')).toBe(false);
    expect(surface(el).style.transform).toBe('');
  });

  it('a tap still navigates at once, mid-bend, and the link box is untouched', () => {
    const el = render('/');
    const target = link(el, 'Itinerary');
    pointer('pointerdown', target, { x: 300 });
    tick(2);
    pointer('pointerup', window, { x: 300 });
    act(() => target.click());
    expect(seenPath).toBe('/itinerary');
    expect(target.style.transform).toBe('');
    expect(el.querySelector('nav.bottom-nav').style.transform).toBe('');
  });

  it('listens passively for pointerdown on the track', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'addEventListener');
    render('/');
    // React's own root listeners sit on the container; ours is on the track.
    const i = spy.mock.calls.findIndex(([type], n) => type === 'pointerdown' && spy.mock.contexts[n].classList?.contains('bottom-nav-track'));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(spy.mock.calls[i][2]).toEqual({ passive: true });
  });

  it('a mouse right-click does not bend the bar', () => {
    const el = render('/');
    pointer('pointerdown', link(el, 'Map'), { x: 150, pointerType: 'mouse', button: 2 });
    tick(30);
    expect(surface(el).style.transform).toBe('');
  });

  it('the track and links are touch-action: pan-y, so a sideways drag keeps the press and a vertical one still scrolls', () => {
    const css = readFileSync('src/styles/new-ui-live.css', 'utf8');
    const rule = /html\[data-theme\] body \.bottom-nav-track,\s*html\[data-theme\] body \.bottom-nav-track > a \{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    expect(rule[1]).toMatch(/touch-action:\s*pan-y;/);
  });

  it('the crash fallback keeps the surface so the bar looks the same', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<BottomNavFallback />));
    expect(container.querySelector('nav.bottom-nav > .bottom-nav-surface')).not.toBeNull();
  });
});

describe('bend helpers', () => {
  it('maps the touch across the bar to -1..1, clamped', () => {
    expect(touchOffset(100, RECT)).toBe(-1);
    expect(touchOffset(250, RECT)).toBe(0);
    expect(touchOffset(400, RECT)).toBe(1);
    expect(touchOffset(900, RECT)).toBe(1);
    expect(touchOffset(50, { left: 0, width: 0 })).toBe(0);
    expect(bendOrigin(0)).toBe('50% 100%');
  });

  it('is the identity at rest and tiny when fully pressed', () => {
    expect(bendTransform(0)).toBe('');
    expect(bendTransform(1)).toBe('scale(1.015, 0.97)');
  });
});
