// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ONBOARDING_VERSION } from '../lib/onboardingVersion';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

// A signed-in explorer who finished onboarding, on the Profile tab: the
// "My Explorer Profile" row (in the "More" list since the 2026-12-08 layout)
// opens the same explorer profile the Test tab shows.
async function render() {
  // Stable references, like the real contexts: new objects on every render
  // would re-fire Profile's effects forever.
  const authValue = { user: { uid: 'me', emailVerified: true }, isGuest: false, loading: false, firebaseEnabled: true, signOutUser: vi.fn() };
  const profile = {
    username: 'me',
    onboardingCompleted: true,
    onboardingVersion: ONBOARDING_VERSION,
    tagScores: { all: { food: 50 } },
    tagScoresAt: { all: { food: Date.now() } },
  };
  const friendsValue = { myProfile: profile, profileFresh: true, requests: [], reload: vi.fn(async () => {}), friendUids: new Set() };
  const badgesValue = { stats: null, badges: [], badgeEarnedAt: {}, reload: vi.fn() };
  const tripValue = { trip: { savedInterests: [], activeRegion: 'miami' }, toggleSavedInterest: () => {} };
  const ratingsValue = { myReviews: {} };
  const checkInValue = { claimedMap: {} };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => authValue }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => friendsValue }));
  vi.doMock('../lib/BadgesContext', () => ({ useBadges: () => badgesValue }));
  vi.doMock('../lib/TripContext', () => ({ useTrip: () => tripValue }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ratingsValue }));
  vi.doMock('../lib/soloStreaks', () => ({ subscribeMySoloStreak: () => () => {} }));
  vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => checkInValue }));
  vi.doMock('../lib/referrals', async () => ({ ...(await vi.importActual('../lib/referrals')), claimMyReferralBonuses: vi.fn(async () => {}), claimMyReferrals: vi.fn(async () => ({ results: [], joined: null, paid: null })) }));
  vi.doMock('../components/CheckinsGallery', () => ({ default: () => null }));
  vi.doMock('../lib/firstLaunch', () => ({ markFirstRunDone: vi.fn(), isFirstRunActive: () => false }));
  vi.doMock('./Onboarding', () => ({ default: () => <p>ONBOARDING FLOW</p> }));
  // The score card has its own tests (TasteProfileCard.test.jsx).
  vi.doMock('../components/TasteProfileCard', async () => ({
    ...(await vi.importActual('../components/TasteProfileCard')),
    default: () => <p>SCORE CARD</p>,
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
        </Routes>
      </MemoryRouter>
    );
  });
  return container;
}

vi.setConfig({ testTimeout: 30000 });

const row = (el, text) => [...el.querySelectorAll('.pf-row')].find((b) => b.textContent.includes(text));

describe('Profile: My Explorer Profile', () => {
  it('lists the entry right after Your Stats in the More list and opens the explorer profile', async () => {
    const el = await render();
    const labels = [...el.querySelectorAll('[aria-label="Profile sections"] .pf-row-label')].map((n) => n.textContent);
    expect(labels.indexOf('My Explorer Profile')).toBe(labels.indexOf('Your Stats') + 1);
    expect(el.textContent).not.toContain('Your explorer profile');

    await act(async () => row(el, 'My Explorer Profile').click());
    expect(el.querySelector('.screen-title').textContent).toBe('My Explorer Profile');
    expect(el.textContent).toContain('SCORE CARD');
    expect(el.textContent).toContain('Your explorer profile');
    expect(el.textContent).toContain('You lean toward Food');
  });
});
