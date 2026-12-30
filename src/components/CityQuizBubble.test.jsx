// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

// The gold "Test your <City> knowledge" bubble beside the Landmarks heading
// (owner, 2026-12-25): only for the selected city when it has a quiz, and
// for everyone while CITY_TRIVIA_ON is on (owner, 2026-12-25), the admin
// only when it's off.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ADMIN = { uid: 'a', email: 'landymontiel25@gmail.com' };
let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  vi.doUnmock('../lib/triviaQuestions');
  vi.doUnmock('../lib/featureFlags');
  vi.resetModules();
});

// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on. flags({ ... }) sets more switches on top.
const flags = (extra = {}) => vi.doMock('../lib/featureFlags', async (orig) => ({ ...(await orig()), QUIZZES_ON: true, ...extra }));
beforeEach(() => flags());

function Landed() {
  return <p className="landed">{useLocation().pathname}</p>;
}

// Returns render(cityId): the bubble on /places with that city selected.
async function setup(user, { quizCities = null } = {}) {
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user }) }));
  // quizCities: pretend exactly these cities have a quiz file, keeping the
  // real CITY_TRIVIA_ON gate and city names.
  if (quizCities) {
    vi.doMock('../lib/triviaQuestions', async (orig) => {
      const real = await orig();
      return { ...real, showsCityTrivia: (id, u) => quizCities.includes(id) && real.canPlayCityTrivia(u) };
    });
  }
  const { default: CityQuizBubble } = await import('./CityQuizBubble.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  return async (cityId) => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/places']}>
          <Routes>
            <Route path="/places" element={<CityQuizBubble cityId={cityId} />} />
            <Route path="/trivia/:cityId" element={<Landed />} />
          </Routes>
        </MemoryRouter>
      );
    });
  };
}

const bubble = () => container.querySelector('button.places-quiz-btn');

describe('CityQuizBubble', () => {
  it('with Park City selected it reads "Test your Park City knowledge" and opens /trivia/park-city', async () => {
    const render = await setup(ADMIN);
    await render('park-city');
    expect(bubble().textContent).toBe('Test your Park City knowledge');
    await act(async () => bubble().click());
    expect(container.querySelector('.landed').textContent).toBe('/trivia/park-city');
  });

  it('switching the selected city to Miami (with a Miami quiz) changes the words', async () => {
    const render = await setup(ADMIN, { quizCities: ['park-city', 'miami'] });
    await render('park-city');
    expect(bubble().textContent).toBe('Test your Park City knowledge');
    await render('miami');
    expect(bubble().textContent).toBe('Test your Miami knowledge');
    await act(async () => bubble().click());
    expect(container.querySelector('.landed').textContent).toBe('/trivia/miami');
  });

  it('a city without a quiz, All cities or no city shows no bubble', async () => {
    const render = await setup(ADMIN);
    for (const id of ['madrid', 'all', null]) {
      await render(id);
      expect(bubble()).toBeNull();
    }
  });

  it('with CITY_TRIVIA_ON on, anyone sees it', async () => {
    const render = await setup({ uid: 'x', email: 'someone@example.com' });
    await render('park-city');
    expect(bubble().textContent).toBe('Test your Park City knowledge');
  });

  it('nobody but the admin sees it while CITY_TRIVIA_ON is off', async () => {
    flags({ CITY_TRIVIA_ON: false });
    const render = await setup({ uid: 'x', email: 'someone@example.com' });
    await render('park-city');
    expect(bubble()).toBeNull();
  });

  it('nobody sees it while QUIZZES_ON is off, the admin included (owner, 2026-12-29)', async () => {
    flags({ QUIZZES_ON: false });
    const render = await setup(ADMIN);
    await render('park-city');
    expect(bubble()).toBeNull();
    expect(container.textContent).not.toContain('knowledge');
  });
});
