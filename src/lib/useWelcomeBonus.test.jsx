// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let authUser;
let profile = {};
const completeOnboarding = vi.fn(async () => {});
const claimHeld = vi.fn(async () => 'paid');
const reload = vi.fn(async () => {});
vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock('./FriendsContext', () => ({ useFriends: () => ({ myProfile: profile, myUsername: 'ann', reload }) }));
vi.mock('./friends', () => ({ getUserProfile: async () => ({ onboardingCompleted: true }) }));
vi.mock('./friendlyError', () => ({ friendlyError: (_e, m) => m }));
vi.mock('./onboarding', () => ({
  completeOnboarding: (...a) => completeOnboarding(...a),
  claimHeldWelcomeBonus: (...a) => claimHeld(...a),
  hasCompletedOnboardingLocally: () => false,
  markOnboardingCompletedLocally: () => {},
}));
const { useWelcomeBonus, useHeldWelcomeBonus, looksRealAccount } = await import('./useWelcomeBonus.js');

function Probe() {
  useWelcomeBonus(true);
  return null;
}

beforeEach(() => {
  completeOnboarding.mockClear();
  claimHeld.mockClear();
  reload.mockClear();
  profile = {};
});

describe('useWelcomeBonus and guests', () => {
  it('waits while the account is a guest, then pays once it is linked', async () => {
    const root = createRoot(document.createElement('div'));
    authUser = { uid: 'G', isAnonymous: true };
    await act(async () => root.render(<Probe />));
    expect(completeOnboarding).not.toHaveBeenCalled();
    // Linking: same uid, a new user object that is no longer anonymous.
    authUser = { uid: 'G', isAnonymous: false, email: 'a@b.co' };
    await act(async () => root.render(<Probe />));
    expect(completeOnboarding).toHaveBeenCalledTimes(1);
    expect(completeOnboarding).toHaveBeenCalledWith('G', 'ann');
  });
});

function HeldProbe() {
  useHeldWelcomeBonus();
  return null;
}

describe('useHeldWelcomeBonus (attack 4: the +10 waits for a verified email)', () => {
  it('waits while the email is unverified, then pays the held +10 once it is verified', async () => {
    const root = createRoot(document.createElement('div'));
    profile = { onboardingCompleted: true, welcomeBonusHeld: true };
    authUser = { uid: 'U', isAnonymous: false, emailVerified: false, providerData: [{ providerId: 'password' }] };
    await act(async () => root.render(<HeldProbe />));
    expect(claimHeld).not.toHaveBeenCalled();
    // Verified: refreshUser hands AuthContext a new user object.
    authUser = { ...authUser, emailVerified: true };
    await act(async () => root.render(<HeldProbe />));
    expect(claimHeld).toHaveBeenCalledTimes(1);
    expect(claimHeld).toHaveBeenCalledWith('U', 'ann');
    expect(reload).toHaveBeenCalledTimes(1);
    // A re-render asks nothing more.
    authUser = { ...authUser };
    await act(async () => root.render(<HeldProbe />));
    expect(claimHeld).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no +10 is held', async () => {
    const root = createRoot(document.createElement('div'));
    profile = { onboardingCompleted: true };
    authUser = { uid: 'V', isAnonymous: false, emailVerified: true };
    await act(async () => root.render(<HeldProbe />));
    expect(claimHeld).not.toHaveBeenCalled();
  });

  it('looksRealAccount: a verified email, a phone, or Google/Apple/phone; never a guest', () => {
    expect(looksRealAccount({ emailVerified: true })).toBe(true);
    expect(looksRealAccount({ emailVerified: false, providerData: [{ providerId: 'password' }] })).toBe(false);
    expect(looksRealAccount({ phoneNumber: '+13055550100' })).toBe(true);
    expect(looksRealAccount({ providerData: [{ providerId: 'google.com' }] })).toBe(true);
    expect(looksRealAccount({ providerData: [{ providerId: 'apple.com' }] })).toBe(true);
    expect(looksRealAccount({ isAnonymous: true, emailVerified: true })).toBe(false);
    expect(looksRealAccount(null)).toBe(false);
  });
});
