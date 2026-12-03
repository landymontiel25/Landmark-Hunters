// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

const markFirstRunDone = vi.fn();

// A guest (iPhone app, before sign-up) on the Profile tab: "I already have an
// account" in onboarding lands here.
async function render({ user, isGuest, profile = { onboardingSource: 'signup' } }) {
  // Stable references, like the real contexts: new objects on every render
  // would re-fire Profile's effects forever.
  const authValue = { user, isGuest, loading: false, firebaseEnabled: true, signOutUser: vi.fn() };
  const friendsValue = { myProfile: profile, profileFresh: true, requests: [], reload: vi.fn(async () => {}), friendUids: new Set() };
  const badgesValue = { stats: null, badges: [], badgeEarnedAt: {}, reload: vi.fn() };
  const tripValue = { trip: { savedInterests: [] }, toggleSavedInterest: () => {} };
  const ratingsValue = { myReviews: {} };
  const checkInValue = { claimedMap: {} };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => authValue }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => friendsValue }));
  vi.doMock('../lib/BadgesContext', () => ({ useBadges: () => badgesValue }));
  vi.doMock('../lib/TripContext', () => ({ useTrip: () => tripValue }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ratingsValue }));
  vi.doMock('../lib/soloStreaks', () => ({ subscribeMySoloStreak: () => () => {} }));
  vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => checkInValue }));
  vi.doMock('../lib/referrals', async () => ({ ...(await vi.importActual('../lib/referrals')), claimMyReferralBonuses: vi.fn(async () => {}) }));
  vi.doMock('../components/CheckinsGallery', () => ({ default: () => null }));
  vi.doMock('../lib/firstLaunch', () => ({ markFirstRunDone, isFirstRunActive: () => false }));
  vi.doMock('./Onboarding', () => ({ default: () => <p>ONBOARDING FLOW</p> }));
  vi.doMock('../components/SignInForm', () => ({
    default: ({ initialMode, onSwitchedToExisting }) => (
      <div>
        <p>SIGN IN FORM mode:{initialMode}</p>
        <button onClick={() => onSwitchedToExisting?.()}>EMAIL IN USE</button>
      </div>
    ),
  }));
  const { default: Profile } = await import('./Profile.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    root = createRoot(container);
    root.render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<Profile />} />
          <Route path="/" element={<p>map page</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return container;
}

vi.setConfig({ testTimeout: 30000 });

const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));

describe('Profile for a guest', () => {
  it('shows the sign-in form, not the profile, and never drops the guest into onboarding', async () => {
    const el = await render({ user: { uid: 'g', isAnonymous: true }, isGuest: true });
    expect(el.textContent).toContain('SIGN IN FORM mode:signin');
    expect(el.textContent).not.toContain('ONBOARDING FLOW');
  });

  it('a used email at "Create Account" shows the existing-account notice, then the map', async () => {
    const el = await render({ user: { uid: 'g', isAnonymous: true }, isGuest: true });
    await act(async () => button(el, 'EMAIL IN USE').click());
    expect(el.textContent).toContain("You're signed in to your existing account");
    expect(el.textContent).toContain("wasn't added to it");
    expect(markFirstRunDone).toHaveBeenCalled();
    await act(async () => button(el, 'Explore the map').click());
    expect(el.textContent).toContain('map page');
  });

  it('a new real account is still taken into onboarding (unchanged)', async () => {
    const el = await render({ user: { uid: 'u', emailVerified: true }, isGuest: false });
    expect(el.textContent).toContain('ONBOARDING FLOW');
    expect(el.textContent).not.toContain('SIGN IN FORM');
  });
});
