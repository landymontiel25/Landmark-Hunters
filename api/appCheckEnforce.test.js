// APP_CHECK_MODE=enforce, end to end through the real routes
// (docs/app-check.md): every Google-billed route and every AI route answers
// a request with no X-Firebase-AppCheck header with 401
// { code: 'app-check-failed', reason: 'app-check-required' } before it
// signs anyone in, counts a quota, or calls Google or a model. The gate's
// own cases (monitor, off, a valid token, the log line) are in
// api/_lib/appCheck.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

let db;
const quota = vi.fn(async () => ({ ok: true }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath, Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) } }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db, adminBucket: async () => ({}), adminMessaging: () => ({}), adminAuth: () => ({}) }));
vi.mock('./_lib/usageQuota.js', async (orig) => ({ ...(await orig()), takeDailyQuota: (...a) => quota(...a) }));
vi.mock('./_lib/placePacks.js', async (orig) => ({ ...(await orig()), ensureServerPlacePacks: async () => {} }));
// Signed in as a Test tab account, so mapr-health reaches its live check;
// the other routes check App Check before the sign-in.
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => ({ uid: 'u1', email: 'tester@example.com', emailVerified: true, isAnonymous: false }) }));
vi.mock('./_lib/testAccess.js', async (orig) => ({ ...(await orig()), testAccessAllowed: () => true }));

// [route, method, request fields]: a well-formed request, so the App Check
// gate is what answers (the same inputs as api/billedRoutes.test.js).
const BILLED = [
  ['directions', 'POST', { body: { origin: { lat: 39.9, lng: -75.1 }, destination: { lat: 39.95, lng: -75.15 } } }],
  ['place-photo', 'GET', { query: { name: 'Liberty Bell', lat: '39.9496', lng: '-75.1503' } }],
  ['places-autocomplete', 'POST', { body: { input: 'Liberty' } }],
  ['places-details', 'GET', { query: { placeId: 'ChIJabc' } }],
  ['places-nearby', 'POST', { body: { lat: 39.9, lng: -75.1 } }],
  ['travel-distances', 'POST', { body: { origin: { lat: 25.7, lng: -80.2 }, mode: 'car', places: [{ id: 'a', lat: 25.8, lng: -80.1 }] } }],
];
const AI = ['classify-interest', 'guide-analyze', 'landmark-ratings', 'mapr-health', 'pick-reasons', 'plan-ai', 'smart-search', 'verify-landmark', 'why-go'].map((r) => [
  r,
  'POST',
  { body: { live: true, message: 'hi' } },
]);

const realFetch = globalThis.fetch;
const savedMode = process.env.APP_CHECK_MODE;
let outCalls;
let warn;
beforeEach(() => {
  db = fakeDb();
  quota.mockClear();
  outCalls = 0;
  globalThis.fetch = vi.fn(async () => {
    outCalls += 1;
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  process.env.APP_CHECK_MODE = 'enforce';
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  process.env.GOOGLE_ROUTES_API_KEY = 'k';
  process.env.ANTHROPIC_API_KEY = 'k';
  process.env.MODEL_API_KEY = 'k';
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  globalThis.fetch = realFetch;
  if (savedMode === undefined) delete process.env.APP_CHECK_MODE;
  else process.env.APP_CHECK_MODE = savedMode;
  vi.restoreAllMocks();
});

async function call(route, method, input, headers = {}) {
  const { default: handler } = await import(/* @vite-ignore */ new URL(`./${route}.js`, import.meta.url).href);
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), send: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, query: {}, body: {}, ...input, headers: { 'x-forwarded-for': '10.7.0.1', authorization: 'Bearer t', ...headers } }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
}

describe('APP_CHECK_MODE=enforce on the billed and AI routes', () => {
  it.each([...BILLED, ...AI])('%s: no App Check token gets 401 app-check-required, nothing spent', async (route, method, input) => {
    const { code, body } = await call(route, method, input, { origin: 'capacitor://localhost' });
    expect(code).toBe(401);
    expect(body).toMatchObject({ code: 'app-check-failed', reason: 'app-check-required' });
    expect(typeof body.error).toBe('string');
    expect(quota).not.toHaveBeenCalled();
    expect(outCalls).toBe(0);
    const line = JSON.parse(warn.mock.calls.map((c) => c[0]).find((l) => String(l).includes('"app_check"')));
    expect(line).toMatchObject({ type: 'app_check', mode: 'enforce', outcome: 'missing', platform: 'ios-app' });
  });

  it('a forged token is refused as invalid, not missing', async () => {
    const { code, body } = await call('places-autocomplete', 'POST', { body: { input: 'Liberty' } }, { 'x-firebase-appcheck': 'not.a.token' });
    expect(code).toBe(401);
    expect(body.reason).toBe('app-check-invalid');
    expect(outCalls).toBe(0);
  });
});
