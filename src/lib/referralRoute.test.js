// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('firebase/firestore', () => ({}));
vi.mock('./firebase', () => ({ db: null }));
vi.mock('./friends', () => ({ findUserByUsername: vi.fn() }));
let native = false;
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));
const { routeReferralLinkToSignup } = await import('./referrals');
const { FIRST_RUN_KEY, referralSentToOnboarding } = await import('./firstLaunch');

describe('routeReferralLinkToSignup', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    native = false;
    localStorage.clear();
  });

  it('sends an invite link on the home route to the sign-up form', () => {
    window.history.replaceState(null, '', '/?ref=sam');
    routeReferralLinkToSignup();
    expect(window.location.hash).toBe('#/profile?signup=1');
    expect(window.location.search).toBe('?ref=sam');
  });
  it('leaves a link that already names a screen alone', () => {
    window.history.replaceState(null, '', '/?ref=sam#/landmarks');
    routeReferralLinkToSignup();
    expect(window.location.hash).toBe('#/landmarks');
  });
  it('does nothing without a ref', () => {
    routeReferralLinkToSignup();
    expect(window.location.hash).toBe('');
  });
  it("opens onboarding instead on the iPhone app's first run, keeping the ref", () => {
    native = true;
    window.history.replaceState(null, '', '/?ref=sam');
    routeReferralLinkToSignup();
    expect(window.location.hash).toBe('#/onboarding');
    expect(window.location.search).toBe('?ref=sam');
    expect(referralSentToOnboarding()).toBe(true);
  });
  it('goes to the sign-up form in the iPhone app once the first run is done', () => {
    native = true;
    localStorage.setItem(FIRST_RUN_KEY, '1');
    window.history.replaceState(null, '', '/?ref=sam');
    routeReferralLinkToSignup();
    expect(window.location.hash).toBe('#/profile?signup=1');
  });
  it('keeps the website on the sign-up form even with no first-run flag', () => {
    window.history.replaceState(null, '', '/?ref=sam');
    routeReferralLinkToSignup();
    expect(window.location.hash).toBe('#/profile?signup=1');
  });
});
