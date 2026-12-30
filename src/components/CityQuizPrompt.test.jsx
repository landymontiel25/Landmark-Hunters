// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

let coords = null;
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords }) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }));
vi.mock('@capacitor/geolocation', () => ({ Geolocation: { getCurrentPosition: vi.fn() } }));
// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on, and one turns it off (flag.quizzesOn = false).
const flag = vi.hoisted(() => ({ quizzesOn: true }));
vi.mock('../lib/featureFlags', async (orig) => {
  const real = await orig();
  return {
    ...real,
    get QUIZZES_ON() {
      return flag.quizzesOn;
    },
  };
});
vi.mock('../lib/triviaQuestions', () => ({
  showsCityTrivia: (id) => id === 'park-city',
  triviaCityName: () => 'Park City',
}));

import CityQuizPrompt from './CityQuizPrompt';
import { CITY_ENTRY_KEY } from '../lib/cityEntry';

const PARK_CITY = { lat: 40.67, lng: -111.5, accuracy: 10 };
let root;
let path;
function Where() {
  path = useLocation().pathname;
  return null;
}
async function mount(at = '/') {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[at]}>
        <Where />
        <Routes>
          <Route path="*" element={<CityQuizPrompt />} />
        </Routes>
      </MemoryRouter>
    )
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  document.body.className = '';
  coords = null;
  flag.quizzesOn = true;
});

describe('CityQuizPrompt (owner, 2026-12-25)', () => {
  it('never asks while QUIZZES_ON is off, and keeps no arrival state (owner, 2026-12-29)', async () => {
    flag.quizzesOn = false;
    coords = PARK_CITY;
    await mount();
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
    expect(document.body.textContent).not.toContain('Test your Park City knowledge');
    expect(localStorage.getItem(CITY_ENTRY_KEY)).toBeNull();
  });

  it('asks on arriving and "Take the quiz" opens that city\'s quiz', async () => {
    coords = PARK_CITY;
    await mount();
    expect(document.body.textContent).toContain("You're in Park City. Test your Park City knowledge?");
    const take = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Take the quiz');
    await act(async () => take.click());
    expect(path).toBe('/trivia/park-city');
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
  });

  it('"Not now" closes it, and a restart inside the city does not ask again', async () => {
    coords = PARK_CITY;
    await mount();
    const notNow = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Not now');
    await act(async () => notNow.click());
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
    act(() => root.unmount());
    await mount();
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
    expect(JSON.parse(localStorage.getItem(CITY_ENTRY_KEY))['park-city'].inside).toBe(true);
  });

  it('waits while onboarding is open', async () => {
    document.body.classList.add('onboarding-open');
    coords = PARK_CITY;
    await mount();
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
    await act(async () => document.body.classList.remove('onboarding-open'));
    expect(document.querySelector('.city-quiz-prompt')).not.toBeNull();
  });

  it('stays hidden on the quiz screen', async () => {
    coords = PARK_CITY;
    await mount('/trivia/park-city');
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
  });

  it('never asks in a city with no quiz (Miami today)', async () => {
    coords = { lat: 25.7743, lng: -80.1937, accuracy: 10 };
    await mount();
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
  });
});
