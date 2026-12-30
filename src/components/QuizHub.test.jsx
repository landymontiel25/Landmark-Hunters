// @vitest-environment jsdom
// "Test your knowledge" (owner, 2026-12-24): every landmark quiz, searchable,
// a row opens its quiz; with an itinerary's ids, only its quizzed landmarks.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { TRIVIA_LANDMARK_IDS, REGION_QUIZZES } from '../data/landmarkQuiz/index.js';
import { PLACE_PACK_ID_PREFIX } from '../data/placePacks.manifest.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../lib/landmarkQuizApi.js', () => ({ submitLandmarkQuiz: vi.fn(), fetchLandmarkQuizBest: vi.fn(async () => null) }));
const auth = vi.hoisted(() => ({ user: null }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: auth.user, isGuest: false, firebaseEnabled: false }) }));
vi.mock('../lib/leaderboard', () => ({ getUserStats: vi.fn(async () => null) }));
// A quiz whose landmark the catalog doesn't know (hide one) gets no row.
const hidden = vi.hoisted(() => new Set());
vi.mock('../data/regions', async (orig) => {
  const real = await orig();
  return { ...real, getLandmark: (r, id) => (hidden.has(id) ? null : real.getLandmark(r, id)) };
});
// CITY_TRIVIA_ON is on (owner, 2026-12-25); a test can turn it off to check
// the gate (flag.cityTriviaOn = false). QUIZZES_ON is off in the app (owner,
// 2026-12-29); these tests cover quizzes switched on, and one turns it off
// (flag.quizzesOn = false).
const flag = vi.hoisted(() => ({ cityTriviaOn: null, quizzesOn: true }));
vi.mock('../lib/featureFlags', async (orig) => {
  const real = await orig();
  return {
    ...real,
    get CITY_TRIVIA_ON() {
      return flag.cityTriviaOn ?? real.CITY_TRIVIA_ON;
    },
    get QUIZZES_ON() {
      return flag.quizzesOn;
    },
  };
});
// No photo lookups in a list test.
vi.mock('./LandmarkThumb', () => ({ default: ({ landmark }) => <span className="thumb-stub" data-id={landmark.id} /> }));

import { MemoryRouter, Routes, Route } from 'react-router-dom';
import QuizHub from './QuizHub';

// Place pack places (ids osm-...) register at runtime and none load here, so
// the hub skips their quizzes (quizEntries drops ids the catalog doesn't know
// yet). Every hand-written landmark's quiz still has to show.
const notPack = (id) => !id.startsWith(PLACE_PACK_ID_PREFIX);
const CATALOG_QUIZ_IDS = TRIVIA_LANDMARK_IDS.filter(notPack);

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = root = null;
  flag.quizzesOn = true;
});

async function render(props = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<QuizHub {...props} />));
  return container;
}
const rows = (el) => [...el.querySelectorAll('.quiz-hub-row')];
const names = (el) => rows(el).map((r) => r.querySelector('.quiz-hub-name').textContent);
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text));
async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('QuizHub', () => {
  it('renders nothing, not even its heading, while QUIZZES_ON is off (owner, 2026-12-29)', async () => {
    flag.quizzesOn = false;
    const all = await render();
    expect(all.innerHTML).toBe('');
    expect(all.textContent).not.toContain('Test your knowledge');
    act(() => root.unmount());
    container.remove();
    const trip = await render({ landmarkIds: ['venetian-pool', 'wynwood-walls'] });
    expect(trip.innerHTML).toBe('');
  });

  it('heads the section and lists every landmark quiz behind Show all', async () => {
    const el = await render();
    expect(el.querySelector('h2').textContent).toBe('Test your knowledge');
    expect(el.textContent).toContain('Prepare for your journey');
    expect(rows(el)).toHaveLength(5);
    await act(async () => button(el, 'Show all').click());
    expect(rows(el)).toHaveLength(CATALOG_QUIZ_IDS.length);
    expect(CATALOG_QUIZ_IDS.length).toBeGreaterThan(0);
    // Each row: a thumbnail, the name, and where it is.
    const venetian = rows(el).find((r) => r.textContent.includes('Venetian Pool'));
    expect(venetian.querySelector('.thumb-stub').dataset.id).toBe('venetian-pool');
    expect(venetian.querySelector('.quiz-hub-where').textContent).toBe('Coral Gables · Miami');
    expect(el.textContent).not.toContain('\u2014');
  });

  it('search filters by landmark name and by city', async () => {
    const el = await render();
    const input = el.querySelector('input[type="search"]');
    // "venetian" alone also finds Venetian Causeway.
    await type(input, 'venetian pool');
    expect(names(el)).toEqual(['Venetian Pool']);
    // Accents fold: "perez" finds Pérez Art Museum Miami.
    await type(input, 'perez');
    expect(names(el)).toEqual(['Pérez Art Museum Miami']);
    // A city search lists exactly that city's quizzes.
    await type(input, 'miami');
    expect(rows(el)).toHaveLength(Object.keys(REGION_QUIZZES.miami).filter(notPack).length);
    await type(input, 'park city');
    expect(rows(el)).toHaveLength(Object.keys(REGION_QUIZZES['park-city']).filter(notPack).length);
    await type(input, 'zzzz');
    expect(rows(el)).toHaveLength(0);
    expect(el.textContent).toContain('No quiz matches');
  });

  it('pressing a row opens that landmark quiz', async () => {
    const el = await render();
    await type(el.querySelector('input[type="search"]'), 'venetian pool');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => rows(el)[0].click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute('aria-label')).toMatch(/Venetian Pool/);
  });

  it('with an id list shows only those with a quiz, and nothing when none has one', async () => {
    const el = await render({ landmarkIds: ['venetian-pool', 'not-a-quiz', 'wynwood-walls'] });
    expect(names(el).sort()).toEqual(['Venetian Pool', 'Wynwood Walls']);
    // Two rows: no search, no Show all.
    expect(el.querySelector('input[type="search"]')).toBeNull();
    expect(button(el, 'Show all')).toBeUndefined();
    act(() => root.unmount());
    container.remove();

    const none = await render({ landmarkIds: ['not-a-quiz', 'also-not'] });
    expect(none.innerHTML).toBe('');
    act(() => root.unmount());
    container.remove();

    const empty = await render({ landmarkIds: [] });
    expect(empty.innerHTML).toBe('');
  });
});

describe('QuizHub catalog check', () => {
  afterEach(() => hidden.clear());

  it('drops a quiz whose landmark is missing from the catalog', async () => {
    hidden.add('venetian-pool');
    const el = await render();
    await act(async () => button(el, 'Show all').click());
    expect(rows(el)).toHaveLength(CATALOG_QUIZ_IDS.length - 1);
    expect(names(el)).not.toContain('Venetian Pool');
  });
});

// "City" | "Landmarks" (owner, 2026-12-25).
describe('QuizHub City | Landmarks switch', () => {
  const ADMIN = { uid: 'a', email: 'landymontiel25@gmail.com' };
  afterEach(() => {
    auth.user = null;
    flag.cityTriviaOn = null;
  });
  async function renderRouted(props = {}) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={['/itinerary']}>
          <Routes>
            <Route path="/itinerary" element={<QuizHub {...props} />} />
            <Route path="/trivia/:cityId" element={<p className="quiz-screen">quiz screen</p>} />
          </Routes>
        </MemoryRouter>
      )
    );
    return container;
  }
  const tabs = (el) => [...el.querySelectorAll('[role="tab"]')];

  it('no visible city quiz (the switch is off and this is not the admin): no switch, Landmarks only', async () => {
    flag.cityTriviaOn = false;
    auth.user = { uid: 'x', email: 'someone@example.com' };
    const el = await renderRouted();
    expect(el.querySelector('[role="tablist"]')).toBeNull();
    expect(rows(el)).toHaveLength(5);
  });

  it('with the switch on, anyone gets City | Landmarks', async () => {
    auth.user = { uid: 'x', email: 'someone@example.com' };
    const el = await renderRouted();
    expect(tabs(el).map((t) => t.textContent)).toEqual(['City', 'Landmarks']);
  });

  it('the admin gets City | Landmarks; Landmarks first, City lists each city quiz and opens it', async () => {
    auth.user = ADMIN;
    const el = await renderRouted();
    expect(tabs(el).map((t) => t.textContent)).toEqual(['City', 'Landmarks']);
    expect(tabs(el)[1].getAttribute('aria-selected')).toBe('true');
    expect(rows(el)).toHaveLength(5);
    await act(async () => tabs(el)[0].click());
    expect(tabs(el)[0].getAttribute('aria-selected')).toBe('true');
    // One row per city with a question file (Park City today), and no landmark rows or search.
    const cityRows = [...el.querySelectorAll('.quiz-hub-city')];
    expect(cityRows.map((r) => r.querySelector('.quiz-hub-name').textContent)).toContain('Park City quiz');
    expect(el.querySelector('.thumb-stub')).toBeNull();
    expect(el.querySelector('input[type="search"]')).toBeNull();
    await act(async () => cityRows.find((r) => r.textContent.includes('Park City')).click());
    expect(el.querySelector('.quiz-screen')).not.toBeNull();
  });

  it("a trip's own list stays landmarks only", async () => {
    auth.user = ADMIN;
    const el = await renderRouted({ landmarkIds: ['venetian-pool'] });
    expect(el.querySelector('[role="tablist"]')).toBeNull();
    expect(names(el)).toEqual(['Venetian Pool']);
  });
});
