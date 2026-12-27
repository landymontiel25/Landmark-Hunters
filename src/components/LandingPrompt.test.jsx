// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

let coords = null;
const checkIn = vi.fn();
const report = vi.fn(async () => ({ landing: true, bonusPoints: 10 }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u' } }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords, lastKnown: null }) }));
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => ({ checkIn, justCheckedIn: null }) }));
vi.mock('../lib/placePacks', () => ({ usePlacePacksVersion: () => 0 }));
vi.mock('../lib/landingArrival', () => ({ reportLandingArrival: (...a) => report(...a) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }));
vi.mock('@capacitor/geolocation', () => ({ Geolocation: { getCurrentPosition: vi.fn() } }));

import LandingPrompt from './LandingPrompt';
import { FALLBACK_AIRPORTS, LANDING_STATE_KEY } from '../lib/landing';

const SLC = FALLBACK_AIRPORTS[0];
let root;

async function mount() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="*" element={<LandingPrompt />} />
        </Routes>
      </MemoryRouter>
    )
  );
  // The report to the server resolves after mount.
  await act(async () => {});
}

function seedPriorFix(fix) {
  localStorage.setItem(LANDING_STATE_KEY, JSON.stringify({ lastOutsideFix: fix, airports: {} }));
}

beforeEach(() => {
  localStorage.clear();
  checkIn.mockClear();
  report.mockClear();
  report.mockResolvedValue({ landing: true, bonusPoints: 10 });
  coords = { lat: SLC.lat, lng: SLC.lng, accuracy: 30 };
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  document.body.className = '';
  coords = null;
});

describe('LandingPrompt (owner, 2026-12-25)', () => {
  it('landing in Utah asks once, naming Utah and the airport, and Check in opens that check-in', async () => {
    seedPriorFix({ lat: 25.76, lng: -80.19, accuracy: 30, timestamp: Date.now() - 6 * 3600_000 });
    await mount();
    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0][0]).toMatchObject({ region: 'park-city', landmarkId: 'salt-lake-city-international-airport' });
    expect(document.body.textContent).toContain(
      'You landed in Utah. Check in at Salt Lake City International Airport for its points plus 10 extra.'
    );
    const take = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Check in');
    await act(async () => take.click());
    expect(checkIn).toHaveBeenCalledOnce();
    expect(checkIn.mock.calls[0][0].id).toBe('salt-lake-city-international-airport');
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
  });

  it('does not ask again while sitting in the airport, or after a restart there', async () => {
    seedPriorFix({ lat: 25.76, lng: -80.19, accuracy: 30, timestamp: Date.now() - 6 * 3600_000 });
    await mount();
    expect(document.querySelector('.city-quiz-prompt')).not.toBeNull();
    const notNow = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Not now');
    await act(async () => notNow.click());
    act(() => root.unmount());
    report.mockClear();
    await mount();
    expect(report).not.toHaveBeenCalled();
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
  });

  it('driving in from Park City never asks and never reports', async () => {
    seedPriorFix({ lat: 40.6461, lng: -111.498, accuracy: 30, timestamp: Date.now() - 3600_000 });
    await mount();
    expect(report).not.toHaveBeenCalled();
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
  });

  it('no server confirmation, no prompt: a cooldown answer stays quiet', async () => {
    report.mockResolvedValue({ landing: false, reason: 'cooldown' });
    seedPriorFix({ lat: 25.76, lng: -80.19, accuracy: 30, timestamp: Date.now() - 6 * 3600_000 });
    await mount();
    expect(report).toHaveBeenCalledOnce();
    expect(document.querySelector('.city-quiz-prompt')).toBeNull();
  });
});
