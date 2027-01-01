// Pro (owner, 2026-11-24: unlimited offline check-ins). entitlements/{uid},
// which only the Admin SDK writes (firestore.rules: the owner may read it).
// The server is the source of truth: App Store purchases are checked and
// written by api/store-verify.js and api/app-store-notifications.js
// (api/_lib/appStore.js, docs/storekit-server.md); this file holds the pure
// rules for reading that doc, with no Apple code, so any route can ask.
//
// The doc (source 'appstore'):
//   pro, state            as of the last write (the nightly pass refreshes
//                         them); read them through entitlementPro and
//                         entitlementState, which use the time now
//   productId, transactionId, originalTransactionId, purchasedAt,
//   expiresAt, inTrial, trialEndsAt, autoRenew, gracePeriodExpiresAt,
//   environment, appAccountToken, endedBy ('refund', 'revoke', 'moved')
//   tripPasses            [{ transactionId, tripId, purchasedAt, expiresAt, revoked? }]
//   comp                  Pro given by hand (a doc with pro: true from
//                         before purchases existed), never taken away by
//                         the store
//   trialReminderSentFor  the trialEndsAt the trial reminder went out for

export const STORE_PRODUCTS = {
  monthly: 'com.landmarkhunters.app.pro.monthly',
  annual: 'com.landmarkhunters.app.pro.annual',
  tripPass: 'com.landmarkhunters.app.trippass',
};
const SUBSCRIPTIONS = new Set([STORE_PRODUCTS.monthly, STORE_PRODUCTS.annual]);

// 'subscription', 'tripPass', or null for a product that isn't ours.
export const productKind = (productId) => (SUBSCRIPTIONS.has(productId) ? 'subscription' : productId === STORE_PRODUCTS.tripPass ? 'tripPass' : null);

const num = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

// A Trip Pass lasts until its trip ends, at least a day from when it was
// bought and at most 30 days (the phone may send the trip's end, which is
// its own word, so it is bounded).
export const TRIP_PASS_MIN_MS = 24 * 60 * 60 * 1000;
export const TRIP_PASS_MAX_MS = 30 * 24 * 60 * 60 * 1000;
export function tripPassExpiry(purchasedAt, tripEndsAt) {
  const end = num(tripEndsAt);
  const capped = end == null ? 0 : Math.min(end, purchasedAt + TRIP_PASS_MAX_MS);
  return Math.max(purchasedAt + TRIP_PASS_MIN_MS, capped);
}

// The fields a verified subscription transaction sets. A free trial is an
// introductory offer (offerType 1) whose discount is FREE_TRIAL (older
// transactions carry no offerDiscountType).
export function subscriptionFrom(tx) {
  const inTrial = Number(tx.offerType) === 1 && (tx.offerDiscountType == null || tx.offerDiscountType === 'FREE_TRIAL');
  const expiresAt = num(tx.expiresDate);
  return {
    productId: tx.productId,
    transactionId: String(tx.transactionId || ''),
    originalTransactionId: String(tx.originalTransactionId || tx.transactionId || ''),
    purchasedAt: num(tx.purchaseDate),
    expiresAt,
    inTrial,
    trialEndsAt: inTrial ? expiresAt : null,
    environment: tx.environment,
    revoked: tx.revocationDate != null,
  };
}

const ENDED_STATE = { refund: 'refunded', revoke: 'revoked', moved: 'moved' };

// The subscription's state now: 'none', 'trial', 'active', 'grace' (billing
// failed, Apple's grace period still on), 'expired', 'refunded', 'revoked'
// or 'moved' (restored onto another account since).
export function entitlementState(doc, nowMs = Date.now()) {
  if (!doc?.originalTransactionId) return 'none';
  if (doc.endedBy && ENDED_STATE[doc.endedBy]) return ENDED_STATE[doc.endedBy];
  const exp = num(doc.expiresAt);
  if (exp != null && exp > nowMs) return doc.inTrial && num(doc.trialEndsAt) > nowMs ? 'trial' : 'active';
  if (num(doc.gracePeriodExpiresAt) > nowMs) return 'grace';
  return 'expired';
}

export const activeTripPasses = (doc, nowMs = Date.now()) => (Array.isArray(doc?.tripPasses) ? doc.tripPasses : []).filter((p) => !p?.revoked && num(p?.expiresAt) > nowMs);

// Pro now: a subscription that's on (trial, active or grace), a Trip Pass
// that hasn't ended, or Pro given by hand. A doc from before purchases
// ({ pro: true } with no source) counts as given by hand.
export function entitlementPro(doc, nowMs = Date.now()) {
  if (!doc) return false;
  if (doc.comp === true) return true;
  if (doc.source !== 'appstore') return doc.pro === true;
  if (['trial', 'active', 'grace'].includes(entitlementState(doc, nowMs))) return true;
  return activeTripPasses(doc, nowMs).length > 0;
}

// What the app gets back (api/store-verify.js): plain numbers, worked out now.
export function entitlementView(doc, nowMs = Date.now()) {
  const d = doc || {};
  return {
    pro: entitlementPro(d, nowMs),
    state: entitlementState(d, nowMs),
    productId: d.productId ?? null,
    expiresAt: num(d.expiresAt),
    inTrial: entitlementState(d, nowMs) === 'trial',
    trialEndsAt: num(d.trialEndsAt),
    autoRenew: d.autoRenew ?? null,
    gracePeriodExpiresAt: num(d.gracePeriodExpiresAt),
    environment: d.environment ?? null,
    source: d.source ?? null,
    tripPasses: (Array.isArray(d.tripPasses) ? d.tripPasses : []).map((p) => ({
      transactionId: p.transactionId,
      tripId: p.tripId ?? null,
      purchasedAt: num(p.purchasedAt),
      expiresAt: num(p.expiresAt),
      active: !p.revoked && num(p.expiresAt) > nowMs,
      ...(p.revoked ? { revoked: true } : {}),
    })),
  };
}

export async function isPro(db, uid, nowMs = Date.now()) {
  try {
    const snap = await db.collection('entitlements').doc(uid).get();
    return snap.exists && entitlementPro(snap.data(), nowMs);
  } catch {
    return false;
  }
}
