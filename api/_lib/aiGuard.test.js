import { describe, it, expect, vi } from 'vitest';

vi.mock('./verifyAuth.js', () => ({ verifyIdToken: async (req) => (req.headers.authorization ? { uid: 'u1' } : null) }));
const { guardAiRequest, AI_QUOTA_SCOPES } = await import('./aiGuard.js');
const { DAILY_QUOTAS } = await import('./usageQuota.js');

function fakeRes() {
  return { code: null, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
const signedIn = { headers: { authorization: 'Bearer t' } };

describe('AI guard', () => {
  it('needs a sign-in', async () => {
    const res = fakeRes();
    expect(await guardAiRequest({ headers: {} }, res, { key: 'plan-ai', limit: 5, windowMs: 1000, quota: async () => ({ ok: true }) })).toBeNull();
    expect(res.code).toBe(401);
  });

  it('counts each call against the route daily quota for that account', async () => {
    const quota = vi.fn(async () => ({ ok: true }));
    expect(await guardAiRequest(signedIn, fakeRes(), { key: 'smart-search', limit: 5, windowMs: 1000, quota })).toEqual({ uid: 'u1' });
    expect(quota).toHaveBeenCalledWith('ai-search', { uid: 'u1', burst: { key: 'smart-search', limit: 5, windowMs: 1000 } });
  });

  it('gives why-go its own daily scope, capped like the pick reasons', async () => {
    const quota = vi.fn(async () => ({ ok: true }));
    expect(await guardAiRequest(signedIn, fakeRes(), { key: 'why-go', limit: 5, windowMs: 1000, quota })).toEqual({ uid: 'u1' });
    expect(quota).toHaveBeenCalledWith('ai-why', expect.objectContaining({ uid: 'u1' }));
    expect(DAILY_QUOTAS['ai-why']).toMatchObject({ user: DAILY_QUOTAS['ai-picks'].user, global: DAILY_QUOTAS['ai-picks'].global });
    expect(DAILY_QUOTAS['ai-why'].anon).toBeUndefined();
  });

  it('maps every AI route to a known daily scope', () => {
    for (const scope of Object.values(AI_QUOTA_SCOPES)) expect(DAILY_QUOTAS[scope]).toBeDefined();
  });

  it('stops the account once the daily quota is used up', async () => {
    const res = fakeRes();
    expect(await guardAiRequest(signedIn, res, { key: 'pick-reasons', limit: 5, windowMs: 1000, quota: async () => ({ ok: false, reason: 'user' }) })).toBeNull();
    expect(res.code).toBe(429);
    expect(res.body).toMatchObject({ code: 'daily-limit', reason: 'user' });
  });
});
