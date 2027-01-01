import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  reload,
  updateProfile,
  signOut,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  EmailAuthProvider,
  deleteUser,
  updatePassword,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  getAdditionalUserInfo,
  signInAnonymously,
  linkWithCredential,
  linkWithPopup,
  signInWithCredential,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { auth, firebaseEnabled } from './firebase';
import { deleteAccountData, clearLocalAccountStorage, clearSensitiveLocalStorage } from './accountDeletion';
import { recordReferralIfPending } from './referrals';
import { touchLastActive } from './friends';
import { signOutEverywhereOnServer } from './accountApi';
import { recordOpenDay } from './openDays';
import { markNewSignup } from './onboardingSave';
import { cleanUpPushOnSignOut } from './pushSignOut';
import { clearOwnSpotlight, clearAllSpotlight } from './spotlight';
import { releaseGuestPayouts, markGuestPayoutsPending, guestPayoutsPending, hasHeldCheckins } from './guestPayouts';
import { revokeAppleToken } from './appleTokenRevoke';

const AuthContext = createContext(null);

// Linking a guest to a credential another account already owns: the person
// already has an account, so they're signed into that one instead.
const ALREADY_IN_USE = ['auth/credential-already-in-use', 'auth/email-already-in-use'];

// Sign in with Apple (SIGN_IN_WITH_APPLE in featureFlags.js; off until the
// Apple Developer and Firebase setup in docs/open-work.md is done).
const APPLE = 'apple.com';

function appleError(code, cause) {
  const err = new Error(cause?.message || code);
  err.code = code;
  err.cause = cause;
  return err;
}

// Plugin and Firebase errors in, one of a few codes authErrors.js has copy
// for out. A cancelled sheet or popup, a sign-in Apple or Firebase isn't set
// up for yet, or anything else unchanged.
function appleFriendlyError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || /1001|cancel/i.test(msg)) {
    return appleError('apple/cancelled', err);
  }
  if (code === 'auth/popup-blocked') return appleError('apple/popup-blocked', err);
  if (
    ['auth/operation-not-allowed', 'auth/invalid-oauth-client-id', 'auth/unauthorized-domain', 'auth/invalid-oauth-provider'].includes(code) ||
    /not enabled|not implemented/i.test(msg)
  ) {
    return appleError('apple/not-configured', err);
  }
  return err;
}

// The iPhone app: Apple's own sheet through @capacitor-firebase/authentication
// with skipNativeAuth, so the plugin only hands back Apple's ID token and the
// raw nonce it hashed into the request, and the JS SDK signs in with them
// (the web SDK's auth state stays the one source of truth, as in
// phoneVerify.js). The plugin makes a fresh random nonce for every request
// and sends Apple only its SHA-256, so the ID token can't be replayed. Apple
// sends the name on the first sign-in only. authorizationCode is what Delete
// Account revokes (appleTokenRevoke.js).
async function nativeAppleCredential() {
  if (!Capacitor.isPluginAvailable?.('FirebaseAuthentication')) {
    throw appleError('apple/not-configured');
  }
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const result = await FirebaseAuthentication.signInWithApple({ skipNativeAuth: true });
  const idToken = result?.credential?.idToken;
  if (!idToken) throw appleError('apple/cancelled');
  const credential = new OAuthProvider(APPLE).credential({ idToken, rawNonce: result.credential.nonce });
  return { credential, displayName: result?.user?.displayName || '', authorizationCode: result.credential.authorizationCode || '' };
}

function appleWebProvider() {
  const provider = new OAuthProvider(APPLE);
  provider.addScope('email');
  provider.addScope('name');
  return provider;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const releaseAskedRef = useRef(new Set());
  const bonusAskedRef = useRef(new Set());

  useEffect(() => {
    if (!firebaseEnabled) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      // Best-effort "seen today" stamp -- this is what makes the
      // retention-by-ratings-count analysis possible later (who came back
      // within 30 days). Never blocks or fails sign-in.
      if (u) touchLastActive(u.uid).catch(() => {});
      // One tiny "opened the app today" record per day (openDays.js).
      if (u) recordOpenDay(u.uid).catch(() => {});
      // A linked guest whose held check-in points didn't release at sign-up
      // (offline, say): once per app start, ask the server again when this
      // device's marker says so, or the account's own check-ins still show
      // one held (one-doc query; guestPayouts.js).
      // A first itinerary bonus onboarding ended without an answer for
      // (lib/firstItineraryBonus.js): asked again once per app start while
      // this device's marker says so; the kept trip goes once it's answered.
      if (u && !bonusAskedRef.current.has(u.uid)) {
        bonusAskedRef.current.add(u.uid);
        const uid = u.uid;
        import('./firstItineraryBonus')
          .then((m) => (m.firstItineraryPending(uid) ? m.retryPendingFirstItineraryBonus(uid) : null))
          .catch(() => {});
      }
      if (u && !u.isAnonymous && !releaseAskedRef.current.has(u.uid)) {
        const uid = u.uid;
        releaseAskedRef.current.add(uid);
        (guestPayoutsPending(uid) ? Promise.resolve(true) : hasHeldCheckins(uid))
          .then((held) => (held ? releaseGuestPayouts({ uid }) : null))
          .catch(() => {});
      }
    });
    return unsub;
  }, []);

  // An app left open overnight counts again the next local day.
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') recordOpenDay(uid).catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user?.uid]);

  // Guest accounts (iPhone app): the app signs in anonymously on first
  // launch so the guest's check-in, ratings and onboarding progress have a
  // uid to live on, and sign-up at the end of onboarding LINKS that account
  // to the real credential, so the uid (and everything on it) carries over.
  // Idempotent: never replaces a signed-in or restored account, and two
  // quick calls share one sign-in. The account counts as a sign-up from
  // here (markNewSignup), not at link time -- createdAt can only be written
  // once (firestore.rules).
  const guestStartRef = useRef(null);
  const startGuest = () => {
    if (!firebaseEnabled) return Promise.resolve(null);
    if (guestStartRef.current) return guestStartRef.current;
    guestStartRef.current = (async () => {
      // A persisted session restores asynchronously; signing in anonymously
      // before it lands would sign a real account out.
      await auth.authStateReady?.();
      if (auth.currentUser) return auth.currentUser;
      const cred = await signInAnonymously(auth);
      markNewSignup(cred.user.uid).catch(() => {});
      markGuestPayoutsPending(cred.user.uid);
      // A new guest is a new account: an invite link that brought it here
      // is recorded now, next to the account's creation time (the server
      // pays only a genuinely new account, api/_lib/referralBonus.js).
      // Nothing pays until the guest signs up.
      recordReferralIfPending(cred.user).catch(() => {});
      return cred.user;
    })().finally(() => {
      guestStartRef.current = null;
    });
    return guestStartRef.current;
  };

  const signUpEmail = async (email, password, rawDisplayName) => {
    // firestore.rules caps userName (copied from displayName onto check-ins
    // and leaderboard rows) at 200 chars; longer would fail every check-in.
    const displayName = (rawDisplayName || '').trim().slice(0, 200);
    const guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
    let cred;
    if (guest) {
      try {
        cred = await linkWithCredential(guest, EmailAuthProvider.credential(email, password));
      } catch (err) {
        if (!ALREADY_IN_USE.includes(err?.code)) throw err;
        // They already have an account: sign into it. The guest's progress
        // stays on the guest account (not merged). A wrong password here
        // reports the original "already exists" error.
        let existing;
        try {
          existing = await signInWithEmailAndPassword(auth, email, password);
        } catch {
          throw err;
        }
        // The guest's progress isn't carried over: drop what this device
        // kept for it (its held-points marker, cached state).
        clearLocalAccountStorage(guest.uid);
        return { user: existing.user, switchedToExisting: true };
      }
      // linkWithCredential doesn't fire onAuthStateChanged (same uid), so
      // this is what flips isGuest off and hands contexts the email.
      setUser({ ...cred.user });
      // The guest's held check-in points pay now that it's a real account
      // (api/release-guest-payouts.js). Fire-and-forget, never blocks sign-up.
      releaseGuestPayouts().catch(() => {});
    } else {
      cred = await createUserWithEmailAndPassword(auth, email, password);
      // First thing after the account exists, so the profile is already marked
      // as a sign-up by the time anything reads it (see onboardingStatus).
      // A linked guest was marked at startGuest.
      markNewSignup(cred.user.uid).catch(() => {});
    }
    // A failed display-name save must not abort the rest: the account
    // already exists and is signed in, so the referral still runs.
    if (displayName) {
      try {
        await updateProfile(cred.user, { displayName });
        setUser({ ...cred.user, displayName });
      } catch (err) {
        console.error('updateProfile after sign-up failed:', err?.code, err?.message);
      }
    }
    // No verification email: a new account uses the app right away.
    recordReferralIfPending(cred.user).catch(() => {});
    // Same shape on every path: { user, switchedToExisting }.
    return { user: cred.user, switchedToExisting: false };
  };

  // Signing in from a guest (the sign-up step's "Sign In" toggle, or
  // Profile's form) replaces it with that account; like the sign-up switch
  // above, the guest's progress isn't carried over, so this device's data
  // for it (held-points marker, cached state) is dropped.
  const signInEmail = async (email, password) => {
    const guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
    const cred = await signInWithEmailAndPassword(auth, email, password);
    if (guest && cred?.user?.uid !== guest.uid) clearLocalAccountStorage(guest.uid);
    return cred;
  };

  // The native app has no Google sign-in (SignInForm hides it: the iOS web
  // view can't open the popup), so a guest only links with the popup here.
  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.addScope('profile');
    provider.addScope('email');
    const guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
    try {
      if (guest) {
        let result;
        try {
          result = await linkWithPopup(guest, provider);
        } catch (err) {
          const existingCred = ALREADY_IN_USE.includes(err?.code) ? GoogleAuthProvider.credentialFromError(err) : null;
          if (!existingCred) throw err;
          // Their Google account is already an account here: sign into it.
          // The guest's progress is not merged.
          const existing = await signInWithCredential(auth, existingCred);
          clearLocalAccountStorage(guest.uid);
          return { user: existing.user, isNewUser: false, switchedToExisting: true };
        }
        setUser({ ...result.user });
        releaseGuestPayouts().catch(() => {});
        // A new account as far as onboarding goes; markNewSignup already ran
        // at startGuest.
        recordReferralIfPending(result.user).catch(() => {});
        return { user: result.user, isNewUser: true };
      }
      const result = await signInWithPopup(auth, provider);
      const isNewUser = !!getAdditionalUserInfo(result)?.isNewUser;
      // Only a new account came in through a share: signing into one that
      // already existed records no referral (the server refuses old
      // accounts too, api/_lib/referralBonus.js).
      if (isNewUser) {
        markNewSignup(result.user.uid).catch(() => {});
        recordReferralIfPending(result.user).catch(() => {});
      }
      return { user: result.user, isNewUser };
    } catch (err) {
      console.error('Google Sign-In error:', err.code, err.message);
      throw err;
    }
  };

  // Same shape and guest handling as Google: a guest is linked (uid and
  // progress carry over); an Apple ID that's already an account here signs
  // into that one instead. Native uses Apple's sheet, the web a popup.
  const signInWithApple = async () => {
    const native = Capacitor.isNativePlatform();
    const guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
    try {
      let nativeCred = null;
      if (native) nativeCred = await nativeAppleCredential();
      if (guest) {
        let result;
        try {
          result = native ? await linkWithCredential(guest, nativeCred.credential) : await linkWithPopup(guest, appleWebProvider());
        } catch (err) {
          if (!ALREADY_IN_USE.includes(err?.code)) throw err;
          // Apple's ID token is good once; the error carries the one to use.
          const existingCred = OAuthProvider.credentialFromError?.(err) || (native ? nativeCred.credential : null);
          if (!existingCred) throw err;
          const existing = await signInWithCredential(auth, existingCred);
          clearLocalAccountStorage(guest.uid);
          return { user: existing.user, isNewUser: false, switchedToExisting: true };
        }
        await saveAppleName(result.user, nativeCred?.displayName);
        setUser({ ...result.user });
        releaseGuestPayouts().catch(() => {});
        recordReferralIfPending(result.user).catch(() => {});
        return { user: result.user, isNewUser: true };
      }
      const result = native ? await signInWithCredential(auth, nativeCred.credential) : await signInWithPopup(auth, appleWebProvider());
      const isNewUser = !!getAdditionalUserInfo(result)?.isNewUser;
      // A referral only for a new account, as with Google.
      if (isNewUser) {
        markNewSignup(result.user.uid).catch(() => {});
        await saveAppleName(result.user, nativeCred?.displayName);
        recordReferralIfPending(result.user).catch(() => {});
      }
      return { user: result.user, isNewUser };
    } catch (err) {
      console.error('Apple Sign-In error:', err?.code, err?.message);
      throw appleFriendlyError(err);
    }
  };

  // The native sheet hands the name to the plugin, not to Firebase, so it's
  // saved here when the account has none. Never fails the sign-in.
  const saveAppleName = async (u, rawName) => {
    const displayName = (rawName || '').trim().slice(0, 200);
    if (!displayName || u?.displayName) return;
    try {
      await updateProfile(u, { displayName });
    } catch (err) {
      console.error('updateProfile after Apple sign-in failed:', err?.code, err?.message);
    }
  };

  const resetPassword = (email) => sendPasswordResetEmail(auth, email);

  const resendVerification = () => sendEmailVerification(auth.currentUser);

  // Firebase doesn't push a live update when emailVerified flips server-side
  // (clicking the link in another tab) -- reload() re-fetches the account
  // and this re-syncs it into state so the Profile banner can clear itself
  // without a full sign-out/sign-in.
  //
  // Only replace `user` with a new object when emailVerified actually
  // changed. Profile calls this on every mount for an unverified account,
  // so an unconditional new reference here meant every visit to Profile
  // looked like a brand-new sign-in to every context keyed off `user` --
  // FriendsContext re-ran its whole reload (flipping profileFresh false
  // then true again) and BadgesContext re-fetched stats, on every single
  // navigation to Profile. That churn was the real source of badges
  // re-celebrating: enough incidental re-fetching for a client-side
  // "did this just complete" heuristic to occasionally race itself.
  //
  // reload() mutates auth.currentUser in place, and `user` is usually that
  // same object (onAuthStateChanged hands it over), so the "before" value
  // has to be captured before reloading -- comparing afterwards always saw
  // them equal and the verify-your-email banner never cleared. Nothing
  // calls methods on the context `user` (apiAuth uses auth.currentUser), so
  // a plain-object copy is fine, same as signUpEmail does.
  const refreshUser = async () => {
    const cur = auth.currentUser;
    if (!cur) return;
    const wasVerified = cur.emailVerified;
    await reload(cur);
    // Also covers `user` being an older copy (signUpEmail stores one).
    setUser((prev) => {
      if (!prev || prev.uid !== cur.uid) return prev;
      const changed = cur.emailVerified !== wasVerified || prev.emailVerified !== cur.emailVerified;
      return changed ? { ...cur } : prev;
    });
    // Just verified: itinerary points held for an unverified account pay
    // now (api/release-guest-payouts.js, item 19). Best effort; the next
    // launch asks again if any are still held (hasHeldCheckins).
    if (cur.emailVerified && !wasVerified) releaseGuestPayouts({ uid: cur.uid }).catch(() => {});
  };

  // Re-check an unverified email whenever the app comes back to the front
  // (D6, 2026-12-31): someone who tapped "Send verification email", opened
  // the link in Mail and came back sees it verified, and their points
  // start, with no sign-out or reload.
  const needsVerifyCheck = !!user && !user.isAnonymous && !!user.email && !user.emailVerified;
  const refreshRef = useRef(refreshUser);
  useEffect(() => {
    refreshRef.current = refreshUser;
  });
  useEffect(() => {
    if (!needsVerifyCheck) return undefined;
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshRef.current().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [needsVerifyCheck]);

  const signOutUser = async () => {
    // Drop this device's push token from the account first (needs the live
    // session), so the next person on a shared phone isn't sent this one's pushes.
    const uid = auth.currentUser?.uid;
    await cleanUpPushOnSignOut(uid);
    await signOut(auth);
    clearSensitiveLocalStorage(uid);
    // Your itineraries and favorites leave iPhone Spotlight (item 19).
    await clearOwnSpotlight();
  };

  // Requires a password because Firebase rejects deleteUser on a session
  // that isn't "recent" -- reauthenticating first is the standard fix, and
  // it doubles as a real confirmation step for an irreversible action.
  // Firestore/Storage cleanup runs BEFORE deleteUser: once the Auth account
  // is gone, request.auth is null and every rule above that checks it would
  // reject the cleanup writes.
  // Accounts with no password provider (Google-only) reauthenticate with
  // the Google popup instead, so `password` is only needed when one exists.
  // An Apple account reauthenticates with Apple: the sheet in the iPhone app
  // (which can't open popups), the popup on the web unless it also has
  // Google. Once it has reauthenticated with Apple, its Apple tokens are
  // revoked just before deleteUser (appleTokenRevoke.js, best effort).
  // A guest (anonymous, owner 2026-12-03) has nothing to reauthenticate
  // with, so it deletes straight away; api/account.js lets a guest's wipe
  // through without a recent sign-in, deletes its check-ins and, once all
  // its data is gone, its sign-in too (authDeleted). The app's own partial
  // wipe can't do that, so a failed server wipe throws for a guest (the
  // dialog shows it and they can try again) instead of signing out.
  const deleteAccount = async (password) => {
    const current = auth.currentUser;
    if (current.isAnonymous) {
      await current.getIdToken(true);
      const out = await deleteAccountData(current.uid, { requireServer: true });
      if (out?.authDeleted) await signOut(auth);
      else {
        // The server kept the sign-in (it looked again and found it linked,
        // or couldn't look). Check here too (reload() updates `current` in
        // place, like current.reload()): only a sign-in that is still a
        // guest is deleted; a linked one is just signed out -- its data is
        // already wiped.
        await reload(current);
        if (current.isAnonymous) await deleteUser(current);
        else await signOut(auth);
      }
      clearLocalAccountStorage(current.uid);
      await clearAllSpotlight();
      return;
    }
    const providers = (current.providerData || []).map((p) => p.providerId);
    const hasPassword = providers.includes('password');
    const native = Capacitor.isNativePlatform();
    const useApple = providers.includes(APPLE) && (native || !providers.includes('google.com'));
    // What Apple handed back on this reauth, for the revoke below.
    let appleTokens = null;
    if (hasPassword) {
      const cred = EmailAuthProvider.credential(current.email, password);
      await reauthenticateWithCredential(current, cred);
    } else if (useApple) {
      try {
        if (native) {
          const apple = await nativeAppleCredential();
          await reauthenticateWithCredential(current, apple.credential);
          appleTokens = { authorizationCode: apple.authorizationCode };
        } else {
          const result = await reauthenticateWithPopup(current, appleWebProvider());
          appleTokens = { accessToken: OAuthProvider.credentialFromResult?.(result)?.accessToken || '' };
        }
      } catch (err) {
        throw appleFriendlyError(err);
      }
    } else {
      await reauthenticateWithPopup(current, new GoogleAuthProvider());
    }
    // A fresh token carries the new sign-in time the server wipe checks.
    await current.getIdToken(true);
    await deleteAccountData(current.uid);
    if (appleTokens) await revokeAppleToken(appleTokens);
    await deleteUser(current);
    clearLocalAccountStorage(current.uid);
    // Everything the app put in iPhone Spotlight goes with the account.
    await clearAllSpotlight();
  };

  // "Sign out of all devices" (Settings, security audit attack 15): the
  // server ends every sign-in, this one's too (api/sign-out-everywhere.js),
  // then this device signs out like Sign Out. A failed server call throws
  // and leaves this device signed in, so the person can try again.
  const signOutEverywhere = async () => {
    await signOutEverywhereOnServer();
    await signOutUser();
  };

  // After a new password, every other device is signed out too: Firebase
  // already ends other sessions' refresh tokens on a password change, and
  // the server call makes our API refuse their unexpired ID tokens at once.
  // That call ends this device's sign-in as well, so it signs back in with
  // the new password (a second later: a token from the same second as the
  // revoke could read as older). Answers { othersSignedOut }; the password
  // change itself has already worked either way.
  const changePassword = async (currentPassword, newPassword, { pauseMs = 1100 } = {}) => {
    const current = auth.currentUser;
    const cred = EmailAuthProvider.credential(current.email, currentPassword);
    await reauthenticateWithCredential(current, cred);
    await updatePassword(current, newPassword);
    try {
      await signOutEverywhereOnServer();
    } catch {
      return { othersSignedOut: false };
    }
    try {
      await new Promise((r) => setTimeout(r, pauseMs));
      await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, newPassword));
      await current.getIdToken(true);
    } catch {
      /* this device signs in again on its next launch */
    }
    return { othersSignedOut: true };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        // Signed in anonymously (iPhone app, before sign-up): see startGuest.
        isGuest: !!user?.isAnonymous,
        loading,
        startGuest,
        firebaseEnabled,
        signUpEmail,
        signInEmail,
        signInWithGoogle,
        signInWithApple,
        resetPassword,
        resendVerification,
        refreshUser,
        signOutUser,
        signOutEverywhere,
        deleteAccount,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
