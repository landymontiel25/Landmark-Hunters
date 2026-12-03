// First launch of the iPhone app (owner, 2026-12-03): a fresh install opens
// straight into onboarding as a guest, with no sign-up page first
// (src/components/FirstRunGate.jsx). The website keeps opening on the Map.
// One device flag marks it over; the onboarding sets it on finish or skip.
// Per device (localStorage), so a reinstall starts it again. Not the Test
// tab's tutorial state, which is lib/firstRun.js.
import { Capacitor } from '@capacitor/core';
import { rememberedSignInEmail } from './lastSignInEmail';

export const FIRST_RUN_KEY = 'lh-first-run-done';

function isNative() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function firstRunDone() {
  try {
    if (localStorage.getItem(FIRST_RUN_KEY) === '1') return true;
    // This device remembers a sign-in email: someone with a real account
    // signed out or reinstalled over kept storage. Not a first run: no guest
    // account, no pitch, no redirect. Remembered from here on.
    if (rememberedSignInEmail()) {
      markFirstRunDone();
      return true;
    }
    return false;
  } catch {
    // Storage unreadable: the flag could never be saved either, so treat the
    // first run as over rather than sending every launch to onboarding.
    return true;
  }
}

// The onboarding calls this when the guest finishes or skips it.
export function markFirstRunDone() {
  try {
    localStorage.setItem(FIRST_RUN_KEY, '1');
  } catch {
    /* storage full/disabled -- the first run just isn't remembered */
  }
}

// True in the iPhone app until the first run is marked done. Says nothing
// about who is signed in: FirstRunGate never redirects a real account.
export function isFirstRunActive() {
  return isNative() && !firstRunDone();
}

// Set at boot when routeReferralLinkToSignup sends an invite link to
// #/onboarding before auth is known, so FirstRunGate can send a real
// signed-in account on to Profile instead (where the web sends the link).
let referralToOnboarding = false;
export function noteReferralSentToOnboarding() {
  referralToOnboarding = true;
}
export function referralSentToOnboarding() {
  return referralToOnboarding;
}
