// @vitest-environment jsdom
// The account menu as a glass panel (item 21): it grows out of the pill and
// shrinks back into it, stays mounted while it leaves, closes on a tap
// anywhere else (pointer or touch) and on Escape, and its items do what
// they did before.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: globalThis.__me, firebaseEnabled: true, signOutUser: async () => {} }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me', requests: [] }) }));
vi.mock('../lib/AdminModeContext', () => ({
  useAdminMode: () => ({ adminMode: false, canUseAdminMode: false, setAdminMode: () => {} }),
}));
vi.mock('../lib/PairStreakContext', () => ({ usePairStreaks: () => ({ streaks: [] }) }));
vi.mock('../lib/soloStreaks', () => ({
  ensureSoloStreak: async () => ({}),
  watchNewCheckins: () => () => {},
  closeSoloToday: async () => ({}),
  subscribeMySoloStreak: () => () => {},
}));
vi.mock('../lib/leaderboard', () => ({ subscribeLeaderboard: () => () => {}, subscribeMyLeaderboardEntry: () => () => {}, rankOf: () => 1, getMyLeaderboardEntry: async () => null, cleanName: (n) => n }));
vi.mock('../lib/notifications', () => ({ subscribeMyNotifications: () => () => {} }));

import Header from './Header';
import { resetFocusStage } from '../lib/focusStage';

globalThis.__me = { uid: 'me' };

// Drive requestAnimationFrame by hand, 60 frames a second.
let queue = [];
let now = 0;
const tick = (n = 1) =>
  act(() => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      const run = queue.splice(0);
      for (const fn of run) fn(now);
    }
  });

function reducedMotion(on) {
  vi.stubGlobal('matchMedia', (q) => ({ matches: on && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
}

let container;
let root;
beforeEach(() => {
  queue = [];
  vi.stubGlobal('requestAnimationFrame', (fn) => queue.push(fn));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  reducedMotion(false);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  resetFocusStage();
});

function Where() {
  return <span id="where">{useLocation().pathname}</span>;
}

async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <Header />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    )
  );
}
const trigger = () => container.querySelector('.profile-menu-trigger');
const panel = () => container.querySelector('.points-popover');
const open = () => act(async () => trigger().click());

describe('Account menu: glass, slide, dismiss', () => {
  it('is a glass panel that grows from the pill on a spring, with focus inside', async () => {
    await render();
    await open();
    const p = panel();
    expect(p.classList.contains('glass-surface')).toBe(true);
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(p);
    expect(p.style.transformOrigin).toMatch(/^calc\(100% - \d+px\) 0/);
    // Starts small and clear, settles at full size with no inline styles.
    expect(Number(p.style.opacity)).toBeLessThan(0.1);
    expect(p.style.transform).toMatch(/scale\(0\.9/);
    expect(p.style.willChange).toBe('transform, opacity');
    await tick(10);
    expect(Number(p.style.opacity)).toBeGreaterThan(0.5);
    await tick(80);
    expect(p.style.opacity).toBe('');
    expect(p.style.transform).toBe('');
    expect(p.style.willChange).toBe('');
  });

  it('a tap elsewhere (pointerdown) closes it, and it stays mounted while it leaves', async () => {
    await render();
    await open();
    await tick(80);
    await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(panel()).toBeTruthy();
    expect(panel().classList.contains('is-closing')).toBe(true);
    await tick(4);
    expect(panel()).toBeTruthy();
    expect(Number(panel().style.opacity)).toBeLessThan(1);
    await tick(80);
    expect(panel()).toBeNull();
  });

  it('a touch elsewhere (touchstart) closes it too, but a press inside does not', async () => {
    await render();
    await open();
    await act(async () => panel().dispatchEvent(new Event('pointerdown', { bubbles: true })));
    await act(async () => panel().dispatchEvent(new Event('touchstart', { bubbles: true })));
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    await act(async () => document.body.dispatchEvent(new Event('touchstart', { bubbles: true })));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    await tick(80);
    expect(panel()).toBeNull();
  });

  it('Escape closes it and focus goes back to the pill', async () => {
    await render();
    await open();
    expect(document.activeElement).toBe(panel());
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger());
    await tick(80);
    expect(panel()).toBeNull();
  });

  it('a tap on the pill mid-exit reverses it from where it is', async () => {
    await render();
    await open();
    await tick(80);
    await act(async () => trigger().click());
    await tick(5);
    const mid = Number(panel().style.opacity);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    await act(async () => trigger().click());
    expect(panel().classList.contains('is-closing')).toBe(false);
    await tick(1);
    // No jump back to zero: it carries on from where it was.
    expect(Number(panel().style.opacity || 1)).toBeGreaterThan(mid * 0.5);
    await tick(80);
    expect(panel().style.opacity).toBe('');
  });

  it('stages the focus: a light dim under it and the page steps back, until it starts to leave', async () => {
    await render();
    expect(document.body.classList.contains('stage-on')).toBe(false);
    await open();
    const dim = container.querySelector('.stage-dim-light');
    expect(dim).toBeTruthy();
    expect(dim.getAttribute('aria-hidden')).toBe('true');
    // Under the panel in the DOM (and z-index 29 vs 30 in motion-focus.css).
    expect(dim.nextElementSibling).toBe(panel());
    expect(document.body.classList.contains('stage-on')).toBe(true);
    await tick(80);
    // A tap on the page closes it as before; the dim fades with the panel.
    await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.stage-dim-light').classList.contains('is-closing')).toBe(true);
    expect(document.body.classList.contains('stage-on')).toBe(false);
    await tick(80);
    expect(container.querySelector('.stage-dim-light')).toBeNull();
  });

  it('reduced motion: a short opacity fade, nothing slides or scales', async () => {
    reducedMotion(true);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // A Web Animation, not a CSS transition: theme.css's global
    // reduced-motion rule cuts transitions to 0.01ms, which made it a swap.
    const animate = vi.fn(() => ({ cancel() {} }));
    Element.prototype.animate = animate;
    try {
      await render();
      await open();
      expect(panel().style.transform).toBe('');
      expect(panel().style.transition).toBe('');
      expect(animate).toHaveBeenLastCalledWith([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'linear' });
      expect(panel().style.opacity).toBe('1');
      await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
      expect(animate).toHaveBeenLastCalledWith([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'linear' });
      expect(panel().style.opacity).toBe('0');
      expect(panel().style.transform).toBe('');
      await act(async () => vi.advanceTimersByTime(160));
      expect(panel()).toBeNull();
    } finally {
      delete Element.prototype.animate;
      vi.useRealTimers();
    }
  });

  it('items still do the same thing: Notifications and View Profile navigate and close', async () => {
    await render();
    await open();
    const notif = [...panel().querySelectorAll('button')].find((b) => b.textContent.includes('Notifications'));
    await act(async () => notif.click());
    expect(container.querySelector('#where').textContent).toBe('/notifications');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    await tick(80);
    expect(panel()).toBeNull();

    await open();
    const view = [...panel().querySelectorAll('a')].find((a) => a.textContent.includes('View Profile'));
    expect(view.getAttribute('href')).toBe('/profile');
    await act(async () => view.click());
    expect(container.querySelector('#where').textContent).toBe('/profile');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });
});
