import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { hasActiveTripPass, isServerProCached, isStoreProCached } from './offlineCheckins';
import { refreshStoreEntitlementsResult } from './purchases';

// Does this account have Pro, from any source: the phone's cache of the
// server's answer or a Trip Pass, the server's entitlements/{uid} doc, or
// the App Store. The store's cached flag never answers on its own: the
// store is asked first, and the flag only stands in when it can't answer,
// so a lapsed or refunded subscription stops counting. Never throws;
// anything that fails counts as "not from there".
export async function userHasPro(uid) {
  if (!uid) return false;
  try {
    if (isServerProCached(uid) || hasActiveTripPass(uid)) return true;
  } catch {
    /* fall through */
  }
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'entitlements', uid));
      if (snap.exists() && snap.data()?.pro === true) return true;
    } catch {
      /* offline or refused: try the store */
    }
  }
  try {
    const r = await refreshStoreEntitlementsResult(uid);
    if (r?.ok) return r.pro === true;
  } catch {
    /* fall back to the cached flag */
  }
  try {
    return isStoreProCached(uid);
  } catch {
    return false;
  }
}
