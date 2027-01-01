import { FieldValue } from 'firebase-admin/firestore';
import { verifyTransaction, verifyRenewalInfo, StoreConfigError } from './appStoreVerify.js';
import { productKind, subscriptionFrom, tripPassExpiry, entitlementPro, entitlementState } from './entitlements.js';
import { deriveAppAccountToken, sameAppAccountToken } from '../../src/lib/appAccountToken.js';

// App Store purchases on the server (docs/storekit-server.md). Two ways in,
// one set of rules:
//   api/store-verify.js            the phone sends the signed StoreKit 2
//                                  transactions (one after a purchase, all
//                                  of them on a restore)
//   api/app-store-notifications.js Apple tells us about renewals, failed
//                                  renewals, expiry, refunds
// Both write entitlements/{uid} (entitlements.js has the fields) and
// store_transactions/{originalTransactionId} = { uid, productId, kind,
// environment, updatedAt }, the map from an App Store purchase to the
// account it's on. Both are server-only (firestore.rules).
//
// One purchase, one account: a restore on a different account (a reinstall
// that signed in fresh) moves the purchase there, and the account it was on
// loses it (endedBy 'moved', or the Trip Pass leaves its list), so one
// subscription can't be shared across accounts. That move only happens for
// a purchase made without an appAccountToken. A transaction made with one
// (src/lib/appAccountToken.js) is bound to the uid it was made for and is
// refused (403) on any other uid: a guest (anonymous uid) who buys and then
// signs in to a different, existing account gets 403 on restore there. It
// carries over only when the guest links a sign-in to the same anonymous
// account (sign-up keeps the uid).

export class StoreRequestError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const TRIP_PASS_KEEP = 50;
const entRef = (db, uid) => db.collection('entitlements').doc(uid);
const mapRef = (db, orig) => db.collection('store_transactions').doc(orig);

// Whether refunding this transaction ends the doc's subscription: only when
// it is the latest one the doc knows (the same transaction, or one running
// at least as late). A refund of an older renewal leaves a later paid
// period that's on the doc alone.
export function refundEndsPro(doc, sub) {
  if (!doc.transactionId || doc.transactionId === sub.transactionId) return true;
  return (sub.expiresAt ?? 0) >= (Number(doc.expiresAt) || 0);
}

// The subscription fields to write when this transaction is newer than the
// one on the doc, or {} when it changes nothing. A refund or revoke ends the
// doc's own subscription; a later renewal (a new expiry) replaces it.
export function subscriptionUpdate(doc, sub) {
  const same = !!doc.originalTransactionId && doc.originalTransactionId === sub.originalTransactionId;
  const fields = {
    productId: sub.productId,
    transactionId: sub.transactionId,
    originalTransactionId: sub.originalTransactionId,
    purchasedAt: sub.purchasedAt,
    expiresAt: sub.expiresAt,
    inTrial: sub.inTrial,
    trialEndsAt: sub.trialEndsAt,
    environment: sub.environment,
  };
  if (sub.revoked) {
    if (!doc.originalTransactionId || (same && refundEndsPro(doc, sub))) return { ...fields, endedBy: 'refund', gracePeriodExpiresAt: null };
    return {};
  }
  const cur = Number(doc.expiresAt) || 0;
  const ended = ['refund', 'revoke'].includes(doc.endedBy) && doc.transactionId === sub.transactionId;
  if ((sub.expiresAt ?? 0) > cur || (!ended && (sub.expiresAt ?? 0) === cur)) {
    return { ...fields, endedBy: null, gracePeriodExpiresAt: null, ...(same ? {} : { autoRenew: true }) };
  }
  return {};
}

// The Trip Pass list with this transaction in it. Idempotent by
// transactionId; a later call may add the trip it's for, once.
export function tripPassesWith(list, tx, { tripId = null, tripEndsAt = null } = {}) {
  const passes = Array.isArray(list) ? list.map((p) => ({ ...p })) : [];
  const id = String(tx.transactionId);
  const purchasedAt = Number(tx.purchaseDate) || 0;
  const found = passes.find((p) => p.transactionId === id);
  if (found) {
    if (tx.revocationDate != null) found.revoked = true;
    if (!found.tripId && tripId) {
      found.tripId = tripId;
      found.expiresAt = tripPassExpiry(found.purchasedAt || purchasedAt, tripEndsAt);
    }
    return passes;
  }
  const pass = { transactionId: id, tripId: tripId || null, purchasedAt, expiresAt: tripPassExpiry(purchasedAt, tripEndsAt) };
  if (tx.revocationDate != null) pass.revoked = true;
  return [...passes, pass].slice(-TRIP_PASS_KEEP);
}

// The doc after the store's changes, with pro and state worked out now.
function finish(prev, changes, nowMs) {
  const next = { ...prev, ...changes };
  // Pro given by hand before purchases (no source) stays.
  if (prev.source !== 'appstore' && prev.pro === true && prev.comp !== false) next.comp = true;
  next.source = 'appstore';
  next.pro = entitlementPro(next, nowMs);
  next.state = entitlementState(next, nowMs);
  return next;
}

const toWrite = (doc) => {
  const out = { ...doc, updatedAt: FieldValue.serverTimestamp() };
  for (const [k, v] of Object.entries(out)) if (v === undefined) delete out[k];
  return out;
};

// What moving a purchase off an account does to that account's doc.
function movedAway(doc, kind, orig) {
  if (kind === 'subscription') return doc.originalTransactionId === orig ? { endedBy: 'moved' } : {};
  return { tripPasses: (doc.tripPasses || []).filter((p) => p.transactionId !== orig) };
}

// Verify the phone's signed transactions and write what they grant.
// Throws StoreRequestError (400 bad data, 403 not this account's, 503 not
// set up) before anything is written.
export async function verifyAndRecord(db, uid, { jws, tripId = null, tripEndsAt = null }, { nowMs = Date.now(), env = process.env } = {}) {
  const list = Array.isArray(jws) ? jws : [jws];
  const token = deriveAppAccountToken(uid);
  const txs = [];
  for (const one of list) {
    let tx;
    try {
      tx = await verifyTransaction(one, env);
    } catch (e) {
      if (e instanceof StoreConfigError) throw new StoreRequestError(503, e.message);
      throw new StoreRequestError(400, "This purchase couldn't be checked with the App Store.");
    }
    if (!productKind(tx.productId)) throw new StoreRequestError(400, "This purchase isn't for a Landmark Hunters product.");
    if (tx.appAccountToken && !sameAppAccountToken(tx.appAccountToken, token)) throw new StoreRequestError(403, 'This purchase belongs to a different account.');
    txs.push(tx);
  }

  return db.runTransaction(async (t) => {
    const origs = [...new Set(txs.map((tx) => String(tx.originalTransactionId || tx.transactionId)))];
    const [mine, ...maps] = await Promise.all([t.get(entRef(db, uid)), ...origs.map((o) => t.get(mapRef(db, o)))]);
    const owners = new Map(origs.map((o, i) => [o, maps[i].exists ? maps[i].data()?.uid : null]));
    const others = [...new Set([...owners.values()].filter((u) => u && u !== uid))];
    const otherSnaps = await Promise.all(others.map((u) => t.get(entRef(db, u))));

    const prev = mine.exists ? mine.data() : {};
    let doc = { ...prev };
    // Subscriptions oldest expiry first, so the newest ends up on the doc.
    const subs = txs.filter((tx) => productKind(tx.productId) === 'subscription').map(subscriptionFrom);
    subs.sort((a, b) => (a.expiresAt ?? 0) - (b.expiresAt ?? 0));
    for (const sub of subs) doc = { ...doc, ...subscriptionUpdate(doc, sub) };
    for (const tx of txs.filter((x) => productKind(x.productId) === 'tripPass')) {
      // The trip it's for goes with a single purchase, not a restore.
      const forTrip = list.length === 1 ? { tripId, tripEndsAt } : {};
      doc.tripPasses = tripPassesWith(doc.tripPasses, tx, forTrip);
    }
    const next = finish(prev, { ...doc, appAccountToken: token }, nowMs);
    t.set(entRef(db, uid), toWrite(next));

    others.forEach((other, i) => {
      const od = otherSnaps[i].exists ? otherSnaps[i].data() : null;
      if (!od) return;
      let changes = {};
      for (const tx of txs) {
        const orig = String(tx.originalTransactionId || tx.transactionId);
        if (owners.get(orig) === other) changes = { ...changes, ...movedAway({ ...od, ...changes }, productKind(tx.productId), orig) };
      }
      if (Object.keys(changes).length) t.set(entRef(db, other), toWrite(finish(od, changes, nowMs)));
    });
    for (const tx of txs) {
      const orig = String(tx.originalTransactionId || tx.transactionId);
      t.set(mapRef(db, orig), { uid, productId: tx.productId, kind: productKind(tx.productId), environment: tx.environment, updatedAt: FieldValue.serverTimestamp() });
    }
    return next;
  });
}

// ---- App Store Server Notifications V2 ----

// The account a notification is about: the purchase's map first, then its
// appAccountToken.
async function uidFor(db, tx) {
  const orig = String(tx.originalTransactionId || tx.transactionId || '');
  if (orig) {
    const m = await mapRef(db, orig).get();
    if (m.exists && m.data()?.uid) return m.data().uid;
  }
  if (tx.appAccountToken) {
    const q = await db.collection('entitlements').where('appAccountToken', '==', String(tx.appAccountToken).toLowerCase()).limit(1).get();
    if (!q.empty) return q.docs[0].id;
  }
  return null;
}

// What one verified notification changes on the account's doc.
export function notificationChanges(doc, { notificationType: type, subtype }, tx, renewal) {
  const kind = productKind(tx.productId);
  if (kind === 'tripPass') {
    if (type === 'REFUND' || type === 'REVOKE') {
      return { tripPasses: (doc.tripPasses || []).map((p) => (p.transactionId === String(tx.transactionId) ? { ...p, revoked: true } : p)) };
    }
    if (type === 'REFUND_REVERSED') {
      return { tripPasses: (doc.tripPasses || []).map((p) => (p.transactionId === String(tx.transactionId) ? (({ revoked: _r, ...rest }) => rest)(p) : p)) };
    }
    return {};
  }
  const sub = subscriptionFrom(tx);
  const mine = !doc.originalTransactionId || doc.originalTransactionId === sub.originalTransactionId;
  const autoRenew = renewal?.autoRenewStatus != null ? Number(renewal.autoRenewStatus) === 1 : undefined;
  const withRenew = (c) => (autoRenew === undefined || !mine ? c : { ...c, autoRenew });
  // A notice about a subscription the doc doesn't have yet starts from it.
  const seed = doc.originalTransactionId ? {} : subscriptionUpdate({}, { ...sub, revoked: false });
  switch (type) {
    case 'SUBSCRIBED':
    case 'DID_RENEW':
    case 'DID_CHANGE_RENEWAL_PREF':
    case 'OFFER_REDEEMED':
    case 'RENEWAL_EXTENDED':
    case 'REFUND_REVERSED':
      return withRenew(subscriptionUpdate(type === 'REFUND_REVERSED' && mine ? { ...doc, endedBy: null } : doc, { ...sub, revoked: false }));
    case 'DID_CHANGE_RENEWAL_STATUS':
      if (!mine) return {};
      return { ...seed, autoRenew: autoRenew ?? subtype === 'AUTO_RENEW_ENABLED' };
    case 'DID_FAIL_TO_RENEW':
      if (!mine) return {};
      // GRACE_PERIOD: Pro stays on until Apple's grace period ends.
      // Without it (billing retry) Pro ends with the paid period.
      return withRenew({ ...seed, gracePeriodExpiresAt: subtype === 'GRACE_PERIOD' && renewal?.gracePeriodExpiresDate ? Number(renewal.gracePeriodExpiresDate) : null });
    case 'GRACE_PERIOD_EXPIRED':
      return mine ? withRenew({ ...seed, gracePeriodExpiresAt: null }) : {};
    case 'EXPIRED':
      // The paid period is over (expiresAt is past); nothing comes back.
      return mine ? { ...seed, gracePeriodExpiresAt: null, autoRenew: false } : {};
    case 'REFUND':
    case 'REVOKE':
      if (!mine || !refundEndsPro(doc, sub)) return {};
      return { ...subscriptionUpdate({}, sub), endedBy: type === 'REFUND' ? 'refund' : 'revoke', gracePeriodExpiresAt: null };
    default:
      return {};
  }
}

// Handle one verified notification (api/app-store-notifications.js), once
// per notificationUUID (store_notifications/{uuid}, server-only; holds no
// account, so nothing in it is personal). Returns { status, body }.
export async function handleNotification(db, decoded, { nowMs = Date.now(), env = process.env } = {}) {
  const uuid = String(decoded.notificationUUID || '');
  const type = decoded.notificationType;
  if (!uuid) return { status: 200, body: { ok: true, ignored: 'no-uuid' } };
  const seenRef = db.collection('store_notifications').doc(uuid);
  const ALREADY = { status: 200, body: { ok: true, already: true } };
  // Fast path for a retry; the claim itself is the create() below, in the
  // same transaction as any change, so two deliveries at once apply once.
  if ((await seenRef.get()).exists) return ALREADY;
  const seenDoc = (result) => ({ type: String(type || ''), subtype: decoded.subtype || null, result, at: FieldValue.serverTimestamp(), expireAt: new Date(nowMs + 90 * 86400000) });
  const claim = (t, result) => t.create(seenRef, seenDoc(result));
  const isTaken = (e) => e?.code === 6 || e?.code === 'already-exists' || /already exists/i.test(String(e?.message || ''));
  // A notice that changes nothing: claim it, or answer "already" if another
  // delivery got there first.
  const mark = (result) =>
    db.runTransaction(async (t) => {
      if ((await t.get(seenRef)).exists) return false;
      claim(t, result);
      return true;
    }).catch((e) => {
      if (isTaken(e)) return false;
      throw e;
    });

  if (type === 'TEST') {
    if (!(await mark('test'))) return ALREADY;
    return { status: 200, body: { ok: true, test: true } };
  }
  const data = decoded.data || {};
  if (!data.signedTransactionInfo) {
    if (!(await mark('no-transaction'))) return ALREADY;
    return { status: 200, body: { ok: true, ignored: 'no-transaction' } };
  }
  // The transaction and renewal info inside are signed too.
  let tx;
  let renewal = null;
  try {
    tx = await verifyTransaction(data.signedTransactionInfo, env);
    if (data.signedRenewalInfo) renewal = await verifyRenewalInfo(data.signedRenewalInfo, env);
  } catch {
    return { status: 400, body: { error: 'bad-signature' } };
  }
  if (!productKind(tx.productId)) {
    if (!(await mark('unknown-product'))) return ALREADY;
    return { status: 200, body: { ok: true, ignored: 'unknown-product' } };
  }
  const uid = await uidFor(db, tx);
  if (!uid) {
    // Not matched to an account yet (the phone hasn't sent it): the phone's
    // store-verify call after the purchase records it.
    if (!(await mark('no-account'))) return ALREADY;
    return { status: 200, body: { ok: true, ignored: 'no-account' } };
  }
  const applied = await db
    .runTransaction(async (t) => {
      const [seen, snap] = await Promise.all([t.get(seenRef), t.get(entRef(db, uid))]);
      if (seen.exists) return false;
      const prev = snap.exists ? snap.data() : {};
      const changes = notificationChanges(prev, decoded, tx, renewal);
      t.set(entRef(db, uid), toWrite(finish(prev, changes, nowMs)));
      const orig = String(tx.originalTransactionId || tx.transactionId);
      t.set(mapRef(db, orig), { uid, productId: tx.productId, kind: productKind(tx.productId), environment: tx.environment, updatedAt: FieldValue.serverTimestamp() });
      claim(t, 'applied');
      return true;
    })
    .catch((e) => {
      if (isTaken(e)) return false;
      throw e;
    });
  return applied ? { status: 200, body: { ok: true } } : ALREADY;
}
