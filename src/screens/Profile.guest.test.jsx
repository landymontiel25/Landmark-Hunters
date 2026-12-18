// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { clearCooldowns } from '../lib/resendCooldown';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  // The phone screen's resend wait is saved per device (lib/resendCooldown.js):
  // each test is a fresh device, so one test's code doesn't hold up the next.
  clearCooldowns();
  act(() => root?.unmount());
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

const markFirstRunDone = vi.fn();
// The signed-in account, swappable mid-test (sign-up landing).
const auth = { value: null };
// Firebase phone auth (lib/phoneVerify.js), pretend.
const phoneApi = { send: vi.fn(async () => ({ verificationId: 'vid' })), confirm: vi.fn(async () => ({})) };

// A guest (iPhone app, before sign-up) on the Profile tab: "I already have an
// account" in onboarding lands here. phoneVerify: PHONE_VERIFY_AT_SIGNUP
// (featureFlags.js) on; off by default, like the real switch.
async function render({ user, isGuest, profile = { onboardingSource: 'signup' }, phoneVerify = false }) {
  vi.doMock('../lib/featureFlags', async (orig) => ({ ...(await orig()), PHONE_VERIFY_AT_SIGNUP: phoneVerify }));
  // Stable references, like the real contexts: new objects on every render
  // would re-fire Profile's effects forever.
  auth.value = { user, isGuest, loading: false, firebaseEnabled: true, signOutUser: vi.fn() };
  const friendsValue = { myProfile: profile, profileFresh: true, requests: [], reload: vi.fn(async () => {}), friendUids: new Set() };
  const badgesValue = { stats: null, badges: [], badgeEarnedAt: {}, reload: vi.fn() };
  const tripValue = { trip: { savedInterests: [] }, toggleSavedInterest: () => {} };
  const ratingsValue = { myReviews: {} };
  const checkInValue = { claimedMap: {} };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => auth.value }));
  vi.doMock('../lib/phoneVerify', () => ({
    normalizePhone: (v) => (String(v).replace(/\D/g, '').length === 10 ? `+1${String(v).replace(/\D/g, '')}` : null),
    sendPhoneCode: phoneApi.send,
    confirmPhoneCode: phoneApi.confirm,
    phoneErrorKind: () => 'send-failed',
    phoneErrorMessage: () => "We couldn't send the text. Check your connection and try again.",
  }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => friendsValue }));
  vi.doMock('../lib/BadgesContext', () => ({ useBadges: () => badgesValue }));
  vi.doMock('../lib/TripContext', () => ({ useTrip: () => tripValue }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ratingsValue }));
  vi.doMock('../lib/soloStreaks', () => ({ subscribeMySoloStreak: () => () => {} }));
  vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => checkInValue }));
  vi.doMock('../lib/referrals', async () => ({ ...(await vi.importActual('../lib/referrals')), claimMyReferralBonuses: vi.fn(async () => {}), claimMyReferrals: vi.fn(async () => ({ results: [], joined: null, paid: null })) }));
  vi.doMock('../components/CheckinsGallery', () => ({ default: () => null }));
  vi.doMock('../lib/firstLaunch', () => ({ markFirstRunDone, isFirstRunActive: () => false }));
  vi.doMock('./Onboarding', () => ({ default: () => <p>ONBOARDING FLOW</p> }));
  vi.doMock('../components/SignInForm', () => ({
    default: ({ initialMode, onSwitchedToExisting, onSignedUp }) => (
      <div>
        <p>SIGN IN FORM mode:{initialMode}</p>
        <button onClick={() => onSwitchedToExisting?.()}>EMAIL IN USE</button>
        <button
          onClick={() => {
            // A brand-new email account: signed in, no phone number yet.
            auth.value = { ...auth.value, user: { uid: 'new', email: 'n@e.co', isAnonymous: false, phoneNumber: null }, isGuest: false };
            onSignedUp?.();
          }}
        >
          CREATE ACCOUNT
        </button>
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
async function typeInto(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
// "Verify your number": the number, Send code, the code, Verify.
async function verifyPhone(el) {
  await typeInto(el.querySelector('input[type="tel"]'), '305 555 0100');
  await act(async () => button(el, 'Send code').click());
  await typeInto(el.querySelector('#pv-code'), '123456');
  await act(async () => button(el, 'Verify').click());
}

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

  it('a new real account with a verified number is still taken into onboarding (unchanged)', async () => {
    const el = await render({ user: { uid: 'u', emailVerified: true, phoneNumber: '+13055550100' }, isGuest: false });
    expect(el.textContent).toContain('ONBOARDING FLOW');
    expect(el.textContent).not.toContain('SIGN IN FORM');
    expect(el.textContent).not.toContain('Verify your number');
  });
});

describe('Profile: the phone gate for a new account (switch on)', () => {
  it('a new account with no number (relaunched mid-flow) sees "Verify your number", not onboarding, until the code is confirmed', async () => {
    const el = await render({ user: { uid: 'u', emailVerified: true, isAnonymous: false, phoneNumber: null }, isGuest: false, phoneVerify: true });
    expect(el.textContent).toContain('Verify your number');
    expect(el.textContent).not.toContain('ONBOARDING FLOW');
    expect(button(el, 'Skip')).toBeFalsy();
    await verifyPhone(el);
    expect(phoneApi.confirm).toHaveBeenCalledWith('vid', '123456');
    expect(el.textContent).toContain('ONBOARDING FLOW');
    expect(el.textContent).not.toContain('Verify your number');
  });

  it('right after sign-up: the phone screen, then onboarding', async () => {
    const el = await render({ user: null, isGuest: false, profile: {}, phoneVerify: true });
    expect(el.textContent).toContain('SIGN IN FORM');
    await act(async () => button(el, 'CREATE ACCOUNT').click());
    expect(el.textContent).toContain('Verify your number');
    expect(el.textContent).not.toContain('ONBOARDING FLOW');
    await verifyPhone(el);
    expect(el.textContent).toContain('ONBOARDING FLOW');
  });

  it('an account that finished onboarding is never asked', async () => {
    const { ONBOARDING_VERSION } = await import('../lib/onboardingVersion');
    const el = await render({ user: { uid: 'u', emailVerified: true, isAnonymous: false, phoneNumber: null }, isGuest: false, profile: { onboardingSource: 'signup', onboardingVersion: ONBOARDING_VERSION }, phoneVerify: true });
    expect(el.textContent).not.toContain('Verify your number');
    expect(el.textContent).not.toContain('ONBOARDING FLOW');
  });
});

// PHONE_VERIFY_AT_SIGNUP off (owner, 2026-12-11): no number, no code.
describe('Profile: no phone gate while the switch is off', () => {
  it('right after an email + password sign-up: straight into onboarding', async () => {
    const el = await render({ user: null, isGuest: false, profile: {} });
    await act(async () => button(el, 'CREATE ACCOUNT').click());
    expect(el.textContent).toContain('ONBOARDING FLOW');
    expect(el.textContent).not.toContain('Verify your number');
    expect(el.querySelector('input[type="tel"]')).toBeNull();
    expect(phoneApi.send).not.toHaveBeenCalled();
  });

  it('a new account with no number that was sitting on the phone screen goes on into onboarding', async () => {
    const el = await render({ user: { uid: 'u', emailVerified: false, isAnonymous: false, phoneNumber: null }, isGuest: false });
    expect(el.textContent).toContain('ONBOARDING FLOW');
    expect(el.textContent).not.toContain('Verify your number');
  });
});
