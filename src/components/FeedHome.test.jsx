// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let auth;
let firstRun;
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/useFeedGate', () => ({ useFeedCity: () => 'miami' }));
vi.mock('../lib/firstLaunch', () => ({ isFirstRunActive: () => firstRun }));

const { default: FeedHome } = await import('./FeedHome.jsx');

let root;
let host;
function Where() {
  return <span data-path={useLocation().pathname} />;
}
async function draw() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/']}>
        <FeedHome />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    );
  });
  return host.querySelector('[data-path]').dataset.path;
}

beforeEach(() => {
  sessionStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('FeedHome (opening on the Feed in a city past the gate)', () => {
  it("does not take a guest's first run to the Feed (onboarding opens instead)", async () => {
    firstRun = true;
    auth = { user: { uid: 'g', isAnonymous: true }, isGuest: true, loading: false };
    expect(await draw()).toBe('/');
    // Nor uses up the once-per-session hop.
    expect(sessionStorage.getItem('lh-feed-home')).toBeNull();
  });

  it('does not redirect while auth is still loading on a first run', async () => {
    firstRun = true;
    auth = { user: null, isGuest: false, loading: true };
    expect(await draw()).toBe('/');
  });

  it('still opens the Feed for a real account (an existing user updating the app)', async () => {
    firstRun = true;
    auth = { user: { uid: 'u' }, isGuest: false, loading: false };
    expect(await draw()).toBe('/feed');
  });

  it('opens the Feed once the first run is over', async () => {
    firstRun = false;
    auth = { user: { uid: 'g', isAnonymous: true }, isGuest: true, loading: false };
    expect(await draw()).toBe('/feed');
  });
});
