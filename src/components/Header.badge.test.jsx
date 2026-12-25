// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let roots = [];
afterEach(() => {
  roots.forEach((r) => act(() => r.unmount()));
  roots = [];
  container?.remove();
  vi.resetModules();
});

let subscribers = [];
const pushRows = (rows) => subscribers.forEach((f) => f(rows));
async function renderHeader({ notifications = [], requests = [], signOutUser = vi.fn() } = {}) {
  subscribers = [];
  // One user object, like the real AuthContext (a new one each render would
  // re-subscribe on every render).
  const me = { uid: 'me' };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: me, firebaseEnabled: true, signOutUser }) }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me', requests }) }));
  vi.doMock('../lib/AdminModeContext', () => ({
    useAdminMode: () => ({ adminMode: false, canUseAdminMode: false, setAdminMode: vi.fn() }),
  }));
  vi.doMock('../lib/PairStreakContext', () => ({ usePairStreaks: () => ({ streaks: [] }) }));
  vi.doMock('../lib/soloStreaks', () => ({
    ensureSoloStreak: vi.fn(async () => ({})),
    watchNewCheckins: (...a) => (globalThis.__watchNew || (() => () => {}))(...a),
    closeSoloToday: (...a) => (globalThis.__closeToday || (async () => ({})))(...a),
    subscribeMySoloStreak: () => () => {},
  }));
  vi.doMock('../lib/leaderboard', () => ({ subscribeLeaderboard: () => () => {}, subscribeMyLeaderboardEntry: () => () => {} }));
  vi.doMock('../lib/notifications', () => ({
    subscribeMyNotifications: (uid, onData) => {
      subscribers.push(onData);
      onData(notifications);
      return () => {};
    },
  }));
  const { default: Header } = await import('./Header.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    roots[roots.push(createRoot(container)) - 1].render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    )
  );
  return container;
}

const badgeOnPill = (el) => el.querySelector('.profile-menu > .notif-badge');

describe('Header notification badge on the username pill', () => {
  it('shows the unread count without opening the menu', async () => {
    const el = await renderHeader({ notifications: [{ id: 'a', read: false }, { id: 'b', read: false }, { id: 'c', read: true }] });
    expect(badgeOnPill(el).textContent).toBe('2');
  });

  it('counts pending friend requests too', async () => {
    const el = await renderHeader({ notifications: [{ id: 'a', read: false }], requests: [{ id: 'r1' }] });
    expect(badgeOnPill(el).textContent).toBe('2');
  });

  it('caps at 9+', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: String(i), read: false }));
    const el = await renderHeader({ notifications: many });
    expect(badgeOnPill(el).textContent).toBe('9+');
  });

  it('is hidden when there is nothing new', async () => {
    const el = await renderHeader({ notifications: [{ id: 'a', read: true }] });
    expect(badgeOnPill(el)).toBeNull();
  });

  it('shows the same badge on the Notifications button inside the open menu', async () => {
    const el = await renderHeader({ notifications: [{ id: 'a', read: false }] });
    await act(async () => el.querySelector('.profile-menu-trigger').click());
    expect(el.querySelectorAll('.notif-badge')).toHaveLength(2);
  });
});

describe('Header account menu layout', () => {
  const open = async (el) => act(async () => el.querySelector('.profile-menu-trigger').click());
  const btn = (el, text) => [...el.querySelectorAll('.points-popover button, .points-popover a')].find((b) => b.textContent.includes(text));

  it('puts Notifications beside this week, then View Profile and Sign Out side by side', async () => {
    const el = await renderHeader();
    await open(el);
    const top = el.querySelector('.points-popover-top');
    expect(top.textContent).toContain('This Week');
    expect(top.textContent).toContain('Notifications');
    const viewProfile = btn(el, 'View Profile');
    const signOut = btn(el, 'Sign Out');
    expect(viewProfile.parentElement).toBe(signOut.parentElement);
    expect(viewProfile.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Sign Out signs you out and closes the menu', async () => {
    const signOutUser = vi.fn(async () => {});
    const el = await renderHeader({ signOutUser });
    await open(el);
    await act(async () => btn(el, 'Sign Out').click());
    expect(signOutUser).toHaveBeenCalledTimes(1);
    // It slides back into the pill, then unmounts (lib/glassMotion.js). On a
    // busy machine the slide can already be over by now, so: never still
    // open, and gone well within the 700 ms exit fallback (EXIT_FALLBACK_MS).
    expect(el.querySelector('.points-popover:not(.is-closing)')).toBeNull();
    await vi.waitFor(() => expect(el.querySelector('.points-popover')).toBeNull(), { timeout: 2000, interval: 50 });
  });

  it('clears as soon as the list marks them read (owner, 2026-11-25)', async () => {
    const el = await renderHeader({ notifications: [{ id: 'a', read: false }, { id: 'b', read: false }] });
    expect(badgeOnPill(el).textContent).toBe('2');
    await act(async () => pushRows([{ id: 'a', read: true }, { id: 'b', read: true }]));
    expect(badgeOnPill(el)).toBeNull();
  });
});

