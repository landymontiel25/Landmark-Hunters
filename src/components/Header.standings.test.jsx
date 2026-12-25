// @vitest-environment jsdom
// Owner, 2026-10-18: the header's dual streak badge becomes standings:
// your points for the period, a dropdown with rank and the top of the board.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { boards, asked, auth, fail, own } = vi.hoisted(() => ({
  fail: { on: false },
  // Own entries off the top-50 board: { [period]: points }.
  own: {},
  // One stable object, like the real AuthContext (a new one each render
  // re-runs every effect keyed on user).
  auth: { user: { uid: 'me' }, firebaseEnabled: true },
  boards: {
    weekly: [
      { userId: 'amy', userName: 'amy', points: 120 },
      { userId: 'me', userName: 'me', points: 80 },
      { userId: 'bo', userName: 'bo', points: 40 },
    ],
    monthly: [{ userId: 'me', userName: 'me', points: 900 }],
  },
  asked: [],
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me', requests: [] }) }));
vi.mock('../lib/AdminModeContext', () => ({ useAdminMode: () => ({ adminMode: false, canUseAdminMode: false, setAdminMode: vi.fn() }) }));
vi.mock('../lib/soloStreaks', () => ({
  ensureSoloStreak: async () => ({}),
  watchNewCheckins: () => () => {},
  closeSoloToday: async () => ({}),
  subscribeMySoloStreak: () => () => {},
}));
vi.mock('../lib/leaderboard', () => ({
  subscribeLeaderboard: (period, onData, _limit, onError) => {
    asked.push(period);
    if (fail.on) onError?.(new Error('offline'));
    else onData(boards[period] || []);
    return () => {};
  },
  // Your own entry, from the same boards (useMyPoints reads it live).
  subscribeMyLeaderboardEntry: (period, uid, onData, onError) => {
    if (fail.on) onError?.(new Error('offline'));
    else onData(own[period] != null ? { userId: uid, points: own[period] } : (boards[period] || []).find((e) => e.userId === uid) || null);
    return () => {};
  },
  rankOf: (entries, idx) => entries.findIndex((x) => x.points === entries[idx].points) + 1,
  getMyLeaderboardEntry: async () => null,
  cleanName: (n) => n,
}));
vi.mock('../lib/notifications', () => ({ subscribeMyNotifications: () => () => {} }));

const { default: Header } = await import('./Header.jsx');

let container;
afterEach(() => {
  container?.remove();
  localStorage.clear();
  for (const k of Object.keys(own)) delete own[k];
});

describe('Header standings badge', () => {
  it('shows your points, and the dropdown has your rank, who is ahead and the top of the board', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<MemoryRouter><Header /></MemoryRouter>));
    const badge = container.querySelector('.header-standings');
    expect(badge.textContent).toContain('80');
    expect(container.textContent).not.toContain('\u{1F525}\u{1F525}');
    await act(async () => badge.click());
    const pop = document.querySelector('.standings-pop');
    expect(pop.textContent).toContain('#2');
    expect(pop.textContent).toContain('40 pts behind @amy');
    expect([...pop.querySelectorAll('.standings-name')].map((n) => n.textContent)).toEqual(['@amy', '@me', '@bo']);
    const month = [...pop.querySelectorAll('.standings-tabs button')].find((b) => b.textContent === 'Month');
    await act(async () => month.click());
    expect(asked).toContain('monthly');
    expect(badge.textContent).toContain('900');
    const { readPersisted } = await import('../lib/usePersistentState');
    expect(readPersisted('leaderboard.period')).toBe('monthly');
  });

  it('standings that failed to load have Try again, which reads the board again', async () => {
    // The first test's popover (a portal on body) is still there.
    document.body.innerHTML = '';
    fail.on = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<MemoryRouter><Header /></MemoryRouter>));
    await act(async () => container.querySelector('.header-standings').click());
    const pop = document.querySelector('.standings-pop');
    expect(pop.textContent).toContain("Couldn't load the standings");
    fail.on = false;
    const before = asked.length;
    const retry = [...pop.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
    await act(async () => retry.click());
    expect(asked.length).toBeGreaterThan(before);
    expect(document.querySelector('.standings-pop').textContent).not.toContain("Couldn't load the standings");
    expect(document.querySelector('.standings-pop .standings-me-rank')).toBeTruthy();
  });

  it("the profile menu's This Week rank error sits in its own cell, compact, with Try again", async () => {
    document.body.innerHTML = '';
    fail.on = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<MemoryRouter><Header /></MemoryRouter>));
    await act(async () => container.querySelector('.profile-menu-trigger').click());
    const cell = document.querySelector('.profile-menu .points-popover .points-popover-error');
    expect(cell).toBeTruthy();
    const notice = cell.querySelector('.error-notice');
    expect(notice.classList.contains('error-notice-compact')).toBe(true);
    expect(notice.textContent).toContain("Couldn't load this week's rank.");
    // The rest of the menu is still there beside it.
    expect(document.querySelector('.points-popover-joined').textContent).toBe('This Week');
    fail.on = false;
    const before = asked.length;
    await act(async () => cell.querySelector('.error-notice-retry').click());
    expect(asked.length).toBeGreaterThan(before);
    expect(document.querySelector('.points-popover-error')).toBeNull();
  });

  it('someone not on the top-50 board still sees their own points, with no rank', async () => {
    document.body.innerHTML = '';
    // The yearly board lists other people only; your own entry has 7 points.
    boards.yearly = [{ userId: 'amy', userName: 'amy', points: 5000 }];
    own.yearly = 7;
    const { writePersisted } = await import('../lib/usePersistentState');
    writePersisted('leaderboard.period', 'yearly');
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<MemoryRouter><Header /></MemoryRouter>));
    const badge = container.querySelector('.header-standings');
    expect(badge.querySelector('.header-streak-num').textContent).toBe('7');
    expect(badge.getAttribute('aria-label')).toBe('Standings: 7 points this year');
    await act(async () => badge.click());
    const pop = document.querySelector('.standings-pop');
    expect(pop.querySelector('.standings-me-rank').textContent).toBe('Unranked');
    expect(pop.querySelector('.standings-me-pts').textContent).toBe('7 pts this year');
    expect([...pop.querySelectorAll('.standings-list li.mine')]).toHaveLength(0);
    delete boards.yearly;
  });
});
