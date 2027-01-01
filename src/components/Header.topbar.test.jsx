// @vitest-environment jsdom
// The top bar (owner, 2027-01-01): logo, streak, points, check-ins, then
// your profile picture at the top right (no name, no caret). The picture
// is your photo, or a gray person when you have none; tapping it opens
// the same menu as before.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { state } = vi.hoisted(() => ({
  state: {
    auth: { user: { uid: 'me', displayName: 'Landy Long Display Name' }, firebaseEnabled: true, signOutUser: async () => {} },
    friends: { myUsername: 'landy', requests: [], myProfile: undefined },
    badges: null,
    unread: [],
  },
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => state.friends }));
vi.mock('../lib/BadgesContext', () => ({ useOptionalBadges: () => state.badges }));
vi.mock('../lib/AdminModeContext', () => ({ useAdminMode: () => ({ adminMode: false, canUseAdminMode: false, setAdminMode: vi.fn() }) }));
vi.mock('../lib/soloStreaks', () => ({
  ensureSoloStreak: async () => ({}),
  watchNewCheckins: () => () => {},
  closeSoloToday: async () => ({}),
  subscribeMySoloStreak: () => () => {},
}));
vi.mock('../lib/leaderboard', () => ({
  subscribeLeaderboard: (period, onData) => {
    onData([{ userId: 'me', userName: 'landy', points: 80 }]);
    return () => {};
  },
  subscribeMyLeaderboardEntry: (period, uid, onData) => {
    onData({ userId: uid, points: 80 });
    return () => {};
  },
  rankOf: () => 1,
  getMyLeaderboardEntry: async () => null,
  cleanName: (n) => n,
}));
vi.mock('../lib/notifications', () => ({
  subscribeMyNotifications: (uid, onItems) => {
    onItems(state.unread);
    return () => {};
  },
}));

const { default: Header } = await import('./Header.jsx');

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  state.friends = { myUsername: 'landy', requests: [], myProfile: undefined };
  state.badges = null;
  state.unread = [];
});

async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    )
  );
}
const trigger = () => container.querySelector('.profile-menu-trigger');

describe('Header top bar', () => {
  it('runs logo, streak, points, check-ins, profile picture, left to right', async () => {
    state.badges = { stats: { checkins: 12 } };
    await render();
    const items = [
      container.querySelector('.app-header-logo'),
      container.querySelector('button.header-streak'),
      container.querySelector('.header-standings'),
      container.querySelector('.header-checkins'),
      trigger(),
    ];
    items.forEach((el) => expect(el).toBeTruthy());
    for (let i = 1; i < items.length; i++) {
      // Each one comes after the one before it in the document.
      expect(items[i - 1].compareDocumentPosition(items[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The streak is still the first streak-styled button, points still the standings one.
    expect(container.querySelector('button.header-streak').classList.contains('header-standings')).toBe(false);
    expect(container.querySelector('.header-checkins').classList.contains('header-streak')).toBe(false);
  });

  it('shows the check-in count with a label', async () => {
    state.badges = { stats: { checkins: 1234 } };
    await render();
    const c = container.querySelector('.header-checkins');
    expect(c.querySelector('.header-checkins-num').textContent).toBe((1234).toLocaleString());
    expect(c.getAttribute('aria-label')).toBe('1234 check-ins');
  });

  it('shows a dash for check-ins until the count is in', async () => {
    await render();
    const c = container.querySelector('.header-checkins');
    expect(c.querySelector('.header-checkins-num').textContent).toBe('–');
    expect(c.getAttribute('aria-label')).toBe('Check-ins');
  });

  it("shows a dash, not 0, when the count couldn't load", async () => {
    // BadgesContext reports a failed load as { checkins: 0, failed: true }.
    state.badges = { stats: { checkins: 0, failed: true } };
    await render();
    const c = container.querySelector('.header-checkins');
    expect(c.querySelector('.header-checkins-num').textContent).toBe('–');
    expect(c.getAttribute('aria-label')).toBe('Check-ins');
  });

  it('cuts 4-digit numbers short on a narrow phone, full in the label', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: q.includes('max-width: 400px'), media: q, addEventListener() {}, removeEventListener() {} }));
    state.badges = { stats: { checkins: 1999 } };
    try {
      await render();
      const c = container.querySelector('.header-checkins');
      // Rounded down: never more than you have.
      expect(c.querySelector('.header-checkins-num').textContent).toBe('1.9k');
      expect(c.getAttribute('aria-label')).toBe('1999 check-ins');
      expect(container.querySelector('.header-standings .header-streak-num').textContent).toBe('80');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows no username or caret in the header', async () => {
    await render();
    const header = container.querySelector('.app-header');
    expect(header.textContent).not.toContain('@landy');
    expect(header.textContent).not.toContain('Landy Long Display Name');
    expect(header.textContent).not.toContain('▾');
    expect(trigger().getAttribute('aria-label')).toBe('Profile menu');
  });

  it('shows your photo when you have one', async () => {
    state.friends = { ...state.friends, myProfile: { avatarURL: 'https://example.com/me.jpg' } };
    await render();
    const img = trigger().querySelector('.user-avatar.has-photo img');
    expect(img).toBeTruthy();
    expect(img.getAttribute('src')).toBe('https://example.com/me.jpg');
    expect(trigger().querySelector('.user-avatar-person')).toBeNull();
  });

  it('shows a gray person when there is no photo, or it fails to load', async () => {
    await render();
    expect(trigger().querySelector('img')).toBeNull();
    expect(trigger().querySelector('.user-avatar.is-default .user-avatar-person')).toBeTruthy();
    // No initial letter either.
    expect(trigger().textContent).toBe('');
    act(() => root.unmount());
    container.remove();

    state.friends = { ...state.friends, myProfile: { avatarURL: 'https://example.com/broken.jpg' } };
    await render();
    await act(async () => trigger().querySelector('img').dispatchEvent(new Event('error')));
    expect(trigger().querySelector('img')).toBeNull();
    expect(trigger().querySelector('.user-avatar.is-default .user-avatar-person')).toBeTruthy();
  });

  it('keeps the notification count on the picture and in its label', async () => {
    state.unread = [{ read: false }, { read: false }];
    await render();
    const menu = container.querySelector('.profile-menu');
    expect(menu.querySelector('.notif-badge').textContent).toBe('2');
    expect(trigger().getAttribute('aria-label')).toBe('Profile menu, 2 notifications');
  });

  it('opens the same menu: This Week, Notifications, View Profile, Sign Out', async () => {
    await render();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    await act(async () => trigger().click());
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    const text = container.querySelector('.profile-menu .points-popover').textContent;
    for (const label of ['This Week', 'Notifications', 'View Profile', 'Sign Out']) expect(text).toContain(label);
  });

  it('signed out: a Sign in link, no picture and no counts', async () => {
    const was = state.auth;
    state.auth = { user: null, firebaseEnabled: true, signOutUser: async () => {} };
    try {
      await render();
      expect(container.querySelector('.score-chip-join').textContent).toBe('Sign in');
      expect(trigger()).toBeNull();
      expect(container.querySelector('.header-checkins')).toBeNull();
    } finally {
      state.auth = was;
    }
  });
});
