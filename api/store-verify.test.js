// api/store-verify.js and api/app-store-notifications.js through their HTTP
// handlers: sign-in, input checks and status codes. The JWS are signed by a
// local test chain (api/_lib/appStoreChain.testutil.js) and checked by
// Apple's library against that root; the verifier isn't stubbed.
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { fakeDb, fakeFieldValue } from './_lib/fakeDb.testutil.js';
import { makeChain, trialPayload, tripPassPayload, notification, BUNDLE } from './_lib/appStoreChain.testutil.js';

let db;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({
  ...(await orig()),
  verifyIdToken: async (req) => (req.headers?.authorization === 'Bearer ann' ? { uid: 'ann', isAnonymous: false } : null),
}));

const { setAppleRootsForTests } = await import('./_lib/appStoreVerify.js');
const { default: verifyRoute } = await import('./store-verify.js');
const { default: notifyRoute } = await import('./app-store-notifications.js');

const chain = makeChain('Test');
let ip = 0;
async function call(handler, body, headers = {}) {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  ip += 1;
  await handler({ method: 'POST', body, headers: { 'x-forwarded-for': `10.7.0.${ip % 250}`, ...headers } }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
}

beforeEach(() => {
  db = fakeDb();
  setAppleRootsForTests([chain.rootDer]);
  process.env.APPLE_BUNDLE_ID = BUNDLE;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterAll(() => {
  setAppleRootsForTests(null);
  delete process.env.APPLE_BUNDLE_ID;
  vi.restoreAllMocks();
});

describe('POST /api/store-verify', () => {
  it('signed out is refused (401) and nothing is written', async () => {
    expect((await call(verifyRoute, { jws: chain.sign(trialPayload()) })).code).toBe(401);
    expect((await call(verifyRoute, { jws: chain.sign(trialPayload()) }, { authorization: 'Bearer forged' })).code).toBe(401);
    expect(Object.keys(db.docs)).toEqual([]);
  });

  it('a purchase answers { entitlement } with Pro on', async () => {
    const out = await call(verifyRoute, { jws: chain.sign(trialPayload()) }, { authorization: 'Bearer ann' });
    expect(out.code).toBe(200);
    expect(out.body.entitlement).toMatchObject({ pro: true, state: 'trial', inTrial: true, source: 'appstore' });
  });

  it('a restore sends a list; a Trip Pass takes its trip', async () => {
    const pass = tripPassPayload();
    await call(verifyRoute, { jws: chain.sign(pass), tripId: 'trip:miami:1', tripEndsAt: Date.now() + 86400000 * 2 }, { authorization: 'Bearer ann' });
    const out = await call(verifyRoute, { jws: [chain.sign(trialPayload()), chain.sign(pass)] }, { authorization: 'Bearer ann' });
    expect(out.code).toBe(200);
    expect(out.body.entitlement).toMatchObject({ pro: true, tripPasses: [expect.objectContaining({ tripId: 'trip:miami:1', active: true })] });
  });

  it('refuses bad input and a wrong bundle (400)', async () => {
    const auth = { authorization: 'Bearer ann' };
    for (const body of [{}, { jws: '' }, { jws: [] }, { jws: [1] }, { jws: Array(51).fill('a.b.c') }, { jws: 'a.b.c', tripId: 5 }, { jws: 'a.b.c', tripEndsAt: 'soon' }]) {
      expect((await call(verifyRoute, body, auth)).code, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    const wrong = await call(verifyRoute, { jws: chain.sign(trialPayload({ bundleId: 'com.someone.else' })) }, auth);
    expect(wrong).toEqual({ code: 400, body: { error: "This purchase couldn't be checked with the App Store." } });
    expect(Object.keys(db.docs)).toEqual([]);
  });
});

describe('POST /api/app-store-notifications', () => {
  it('a bad signature is 400; a verified TEST is 200; the same notice twice is handled once', async () => {
    expect((await call(notifyRoute, { signedPayload: makeChain('Impostor').sign({ notificationType: 'TEST', notificationUUID: 'x', data: { bundleId: BUNDLE, environment: 'Sandbox' }, version: '2.0', signedDate: Date.now() }) })).code).toBe(400);
    expect((await call(notifyRoute, {})).code).toBe(400);
    expect(await call(notifyRoute, { signedPayload: notification(chain, 'TEST') })).toEqual({ code: 200, body: { ok: true, test: true } });

    const tx = trialPayload();
    await call(verifyRoute, { jws: chain.sign(tx) }, { authorization: 'Bearer ann' });
    const refund = notification(chain, 'REFUND', { tx: { ...tx, revocationDate: Date.now() } });
    expect(await call(notifyRoute, { signedPayload: refund })).toEqual({ code: 200, body: { ok: true } });
    expect(db.docs['entitlements/ann']).toMatchObject({ pro: false, state: 'refunded' });
    expect(await call(notifyRoute, { signedPayload: refund })).toEqual({ code: 200, body: { ok: true, already: true } });
  });

  it('a Production notice without APPLE_APP_ID is 503 so Apple retries later', async () => {
    const out = await call(notifyRoute, { signedPayload: notification(chain, 'TEST', { environment: 'Production' }) });
    expect(out.code).toBe(503);
  });
});
