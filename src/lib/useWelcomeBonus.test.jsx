// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let authUser;
const completeOnboarding = vi.fn(async () => {});
vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock('./FriendsContext', () => ({ useFriends: () => ({ myProfile: {}, myUsername: 'ann', reload: async () => {} }) }));
vi.mock('./friends', () => ({ getUserProfile: async () => ({ onboardingCompleted: true }) }));
vi.mock('./friendlyError', () => ({ friendlyError: (_e, m) => m }));
vi.mock('./onboarding', () => ({
  completeOnboarding: (...a) => completeOnboarding(...a),
  hasCompletedOnboardingLocally: () => false,
  markOnboardingCompletedLocally: () => {},
}));
const { useWelcomeBonus } = await import('./useWelcomeBonus.js');

function Probe() {
  useWelcomeBonus(true);
  return null;
}

beforeEach(() => completeOnboarding.mockClear());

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
