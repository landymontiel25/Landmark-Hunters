import { describe, it, expect, vi, beforeEach } from 'vitest';

const runDaily = vi.fn(async () => ({ date: 'd' }));
const runWeekly = vi.fn(async () => ({ ncf: { action: 'promoted' } }));
const backfill = vi.fn(async () => ({ done: true }));
vi.mock('./_lib/maprNightly.js', () => ({ runDaily: (...a) => runDaily(...a), runWeekly: (...a) => runWeekly(...a) }));
vi.mock('./_lib/statsData.js', () => ({ loadStatsData: async () => ({}) }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));
vi.mock('./_lib/createdAtBackfill.js', () => ({ backfillCreatedAt: (...a) => backfill(...a) }));
vi.mock('./_lib/photoBackfill.js', () => ({ runPhotoBackfill: async () => ({ batch: 1 }) }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => ({}), adminAuth: async () => ({}), SERVICE_ACCOUNT_MISSING: 'FIREBASE_SERVICE_ACCOUNT is not set' }));
const { default: handler, secretOk, ADMIN_JOBS_BURST } = await import('./admin-jobs.js');

const call = async (headers, body, method = 'POST') => {
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method, headers, body }, res);
  return res;
};

describe('api/admin-jobs (server to server from the admin dashboard)', () => {
  beforeEach(() => {
    process.env.ADMIN_JOBS_SECRET = 's3cret';
    vi.clearAllMocks();
  });

  it('is closed without the secret, and 503 when none is configured', async () => {
    expect((await call({}, { action: 'mapr-run' })).code).toBe(401);
    expect((await call({ authorization: 'Bearer wrong!' }, { action: 'mapr-run' })).code).toBe(401);
    delete process.env.ADMIN_JOBS_SECRET;
    expect((await call({ authorization: 'Bearer s3cret' }, { action: 'mapr-run' })).code).toBe(503);
  });

  it('runs each action with the secret', async () => {
    const auth = { authorization: 'Bearer s3cret' };
    expect((await call(auth, { action: 'mapr-run' })).body).toMatchObject({ ok: true });
    expect(runWeekly).toHaveBeenCalledOnce();
    expect(runDaily).toHaveBeenCalledOnce();
    expect((await call(auth, { action: 'backfill' })).body).toEqual({ done: true });
    runDaily.mockClear();
    runWeekly.mockClear();
    expect((await call(auth, { action: 'refresh' })).body).toMatchObject({ ok: true });
    expect(runWeekly).not.toHaveBeenCalled();
    const [, opts] = runDaily.mock.calls[0];
    expect(await opts.slack('x')).toEqual({ posted: false, skipped: true });
    expect((await call(auth, { action: 'nope' })).code).toBe(400);
    expect((await call(auth, {}, 'GET')).code).toBe(405);
  });

  it('answers 400 JSON for a body that is not JSON', async () => {
    const auth = { authorization: 'Bearer s3cret' };
    const r = await call(auth, '{not json');
    expect(r.code).toBe(400);
    expect(r.body).toEqual({ error: 'Body must be JSON.' });
    expect((await call(auth, 'null')).code).toBe(400); // parsed, but no action
    expect((await call(auth, '{"action":"backfill"}')).body).toEqual({ done: true });
  });

  it('compares the secret in constant time and rejects other shapes', () => {
    expect(secretOk('Bearer abc', 'abc')).toBe(true);
    expect(secretOk('Bearer abd', 'abc')).toBe(false);
    expect(secretOk('Bearer abcd', 'abc')).toBe(false);
    expect(secretOk(undefined, 'abc')).toBe(false);
    expect(secretOk('Bearer ', '')).toBe(false);
  });

  it('throttles each IP before the secret is compared (429 JSON), leaving other IPs alone', async () => {
    const guesser = { 'x-forwarded-for': '203.0.113.7', authorization: 'Bearer guess' };
    for (let i = 0; i < ADMIN_JOBS_BURST.limit; i++) expect((await call(guesser, { action: 'refresh' })).code).toBe(401);
    const blocked = await call({ ...guesser, authorization: 'Bearer s3cret' }, { action: 'refresh' });
    expect(blocked.code).toBe(429);
    expect(blocked.body).toEqual({ error: expect.stringMatching(/too many requests/i) });
    expect(runDaily).not.toHaveBeenCalled();
    expect((await call({ 'x-forwarded-for': '198.51.100.2', authorization: 'Bearer s3cret' }, { action: 'refresh' })).code).toBe(200);
  });

  it('allows well over the dashboard auto-refresh (2 per 10 minutes per tab)', () => {
    expect(ADMIN_JOBS_BURST).toEqual({ limit: 120, windowMs: 10 * 60 * 1000 });
  });
});
