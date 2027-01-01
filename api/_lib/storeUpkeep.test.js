// The nightly App Store pass (storeUpkeep.js): the trial reminder push 2
// days before a free trial ends, once, and pro: false once Pro has run out.
// The entitlements are written the real way, from transactions signed by a
// local test chain (appStoreChain.testutil.js) and checked by Apple's library.
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { fakeDb, fakeFieldValue } from './fakeDb.testutil.js';
import { makeChain, trialPayload, txPayload, renewalPayload, notification, BUNDLE } from './appStoreChain.testutil.js';
import { NOTIFICATION_TYPES } from '../../src/lib/alerts.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));
vi.mock('./push.js', () => ({ sendPushToUser: vi.fn() }));

const { setAppleRootsForTests, verifyNotification } = await import('./appStoreVerify.js');
const { verifyAndRecord, handleNotification } = await import('./appStore.js');
const { sendTrialReminders, refreshStorePro, runStoreUpkeep, TRIAL_REMINDER } = await import('./storeUpkeep.js');

const DAY = 86400000;
const HOUR = 3600000;
const NOW = Date.UTC(2027, 0, 10, 0, 23);
const ENV = { APPLE_BUNDLE_ID: BUNDLE };
const chain = makeChain('Test');
let db;
let push;

beforeEach(() => {
  db = fakeDb();
  setAppleRootsForTests([chain.rootDer]);
  push = vi.fn(async () => ({ sent: 1 }));
});
afterAll(() => setAppleRootsForTests(null));

// A 7-day free trial bought `ago` before NOW.
async function trial(uid, ago) {
  const tx = trialPayload({ now: NOW - ago, signedDate: NOW - ago });
  await verifyAndRecord(db, uid, { jws: chain.sign(tx) }, { nowMs: NOW - ago, env: ENV });
  return tx;
}

describe('trial reminder', () => {
  it('goes out once, to a trial ending 48 to 72 hours from now, with its own Settings switch', async () => {
    const endsIn = (h) => 7 * DAY - h * HOUR;
    await trial('due', endsIn(60));
    await trial('early', endsIn(80));
    await trial('late', endsIn(40));
    expect(await sendTrialReminders(db, { nowMs: NOW, push })).toEqual({ sent: 1, skipped: 0 });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('due', { title: TRIAL_REMINDER.title, body: TRIAL_REMINDER.body, data: { type: 'trial_reminder' }, pref: 'trialReminder' });
    expect(NOTIFICATION_TYPES.trialReminder.label).toBeTruthy();
    // Run again the same night: nothing more.
    expect(await sendTrialReminders(db, { nowMs: NOW + HOUR, push })).toEqual({ sent: 0, skipped: 1 });
    // The next night 'early' is due and 'due' is not sent again.
    await sendTrialReminders(db, { nowMs: NOW + DAY, push });
    expect(push.mock.calls.map((c) => c[0])).toEqual(['due', 'early']);
    expect(db.docs['entitlements/due'].trialReminderSentFor).toBe(db.docs['entitlements/due'].trialEndsAt);
  });

  it('is not sent when auto-renew is off, the trial was refunded, or it is a paid subscription', async () => {
    const tx = await trial('off', 7 * DAY - 60 * HOUR);
    const signed = notification(chain, 'DID_CHANGE_RENEWAL_STATUS', { subtype: 'AUTO_RENEW_DISABLED', tx, renewal: renewalPayload({ originalTransactionId: tx.originalTransactionId, autoRenewStatus: 0 }), now: NOW });
    await handleNotification(db, await verifyNotification(signed, ENV), { nowMs: NOW, env: ENV });
    const r = await trial('refunded', 7 * DAY - 60 * HOUR);
    const refund = notification(chain, 'REFUND', { tx: { ...r, revocationDate: NOW }, now: NOW });
    await handleNotification(db, await verifyNotification(refund, ENV), { nowMs: NOW, env: ENV });
    const paid = txPayload({ now: NOW - 28 * DAY + 60 * HOUR, expiresDate: NOW + 60 * HOUR, signedDate: NOW - DAY });
    await verifyAndRecord(db, 'paid', { jws: chain.sign(paid) }, { nowMs: NOW - DAY, env: ENV });
    expect(await sendTrialReminders(db, { nowMs: NOW, push })).toEqual({ sent: 0, skipped: 2 });
    expect(push).not.toHaveBeenCalled();
  });

  it('the copy is plain words with no em dashes', () => {
    expect(`${TRIAL_REMINDER.title} ${TRIAL_REMINDER.body}`).not.toMatch(/\u2014/);
  });
});

describe('Pro refresh', () => {
  it('sets pro: false with state expired once a subscription has run out, and leaves Pro given by hand alone', async () => {
    await trial('ann', 2 * DAY);
    db.docs['entitlements/comp'] = { pro: true };
    expect(db.docs['entitlements/ann'].pro).toBe(true);
    expect(await refreshStorePro(db, { nowMs: NOW })).toEqual({ ended: 0 });
    expect(await runStoreUpkeep(db, { nowMs: NOW + 6 * DAY, push })).toMatchObject({ ended: 1 });
    expect(db.docs['entitlements/ann']).toMatchObject({ pro: false, state: 'expired' });
    expect(db.docs['entitlements/comp'].pro).toBe(true);
  });
});
