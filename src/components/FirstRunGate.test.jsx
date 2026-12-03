// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Mutable per-test state the mocked hooks read live (same approach as
// HometownTransitionGate.test.jsx).
let native = true;
let auth;
const startGuest = vi.fn(() => Promise.resolve({ uid: 'g1', isAnonymous: true }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));

const { default: FirstRunGate } = await import('./FirstRunGate.jsx');
const { FIRST_RUN_KEY, markFirstRunDone, isFirstRunActive, noteReferralSentToOnboarding } = await import('../lib/firstLaunch');

let root;
let host;
function Where() {
  const { pathname, search } = useLocation();
  return <span data-path={pathname + search} />;
}
const currentPath = () => host.querySelector('[data-path]').dataset.path;
async function draw(start = '/') {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[start]}>
        <FirstRunGate />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    );
  });
}

beforeEach(() => {
  native = true;
  auth = { user: null, isGuest: false, loading: false, startGuest };
  startGuest.mockClear();
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('FirstRunGate (iPhone app first run)', () => {
  it('starts a guest and opens onboarding on a fresh install', async () => {
    await draw('/');
    expect(startGuest).toHaveBeenCalledOnce();
    expect(currentPath()).toBe('/onboarding');
  });

  it('waits for auth to load before deciding', async () => {
    auth = { ...auth, loading: true };
    await draw('/');
    expect(startGuest).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/');
    auth = { ...auth, loading: false };
    await draw('/');
    expect(startGuest).toHaveBeenCalledOnce();
    expect(currentPath()).toBe('/onboarding');
  });

  it('leaves the website on the Map', async () => {
    native = false;
    await draw('/');
    expect(startGuest).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/');
  });

  it('never redirects a real signed-in account, and marks the first run over', async () => {
    auth = { ...auth, user: { uid: 'u1', isAnonymous: false } };
    await draw('/');
    expect(startGuest).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/');
    expect(localStorage.getItem(FIRST_RUN_KEY)).toBe('1');
    expect(isFirstRunActive()).toBe(false);
  });

  it('does nothing once the first run is done', async () => {
    markFirstRunDone();
    await draw('/');
    expect(startGuest).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/');
  });

  it("sends a guest who hasn't finished back to onboarding, without a new sign-in", async () => {
    auth = { ...auth, user: { uid: 'g1', isAnonymous: true }, isGuest: true };
    await draw('/landmarks');
    expect(startGuest).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/onboarding');
  });

  it('does nothing to a guest once the first run is done', async () => {
    markFirstRunDone();
    auth = { ...auth, user: { uid: 'g1', isAnonymous: true }, isGuest: true };
    await draw('/');
    expect(currentPath()).toBe('/');
  });

  it('sends a real account an invite link opened onto onboarding to the sign-up route instead', async () => {
    noteReferralSentToOnboarding();
    auth = { ...auth, user: { uid: 'u1', isAnonymous: false } };
    await draw('/onboarding');
    expect(currentPath()).toBe('/profile?signup=1');
  });
});

describe('FirstRunGate on a device that remembers a sign-in email', () => {
  it('is not a first run: no guest, no redirect, and the flag is set', async () => {
    // What SignInForm saves (usePersistentState's format, key auth.lastEmail).
    localStorage.setItem('lh.draft.v1.auth.lastEmail', JSON.stringify({ v: 'me@x.co', t: Date.now() }));
    expect(isFirstRunActive()).toBe(false);
    expect(localStorage.getItem(FIRST_RUN_KEY)).toBe('1');
    await draw('/');
    expect(startGuest).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/');
  });

  it('an empty remembered email still counts as a first run', async () => {
    localStorage.setItem('lh.draft.v1.auth.lastEmail', JSON.stringify({ v: '', t: Date.now() }));
    expect(isFirstRunActive()).toBe(true);
  });
});
