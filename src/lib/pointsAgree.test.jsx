// @vitest-environment jsdom
// Production bug (2026-12-25): a brand-new account played Miami Quiz 1 and
// scored 13. The quiz end screen's "Total points" said 13 (getUserStats:
// bonusPoints + check-ins) while the header's trophy chip said 33 (the
// weekly leaderboard entry): the quiz secured the solo streak day, and the
// day's 20 points went to the boards only (closeSoloStreakDay.js), never to
// bonusPoints. Now both read one live number (useMyPoints) and the server
// pays streak days to bonusPoints too. This renders the chip and the quiz
// end screen side by side over one account's server data and checks they
// match after the quiz, and again after the streak day lands, no reload.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { server, auth, streakDay, answers } = vi.hoisted(() => {
  // One account's server data: users/{uid}.bonusPoints and its
  // leaderboard_entries for this week, month and year (none yet: new account).
  const server = { bonusPoints: 0, entries: {}, listeners: new Set() };
  server.pay = (points) => {
    server.bonusPoints += points;
    for (const p of ['weekly', 'monthly', 'yearly']) server.entries[p] = (server.entries[p] || 0) + points;
    server.listeners.forEach((l) => l());
  };
  return {
    server,
    // One stable object, like the real AuthContext.
    auth: { user: { uid: 'new', email: 'new@example.com' }, isGuest: false, firebaseEnabled: true, loading: false },
    streakDay: { release: null },
    answers: { n: 0 },
  };
});

// QUIZZES_ON is off in the app (owner, 2026-12-29); this covers the city quiz
// switched on.
vi.mock('./featureFlags', async (orig) => ({ ...(await orig()), QUIZZES_ON: true }));
vi.mock('./AuthContext', () => ({ useAuth: () => auth }));
vi.mock('./FriendsContext', () => ({ useFriends: () => ({ myUsername: 'new', requests: [] }) }));
vi.mock('./AdminModeContext', () => ({ useAdminMode: () => ({ adminMode: false, canUseAdminMode: false, setAdminMode: vi.fn() }) }));
vi.mock('./notifications', () => ({ subscribeMyNotifications: () => () => {} }));
vi.mock('./haptics', () => ({ success: () => {} }));
// The finished quiz secured today's solo streak day; the close pays 20
// (SOLO_DAY_POINTS) when the test lets it land.
vi.mock('./soloStreaks', () => ({
  ensureSoloStreak: async () => ({}),
  watchNewCheckins: () => () => {},
  subscribeMySoloStreak: () => () => {},
  closeSoloToday: () =>
    new Promise((resolve) => {
      streakDay.release = () => {
        server.pay(20);
        resolve({ ok: true, closed: true, pointsAwarded: 20 });
      };
    }),
}));
vi.mock('./leaderboard', () => {
  const board = (period) => (server.entries[period] != null ? [{ userId: 'new', userName: 'new', points: server.entries[period] }] : []);
  return {
    subscribeLeaderboard: (period, onData) => {
      const l = () => onData(board(period));
      server.listeners.add(l);
      l();
      return () => server.listeners.delete(l);
    },
    subscribeMyLeaderboardEntry: (period, uid, onData) => {
      const l = () => onData(server.entries[period] != null ? { userId: uid, points: server.entries[period] } : null);
      server.listeners.add(l);
      l();
      return () => server.listeners.delete(l);
    },
    getUserStats: async () => ({ totalPoints: server.bonusPoints }),
    rankOf: (entries, idx) => entries.findIndex((x) => x.points === entries[idx].points) + 1,
    getMyLeaderboardEntry: async () => null,
    cleanName: (n) => n,
  };
});
const questions = Array.from({ length: 10 }, (_, i) => ({
  id: `mia-${i + 1}`,
  landmarkId: 'lm-1',
  question: `Question ${i + 1}?`,
  options: ['Alpha', 'Bravo', 'Charlie', 'Delta'],
  fact: `Fact ${i + 1}.`,
  source: null,
}));
vi.mock('./triviaQuestions', async (orig) => ({
  ...(await orig()),
  canPlayCityTrivia: () => true,
  loadCityTrivia: async (cityId) => ({ cityId, cityName: 'Miami', questions, rounds: 1 }),
}));
// The server judges the quiz: the tenth answer completes it, pays 13 to
// bonusPoints and the boards in one write, and returns the delta.
vi.mock('./triviaApi', () => {
  return {
    fetchTriviaProgress: async () => ({}),
    startTriviaRound: async (_c, set) => ({ ok: true, roundId: 'r1', set, qids: questions.map((q) => q.id) }),
    submitTriviaAnswer: async ({ choice }) => {
      answers.n += 1;
      const n = answers.n;
      const complete = n === 10;
      if (complete) server.pay(13);
      return { ok: true, correct: choice === 0, correctIndex: 0, choice, fact: 'F.', source: null, answered: n, total: 10, score: 4, points: 13, complete, streakCounted: complete, ...(complete ? { delta: 13, best: 13 } : {}) };
    },
  };
});
vi.mock('../data/regions', async (orig) => ({ ...(await orig()), getLandmark: (_r, id) => ({ id, name: `Place ${id}`, images: [] }) }));
vi.mock('../components/LandmarkThumb', () => ({ default: () => null }));

const { default: Header } = await import('../components/Header.jsx');
const { default: TriviaQuiz } = await import('../screens/TriviaQuiz.jsx');

let root;
let container;
beforeEach(() => {
  server.bonusPoints = 0;
  server.entries = {};
  answers.n = 0;
  streakDay.release = null;
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
});

// The quiz is a portal on document.body (#1113), so read the whole page.
const chip = () => document.body.querySelector('.header-standings .header-streak-num').textContent;
function quizTotal() {
  const dt = [...document.body.querySelectorAll('.lq-stat dt')].find((el) => el.textContent.startsWith('Total points'));
  return dt ? dt.nextElementSibling.textContent : null;
}
const byText = (t) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(t));
const click = (el) => act(async () => el.click());

async function renderBoth() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/trivia/miami']}>
        <Header />
        <Routes>
          <Route path="/trivia/:cityId" element={<TriviaQuiz />} />
        </Routes>
      </MemoryRouter>
    )
  );
}
async function playQuiz1() {
  await click(byText('Play Quiz 1'));
  for (let i = 0; i < 10; i++) {
    await click(document.body.querySelectorAll('.lq-choice')[0]);
    await click(byText(i === 9 ? 'See results' : 'Next'));
  }
}

describe('the header chip and the quiz total', () => {
  it('show the same number after a quiz, and both update when the streak day it secured is paid, without a reload', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/trivia/miami']}>
          <Header />
          <Routes>
            <Route path="/trivia/:cityId" element={<TriviaQuiz />} />
          </Routes>
        </MemoryRouter>
      )
    );
    expect(chip()).toBe('0');

    await click(byText('Play Quiz 1'));
    for (let i = 0; i < 10; i++) {
      await click(document.body.querySelectorAll('.lq-choice')[0]);
      await click(byText(i === 9 ? 'See results' : 'Next'));
    }
    expect(document.body.querySelector('.qpc-number').textContent).toBe('+13');
    expect(quizTotal()).toBe('13');
    expect(chip()).toBe('13');

    // The streak day the quiz secured is paid: +20 lands on both at once.
    expect(streakDay.release).toBeTypeOf('function');
    await act(async () => streakDay.release());
    expect(chip()).toBe('33');
    expect(quizTotal()).toBe('33');
    // And the lifetime total agrees too, now that streak days pay bonusPoints.
    expect(server.bonusPoints).toBe(33);
  });

  it('switching the chip to Month moves the mounted quiz total with it, and unmounting leaves no listener behind', async () => {
    // Joined earlier this month: 40 points this month, none this week yet.
    server.entries = { monthly: 40, yearly: 40 };
    server.bonusPoints = 40;
    await renderBoth();
    await playQuiz1();
    expect(chip()).toBe('13');
    expect(quizTotal()).toBe('13');
    expect(document.body.textContent).toContain('Total points this week');

    await click(document.body.querySelector('.header-standings'));
    const month = [...document.querySelectorAll('.standings-tabs button')].find((b) => b.textContent === 'Month');
    await click(month);
    expect(chip()).toBe('53');
    expect(quizTotal()).toBe('53');
    expect(document.body.textContent).toContain('Total points this month');

    expect(server.listeners.size).toBeGreaterThan(0);
    act(() => root.unmount());
    root = null;
    expect(server.listeners.size).toBe(0);
  });
});
