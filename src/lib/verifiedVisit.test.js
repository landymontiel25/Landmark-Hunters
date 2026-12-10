import { describe, it, expect, vi, beforeEach } from 'vitest';

let headers = { Authorization: 'Bearer t' };
vi.mock('./apiAuth', () => ({ authHeaders: async () => headers }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));

const { requestVerifiedVisitStamp } = await import('./verifiedVisit');

const ok = (body) => vi.fn(async () => ({ ok: true, json: async () => body }));

beforeEach(() => {
  headers = { Authorization: 'Bearer t' };
});

describe('requestVerifiedVisitStamp', () => {
  it('posts the landmark id with the ID token and returns the answer', async () => {
    const fetchImpl = ok({ ok: true, verifiedVisit: true });
    expect(await requestVerifiedVisitStamp('bell', { fetchImpl })).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/review-verified-visit');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ landmarkId: 'bell' });
    expect(init.headers.Authorization).toBe('Bearer t');
    expect(await requestVerifiedVisitStamp('bell', { fetchImpl: ok({ ok: true, verifiedVisit: false }) })).toBe(false);
  });

  it('resolves null (never throws) on a server error, a network error, no id or no sign-in', async () => {
    expect(await requestVerifiedVisitStamp('bell', { fetchImpl: vi.fn(async () => ({ ok: false })) })).toBe(null);
    expect(await requestVerifiedVisitStamp('bell', { fetchImpl: vi.fn(async () => { throw new Error('offline'); }) })).toBe(null);
    expect(await requestVerifiedVisitStamp('bell', { fetchImpl: ok({}) })).toBe(null);
    expect(await requestVerifiedVisitStamp(null, { fetchImpl: ok({ verifiedVisit: true }) })).toBe(null);
    headers = {};
    const fetchImpl = ok({ verifiedVisit: true });
    expect(await requestVerifiedVisitStamp('bell', { fetchImpl })).toBe(null);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
