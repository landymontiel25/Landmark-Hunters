// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

const ts = (y, m, d) => ({ seconds: Date.UTC(y, m - 1, d, 15) / 1000 });
let profile;
let blocked;
let streak;
let board;
let checkins;
let stats;
const api = { removeFriend: vi.fn(async () => ({ ok: true })), getFriendSoloStreak: vi.fn(async () => streak) };
const blockUser = vi.fn(async () => {});
const reload = vi.fn(async () => {});
const toastShow = vi.fn();
const sendFriendRequest = vi.fn(async () => {});
const follows = { followUser: vi.fn(async () => ({})), unfollowUser: vi.fn(async () => ({})), isFollowing: vi.fn(async () => false) };
let friendUids;
let pending;

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ friendUids, friendsKnown: true, reload, myUsername: 'me' }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: toastShow }) }));
vi.mock('../lib/friends', () => ({
  getUserProfile: vi.fn(async () => profile),
  hasPendingRequestTo: vi.fn(async () => pending),
  sendFriendRequest: (...a) => sendFriendRequest(...a),
}));
vi.mock('../lib/followsApi', () => ({
  followUser: (...a) => follows.followUser(...a),
  unfollowUser: (...a) => follows.unfollowUser(...a),
  isFollowing: (...a) => follows.isFollowing(...a),
}));
const reportContent = vi.fn(async () => ({ ok: true }));
const logMyReport = vi.fn();
vi.mock('../lib/safetyApi', () => ({ reportContent: (...a) => reportContent(...a) }));
vi.mock('../lib/myReports', () => ({ logMyReport: (...a) => logMyReport(...a) }));
vi.mock('../lib/blocks', () => ({ listBlockedUsers: vi.fn(async () => blocked), blockUser: (...a) => blockUser(...a) }));
vi.mock('../lib/friendProfileApi', () => ({ getFriendSoloStreak: (...a) => api.getFriendSoloStreak(...a), removeFriend: (...a) => api.removeFriend(...a) }));
vi.mock('../lib/leaderboard', () => ({
  getUserStats: vi.fn(async () => stats),
  getUserCheckins: vi.fn(async () => checkins),
  getFriendsLeaderboard: vi.fn(async () => board),
  rankOf: (entries, idx) => entries.findIndex((x) => x.points === entries[idx].points) + 1,
  isRealCheckin: (c) => c.visited === true && c.ratingOnly !== true,
}));

import FriendProfile from './FriendProfile';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  friendUids = new Set(['ann']);
  pending = false;
  sendFriendRequest.mockClear();
  follows.followUser.mockClear();
  follows.isFollowing = vi.fn(async () => false);
  profile = { uid: 'ann', username: 'ann', displayName: 'Ann Lee', public: true, createdAt: ts(2026, 3, 14), homeAddress: '1 Secret St', email: 'ann@example.com' };
  blocked = [];
  const today = new Date();
  // The streaks' own day key (streaks.js dayKey): month 0-based, no padding.
  const key = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
  streak = { soloStreak: { count: 6, lastCompletedDay: key, frozenDays: [] } };
  board = [
    { userId: 'bob', points: 900 },
    { userId: 'ann', points: 450 },
    { userId: 'me', points: 120 },
  ];
  checkins = [{ id: 'x', landmarkName: 'Freedom Tower', region: 'miami', visited: true, createdAt: ts(2026, 11, 2) }];
  stats = { totalPoints: 2500, checkins: 12, cities: 3, cityIds: ['miami', 'philly', 'madrid'] };
  api.removeFriend.mockClear();
  blockUser.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  act(() => root?.unmount());
  container.remove();
  document.body.innerHTML = '';
});

function Where() {
  return <p className="where">{useLocation().pathname}</p>;
}
const mount = async () => {
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/friend/ann']}>
        <Routes>
          <Route path="/friend/:uid" element={<FriendProfile />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    )
  );
};
const text = () => container.textContent;
const rowValue = (label) => [...container.querySelectorAll('.fp-row')].find((r) => r.querySelector('.fp-row-label').textContent.startsWith(label))?.querySelector('.fp-row-value').textContent;
const button = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);

describe('FriendProfile', () => {
  it('shows the header, points with rank, counts, the solo streak and the last check-in as text', async () => {
    await mount();
    expect(container.querySelector('h1').textContent).toBe('Ann Lee');
    expect(text()).toContain('@ann');
    expect(rowValue('Joined')).toMatch(/2026/);
    expect(container.querySelector('.pfx-level').textContent).toContain('Level 1 · Explorer'); // 1 landmark visited
    expect(container.querySelector('.pfx-level').textContent).toContain('2,500 points');
    expect(rowValue('Points')).toBe('450 pts');
    expect(rowValue('Rank among your friends')).toBe('#2 of 3');
    expect([rowValue('Check-ins'), rowValue('Cities'), rowValue('Countries')]).toEqual(['12', '3', '2']);
    expect(rowValue('Solo streak')).toContain('6 days');
    expect([rowValue('Landmark'), rowValue('City'), rowValue('Date')].slice(0, 2)).toEqual(['Freedom Tower', 'Miami']);
    expect(rowValue('Date')).toMatch(/2026/);
    expect(button('Remove friend')).toBeTruthy();
    expect(button('Block')).toBeTruthy();
  });

  it('shows nothing it should not: no pair streaks, map, home or email', async () => {
    await mount();
    expect(text()).not.toMatch(/pair|streak with|1 Secret St|example\.com|home/i);
    expect(container.querySelector('.leaflet-container, .map, [class*="map"]')).toBeNull();
  });

  it('points use the leaderboard period the leaderboard tabs are on', async () => {
    const { writePersisted } = await import('../lib/usePersistentState');
    writePersisted('leaderboard.period', 'monthly');
    const { getFriendsLeaderboard } = await import('../lib/leaderboard');
    getFriendsLeaderboard.mockClear();
    await mount();
    expect(getFriendsLeaderboard.mock.calls[0][0]).toBe('monthly');
  });

  it('hides the solo streak row when they have none', async () => {
    streak = { soloStreak: null };
    await mount();
    expect(rowValue('Solo streak')).toBeUndefined();
  });

  it('shows – for missing values and keeps every row', async () => {
    stats = null;
    board = [];
    checkins = [];
    profile = { ...profile, displayName: '', createdAt: null };
    await mount();
    for (const label of ['Joined', 'Points', 'Rank among your friends', 'Check-ins', 'Cities', 'Countries', 'Landmark', 'City', 'Date']) {
      expect(rowValue(label)).toBe('–');
    }
  });

  it('a private profile shows only the header and a note, with Remove and Block', async () => {
    profile = { ...profile, public: false };
    await mount();
    expect(text()).toContain('Private profile');
    expect(rowValue('Joined')).toMatch(/2026/);
    expect(container.querySelector('.pfx-counts')).toBeNull();
    expect(rowValue('Points')).toBeUndefined();
    expect(rowValue('Check-ins')).toBeUndefined();
    expect(rowValue('Landmark')).toBeUndefined();
    expect(button('Remove friend')).toBeTruthy();
    expect(button('Block')).toBeTruthy();
  });

  it('a user you blocked cannot open the page', async () => {
    blocked = [{ blockedUid: 'ann' }];
    await mount();
    expect(text()).toContain("This profile isn't available");
    expect(button('Block')).toBeUndefined();
  });

  it('a user who blocked you cannot open it either (the server says unavailable)', async () => {
    api.getFriendSoloStreak = vi.fn(async () => {
      throw Object.assign(new Error('x'), { code: 'unavailable' });
    });
    await mount();
    expect(text()).toContain("This profile isn't available");
    api.getFriendSoloStreak = vi.fn(async () => streak);
  });

  it('Remove friend asks, then ends the friendship and goes back to Profile', async () => {
    await mount();
    await act(async () => button('Remove friend').click());
    await act(async () => [...document.querySelectorAll('.save-sheet-actions button')].pop().click());
    expect(api.removeFriend).toHaveBeenCalledWith('ann');
    expect(container.querySelector('.where').textContent).toBe('/profile');
  });

  it("a failed Remove offers Try again in its toast, which removes again without asking twice", async () => {
    api.removeFriend.mockRejectedValueOnce(new Error('offline'));
    await mount();
    await act(async () => button('Remove friend').click());
    await act(async () => [...document.querySelectorAll('.save-sheet-actions button')].pop().click());
    const [message, opts] = toastShow.mock.calls.at(-1);
    expect(message).toContain("Couldn't remove");
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(api.removeFriend).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.save-sheet-actions')).toBeNull();
    expect(container.querySelector('.where').textContent).toBe('/profile');
  });

  it('Block asks, then blocks, ends the friendship and goes back to Profile', async () => {
    await mount();
    await act(async () => button('Block').click());
    await act(async () => [...document.querySelectorAll('.save-sheet-actions button')].pop().click());
    expect(blockUser).toHaveBeenCalledWith('me', 'ann', 'ann');
    expect(api.removeFriend).toHaveBeenCalledWith('ann');
    expect(container.querySelector('.where').textContent).toBe('/profile');
  });

  it('Report asks, then sends the profile to the moderation queue (docs/moderation.md)', async () => {
    await mount();
    await act(async () => button('Report').click());
    await act(async () => [...document.querySelectorAll('.save-sheet-actions button')].pop().click());
    expect(reportContent).toHaveBeenCalledWith({ kind: 'profile', targetId: 'ann', reason: 'offensive' });
    expect(logMyReport).toHaveBeenCalledWith('me', { kind: 'profile', targetId: 'ann', label: '@ann' });
    expect(button('Reported ✓').disabled).toBe(true);
  });

  it('has the same header as your own Profile: picture, names, level, counts, bio and link', async () => {
    profile = { ...profile, followerCount: 7, followingCount: 3, bio: 'Coffee and murals.', link: 'ann.example.com/trips' };
    checkins = [
      { id: 'a', landmarkId: 'tower', visited: true, createdAt: ts(2026, 11, 2) },
      { id: 'b', landmarkId: 'tower', visited: true, createdAt: ts(2026, 11, 3) },
      { id: 'c', landmarkId: 'park', visited: true, createdAt: ts(2026, 11, 4) },
    ];
    await mount();
    expect(container.querySelector('.pfx-hero .user-avatar')).toBeTruthy();
    const count = (id) => container.querySelector(`[data-count="${id}"] .pfx-count-num`).textContent;
    expect([count('landmarks'), count('checkins'), count('following'), count('followers')]).toEqual(['2', '12', '3', '7']);
    // Their level comes from the same unique-landmarks count.
    expect(container.querySelector('.pfx-level').textContent).toContain('Level 1 · Explorer');
    expect(container.querySelector('.pfx-level').textContent).toContain('3 more to Wanderer');
    expect(text()).toContain('Coffee and murals.');
    const link = container.querySelector('.pfx-bio-link');
    expect(link.getAttribute('href')).toBe('https://ann.example.com/trips');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('never turns a javascript: link into a link', async () => {
    profile = { ...profile, link: 'javascript:alert(1)' };
    await mount();
    expect(container.querySelector('.pfx-bio-link')).toBeNull();
  });

  it('shows Follow and, for a friend, Friends instead of Add Friend', async () => {
    await mount();
    expect(button('Follow')).toBeTruthy();
    expect(button('Friends').disabled).toBe(true);
    expect(button('Add Friend')).toBeUndefined();
    expect(button('Edit Profile')).toBeUndefined();
    await act(async () => button('Follow').click());
    expect(follows.followUser).toHaveBeenCalledWith('ann');
    expect(button('Following')).toBeTruthy();
    expect(container.querySelector('[data-count="followers"] .pfx-count-num').textContent).toBe('1');
  });

  it('someone who is not a friend yet gets Follow and Add Friend, which sends a request', async () => {
    friendUids = new Set();
    await mount();
    expect(container.querySelector('h1').textContent).toBe('Ann Lee');
    expect(button('Follow')).toBeTruthy();
    expect(button('Remove friend')).toBeUndefined();
    expect(button('Block')).toBeTruthy();
    // Only the header: none of the friend rows, and the counts don't open lists.
    for (const label of ['Joined', 'Points', 'Rank among your friends', 'Check-ins', 'Cities', 'Countries', 'Landmark', 'City', 'Date']) {
      expect(rowValue(label), label).toBeUndefined();
    }
    expect(text()).not.toContain('Last check-in');
    expect(text()).not.toContain('Freedom Tower');
    expect(container.querySelector('.pfx-badges')).toBeNull();
    expect(container.querySelector('[data-count="checkins"]').tagName).toBe('DIV');
    expect(container.querySelector('[data-count="checkins"] .pfx-count-num').textContent).toBe('12');
    await act(async () => button('Add Friend').click());
    expect(sendFriendRequest).toHaveBeenCalledWith(expect.objectContaining({ uid: 'me', username: 'me' }), expect.objectContaining({ uid: 'ann', username: 'ann' }));
    expect(button('Request sent').disabled).toBe(true);
  });

  it('a request already out shows as sent', async () => {
    friendUids = new Set();
    pending = true;
    await mount();
    expect(button('Request sent')).toBeTruthy();
  });

  it('a public non-friend whose check-ins are refused (they blocked you) is unavailable', async () => {
    friendUids = new Set();
    const { getUserStats } = await import('../lib/leaderboard');
    getUserStats.mockImplementationOnce(async () => {
      throw Object.assign(new Error('x'), { code: 'permission-denied' });
    });
    await mount();
    expect(text()).toContain("This profile isn't available");
  });

  it('a private profile that is not a friend shows only the header and a note', async () => {
    friendUids = new Set();
    profile = { ...profile, public: false };
    await mount();
    expect(container.querySelector('h1').textContent).toBe('Ann Lee');
    expect(text()).toContain('Private profile');
    expect(container.querySelector('.pfx-counts')).toBeNull();
    expect(rowValue('Joined')).toBeUndefined();
    expect(button('Add Friend')).toBeTruthy();
    expect(button('Block')).toBeTruthy();
  });

  it('a friend sees the badge grid with what they have earned', async () => {
    profile = { ...profile, badgeEarnedAt: { 'checkins-1': { seconds: 1 } } };
    await mount();
    const earned = [...container.querySelectorAll('.pfx-badge.is-earned .pfx-badge-label')].map((b) => b.textContent);
    expect(earned).toContain('First Steps'); // retired, earned before: still shown
    expect(earned).toContain('Explorer'); // rank 1: 1 landmark visited
    expect(earned).not.toContain('Adventurer'); // rank 4 needs 20 landmarks, not 12 check-ins
  });

  it('a public profile shows their home city (city only) and travel preferences', async () => {
    friendUids = new Set();
    profile = { ...profile, homeCity: 'miami', travelPrefs: ['food'] };
    await mount();
    expect(container.querySelector('.pfx-home').textContent).toContain('Miami');
    expect(container.querySelector('.pfx-pref').textContent).toContain('Food');
  });

  it('a private profile hides the home city and travel preferences', async () => {
    profile = { ...profile, public: false, homeCity: 'miami', travelPrefs: ['food'] };
    await mount();
    expect(container.querySelector('.pfx-home')).toBeNull();
    expect(container.querySelector('.pfx-prefs')).toBeNull();
  });
});
