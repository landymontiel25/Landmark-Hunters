// @vitest-environment jsdom
// Streaks' Try again (item 6): each failed load or action has one, and it
// re-runs that same load or action.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  dual: {
    id: 'me_friend',
    memberIds: ['me', 'friend'],
    memberNames: { me: 'me', friend: 'buddy' },
    cityId: 'miami',
    count: 2,
    best: 5,
    freezesLeft: 2,
    freezeMonth: '2026-8',
    createdAt: { seconds: 0 },
  },
  solo: { id: 'me', mode: 'solo', memberIds: ['me'], memberNames: { me: 'me' }, cityId: 'miami', count: 4, best: 6, createdAt: { seconds: 0 } },
  streaks: [],
  soloFails: 0,
  friendsFail: false,
  toastShow: null,
  leaveStreak: null,
  startStreakWith: null,
  completeRecoveryMission: null,
  resetDualStreak: null,
  computeCompatibility: null,
}));

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' }, firebaseEnabled: true }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: { lat: 25.77, lng: -80.19 } }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me', friendsKnown: false, friendUids: new Set() }) }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews: {} }) }));
vi.mock('../lib/usePickVotes', () => ({ usePickVotes: () => ({ vote: () => Promise.resolve(null) }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: (...a) => h.toastShow(...a) }) }));
vi.mock('../lib/PairStreakContext', () => ({
  usePairStreaks: () => ({
    streaks: h.streaks,
    leaveStreak: (...a) => h.leaveStreak(...a),
    startStreakWith: (...a) => h.startStreakWith(...a),
    closeToday: vi.fn(),
  }),
}));
vi.mock('../lib/soloStreaks', () => ({
  fetchSoloDeck: async () => null,
  ensureSoloStreak: vi.fn(async () => ({})),
  subscribeMySoloStreak: (uid, onStreak, onError) => {
    if (h.soloFails > 0) {
      h.soloFails -= 1;
      onError(new Error('offline'));
    } else onStreak(h.solo);
    return () => {};
  },
  setSoloStreakCity: vi.fn(async () => {}),
  submitSoloCardRating: vi.fn(),
  subscribeSoloDayEntry: (uid, dayId, onEntry) => {
    onEntry({ uid, ratings: {} });
    return () => {};
  },
  closeSoloToday: vi.fn(async () => ({ ok: true })),
  spendSoloFreeze: vi.fn(),
  SOLO_FREEZES_PER_MONTH: 1,
}));
vi.mock('../lib/pairStreaks', () => ({
  fetchPairDeck: async () => null,
  subscribeDayEntries: (pairId, dayId, onEntries) => {
    onEntries({});
    return () => {};
  },
  setStreakCity: vi.fn(async () => {}),
  submitCardRating: vi.fn(),
  submitCardGuess: vi.fn(),
  spendFreeze: vi.fn(),
  resetDualStreak: (...a) => h.resetDualStreak(...a),
  completeRecoveryMission: (...a) => h.completeRecoveryMission(...a),
  computeCompatibility: (...a) => h.computeCompatibility(...a),
  MAX_ACTIVE_STREAKS: 3,
  FREEZES_PER_MONTH: 2,
}));
vi.mock('../lib/leaderboard', () => ({ getUserCheckedInLandmarkIds: async () => [] }));
vi.mock('../lib/friends', () => ({
  listFriends: async () => {
    if (h.friendsFail) throw new Error('offline');
    return [{ friend: 'ann', friendName: 'ann' }];
  },
}));
vi.mock('../lib/soloDeckHistory', () => ({ answeredBefore: async () => new Map() }));

import MyStreaks from './MyStreaks';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.restoreAllMocks();
});

function reset() {
  h.streaks = [];
  h.soloFails = 0;
  h.friendsFail = false;
  h.toastShow = vi.fn();
  h.leaveStreak = vi.fn(async () => {});
  h.startStreakWith = vi.fn(async () => ({ id: 'me_ann' }));
  h.completeRecoveryMission = vi.fn(async () => ({ ok: true, count: 9 }));
  h.resetDualStreak = vi.fn(async () => ({}));
  h.computeCompatibility = vi.fn(async () => ({ sharedCount: 0, score: null }));
}

const settle = () => act(async () => new Promise((r) => setTimeout(r, 10)));
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const tryAgain = () => [...container.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
const click = (el) => act(async () => el.click());

async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <MyStreaks />
      </MemoryRouter>
    )
  );
  await settle();
}
async function openDual(streak = h.dual) {
  h.streaks = [streak];
  await render();
  await click(button('Dual'));
  await click(button('@buddy'));
  await settle();
}

describe('MyStreaks Try again', () => {
  it('a recovery mission that failed runs again', async () => {
    reset();
    h.completeRecoveryMission.mockRejectedValueOnce(new Error('offline'));
    await openDual({ ...h.dual, recoveryOpenUntil: Date.now() + 3600e3, recoveryPriorCount: 9 });
    await click(button('try recovery'));
    expect(container.textContent).toContain("Couldn't complete the recovery mission");
    await click(tryAgain());
    expect(h.completeRecoveryMission).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Recovered! Back to a 9-day streak.');
  });

  it('a reset that failed is sent again without asking to type RESET again', async () => {
    reset();
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('RESET');
    h.resetDualStreak.mockRejectedValueOnce(new Error('offline'));
    await openDual();
    await click(button('Reset to 0'));
    expect(container.textContent).toContain("Couldn't reset that streak");
    await click(tryAgain());
    expect(h.resetDualStreak).toHaveBeenCalledTimes(2);
    expect(h.resetDualStreak.mock.calls[1]).toEqual([h.dual.id, 'RESET']);
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Reset to 0.');
  });

  it('a compatibility score that failed to load loads again', async () => {
    reset();
    h.computeCompatibility.mockRejectedValueOnce(new Error('offline'));
    await openDual();
    expect(container.textContent).toContain("Couldn't load a compatibility score");
    await click(tryAgain());
    await settle();
    expect(h.computeCompatibility).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain("Couldn't load a compatibility score");
    expect(container.textContent).toContain('more of the same places');
  });

  it("the streak picker's friends list loads again", async () => {
    reset();
    await render();
    await click(button('Dual'));
    h.friendsFail = true;
    await click(button('Start a Dual Streak'));
    await settle();
    expect(container.textContent).toContain("Couldn't load your friends");
    h.friendsFail = false;
    await click(tryAgain());
    await settle();
    expect(button('@ann')).toBeTruthy();
  });

  it('a streak that failed to start is started again with the same friend', async () => {
    reset();
    h.startStreakWith.mockRejectedValueOnce(new Error('offline'));
    await render();
    await click(button('Dual'));
    await click(button('Start a Dual Streak'));
    await settle();
    await click(button('@ann'));
    expect(container.textContent).toContain("Couldn't start a streak");
    await click(tryAgain());
    expect(h.startStreakWith).toHaveBeenCalledTimes(2);
    expect(h.startStreakWith.mock.calls[1]).toEqual([{ uid: 'ann', name: 'ann' }]);
  });

  it('a solo streak that failed to load loads again', async () => {
    reset();
    h.soloFails = 1;
    await render();
    expect(container.textContent).toContain("Couldn't load your solo streak");
    await click(tryAgain());
    await settle();
    expect(container.textContent).toContain('Your Solo Streak');
  });

  it("leaving a streak that didn't go through has Try again in its toast", async () => {
    reset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    h.leaveStreak.mockRejectedValueOnce(new Error('offline'));
    h.streaks = [h.dual];
    await render();
    await click(button('Dual'));
    await click(container.querySelector('[aria-label="Stop the streak with @buddy"]'));
    const [message, opts] = h.toastShow.mock.calls.at(-1);
    expect(message).toContain("Couldn't leave the streak");
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(h.leaveStreak).toHaveBeenCalledTimes(2);
    expect(h.leaveStreak.mock.calls[1]).toEqual([h.dual.id]);
  });
});
