import { useEffect } from 'react';
import { PRODUCT_IDS, onTransactionUpdated, refreshStoreEntitlements, settlePendingTripPass, storeAvailable } from './purchases';

// Keeps the phone's App Store Pro flag (lh.storePro.{uid}) true to the
// store: asked at sign-in, whenever the app comes back to the front, and on
// every transaction update (renewal, refund, Ask to Buy). A store answer
// with no active Pro clears the flag; a store that can't answer leaves it.
// A Trip Pass update (an Ask to Buy approval) also records the pending
// Trip Pass (purchases.js settlePendingTripPass).
// iPhone app only; nothing for a signed-out phone.
export function useStoreEntitlementsSync(uid) {
  useEffect(() => {
    if (!uid || !storeAvailable()) return undefined;
    const refresh = () => {
      Promise.resolve()
        .then(() => refreshStoreEntitlements(uid))
        .catch(() => {});
    };
    refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const unsubscribe = onTransactionUpdated((e) => {
      if (e?.productId === PRODUCT_IDS.tripPass) {
        try {
          settlePendingTripPass(uid);
        } catch {
          /* never breaks the sync */
        }
      }
      refresh();
    });
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      unsubscribe?.();
    };
  }, [uid]);
}
