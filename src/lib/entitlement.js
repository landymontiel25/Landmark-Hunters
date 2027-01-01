// Mapr Pro's entitlement as the server decides it (2026-12-31). The server
// (/api/store-verify, the entitlements/{uid} doc) checks Apple's signed
// transactions and is the source of truth for paid access; the phone only
// keeps a copy as an offline hint (offlineCheckins.js). Pure: no Firebase,
// no storage.
//   { pro, productId, expiresAt, inTrial, trialEndsAt,
//     state: 'active'|'trial'|'grace'|'expired'|'refunded'|'revoked'|'moved'|'none',
//     tripPasses: [{ transactionId, tripId, purchasedAt, expiresAt, active, revoked }] }
// 'revoked': Apple took the purchase back (Family Sharing ended, for one);
// 'moved': it was restored onto another account since
// (api/_lib/entitlements.js entitlementState).
export const ENTITLEMENT_STATES = ['active', 'trial', 'grace', 'expired', 'refunded', 'revoked', 'moved', 'none'];
// States where the server says paid access is over: the phone's own App
// Store hint never stands in for Pro then.
export const ENDED_STATES = ['expired', 'refunded', 'revoked', 'moved'];

// A time as ms: a number, an ISO string, a Firestore Timestamp or
// { seconds }. null when it isn't one.
export function toMs(v) {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v === 'object' && Number.isFinite(v.seconds)) return v.seconds * 1000;
  const n = Number(new Date(v));
  return Number.isFinite(n) ? n : null;
}

// The server's answer (or doc) in the shape above; anything missing is
// filled in plainly. null for no answer at all.
export function normalizeEntitlement(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const pro = raw.pro === true;
  const inTrial = raw.inTrial === true;
  const state = ENTITLEMENT_STATES.includes(raw.state) ? raw.state : pro ? (inTrial ? 'trial' : 'active') : 'none';
  const tripPasses = (Array.isArray(raw.tripPasses) ? raw.tripPasses : [])
    .filter((p) => p && typeof p.tripId === 'string' && p.tripId)
    .map((p) => ({
      transactionId: p.transactionId != null ? String(p.transactionId) : null,
      tripId: p.tripId,
      purchasedAt: toMs(p.purchasedAt),
      expiresAt: toMs(p.expiresAt),
      // The server's word: a refunded or revoked pass never unlocks Pro.
      revoked: p.revoked === true,
      active: p.active !== false && p.revoked !== true,
    }));
  return {
    pro,
    productId: typeof raw.productId === 'string' ? raw.productId : null,
    expiresAt: toMs(raw.expiresAt),
    inTrial,
    trialEndsAt: toMs(raw.trialEndsAt),
    state,
    tripPasses,
  };
}

// Passes that unlock Pro now: not revoked, not marked inactive by the
// server, and not past their end.
export const activeTripPasses = (ent, nowMs = Date.now()) =>
  (ent?.tripPasses || []).filter((p) => p.revoked !== true && p.active !== false && p.expiresAt != null && p.expiresAt > nowMs);

const fmtDate = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// What Settings shows for an account, in words (never color alone):
//   { kind: 'pro'|'trial'|'grace'|'tripPass'|'expired'|'refunded'|'revoked'|'moved'|'free',
//     label, detail, subscribed }
// subscribed: a subscription is on file, so Manage is the way to change it.
// storeHint: the phone's own App Store answer, used only while the server
// has no entitlement at all (a purchase it hasn't seen yet).
export function proStatus(ent, { nowMs = Date.now(), storeHint = false } = {}) {
  const e = ent || normalizeEntitlement({});
  const passes = activeTripPasses(e, nowMs);
  if (e.state === 'trial' || (e.pro && e.inTrial)) {
    const ends = e.trialEndsAt ?? e.expiresAt;
    return { kind: 'trial', label: 'Free trial', detail: ends ? `Your free trial ends ${fmtDate(ends)}.` : 'Your free trial is on.', subscribed: true };
  }
  if (e.state === 'grace') {
    return { kind: 'grace', label: 'Pro', detail: "There's a problem with your payment. Update it in the App Store to keep Pro.", subscribed: true };
  }
  if (e.pro || e.state === 'active') {
    return { kind: 'pro', label: 'Pro', detail: e.expiresAt ? `Current period ends ${fmtDate(e.expiresAt)}.` : null, subscribed: true };
  }
  if (passes.length) {
    const last = Math.max(...passes.map((p) => p.expiresAt));
    return { kind: 'tripPass', label: 'Trip Pass', detail: `Pro for your trip until ${fmtDate(last)}. It doesn't renew.`, subscribed: false };
  }
  if (e.state === 'expired') return { kind: 'expired', label: 'Expired', detail: 'Your Mapr Pro subscription has ended. You can subscribe again any time.', subscribed: false };
  if (e.state === 'refunded') return { kind: 'refunded', label: 'Refunded', detail: 'Your Mapr Pro purchase was refunded, so Pro is off.', subscribed: false };
  if (e.state === 'revoked') return { kind: 'revoked', label: 'Ended by Apple', detail: 'Apple took back access to this Mapr Pro purchase (for example, Family Sharing ended), so Pro is off.', subscribed: false };
  if (e.state === 'moved') {
    return { kind: 'moved', label: 'On another account', detail: 'This Mapr Pro purchase was restored on a different Landmark Hunters account, so Pro is off here.', subscribed: false };
  }
  if (storeHint) return { kind: 'pro', label: 'Pro', detail: null, subscribed: true };
  return { kind: 'free', label: 'Free', detail: null, subscribed: false };
}
