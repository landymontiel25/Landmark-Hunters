// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

// "Play Park City trivia" under the Park City trip (item 21): only for a
// city with a question file, and only for the admin while CITY_TRIVIA_ON is off.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
});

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
  it('the admin gets the button under Park City, and it opens the quiz', async () => {
    await render('park-city', { uid: 'a', email: 'landymontiel25@gmail.com' });
    const btn = container.querySelector('button');
    expect(btn.textContent).toBe('Play Park City trivia');
    await act(async () => btn.click());
    expect(container.textContent).toContain('quiz screen');
  });

  it('nobody else sees it while the switch is off, and a city without questions shows nothing', async () => {
    const { CITY_TRIVIA_ON } = await import('../lib/featureFlags');
    expect(CITY_TRIVIA_ON).toBe(false);
    await render('park-city', { uid: 'x', email: 'someone@example.com' });
    expect(container.querySelector('button')).toBeNull();
    await render('miami', { uid: 'a', email: 'landymontiel25@gmail.com' });
    expect(container.querySelector('button')).toBeNull();
  });
});
