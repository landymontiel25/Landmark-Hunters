// App Store purchases on the server (docs/storekit-server.md), end to end
// through Apple's own SignedDataVerifier: the JWS here are signed by a
// locally made chain (appStoreChain.testutil.js) whose root is handed to
// the verifier in place of Apple's. Nothing in the check is stubbed.
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fakeDb, fakeFieldValue } from './fakeDb.testutil.js';
import { makeChain, txPayload, trialPayload, tripPassPayload, renewalPayload, notification, tokenFor, BUNDLE } from './appStoreChain.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));

const { setAppleRootsForTests, verifyNotification, appleRoots, storeConfig } = await import('./appStoreVerify.js');
const { verifyAndRecord, handleNotification, StoreRequestError } = await import('./appStore.js');
const { entitlementView, isPro, STORE_PRODUCTS, TRIP_PASS_MIN_MS } = await import('./entitlements.js');

const DAY = 86400000;
const NOW = Date.UTC(2027, 0, 10, 12);
const ENV = { APPLE_BUNDLE_ID: BUNDLE };
const chain = makeChain('Test');
let db;

beforeEach(() => {
  db = fakeDb();
  setAppleRootsForTests([chain.rootDer]);
});
afterAll(() => setAppleRootsForTests(null));

const ent = (uid) => db.docs[`entitlements/${uid}`];
const view = (uid, at = NOW) => entitlementView(ent(uid), at);
const record = (uid, jws, extra = {}, at = NOW) => verifyAndRecord(db, uid, { jws, ...extra }, { nowMs: at, env: ENV });
const notify = async (signed, at = NOW) => handleNotification(db, await verifyNotification(signed, ENV), { nowMs: at, env: ENV });
const codeOf = async (p) => p.then(() => 'ok', (e) => (e instanceof StoreRequestError ? e.code : `other: ${e?.message}`));

describe('Apple root certificates', () => {
  it('ships Apple Root CA G3 and G2 as committed files, and the default bundle id is the app id', () => {
    setAppleRootsForTests(null);
    const roots = appleRoots();
    expect(roots).toHaveLength(2);
    expect(roots.every((r) => Buffer.isBuffer(r) && r.length > 400)).toBe(true);
    expect(storeConfig({}).bundleId).toBe(JSON.parse(readFileSync(new URL('../../capacitor.config.json', import.meta.url), 'utf8')).appId);
    expect(storeConfig({ APPLE_APP_ID: '123' }).appAppleId).toBe(123);
    expect(storeConfig({ APPLE_APP_ID: 'x' }).appAppleId).toBeUndefined();
  });

  it('the product ids match the app (src/lib/purchases.js)', () => {
    const src = readFileSync(new URL('../../src/lib/purchases.js', import.meta.url), 'utf8');
    for (const id of Object.values(STORE_PRODUCTS)) expect(src).toContain(`'${id}'`);
  });
});

describe('store-verify: a purchase', () => {
  it('a free trial purchase turns Pro on, in trial, and maps the purchase to the account', async () => {
    const tx = trialPayload({ now: NOW });
    const doc = await record('ann', chain.sign(tx));
    expect(entitlementView(doc, NOW)).toMatchObject({ pro: true, state: 'trial', inTrial: true, trialEndsAt: NOW + 7 * DAY, expiresAt: NOW + 7 * DAY, productId: STORE_PRODUCTS.monthly, environment: 'Sandbox', source: 'appstore', autoRenew: true });
    expect(ent('ann')).toMatchObject({ pro: true, state: 'trial', originalTransactionId: tx.originalTransactionId, appAccountToken: tokenFor('ann') });
    expect(db.docs[`store_transactions/${tx.originalTransactionId}`]).toMatchObject({ uid: 'ann', kind: 'subscription', productId: STORE_PRODUCTS.monthly });
    expect(await isPro(db, 'ann', NOW)).toBe(true);
  });

  it('a purchase made with this account appAccountToken is accepted; one for another account is refused (403)', async () => {
    expect(await codeOf(record('ann', chain.sign(txPayload({ now: NOW, appAccountToken: tokenFor('ann') }))))).toBe('ok');
    expect(await codeOf(record('bob', chain.sign(txPayload({ now: NOW, appAccountToken: tokenFor('ann') }))))).toBe(403);
    expect(ent('bob')).toBeUndefined();
  });

  it('a guest purchase made with the guest token is refused (403) on a different existing account; signing up keeps the uid and it restores', async () => {
    const tx = trialPayload({ now: NOW, appAccountToken: tokenFor('guest-anon-uid') });
    expect(await codeOf(record('guest-anon-uid', chain.sign(tx)))).toBe('ok');
    expect(await codeOf(record('existing-account', chain.sign(tx)))).toBe(403);
    expect(ent('existing-account')).toBeUndefined();
    // Sign-up links the anonymous account: same uid, restore works.
    expect(await codeOf(record('guest-anon-uid', [chain.sign(tx)]))).toBe('ok');
    expect(view('guest-anon-uid').pro).toBe(true);
  });

  it('refuses a wrong bundle id, a bad signature, another chain, an unknown product and Xcode data, writing nothing', async () => {
    const good = chain.sign(txPayload({ now: NOW }));
    const [h, , s] = good.split('.');
    const tampered = `${h}.${Buffer.from(JSON.stringify(txPayload({ now: NOW, expiresDate: NOW + 3650 * DAY }))).toString('base64url')}.${s}`;
    const cases = [
      chain.sign(txPayload({ now: NOW, bundleId: 'com.someone.else' })),
      tampered,
      makeChain('Impostor').sign(txPayload({ now: NOW })),
      chain.sign(txPayload({ now: NOW, productId: 'com.landmarkhunters.app.pro.lifetime' })),
      chain.sign(txPayload({ now: NOW, environment: 'Xcode' })),
      'not.a.jws',
    ];
    for (const jws of cases) expect(await codeOf(record('ann', jws))).toBe(400);
    // One bad one in a restore refuses the lot.
    expect(await codeOf(record('ann', [good, tampered]))).toBe(400);
    expect(Object.keys(db.docs)).toEqual([]);
  });

  it('Production data needs APPLE_APP_ID (503 without it) and must carry that app id', async () => {
    const prod = chain.sign(txPayload({ now: NOW, environment: 'Production' }));
    expect(await codeOf(verifyAndRecord(db, 'ann', { jws: prod }, { nowMs: NOW, env: ENV }))).toBe(503);
    expect(await codeOf(verifyAndRecord(db, 'ann', { jws: prod }, { nowMs: NOW, env: { ...ENV, APPLE_APP_ID: '6740000000' } }))).toBe('ok');
    expect(view('ann').environment).toBe('Production');
  });

  it('a Trip Pass is stored on the account with its trip, and lasts until the trip ends (at least a day, at most 30)', async () => {
    const tx = tripPassPayload({ now: NOW });
    await record('ann', chain.sign(tx), { tripId: 'trip:miami:1', tripEndsAt: NOW + 3 * DAY });
    expect(view('ann')).toMatchObject({ pro: true, state: 'none', tripPasses: [{ transactionId: tx.transactionId, tripId: 'trip:miami:1', purchasedAt: NOW, expiresAt: NOW + 3 * DAY, active: true }] });
    expect(view('ann', NOW + 3 * DAY + 1).pro).toBe(false);
    // Sent again: the same pass, not a second one.
    await record('ann', chain.sign(tx));
    expect(view('ann').tripPasses).toHaveLength(1);
    const short = tripPassPayload({ now: NOW });
    await record('cy', chain.sign(short));
    expect(view('cy').tripPasses[0].expiresAt).toBe(NOW + TRIP_PASS_MIN_MS);
    const long = tripPassPayload({ now: NOW });
    await record('di', chain.sign(long), { tripId: 't', tripEndsAt: NOW + 400 * DAY });
    expect(view('di').tripPasses[0].expiresAt).toBe(NOW + 30 * DAY);
  });

  it('keeps Pro given by hand before purchases', async () => {
    db.docs['entitlements/ann'] = { pro: true };
    const tx = txPayload({ now: NOW - 40 * DAY, expiresDate: NOW - 10 * DAY, signedDate: NOW - 40 * DAY });
    await record('ann', chain.sign(tx));
    expect(view('ann')).toMatchObject({ pro: true, state: 'expired' });
    expect(ent('ann').comp).toBe(true);
  });
});

describe('reinstall restore', () => {
  it('store-verify with every JWS on a fresh install restores Pro and the Trip Pass, and the pass is kept server-side even when the phone no longer has it', async () => {
    const sub = txPayload({ now: NOW - 5 * DAY, signedDate: NOW - 5 * DAY });
    const pass = tripPassPayload({ now: NOW - DAY, signedDate: NOW - DAY });
    await record('ann', chain.sign(sub));
    await record('ann', chain.sign(pass), { tripId: 'trip:sf:1', tripEndsAt: NOW + 2 * DAY });
    // Reinstall, same account: the phone restores everything it has.
    await record('ann', [chain.sign(sub), chain.sign(pass)]);
    expect(view('ann')).toMatchObject({ pro: true, state: 'active' });
    expect(view('ann').tripPasses).toEqual([expect.objectContaining({ transactionId: pass.transactionId, tripId: 'trip:sf:1', active: true })]);
    // A consumable isn't in StoreKit's list after it is finished: restoring
    // only the subscription keeps the pass.
    await record('ann', [chain.sign(sub)]);
    expect(view('ann').tripPasses).toHaveLength(1);
  });

  it('a restore onto a different account moves the purchase there; the old account loses it', async () => {
    const sub = txPayload({ now: NOW });
    const pass = tripPassPayload({ now: NOW });
    await record('old', chain.sign(sub));
    await record('old', chain.sign(pass), { tripId: 't1', tripEndsAt: NOW + DAY * 2 });
    await record('new', [chain.sign(sub), chain.sign(pass)]);
    expect(view('new')).toMatchObject({ pro: true, state: 'active' });
    expect(view('new').tripPasses).toHaveLength(1);
    expect(view('old')).toMatchObject({ pro: false, state: 'moved', tripPasses: [] });
    expect(ent('old').pro).toBe(false);
    expect(db.docs[`store_transactions/${sub.originalTransactionId}`].uid).toBe('new');
  });

  it('an older transaction sent later never rolls back a newer expiry', async () => {
    const first = txPayload({ now: NOW - 31 * DAY, expiresDate: NOW - DAY, signedDate: NOW - 31 * DAY });
    const renewed = txPayload({ now: NOW - DAY, originalTransactionId: first.originalTransactionId, expiresDate: NOW + 29 * DAY, signedDate: NOW - DAY });
    await record('ann', chain.sign(renewed));
    await record('ann', chain.sign(first));
    expect(view('ann')).toMatchObject({ pro: true, state: 'active', expiresAt: NOW + 29 * DAY });
  });
});

describe('App Store Server Notifications', () => {
  async function subscribed(uid, over = {}) {
    const tx = trialPayload({ now: NOW, ...over });
    await record(uid, chain.sign(tx));
    return tx;
  }

  it('DID_RENEW: a renewal moves the expiry on and ends the trial', async () => {
    const tx = await subscribed('ann');
    const renewed = txPayload({ now: NOW + 7 * DAY, originalTransactionId: tx.originalTransactionId, expiresDate: NOW + 37 * DAY });
    expect(await notify(notification(chain, 'DID_RENEW', { tx: renewed, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId }), now: NOW + 7 * DAY }), NOW + 7 * DAY)).toEqual({ status: 200, body: { ok: true } });
    expect(view('ann', NOW + 8 * DAY)).toMatchObject({ pro: true, state: 'active', inTrial: false, expiresAt: NOW + 37 * DAY, autoRenew: true });
  });

  it('REFUND: Pro off, state refunded; a refunded Trip Pass stops counting', async () => {
    const tx = await subscribed('ann');
    await notify(notification(chain, 'REFUND', { tx: { ...tx, revocationDate: NOW + DAY, revocationReason: 0 } }), NOW + DAY);
    expect(view('ann', NOW + DAY)).toMatchObject({ pro: false, state: 'refunded' });
    expect(ent('ann').pro).toBe(false);
    // The phone sending the old (unrefunded) JWS again doesn't undo it.
    await record('ann', chain.sign(tx), {}, NOW + DAY);
    expect(view('ann', NOW + DAY)).toMatchObject({ pro: false, state: 'refunded' });

    const pass = tripPassPayload({ now: NOW });
    await record('bob', chain.sign(pass), { tripId: 't', tripEndsAt: NOW + 3 * DAY });
    await notify(notification(chain, 'REFUND', { tx: { ...pass, revocationDate: NOW + DAY } }), NOW + DAY);
    expect(view('bob', NOW + DAY)).toMatchObject({ pro: false, tripPasses: [expect.objectContaining({ revoked: true, active: false })] });
  });

  it('REFUND of an older renewal leaves the later paid period on; a refund of the latest one ends Pro', async () => {
    const tx = await subscribed('ann');
    const renewed = txPayload({ now: NOW + 7 * DAY, originalTransactionId: tx.originalTransactionId, expiresDate: NOW + 37 * DAY });
    await notify(notification(chain, 'DID_RENEW', { tx: renewed, now: NOW + 7 * DAY }), NOW + 7 * DAY);
    // The trial period's transaction (older) is refunded.
    await notify(notification(chain, 'REFUND', { tx: { ...tx, revocationDate: NOW + 8 * DAY }, now: NOW + 8 * DAY }), NOW + 8 * DAY);
    expect(view('ann', NOW + 8 * DAY)).toMatchObject({ pro: true, state: 'active', expiresAt: NOW + 37 * DAY });
    // The same older refund sent by the phone on a restore changes nothing either.
    await record('ann', [chain.sign({ ...tx, revocationDate: NOW + 8 * DAY }), chain.sign(renewed)], {}, NOW + 8 * DAY);
    expect(view('ann', NOW + 8 * DAY)).toMatchObject({ pro: true, state: 'active' });
    // The current period's transaction is refunded: Pro ends.
    await notify(notification(chain, 'REFUND', { tx: { ...renewed, revocationDate: NOW + 9 * DAY }, now: NOW + 9 * DAY }), NOW + 9 * DAY);
    expect(view('ann', NOW + 9 * DAY)).toMatchObject({ pro: false, state: 'refunded' });
  });

  it('REVOKE (Family Sharing ended): Pro off, state revoked', async () => {
    const tx = await subscribed('ann');
    await notify(notification(chain, 'REVOKE', { tx: { ...tx, revocationDate: NOW + DAY } }), NOW + DAY);
    expect(view('ann', NOW + DAY)).toMatchObject({ pro: false, state: 'revoked' });
  });

  it('expiry: past the end with no renewal the state is expired, and EXPIRED turns auto-renew off', async () => {
    const tx = await subscribed('ann');
    expect(view('ann', NOW + 7 * DAY + 1)).toMatchObject({ pro: false, state: 'expired' });
    expect(await isPro(db, 'ann', NOW + 7 * DAY + 1)).toBe(false);
    await notify(notification(chain, 'EXPIRED', { subtype: 'VOLUNTARY', tx, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId, autoRenewStatus: 0 }) }), NOW + 8 * DAY);
    expect(ent('ann')).toMatchObject({ pro: false, state: 'expired', autoRenew: false });
  });

  it('grace period: DID_FAIL_TO_RENEW with GRACE_PERIOD keeps Pro until it ends; GRACE_PERIOD_EXPIRED ends it', async () => {
    const tx = await subscribed('ann');
    const graceEnd = NOW + 7 * DAY + 16 * DAY;
    const failed = renewalPayload({ originalTransactionId: tx.originalTransactionId, gracePeriodExpiresDate: graceEnd, isInBillingRetryPeriod: true });
    await notify(notification(chain, 'DID_FAIL_TO_RENEW', { subtype: 'GRACE_PERIOD', tx, renewal: failed }), NOW + 7 * DAY + 1);
    expect(view('ann', NOW + 10 * DAY)).toMatchObject({ pro: true, state: 'grace', gracePeriodExpiresAt: graceEnd });
    expect(await isPro(db, 'ann', NOW + 10 * DAY)).toBe(true);
    expect(view('ann', graceEnd + 1)).toMatchObject({ pro: false, state: 'expired' });
    await notify(notification(chain, 'GRACE_PERIOD_EXPIRED', { tx, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId }) }), NOW + 12 * DAY);
    expect(view('ann', NOW + 12 * DAY)).toMatchObject({ pro: false, state: 'expired' });
  });

  it('DID_FAIL_TO_RENEW without a grace period: Pro ends with the paid period', async () => {
    const tx = await subscribed('ann');
    await notify(notification(chain, 'DID_FAIL_TO_RENEW', { tx, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId, isInBillingRetryPeriod: true }) }), NOW + 7 * DAY + 1);
    expect(view('ann', NOW + 7 * DAY + 1)).toMatchObject({ pro: false, state: 'expired' });
  });

  it('DID_CHANGE_RENEWAL_STATUS records auto-renew off and back on', async () => {
    const tx = await subscribed('ann');
    await notify(notification(chain, 'DID_CHANGE_RENEWAL_STATUS', { subtype: 'AUTO_RENEW_DISABLED', tx, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId, autoRenewStatus: 0 }) }));
    expect(view('ann')).toMatchObject({ pro: true, autoRenew: false });
    await notify(notification(chain, 'DID_CHANGE_RENEWAL_STATUS', { subtype: 'AUTO_RENEW_ENABLED', tx, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId, autoRenewStatus: 1 }) }));
    expect(view('ann').autoRenew).toBe(true);
  });

  it('SUBSCRIBED finds the account by appAccountToken before the phone has sent anything', async () => {
    db.docs['entitlements/ann'] = { source: 'appstore', appAccountToken: tokenFor('ann'), tripPasses: [] };
    const tx = trialPayload({ now: NOW, appAccountToken: tokenFor('ann') });
    await notify(notification(chain, 'SUBSCRIBED', { subtype: 'INITIAL_BUY', tx, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId }) }));
    expect(view('ann')).toMatchObject({ pro: true, state: 'trial' });
    expect(db.docs[`store_transactions/${tx.originalTransactionId}`].uid).toBe('ann');
  });

  it('idempotent by notificationUUID: a repeat is answered 200 and changes nothing', async () => {
    const tx = await subscribed('ann');
    const signed = notification(chain, 'REFUND', { tx: { ...tx, revocationDate: NOW + DAY }, uuid: '11111111-1111-4111-8111-111111111111' });
    expect(await notify(signed)).toEqual({ status: 200, body: { ok: true } });
    // Pro comes back on (say a later purchase) and the same notice arrives again.
    await record('ann', chain.sign(txPayload({ now: NOW + 2 * DAY })), {}, NOW + 2 * DAY);
    expect(view('ann', NOW + 2 * DAY).pro).toBe(true);
    expect(await notify(signed)).toEqual({ status: 200, body: { ok: true, already: true } });
    expect(view('ann', NOW + 2 * DAY).pro).toBe(true);
    expect(db.docs['store_notifications/11111111-1111-4111-8111-111111111111']).toMatchObject({ type: 'REFUND', result: 'applied' });
  });

  it('two deliveries of the same notice at once apply it once (the uuid is claimed in the transaction)', async () => {
    // Transactions isolated like Firestore's (fakeDb serialTransactions).
    db = fakeDb({}, { serialTransactions: true });
    const tx = await subscribed('ann');
    const renewed = txPayload({ now: NOW + 7 * DAY, originalTransactionId: tx.originalTransactionId, expiresDate: NOW + 37 * DAY });
    const signed = notification(chain, 'DID_RENEW', { tx: renewed, uuid: '22222222-2222-4222-8222-222222222222', now: NOW + 7 * DAY });
    const decoded = await verifyNotification(signed, ENV);
    const writesBefore = db.writes.filter((w) => w[1] === 'entitlements/ann').length;
    const out = await Promise.all([handleNotification(db, decoded, { nowMs: NOW + 7 * DAY, env: ENV }), handleNotification(db, decoded, { nowMs: NOW + 7 * DAY, env: ENV })]);
    expect(out.map((o) => o.body).sort((a, b) => Object.keys(a).length - Object.keys(b).length)).toEqual([{ ok: true }, { ok: true, already: true }]);
    expect(db.writes.filter((w) => w[1] === 'entitlements/ann').length - writesBefore).toBe(1);
    const tests = await Promise.all([1, 2].map(() => notify(notification(chain, 'TEST', { uuid: '33333333-3333-4333-8333-333333333333' }))));
    expect(tests.filter((o) => o.body.already)).toHaveLength(1);
  });

  it('TEST, unknown accounts and unknown products answer 200 so Apple stops retrying', async () => {
    expect(await notify(notification(chain, 'TEST'))).toEqual({ status: 200, body: { ok: true, test: true } });
    expect(await notify(notification(chain, 'DID_RENEW', { tx: txPayload({ now: NOW }) }))).toEqual({ status: 200, body: { ok: true, ignored: 'no-account' } });
    expect(await notify(notification(chain, 'DID_RENEW', { tx: txPayload({ now: NOW, productId: 'com.other.thing' }) }))).toEqual({ status: 200, body: { ok: true, ignored: 'unknown-product' } });
  });

  it('a notification with a bad signature, the wrong bundle or a forged inner transaction is refused', async () => {
    await expect(verifyNotification(makeChain('Impostor').sign({ notificationType: 'TEST', notificationUUID: 'x', data: { bundleId: BUNDLE, environment: 'Sandbox' }, version: '2.0', signedDate: NOW }), ENV)).rejects.toThrow();
    await expect(verifyNotification(notification(chain, 'TEST', { bundleId: 'com.someone.else' }), ENV)).rejects.toThrow();
    const tx = await subscribed('ann');
    const forged = makeChain('Impostor');
    const outer = chain.sign({ notificationType: 'REFUND', notificationUUID: 'f1', data: { bundleId: BUNDLE, environment: 'Sandbox', signedTransactionInfo: forged.sign({ ...tx, revocationDate: NOW }) }, version: '2.0', signedDate: NOW });
    expect((await notify(outer)).status).toBe(400);
    expect(view('ann').pro).toBe(true);
  });
});
