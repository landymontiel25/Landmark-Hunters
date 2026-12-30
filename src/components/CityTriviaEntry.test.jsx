// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

// "Play the Park City category quizzes" at the top of the Park City trip (item 21; owner,
// 2026-12-25): only for a
// city with a question file; for everyone while CITY_TRIVIA_ON is on (owner,
// 2026-12-25), the admin only when it's off.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.doUnmock('../lib/featureFlags');
  vi.resetModules();
});

// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on. flags({ ... }) sets more switches on top.
const flags = (extra = {}) => vi.doMock('../lib/featureFlags', async (orig) => ({ ...(await orig()), QUIZZES_ON: true, ...extra }));
beforeEach(() => flags());

async function render(regionId, user) {
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user }) }));
  const { default: CityTriviaEntry } = await import('./CityTriviaEntry.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <Routes>
          <Route path="/itinerary" element={<CityTriviaEntry regionId={regionId} />} />
          <Route path="/trivia/:cityId" element={<p>quiz screen</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
}

describe('CityTriviaEntry', () => {
  it('nobody sees it while QUIZZES_ON is off, the admin included (owner, 2026-12-29)', async () => {
    flags({ QUIZZES_ON: false });
    await render('park-city', { uid: 'a', email: 'landymontiel25@gmail.com' });
    expect(container.innerHTML).toBe('');
    await render('miami', { uid: 'x', email: 'someone@example.com' });
    expect(container.innerHTML).toBe('');
  });

  it('the admin gets the button on Park City, and it opens the quiz', async () => {
    await render('park-city', { uid: 'a', email: 'landymontiel25@gmail.com' });
    const btn = container.querySelector('button');
    expect(btn.textContent).toBe('Play the Park City category quizzes');
    await act(async () => btn.click());
    expect(container.textContent).toContain('quiz screen');
  });

  it('with the switch on, anyone gets the button on Park City', async () => {
    await render('park-city', { uid: 'x', email: 'someone@example.com' });
    expect(container.querySelector('button').textContent).toBe('Play the Park City category quizzes');
  });

  it('nobody else sees it while the switch is off, and a city without questions shows nothing', async () => {
    flags({ CITY_TRIVIA_ON: false });
    await render('park-city', { uid: 'x', email: 'someone@example.com' });
    expect(container.querySelector('button')).toBeNull();
    await render('miami', { uid: 'a', email: 'landymontiel25@gmail.com' });
    expect(container.querySelector('button')).toBeNull();
  });
});

// Helpers other screens use (owner, 2026-12-25).
describe('cityQuizCities and cityQuizPath', () => {
  it('lists the cities with a question file and builds the quiz path, optionally into a slot', async () => {
    const { cityQuizCities, cityQuizPath } = await import('../lib/triviaQuestions');
    expect(cityQuizCities()).not.toContain('park-city');
    expect(cityQuizCities()).toContain('miami');
    expect(cityQuizCities()).toEqual([...cityQuizCities()].sort());
    expect(cityQuizPath('park-city')).toBe('/trivia/park-city-categories');
    expect(cityQuizPath('park-city', 3)).toBe('/trivia/park-city-categories?slot=3');
    expect(cityQuizPath('miami')).toBe('/trivia/miami');
    expect(cityQuizPath('park-city', 0)).toBe('/trivia/park-city-categories');
    expect(cityQuizPath('park-city', 'x')).toBe('/trivia/park-city-categories');
  });
});
