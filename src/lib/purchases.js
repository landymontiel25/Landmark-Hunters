import { Capacitor, registerPlugin } from '@capacitor/core';
import { setStoreProCached, setTripPassCached, tripPassesCached } from './offlineCheckins';

// Mapr Pro in the App Store (StoreKit 2, owner 2026-12-09). The native side is
// the MaprStore plugin (ios/); this file is the only thing the app talks to.
// Nothing here throws: every call answers with a status the screen can show,
// so a missing, slow or broken store never breaks the app.
export const PRODUCT_IDS = {
  monthly: 'com.landmarkhunters.app.pro.monthly',
  annual: 'com.landmarkhunters.app.pro.annual',
  lifetime: 'com.landmarkhunters.app.pro.lifetime',
  tripPass: 'com.landmarkhunters.app.trippass',
};
export const PRO_PRODUCT_IDS = [PRODUCT_IDS.monthly, PRODUCT_IDS.annual, PRODUCT_IDS.lifetime];

export const NOT_AVAILABLE_MESSAGE = "Purchases aren't available here.";
export const NO_PRODUCTS_MESSAGE = "Mapr Pro isn't available right now. Try again later.";
export const UNVERIFIED_MESSAGE = "We couldn't verify that purchase. Try Restore purchases.";
export const PURCHASE_FAILED_MESSAGE = "The purchase didn't go through. You haven't been charged.";
export const RESTORE_FAILED_MESSAGE = "We couldn't reach the App Store. Try again later.";
export const NO_TRIP_MESSAGE = 'Start a trip first to use a Trip Pass.';
export const STORE_TIMEOUT_MS = 8000;

// Registered on first use, so a module that only imports this file (and a
// test that mocks @capacitor/core without registerPlugin) never touches it.
let plugin = null;
const MaprStore = () => (plugin ??= registerPlugin('MaprStore'));

export const storeAvailable = () => Capacitor.isNativePlatform() === true;

// A hung store can't hang the screen: give up after STORE_TIMEOUT_MS.
function withTimeout(p, ms = STORE_TIMEOUT_MS) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('store timeout')), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

export async function loadProducts() {
  if (!storeAvailable()) return { ok: false, products: {}, error: NOT_AVAILABLE_MESSAGE };
  try {
    const ids = Object.values(PRODUCT_IDS);
    const res = await withTimeout(MaprStore().getProducts({ productIds: ids }));
    const products = {};
    for (const p of res?.products || []) {
      if (!p || !ids.includes(p.id)) continue;
      products[p.id] = { displayPrice: p.displayPrice, type: p.type, trialEligible: p.trialEligible === true };
    }
    if (!Object.keys(products).length) return { ok: false, products: {}, error: NO_PRODUCTS_MESSAGE };
    return { ok: true, products };
  } catch {
    return { ok: false, products: {}, error: NO_PRODUCTS_MESSAGE };
  }
}

// The id and end of the trip a Trip Pass is for. The planner's trip
// (planBuilder buildTrip) has no id of its own and the itinerary keeps none,
// so the id is made from the city and the first stop's start: the same trip
// (saved with the onboarding progress) always gives the same id. Its end is
// when the last scheduled stop ends. null without a trip.
export function tripPassFor(trip) {
  if (!trip?.stops?.length) return null;
  const sched = Array.isArray(trip.schedule) ? trip.schedule : [];
  const first = Number(new Date(sched[0]?.start));
  const last = sched[sched.length - 1];
  const lastStart = Number(new Date(last?.start));
  const endsAt = Number.isFinite(lastStart) ? lastStart + (Number(last.minutes) || 0) * 60000 : null;
  const when = Number.isFinite(first) ? first : trip.stops.map((s) => s.id).join(',');
  return { tripId: `trip:${trip.cityId || trip.regionId || 'city'}:${when}`, tripEndsAt: endsAt };
}

const endOfLocalDay = (ms) => {
  const d = new Date(ms);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

// A bought Trip Pass is Pro on the phone (offlineCheckins isProCached) until
// the trip ends, and at least until the end of the day it was bought.
function recordTripPass(uid, tripId, tripEndsAt, nowMs = Date.now()) {
  const end = Number(tripEndsAt);
  setTripPassCached(uid, tripId, Math.max(Number.isFinite(end) ? end : 0, endOfLocalDay(nowMs)));
}

// A Trip Pass waiting on Ask to Buy: lh.tripPassPending.{uid} holds
// [{ id, until, at }] (the trip, its end, when it was asked for). The native
// side finishes the approved one in Transaction.updates and only sends
// "transactionUpdated" { productId, transactionId }, so the approval is
// matched by product: settlePendingTripPass records every pending pass.
// One older than PENDING_TRIP_PASS_MS (never approved) is dropped.
const PENDING_TRIP_PASS_KEY = (uid) => `lh.tripPassPending.${uid}`;
export const PENDING_TRIP_PASS_MS = 7 * 86_400_000;
function readPendingTripPasses(uid) {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_TRIP_PASS_KEY(uid)) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && typeof x.id === 'string') : [];
  } catch {
    return [];
  }
}
function addPendingTripPass(uid, tripId, tripEndsAt, nowMs = Date.now()) {
  try {
    const end = Number(tripEndsAt);
    const rest = readPendingTripPasses(uid).filter((x) => x.id !== tripId);
    localStorage.setItem(PENDING_TRIP_PASS_KEY(uid), JSON.stringify([...rest, { id: tripId, until: Number.isFinite(end) ? end : null, at: nowMs }]));
  } catch {
    /* storage full or off: the pass is then only in Restore's hands */
  }
}
// Moves this account's pending Trip Passes into the recorded ones. Returns
// how many were recorded. Never throws.
export function settlePendingTripPass(uid, nowMs = Date.now()) {
  if (!uid) return 0;
  try {
    const fresh = readPendingTripPasses(uid).filter((x) => nowMs - Number(x.at) <= PENDING_TRIP_PASS_MS);
    for (const x of fresh) recordTripPass(uid, x.id, x.until, nowMs);
    localStorage.removeItem(PENDING_TRIP_PASS_KEY(uid));
    return fresh.length;
  } catch {
    return 0;
  }
}
export const hasTripPass = (uid, tripId) => !!uid && !!tripId && tripPassesCached(uid).some((p) => p.id === tripId);

// Records nothing unless the store says 'purchased' (a Trip Pass waiting on
// Ask to Buy is kept as pending, above). A Trip Pass needs the trip (and the
// account) first, so it's never charged with nothing to unlock.
export async function purchase(productId, { uid, tripId, tripEndsAt } = {}) {
  if (!storeAvailable()) return { status: 'error', message: NOT_AVAILABLE_MESSAGE };
  if (productId === PRODUCT_IDS.tripPass) {
    if (!tripId) return { status: 'error', message: NO_TRIP_MESSAGE };
    if (!uid) return { status: 'error', message: PURCHASE_FAILED_MESSAGE };
  }
  let res;
  try {
    res = await MaprStore().purchase({ productId });
  } catch {
    return { status: 'error', message: PURCHASE_FAILED_MESSAGE };
  }
  const status = res?.status;
  if (status === 'pending' && productId === PRODUCT_IDS.tripPass) addPendingTripPass(uid, tripId, tripEndsAt);
  if (status === 'cancelled' || status === 'pending') return { status };
  if (status === 'unverified') return { status: 'error', message: UNVERIFIED_MESSAGE };
  if (status !== 'purchased') return { status: 'error', message: PURCHASE_FAILED_MESSAGE };
  if (productId === PRODUCT_IDS.tripPass) recordTripPass(uid, tripId, tripEndsAt);
  else if (PRO_PRODUCT_IDS.includes(productId)) {
    // The purchase itself was verified and finished, so Pro unlocks from it.
    // The entitlement list can lag right after a purchase, so it's set after
    // the refresh and never cleared here; later syncs handle real expiry.
    await refreshStoreEntitlementsResult(uid);
    if (uid) setStoreProCached(uid, true);
  }
  return { status: 'purchased' };
}

// Pro from the store's entitlement list: a Pro product, not revoked, not expired.
const isActivePro = (e, nowMs) =>
  !!e && PRO_PRODUCT_IDS.includes(e.productId) && e.revoked !== true && (e.expirationDate == null || Number(new Date(e.expirationDate)) > nowMs);
const hasActivePro = (entitlements, nowMs = Date.now()) => (Array.isArray(entitlements) ? entitlements : []).some((e) => isActivePro(e, nowMs));

// Sets or clears only the store's own Pro flag (offlineCheckins), never a
// server-granted Pro: a store answer with no active Pro clears it. Off
// native, or when the store can't answer, it leaves the cache as it was and
// answers { ok: false, pro: false }.
export async function refreshStoreEntitlementsResult(uid) {
  if (!uid || !storeAvailable()) return { ok: false, pro: false };
  try {
    const res = await withTimeout(MaprStore().currentEntitlements());
    const pro = hasActivePro(res?.entitlements);
    setStoreProCached(uid, pro);
    return { ok: true, pro };
  } catch {
    return { ok: false, pro: false };
  }
}
// The same, as a plain yes/no (false when the store couldn't answer).
export const refreshStoreEntitlements = async (uid) => (await refreshStoreEntitlementsResult(uid)).pro;

export async function restorePurchases(uid) {
  if (!storeAvailable()) return { status: 'error', message: NOT_AVAILABLE_MESSAGE };
  try {
    const res = await withTimeout(MaprStore().restore());
    const pro = hasActivePro(res?.entitlements);
    if (uid) setStoreProCached(uid, pro);
    return pro ? { status: 'restored' } : { status: 'none' };
  } catch {
    return { status: 'error', message: RESTORE_FAILED_MESSAGE };
  }
}

// Renewals, refunds and Ask to Buy approvals arrive here. Returns unsubscribe.
export function onTransactionUpdated(cb) {
  if (!storeAvailable()) return () => {};
  let handle = null;
  let gone = false;
  try {
    Promise.resolve(MaprStore().addListener('transactionUpdated', (e) => cb?.(e)))
      .then((h) => {
        handle = h;
        if (gone) h?.remove?.();
      })
      .catch(() => {});
  } catch {
    return () => {};
  }
  return () => {
    gone = true;
    handle?.remove?.();
  };
}
