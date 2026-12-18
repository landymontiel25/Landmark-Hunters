// The six Google-billed routes (security pass, attack 9, 2026-12-18), run
// end to end through the real billed-request guard (api/_lib/billedGuard.js)
// with Google's fetch mocked:
//   - a browser Origin that isn't ours gets 403 and Google is never called;
//   - signed out is served only because each route names a real signed-out
//     flow (allowSignedOut), and each such call counts twice against the
//     per-IP daily cap (half the cap);
//   - signed in is served and counted once, per account.
// The default with no allowSignedOut (401 "Sign in first.") is tested in
// api/_lib/billedGuard.test.js.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

let db;
const quota = vi.fn(async () => ({ ok: true }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db }));
vi.mock('./_lib/usageQuota.js', async (orig) => ({ ...(await orig()), takeDailyQuota: (...a) => quota(...a) }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({
  ...(await orig()),
  verifyIdToken: async (req) => (req.headers?.authorization === 'Bearer good' ? { uid: 'u1', isAnonymous: false } : null),
}));

const realFetch = globalThis.fetch;
let googleCalls;
let n = 0;

// Each call gets its own IP and its own coordinates, so the in-memory burst
// limiter and travel-distances' answer cache stay out of the way.
const ROUTES = [
  ['places-autocomplete', './places-autocomplete.js', 'POST', 'google-autocomplete', () => ({ body: { input: `Liberty ${n}` } })],
  ['places-details', './places-details.js', 'GET', 'google-details', () => ({ query: { placeId: `ChIJabc${n}` } })],
  ['places-nearby', './places-nearby.js', 'POST', 'google-nearby', () => ({ body: { lat: 39.9 + n / 1000, lng: -75.1 } })],
  ['directions', './directions.js', 'POST', 'google-directions', () => ({ body: { origin: { lat: 39.9, lng: -75.1 }, destination: { lat: 39.95 + n / 1000, lng: -75.15 } } })],
  ['place-photo', './place-photo.js', 'GET', 'google-photos', () => ({ query: { name: `Liberty Bell ${n}`, lat: '39.9496', lng: String(-75.1503 + n / 1000) } })],
  ['travel-distances', './travel-distances.js', 'POST', 'route-distances', () => ({ body: { origin: { lat: 25.7 + n / 100, lng: -80.2 }, mode: 'car', places: [{ id: 'a', lat: 25.8, lng: -80.1 }] } })],
];

async function call(path, method, input, headers = {}) {
  const { default: handler } = await import(path);
  n += 1;
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, query: {}, body: {}, ...input(), headers: { 'x-forwarded-for': `10.9.0.${n % 250}`, ...headers } }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
}

beforeEach(() => {
  db = fakeDb();
  quota.mockClear();
  googleCalls = 0;
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  process.env.GOOGLE_ROUTES_API_KEY = 'k';
  // Any Google call answers an empty 200; only the count matters here.
  globalThis.fetch = vi.fn(async () => {
    googleCalls += 1;
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

describe('the Google-billed routes', () => {
  it.each(ROUTES)('%s: a browser Origin that is not ours gets 403 and no Google call', async (_name, path, method, _scope, input) => {
    for (const headers of [{ origin: 'https://evil.example' }, { origin: 'https://evil.example', authorization: 'Bearer good' }]) {
      expect(await call(path, method, input, headers)).toEqual({ code: 403, body: { error: "Requests from this website aren't allowed.", code: 'bad-origin' } });
    }
    expect(googleCalls).toBe(0);
    expect(quota).not.toHaveBeenCalled();
  });

  it.each(ROUTES)('%s: signed in is served and counted once per account', async (_name, path, method, scope, input) => {
    const { code } = await call(path, method, input, { authorization: 'Bearer good', origin: 'https://landmarkhunters.com' });
    expect([401, 403, 429]).not.toContain(code);
    expect(googleCalls).toBeGreaterThan(0);
    expect(quota.mock.calls).toEqual([[scope, { uid: 'u1', burst: expect.objectContaining({ key: expect.any(String) }) }]]);
  });

  it.each(ROUTES)('%s: signed out is served (a named signed-out flow) at half the per-IP daily cap', async (_name, path, method, scope, input) => {
    const { code } = await call(path, method, input, { origin: 'https://www.landmarkhunters.com' });
    expect([401, 403, 429]).not.toContain(code);
    expect(quota.mock.calls.map((c) => c[0])).toEqual([scope, scope]);
    expect(quota.mock.calls[0][1]).toHaveProperty('ip');
  });

  it.each(ROUTES)('%s: signed out over the per-IP daily cap gets 429 and no Google call', async (_name, path, method, _scope, input) => {
    quota.mockImplementation(async () => ({ ok: false, reason: 'user' }));
    const { code, body } = await call(path, method, input);
    expect(code).toBe(429);
    expect(body).toMatchObject({ code: 'daily-limit' });
    expect(googleCalls).toBe(0);
    quota.mockImplementation(async () => ({ ok: true }));
  });

  it('each route names why it allows signed out, next to the call', () => {
    for (const [, path] of ROUTES) {
      const src = readFileSync(new URL(path, import.meta.url), 'utf8');
      expect(src).toMatch(/allowSignedOut: true/);
      expect(src).toMatch(/Signed out allowed \(/);
    }
  });
});
