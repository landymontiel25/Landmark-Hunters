import { useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { useFriends } from './FriendsContext';
import { getUserProfile } from './friends';
import { friendlyError } from './friendlyError';
import { claimHeldWelcomeBonus, completeOnboarding, hasCompletedOnboardingLocally, markOnboardingCompletedLocally } from './onboarding';

// The one-time Welcome bonus (+10) and the onboardingCompleted flag it hangs
// on. Runs once `enabled` turns true and the account has never received it;
// accounts that already have it (every account from before the versioned
// onboarding) do nothing. Moved here unchanged from Profile's old
// FirstCheckInStep, including the read-back and the per-device guard that
// stops "Finish Onboarding" from ever reappearing.
export function useWelcomeBonus(enabled) {
  const { user } = useAuth();
  const { myProfile, myUsername, reload: reloadFriends } = useFriends();
  const [saveError, setSaveError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // A guest gets it once the account is linked (firestore.rules refuse it
    // before): linking hands AuthContext a new user object, so this re-runs.
    // An unverified email account finishes onboarding with the +10 held
    // (completeOnboarding); useHeldWelcomeBonus pays it once it's real.
    if (!enabled || !user || user.isAnonymous || myProfile?.onboardingCompleted || hasCompletedOnboardingLocally(user.uid)) return;
    setSaveError(null);
    completeOnboarding(user.uid, myUsername || user.displayName || 'Explorer')
      .then(async () => {
        markOnboardingCompletedLocally(user.uid);
        await reloadFriends();
        const fresh = await getUserProfile(user.uid);
        if (!fresh?.onboardingCompleted) {
          console.error('[Onboarding] wrote onboardingCompleted but read-back shows it unset:', fresh);
          setSaveError("Saved, but it didn't stick server-side -- please screenshot this and send it over.");
        }
      })
      .catch((err) => {
        console.error('[Onboarding] completeOnboarding failed:', err);
        setSaveError(friendlyError(err, "Couldn't finish setting up your account. Try again."));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, user, myProfile?.onboardingCompleted, attempt]);

  return { saveError, retry: () => setAttempt((n) => n + 1) };
}

// Pure: whether the app's user object looks like a real account (verified
// email, phone, or Google/Apple/phone sign-in), the cue to ask for a fresh
// token and try the held +10. The rules decide from the token itself.
const REAL_PROVIDERS = ['google.com', 'apple.com', 'phone'];
export function looksRealAccount(user) {
  if (!user || user.isAnonymous) return false;
  return user.emailVerified === true || !!user.phoneNumber || (user.providerData || []).some((p) => REAL_PROVIDERS.includes(p?.providerId));
}

// The welcome +10 an account earned before it was real (attack 4,
// 2026-12-18: an email nobody has verified finishes onboarding with
// welcomeBonusHeld and no points). Mounted app-wide (App.jsx): once the
// account is real (verifying the email hands AuthContext a new user object,
// refreshUser), it pays the held +10 once (claimHeldWelcomeBonus). Asked at
// most once per account state per app start.
export function useHeldWelcomeBonus() {
  const { user } = useAuth();
  const { myProfile, myUsername, reload: reloadFriends } = useFriends();
  const asked = useRef(new Set());
  const held = myProfile?.welcomeBonusHeld === true;

  useEffect(() => {
    if (!held || !looksRealAccount(user)) return;
    if (asked.current.has(user.uid)) return;
    asked.current.add(user.uid);
    claimHeldWelcomeBonus(user.uid, myUsername || user.displayName || 'Explorer')
      .then((out) => {
        if (out === 'paid') return reloadFriends();
        // Not real by the token yet: a later change of account state asks again.
        asked.current.delete(user.uid);
        return null;
      })
      .catch((err) => console.error('[Onboarding] the held welcome bonus failed:', err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, held]);
}
