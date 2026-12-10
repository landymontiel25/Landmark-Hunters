// The phone gate after sign-up: a brand-new account verifies its number
// (Firebase phone auth, PhoneVerifyScreen) before onboarding goes on. Only
// Firebase Auth's own phoneNumber counts, never anything in Firestore or
// saved on the device. A guest (anonymous) isn't asked: its number comes
// once it signs up. Accounts that already finished onboarding never are.

// Accounts that confirmed a code this session. Linking a number doesn't fire
// onAuthStateChanged, so the auth context's user can still lack phoneNumber
// right after; the confirm succeeded, so the gate opens.
const verifiedThisSession = new Set();

export function markPhoneVerified(uid) {
  if (uid) verifiedThisSession.add(uid);
}

// true while `user` is a signed-in, non-anonymous, new account in onboarding
// (newAccount) with no phone number on its Firebase Auth record.
export function needsPhoneVerify(user, { newAccount = false } = {}) {
  if (!user || !newAccount) return false;
  if (user.isAnonymous) return false;
  if (user.phoneNumber) return false;
  if (verifiedThisSession.has(user.uid)) return false;
  return true;
}
