// @vitest-environment jsdom
// Park City category quiz picker (owner spec, 2026-12-26): cream hero
// screen, score card with ring from real progress, two-column category
// cards (category named, pictured place never named), best/stars/new,
// gold progress, Friends strip with real weekly data and no fake rank.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const state = vi.hoisted(() => ({
  user: { uid: 'me' },
  friendUids: new Set(['friend-1']),
  entries: [
    { userId: 'friend-1', points: 200 },
    { userId: 'me', points: 120 },
  ],
  streak: null,
}));

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: state.user, isGuest: false }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ friendUids: state.friendUids }) }));
vi.mock('../lib/leaderboard', () => ({
  getFriendsLeaderboard: vi.fn(async () => state.entries),
  rankOf: (entries, idx) => entries.findIndex((x) => x.points === entries[idx].points) + 1,
}));
vi.mock('../lib/soloStreaks', () => ({
  subscribeMySoloStreak: (uid, onStreak) => {
    onStreak(state.streak);
    return () => {};
  },
}));

import ParkCityCategoryQuizPicker from './ParkCityCategoryQuizPicker';
import { PARK_CITY_CATEGORY_QUIZZES } from '../lib/parkCityCategoryQuiz';
import { getLandmark } from '../data/regions';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = root = null;
  state.friendUids = new Set(['friend-1']);
  state.entries = [
    { userId: 'friend-1', points: 200 },
    { userId: 'me', points: 120 },
  ];
  state.streak = null;
});

async function render(props = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <ParkCityCategoryQuizPicker
        progress={{ 1: { best: 63, completions: 1 } }}
        startingSet={null}
        starting={false}
        error=""
        retrySet={null}
        onStart={props.onStart || (() => {})}
        onRetry={() => {}}
        canEarn
        headingRef={null}
      />
    )
  );
  return container;
}

describe('ParkCityCategoryQuizPicker', () => {
  it('shows the hero, eyebrow, serif title, score card and ring with real numbers', async () => {
    const el = await render();
    expect(el.querySelector('.pcc-hero img')).toBeTruthy();
    expect(el.querySelector('.pcc-eyebrow').textContent).toBe('Trivia \u00B7 Park City');
    expect(el.querySelector('.pcc-title').textContent).toBe('Park City quiz');
    expect(el.querySelector('.pcc-score-label').textContent).toBe('Your Park City score');
    expect(el.querySelector('.pcc-score-points').textContent).toContain('63');
    expect(el.querySelector('.pcc-score-points').textContent).toContain('/ 500 pts');
    expect(el.querySelector('.pcc-score-sub').textContent).toContain('1 of 5 quizzes done');
    expect(el.querySelector('.pcc-ring-pct').textContent).toBe('13%');
  });

  it('cards name the category only, never the pictured place, with best/stars or new', async () => {
    const el = await render();
    const cards = [...el.querySelectorAll('.pcc-card')];
    expect(cards).toHaveLength(5);
    expect(cards.map((c) => c.querySelector('.pcc-card-cat').textContent)).toEqual([
      'Art & Culture',
      'Sports',
      'Food',
      'Parks & Nature',
      'Attractions',
    ]);
    expect(cards.map((c) => c.querySelector('.pcc-card-title').textContent)).toEqual([
      'Quiz 1 \u00B7 Art & Culture',
      'Quiz 2 \u00B7 Sports',
      'Quiz 3 \u00B7 Food',
      'Quiz 4 \u00B7 Parks & Nature',
      'Quiz 5 \u00B7 Attractions',
    ]);
    for (const [i, quiz] of PARK_CITY_CATEGORY_QUIZZES.entries()) {
      const pictured = getLandmark('park-city', quiz.photoLandmarkId);
      expect(cards[i].textContent).not.toContain(pictured.name);
      expect(cards[i].getAttribute('aria-label')).not.toContain(pictured.name);
      expect(cards[i].querySelector('img')?.getAttribute('alt')).toBe('');
    }
    expect(cards[0].querySelector('.pcc-card-status').textContent).toBe('Best 63/100');
    expect(cards[0].querySelectorAll('.pcc-stars svg.is-filled')).toHaveLength(3);
    expect(cards[0].querySelector('.pcc-card-bar-fill').style.width).toBe('63%');
    expect(cards[1].querySelector('.pcc-card-status').textContent).toBe('New \u00B7 up to 100 pts');
    expect(cards[1].querySelector('.pcc-stars')).toBeNull();
    expect(cards[1].querySelector('.pcc-card-bar-fill').style.width).toBe('0%');
  });

  it('tapping a card starts that slot', async () => {
    const onStart = vi.fn();
    const el = await render({ onStart });
    await act(async () => el.querySelectorAll('.pcc-card')[2].click());
    expect(onStart).toHaveBeenCalledWith(3);
  });

  it('Friends strip shows real weekly points and rank among friends', async () => {
    const el = await render();
    expect(el.querySelector('.pcc-friends-title').textContent).toBe('Friends this week');
    expect(el.querySelector('.pcc-friends-value').textContent).toBe('120 pts this week \u00B7 #2 among friends');
  });

  it('with no friends on the board, the strip shows own points and no fake rank', async () => {
    state.friendUids = new Set();
    state.entries = [{ userId: 'me', points: 45 }];
    const el = await render();
    expect(el.querySelector('.pcc-friends-value').textContent).toBe('45 pts this week');
  });

  it('streak check shows only when today is held', async () => {
    let el = await render();
    expect(el.querySelector('.pcc-score-sub').textContent).toContain('Streak today not done yet');
    expect(el.querySelector('.pcc-streak-check')).toBeNull();
    act(() => root.unmount());
    const today = new Date();
    const dayKey = `${today.getFullYear()}-${today.getMonth()}-${today.getDate()}`;
    state.streak = { lastCompletedDay: dayKey, frozenDays: [] };
    el = await render();
    expect(el.querySelector('.pcc-streak-check')).toBeTruthy();
    expect(el.querySelector('.pcc-score-sub').textContent).not.toContain('not done yet');
  });
});
