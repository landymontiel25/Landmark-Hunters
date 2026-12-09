import { describe, it, expect, vi } from 'vitest';

vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => true }));
const auth = vi.hoisted(() => ({ caller: { uid: 'u', emailVerified: true, isAnonymous: false } }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => auth.caller }));
vi.mock('./_lib/enrichLandmark.js', () => ({ enrichLandmark: vi.fn(), reverseGeocode: async () => '' }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));
vi.mock('@anthropic-ai/sdk', () => ({ default: class {} }));

const { default: handler } = await import('./verify-landmark.js');

async function call(body) {
  let status;
  let json;
  const res = {
    status(s) {
      status = s;
      return this;
    },
    json(j) {
      json = j;
    },
  };
  await handler({ method: 'POST', body }, res);
  return { status, json };
}

describe('verify-landmark coordinates', () => {
  it('rejects null/missing coordinates instead of treating them as 0', async () => {
    expect((await call({ name: 'X', lat: null, lng: null })).status).toBe(400);
    expect((await call({ name: 'X', lat: '', lng: '' })).status).toBe(400);
  });
  it('rejects out-of-range coordinates with a clear message', async () => {
    const r = await call({ name: 'X', lat: 123, lng: 10 });
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/location/i);
    expect((await call({ name: 'X', lat: 10, lng: 400 })).status).toBe(400);
  });
  it('accepts valid coordinates', async () => {
    expect((await call({ name: 'X', lat: 40, lng: -75 })).status).toBe(200);
  });
});

describe('verify-landmark accounts (owner, 2026-12-09)', () => {
  it('lets a signed-in account with an unverified email add a landmark; refuses a guest', async () => {
    auth.caller = { uid: 'u', emailVerified: false, isAnonymous: false };
    expect((await call({ name: 'X', lat: 40, lng: -75 })).status).toBe(200);
    auth.caller = { uid: 'g', emailVerified: false, isAnonymous: true };
    expect(await call({ name: 'X', lat: 40, lng: -75 })).toEqual({ status: 403, json: { error: 'Sign up first.', code: 'guest' } });
    auth.caller = null;
    expect((await call({ name: 'X', lat: 40, lng: -75 })).status).toBe(401);
    auth.caller = { uid: 'u', emailVerified: true, isAnonymous: false };
  });
});

describe('verify-landmark input checks (security pass item 5)', () => {
  it('refuses HTML tags in the name or facts', async () => {
    expect((await call({ name: '<script>alert(1)</script>', lat: 25.7, lng: -80.2 })).status).toBe(400);
    expect((await call({ name: 'Nice spot', lat: 25.7, lng: -80.2, userFacts: ['ok', '<img src=x onerror=alert(1)>'] })).status).toBe(400);
  });
  it('refuses a photo over ~3 MB and any non-image data URL', async () => {
    const big = `data:image/jpeg;base64,${'A'.repeat(6 * 1024 * 1024)}`;
    expect((await call({ name: 'Nice spot', lat: 25.7, lng: -80.2, imageDataUrl: big })).status).toBe(413);
    expect((await call({ name: 'Nice spot', lat: 25.7, lng: -80.2, imageDataUrl: 'data:text/html;base64,PHNjcmlwdD4=' })).status).toBe(400);
  });
});
