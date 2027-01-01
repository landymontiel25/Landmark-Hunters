import { Capacitor, registerPlugin } from '@capacitor/core';
import { refreshServerEntitlement, setServerEntitlementCached, setStoreProCached, setTripPassCached, tripPassesCached } from './offlineCheckins';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';
import { deriveAppAccountToken } from './appAccountToken';
import { activeTripPasses, ENDED_STATES } from './entitlement';

// Mapr Pro in the App Store (StoreKit 2, owner 2026-12-09). The native side is
// the MaprStore plugin (ios/); this file is the only thing the app talks to.
// Nothing here throws: every call answers with a status the screen can show,
// so a missing, slow or broken store never breaks the app.
export const PRODUCT_IDS = {
  monthly: 'com.landmarkhunters.app.pro.monthly',
  annual: 'com.landmarkhunters.app.pro.annual',
  tripPass: 'com.landmarkhunters.app.trippass',
};
export const PRO_PRODUCT_IDS = [PRODUCT_IDS.monthly, PRODUCT_IDS.annual];

export const NOT_AVAILABLE_MESSAGE = "Purchases aren't available here.";
export const NO_PRODUCTS_MESSAGE = "Mapr Pro isn't available right now. Try again later.";
export const UNVERIFIED_MESSAGE = "We couldn't verify that purchase. Try Restore purchases.";
export const PURCHASE_FAILED_MESSAGE = "The purchase didn't go through. You haven't been charged.";
export const RESTORE_FAILED_MESSAGE = "We couldn't reach the App Store. Try again later.";
export const NO_TRIP_MESSAGE = 'Start a trip first to use a Trip Pass.';
export const NOTHING_TO_RESTORE_EXPIRED = 'Your Mapr Pro subscription has ended. You can subscribe again any time.';
// What Restore says for each way the server can say Pro ended.
export const ENDED_MESSAGES = {
  expired: NOTHING_TO_RESTORE_EXPIRED,
  refunded: 'Your Mapr Pro purchase was refunded, so Pro is off.',
  revoked: 'Apple took back access to this Mapr Pro purchase, so Pro is off.',
  moved: 'This Mapr Pro purchase is on a different Landmark Hunters account now, so Pro is off here.',
};
export const STORE_TIMEOUT_MS = 8000;
// Apple's own page for subscriptions, when the native sheet can't show.
export const MANAGE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions';

// Registered on first use, so a module that only imports this file (and a
// test that mocks @capacitor/core without registerPlugin) never touches it.
let plugin = null;
const MaprStore = () => (plugin ??= registerPlugin('MaprStore'));

export const storeAvailable = () => Capacitor?.isNativePlatform?.() === true;

// A hung store can't hang the screen: give up after STORE_TIMEOUT_MS.
function withTimeout(p, ms = STORE_TIMEOUT_MS) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('store timeout')), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

const PERIOD_UNITS = ['day', 'week', 'month', 'year'];
const periodOf = (x) => (x && PERIOD_UNITS.includes(x.unit) && Number(x.value) > 0 ? { unit: x.unit, value: Number(x.value) } : null);

export async function loadProducts() {
  if (!storeAvailable()) return { ok: false, products: {}, error: NOT_AVAILABLE_MESSAGE };
  try {
    const ids = Object.values(PRODUCT_IDS);
    const res = await withTimeout(MaprStore().getProducts({ productIds: ids }));
    const products = {};
    for (const p of res?.products || []) {
      if (!p || !ids.includes(p.id) || typeof p.displayPrice !== 'string' || !p.displayPrice) continue;
      products[p.id] = {
        displayPrice: p.displayPrice,
        type: p.type,
        trialEligible: p.trialEligible === true,
        // The plain number and currency (for a per-month figure), the
        // subscription period and the free trial's length, when the store
        // gives them (plugin builds before 2026-12-31 don't).
        price: Number.isFinite(Number(p.price)) && p.price != null ? Number(p.price) : null,
        currencyCode: typeof p.currencyCode === 'string' ? p.currencyCode : null,
        period: periodOf(p.period),
        trialPeriod: periodOf(p.trialPeriod),
      };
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
function recordTripPass(uid, tripId, tripEndsAt, nowMs = Date.now(), opts = {}) {
  const end = Number(tripEndsAt);
  setTripPassCached(uid, tripId, Math.max(Number.isFinite(end) ? end : 0, endOfLocalDay(nowMs)), opts);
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
    for (const x of fresh) recordTripPass(uid, x.id, x.until, nowMs, { pending: true });
    localStorage.removeItem(PENDING_TRIP_PASS_KEY(uid));
    return fresh.length;
  } catch {
    return 0;
  }
}
// The trip the newest pending Trip Pass is for (an Ask to Buy approval
// carries no trip), or null.
export const pendingTripPassId = (uid) => (uid ? readPendingTripPasses(uid).slice(-1)[0]?.id || null : null);
// The same pass's trip end (ms), or null.
export const pendingTripPassEndsAt = (uid) => {
  const until = uid ? readPendingTripPasses(uid).slice(-1)[0]?.until : null;
  return Number.isFinite(Number(until)) && until != null ? Number(until) : null;
};
export const hasTripPass = (uid, tripId) => !!uid && !!tripId && tripPassesCached(uid).some((p) => p.id === tripId);

// The server (/api/store-verify, the parallel server PR) checks Apple's
// signed transactions and answers with the account's entitlement, the
// source of truth for paid access (entitlement.js). Body { jws, tripId?,
// tripEndsAt? } (tripEndsAt: when the trip's last stop ends, in ms):
// jws is one signed transaction or a list. Answers { ok: true, entitlement }
// or { ok: false } (offline, refused, a bad answer). Never throws.
export async function verifyWithServer(jws, { tripId = null, tripEndsAt = null, fetchImpl = (...a) => fetch(...a) } = {}) {
  const list = (Array.isArray(jws) ? jws : [jws]).filter((x) => typeof x === 'string' && x);
  if (!list.length) return { ok: false };
  try {
    const r = await fetchImpl(`${API_BASE}/api/store-verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({
        jws: Array.isArray(jws) ? list : list[0],
        ...(tripId ? { tripId } : {}),
        ...(tripId && Number.isFinite(Number(tripEndsAt)) && tripEndsAt != null ? { tripEndsAt: Number(tripEndsAt) } : {}),
      }),
    });
    if (!r?.ok) return { ok: false };
    const out = await r.json().catch(() => null);
    return out?.entitlement && typeof out.entitlement === 'object' ? { ok: true, entitlement: out.entitlement } : { ok: false };
  } catch {
    return { ok: false };
  }
}

// A signed purchase the server hasn't verified yet (offline right after
// buying): lh.storeVerifyPending.{uid} holds [{ jws, tripId, tripEndsAt }], sent again
// by retryPendingVerifications (useStoreEntitlementsSync).
const VERIFY_PENDING_KEY = (uid) => `lh.storeVerifyPending.${uid}`;
function readVerifyPending(uid) {
  try {
    const list = JSON.parse(localStorage.getItem(VERIFY_PENDING_KEY(uid)) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && typeof x.jws === 'string') : [];
  } catch {
    return [];
  }
}
function writeVerifyPending(uid, list) {
  try {
    if (list.length) localStorage.setItem(VERIFY_PENDING_KEY(uid), JSON.stringify(list));
    else localStorage.removeItem(VERIFY_PENDING_KEY(uid));
  } catch {
    /* storage off: Restore purchases still sends it */
  }
}
const addVerifyPending = (uid, jws, tripId, tripEndsAt = null) =>
  writeVerifyPending(uid, [
    ...readVerifyPending(uid).filter((x) => x.jws !== jws),
    { jws, tripId: tripId || null, ...(tripId && Number.isFinite(Number(tripEndsAt)) && tripEndsAt != null ? { tripEndsAt: Number(tripEndsAt) } : {}) },
  ]);

// Sends each waiting purchase; keeps the ones the server couldn't take yet.
export async function retryPendingVerifications(uid, { verify = verifyWithServer } = {}) {
  if (!uid) return null;
  let last = null;
  const left = [];
  for (const x of readVerifyPending(uid)) {
    const r = await verify(x.jws, { tripId: x.tripId, tripEndsAt: x.tripEndsAt ?? null });
    if (r.ok) last = setServerEntitlementCached(uid, r.entitlement);
    else left.push(x);
  }
  writeVerifyPending(uid, left);
  return last;
}

// Records nothing unless the store says 'purchased' (a Trip Pass waiting on
// Ask to Buy is kept as pending, above). Every purchase needs the account:
// its appAccountToken (appAccountToken.js) goes to the App Store so the
// server can tie the transaction to this uid. A Trip Pass also needs the
// trip, so it's never charged with nothing to unlock. Once bought, the
// signed transaction goes to the server and its entitlement is used; only
// when the server can't be reached does the phone unlock on its own (a
// hint, verified later).
export async function purchase(productId, { uid, tripId, tripEndsAt, verify = verifyWithServer } = {}) {
  if (!storeAvailable()) return { status: 'error', message: NOT_AVAILABLE_MESSAGE };
  if (productId === PRODUCT_IDS.tripPass && !tripId) return { status: 'error', message: NO_TRIP_MESSAGE };
  if (!uid) return { status: 'error', message: PURCHASE_FAILED_MESSAGE };
  let res;
  try {
    res = await MaprStore().purchase({ productId, appAccountToken: deriveAppAccountToken(uid) });
  } catch {
    return { status: 'error', message: PURCHASE_FAILED_MESSAGE };
  }
  const status = res?.status;
  if (status === 'pending' && productId === PRODUCT_IDS.tripPass) addPendingTripPass(uid, tripId, tripEndsAt);
  if (status === 'cancelled' || status === 'pending') return { status };
  if (status === 'unverified') return { status: 'error', message: UNVERIFIED_MESSAGE };
  if (status !== 'purchased') return { status: 'error', message: PURCHASE_FAILED_MESSAGE };
  const isTrip = productId === PRODUCT_IDS.tripPass;
  if (typeof res.jws === 'string' && res.jws) {
    const v = await verify(res.jws, isTrip ? { tripId, tripEndsAt: tripEndsAt ?? null } : { tripId: null });
    if (v.ok) {
      const entitlement = setServerEntitlementCached(uid, v.entitlement);
      return { status: 'purchased', verified: true, entitlement };
    }
    addVerifyPending(uid, res.jws, isTrip ? tripId : null, isTrip ? tripEndsAt : null);
  }
  if (isTrip) recordTripPass(uid, tripId, tripEndsAt, Date.now(), { pending: true });
  else if (PRO_PRODUCT_IDS.includes(productId)) {
    // The purchase itself was verified on the phone and finished, so Pro
    // unlocks from it until the server answers. The entitlement list can lag
    // right after a purchase, so it's set after the refresh and never
    // cleared here; later syncs handle real expiry.
    await refreshStoreEntitlementsResult(uid);
    setStoreProCached(uid, true);
  }
  return { status: 'purchased', verified: false };
}

// A transaction update (renewal, refund, Ask to Buy approval, a purchase on
// another device) carries its signed transaction: the server checks it and
// its entitlement is applied. tripId, tripEndsAt: the trip a Trip Pass
// approval is for and when its last stop ends.
// true when the server answered. Never throws.
export async function verifyTransactionUpdate(uid, e, { tripId = null, tripEndsAt = null, verify = verifyWithServer } = {}) {
  if (!uid || typeof e?.jws !== 'string' || !e.jws) return false;
  const isTrip = e.productId === PRODUCT_IDS.tripPass;
  const v = await verify(e.jws, isTrip ? { tripId, tripEndsAt } : { tripId: null });
  if (!v.ok) {
    addVerifyPending(uid, e.jws, isTrip ? tripId : null, isTrip ? tripEndsAt : null);
    return false;
  }
  setServerEntitlementCached(uid, v.entitlement);
  return true;
}

// Opens Apple's manage-subscriptions sheet in the iPhone app, or Apple's
// subscriptions page (a new tab) when the sheet can't show. Answers 'native'
// or 'web'. Never throws.
export async function manageSubscriptions({ openUrl = (u) => window.open(u, '_blank', 'noopener,noreferrer') } = {}) {
  if (storeAvailable()) {
    try {
      await withTimeout(MaprStore().showManageSubscriptions());
      return 'native';
    } catch {
      /* an older build without the method, or no window: the web page */
    }
  }
  try {
    openUrl(MANAGE_SUBSCRIPTIONS_URL);
  } catch {
    /* nothing more to do */
  }
  return 'web';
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

// Restore: Apple syncs this Apple ID's purchases, the signed ones go to the
// server, and the server's entitlement decides (Trip Passes are one-off
// purchases Apple doesn't list again, so they come back from the server's
// entitlements/{uid}, the same as on any reinstall). 'restored' when that
// gives Pro or a live Trip Pass, 'expired' when the server says the
// subscription ended or was refunded, 'none' otherwise. Only when the
// server can't be reached does the phone's own App Store answer decide.
export async function restorePurchases(uid, { verify = verifyWithServer, readServer = refreshServerEntitlement } = {}) {
  if (!storeAvailable()) return { status: 'error', message: NOT_AVAILABLE_MESSAGE };
  let res;
  try {
    res = await withTimeout(MaprStore().restore());
  } catch {
    return { status: 'error', message: RESTORE_FAILED_MESSAGE };
  }
  const ents = Array.isArray(res?.entitlements) ? res.entitlements : [];
  const jws = ents.map((e) => e?.jws).filter((x) => typeof x === 'string' && x);
  let server = null;
  if (uid) {
    if (jws.length) {
      const v = await verify(jws);
      if (v.ok) server = setServerEntitlementCached(uid, v.entitlement);
    }
    if (!server) {
      try {
        const r = await readServer(uid);
        if (r?.ok) server = r.entitlement;
      } catch {
        /* the phone's answer below */
      }
    }
  }
  if (server) {
    if (server.pro || activeTripPasses(server).length) return { status: 'restored', entitlement: server };
    if (ENDED_STATES.includes(server.state)) return { status: 'expired', message: ENDED_MESSAGES[server.state] || NOTHING_TO_RESTORE_EXPIRED, entitlement: server };
    // The server has nothing yet: the phone's own answer, as a hint.
  }
  const pro = hasActivePro(ents);
  if (uid) setStoreProCached(uid, pro);
  return pro ? { status: 'restored' } : { status: 'none' };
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
