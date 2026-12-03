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
  signInWithPopup,
  getAdditionalUserInfo,
  signInAnonymously,
  linkWithCredential,
  linkWithPopup,
  signInWithCredential,
} from 'firebase/auth';
import { auth, firebaseEnabled } from './firebase';
import { deleteAccountData, clearLocalAccountStorage, clearSensitiveLocalStorage } from './accountDeletion';
import { recordReferralIfPending } from './referrals';
import { touchLastActive } from './friends';
import { recordOpenDay } from './openDays';
import { markNewSignup } from './onboardingSave';
import { cleanUpPushOnSignOut } from './pushSignOut';
import { releaseGuestPayouts, markGuestPayoutsPending, guestPayoutsPending, hasHeldCheckins } from './guestPayouts';

const AuthContext = createContext(null);

// Linking a guest to a credential another account already owns: the person
// already has an account, so they're signed into that one instead.
const ALREADY_IN_USE = ['auth/credential-already-in-use', 'auth/email-already-in-use'];

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const releaseAskedRef = useRef(new Set());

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
    // already exists and is signed in, so verification + referral still run.
    if (displayName) {
      try {
        await updateProfile(cred.user, { displayName });
        setUser({ ...cred.user, displayName });
      } catch (err) {
        console.error('updateProfile after sign-up failed:', err?.code, err?.message);
      }
    }
    // Best-effort -- a signup that succeeds shouldn't fail just because the
    // verification email didn't send. resendVerification lets them retry.
    sendEmailVerification(cred.user).catch(() => {});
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
      if (isNewUser) markNewSignup(result.user.uid).catch(() => {});
      recordReferralIfPending(result.user).catch(() => {});
      return { user: result.user, isNewUser };
    } catch (err) {
      console.error('Google Sign-In error:', err.code, err.message);
      throw err;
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
  };

  const signOutUser = async () => {
    // Drop this device's push token from the account first (needs the live
    // session), so the next person on a shared phone isn't sent this one's pushes.
    const uid = auth.currentUser?.uid;
    await cleanUpPushOnSignOut(uid);
    await signOut(auth);
    clearSensitiveLocalStorage(uid);
  };

  // Requires a password because Firebase rejects deleteUser on a session
  // that isn't "recent" -- reauthenticating first is the standard fix, and
  // it doubles as a real confirmation step for an irreversible action.
  // Firestore/Storage cleanup runs BEFORE deleteUser: once the Auth account
  // is gone, request.auth is null and every rule above that checks it would
  // reject the cleanup writes.
  // Accounts with no password provider (Google-only) reauthenticate with
  // the Google popup instead, so `password` is only needed when one exists.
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
      return;
    }
    const hasPassword = (current.providerData || []).some((p) => p.providerId === 'password');
    if (hasPassword) {
      const cred = EmailAuthProvider.credential(current.email, password);
      await reauthenticateWithCredential(current, cred);
    } else {
      await reauthenticateWithPopup(current, new GoogleAuthProvider());
    }
    // A fresh token carries the new sign-in time the server wipe checks.
    await current.getIdToken(true);
    await deleteAccountData(current.uid);
    await deleteUser(current);
    clearLocalAccountStorage(current.uid);
  };

  const changePassword = async (currentPassword, newPassword) => {
    const current = auth.currentUser;
    const cred = EmailAuthProvider.credential(current.email, currentPassword);
    await reauthenticateWithCredential(current, cred);
    await updatePassword(current, newPassword);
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
        resetPassword,
        resendVerification,
        refreshUser,
        signOutUser,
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
