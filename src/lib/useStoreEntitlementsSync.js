import { useEffect } from 'react';
import {
  PRODUCT_IDS,
  onTransactionUpdated,
  pendingTripPassEndsAt,
  pendingTripPassId,
  refreshStoreEntitlements,
  retryPendingVerifications,
  settlePendingTripPass,
  storeAvailable,
  verifyTransactionUpdate,
} from './purchases';
import { refreshServerEntitlement } from './offlineCheckins';

// Keeps the phone's App Store Pro flag (lh.storePro.{uid}) true to the
// store: asked at sign-in, whenever the app comes back to the front, and on
// every transaction update (renewal, refund, Ask to Buy). A store answer
// with no active Pro clears the flag; a store that can't answer leaves it.
// A Trip Pass update (an Ask to Buy approval) also records the pending
// Trip Pass (purchases.js settlePendingTripPass) as a hint.
// The server decides paid access (2026-12-31): each refresh also reads the
// server's entitlement (entitlements/{uid}) and sends any purchase it
// hasn't verified yet, and each update's signed transaction goes to the
// server (purchases.js verifyTransactionUpdate).
// iPhone app only; nothing for a signed-out phone.
export function useStoreEntitlementsSync(uid) {
  useEffect(() => {
    if (!uid || !storeAvailable()) return undefined;
    const refresh = () => {
      Promise.resolve()
        .then(() => refreshStoreEntitlements(uid))
        .then(() => retryPendingVerifications(uid))
        .then(() => refreshServerEntitlement(uid))
        .catch(() => {});
    };
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const unsubscribe = onTransactionUpdated((e) => {
      let tripId = null;
      let tripEndsAt = null;
      if (e?.productId === PRODUCT_IDS.tripPass) {
        try {
          tripId = pendingTripPassId(uid);
          tripEndsAt = pendingTripPassEndsAt(uid);
        } catch {
          tripId = null;
        }
        try {
          settlePendingTripPass(uid);
        } catch {
          /* never breaks the sync */
        }
      }
      Promise.resolve()
        .then(() => verifyTransactionUpdate(uid, e, { tripId, tripEndsAt }))
        .catch(() => {});
      refresh();
    });
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      unsubscribe?.();
    };
  }, [uid]);
}
