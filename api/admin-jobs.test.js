import { describe, it, expect, vi, beforeEach } from 'vitest';

const runDaily = vi.fn(async () => ({ date: 'd' }));
const runWeekly = vi.fn(async () => ({ ncf: { action: 'promoted' } }));
const backfill = vi.fn(async () => ({ done: true }));
vi.mock('./_lib/maprNightly.js', () => ({ runDaily: (...a) => runDaily(...a), runWeekly: (...a) => runWeekly(...a) }));
vi.mock('./_lib/statsData.js', () => ({ loadStatsData: async () => ({}) }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));
vi.mock('./_lib/createdAtBackfill.js', () => ({ backfillCreatedAt: (...a) => backfill(...a) }));
vi.mock('./_lib/photoBackfill.js', () => ({ runPhotoBackfill: async () => ({ batch: 1 }) }));
const cityArrivals = vi.fn(async () => ({ open: 2, matched: 1, notified: 1, pushed: 1 }));
vi.mock('./_lib/cityArrivals.js', () => ({ runCityArrivals: (...a) => cityArrivals(...a) }));
const privateBackfill = vi.fn(async () => ({ checked: 3, moved: 2, failed: 0, stoppedEarly: false }));
vi.mock('./_lib/privateProfileBackfill.js', () => ({ backfillPrivateProfiles: (...a) => privateBackfill(...a) }));
const reportsQueue = vi.fn(async () => ({ rows: [{ key: 'review:a_b' }] }));
const decideReport = vi.fn(async () => ({ status: 200, body: { ok: true, closed: 1 } }));
vi.mock('./_lib/moderationQueue.js', () => ({ reportsQueue: (...a) => reportsQueue(...a), decideReport: (...a) => decideReport(...a), closeTipReports: async () => 0 }));
const fakeAuth = vi.hoisted(() => ({ disableUser: async () => true }));
const deleteOnRequest = vi.fn(async () => ({ status: 200, body: { ok: true, failed: 0, authDeleted: true, auditId: 'a1' } }));
vi.mock('./_lib/adminAccountDelete.js', () => ({ deleteAccountOnRequest: (...a) => deleteOnRequest(...a) }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => ({}), adminAuth: async () => fakeAuth, adminBucket: async () => ({ name: 'b' }), SERVICE_ACCOUNT_MISSING: 'FIREBASE_SERVICE_ACCOUNT is not set' }));
const { default: handler, secretOk, ADMIN_JOBS_FAILURES } = await import('./admin-jobs.js');
const { resetRateLimitsForTests } = await import('./_lib/rateLimit.js');

const call = async (headers, body, method = 'POST') => {
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method, headers, body }, res);
  return res;
};

describe('api/admin-jobs (server to server from the admin dashboard)', () => {
  beforeEach(() => {
    process.env.ADMIN_JOBS_SECRET = 's3cret';
    vi.clearAllMocks();
    resetRateLimitsForTests();
  });

  it('is closed without the secret, and 503 when none is configured', async () => {
    expect((await call({}, { action: 'mapr-run' })).code).toBe(401);
    expect((await call({ authorization: 'Bearer wrong!' }, { action: 'mapr-run' })).code).toBe(401);
    delete process.env.ADMIN_JOBS_SECRET;
    expect((await call({ authorization: 'Bearer s3cret' }, { action: 'mapr-run' })).code).toBe(503);
  });

  it('serves the moderation queue and its decisions (docs/moderation.md); only eject gets the Auth helper', async () => {
    const auth = { authorization: 'Bearer s3cret' };
    const q = await call(auth, { action: 'reports-queue' });
    expect(q.code).toBe(200);
    expect(q.body).toEqual({ rows: [{ key: 'review:a_b' }] });
    const d = await call(auth, { action: 'report-decide', kind: 'review', targetId: 'a_b', decision: 'remove' });
    expect(d.code).toBe(200);
    expect(decideReport).toHaveBeenLastCalledWith({}, { kind: 'review', targetId: 'a_b', decision: 'remove' }, { auth: null });
    await call(auth, { action: 'report-decide', kind: 'profile', targetId: 'u1', decision: 'eject' });
    expect(decideReport).toHaveBeenLastCalledWith({}, { kind: 'profile', targetId: 'u1', decision: 'eject' }, { auth: fakeAuth });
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

  it('runs city arrivals on demand and returns only counts', async () => {
    const r = await call({ authorization: 'Bearer s3cret' }, { action: 'city-arrivals' });
    expect(r.code).toBe(200);
    expect(r.body).toEqual({ ok: true, open: 2, matched: 1, notified: 1, pushed: 1 });
    expect(cityArrivals).toHaveBeenCalledOnce();
    expect((await call({}, { action: 'city-arrivals' })).code).toBe(401);
  });

  it('moves old public profiles\' private fields on demand (attack 13) and returns only counts', async () => {
    const r = await call({ authorization: 'Bearer s3cret' }, { action: 'private-profile-backfill' });
    expect(r.code).toBe(200);
    expect(r.body).toEqual({ ok: true, checked: 3, moved: 2, failed: 0, stoppedEarly: false });
    expect(privateBackfill).toHaveBeenCalledOnce();
    expect(privateBackfill.mock.calls[0][1]).toEqual({ timeBudgetMs: 45_000 });
    expect((await call({}, { action: 'private-profile-backfill' })).code).toBe(401);
  });

  it('answers 400 JSON for a body that is not JSON', async () => {
    const auth = { authorization: 'Bearer s3cret' };
    const r = await call(auth, '{not json');
    expect(r.code).toBe(400);
    expect(r.body).toEqual({ error: 'Body must be JSON.' });
    expect((await call(auth, 'null')).code).toBe(400); // parsed, but no action
    expect((await call(auth, '{"action":"backfill"}')).body).toEqual({ done: true });
  });

  it('answers a failed job with a generic message and logs the detail', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    runDaily.mockRejectedValueOnce(new Error('secret path users/x'));
    const r = await call({ authorization: 'Bearer s3cret' }, { action: 'refresh' });
    expect(r.code).toBe(500);
    expect(r.body).toEqual({ error: 'The job failed. See the server logs.' });
    expect(JSON.stringify(r.body)).not.toContain('users/x');
    expect(log).toHaveBeenCalledWith('admin-jobs failed:', 'secret path users/x');
    log.mockRestore();
  });

  it('compares the secret in constant time and rejects other shapes', () => {
    expect(secretOk('Bearer abc', 'abc')).toBe(true);
    expect(secretOk('Bearer abd', 'abc')).toBe(false);
    expect(secretOk('Bearer abcd', 'abc')).toBe(false);
    expect(secretOk(undefined, 'abc')).toBe(false);
    expect(secretOk('Bearer ', '')).toBe(false);
  });

  it('blocks an IP after 20 wrong secrets (429 JSON, even with the right one next), leaving other IPs alone', async () => {
    const guesser = { 'x-forwarded-for': '203.0.113.7', authorization: 'Bearer guess' };
    for (let i = 0; i < ADMIN_JOBS_FAILURES.limit; i++) expect((await call(guesser, { action: 'refresh' })).code).toBe(401);
    const blocked = await call({ ...guesser, authorization: 'Bearer s3cret' }, { action: 'refresh' });
    expect(blocked.code).toBe(429);
    expect(blocked.body).toEqual({ error: expect.stringMatching(/too many failed attempts/i) });
    expect(runDaily).not.toHaveBeenCalled();
    expect((await call({ 'x-forwarded-for': '198.51.100.2', authorization: 'Bearer s3cret' }, { action: 'refresh' })).code).toBe(200);
  });

  it('never counts a right secret: the dashboard can call as often as it likes', async () => {
    const dashboard = { 'x-forwarded-for': '198.51.100.9', authorization: 'Bearer s3cret' };
    for (let i = 0; i < 200; i++) expect((await call(dashboard, { action: 'refresh' })).code).toBe(200);
    for (let i = 0; i < ADMIN_JOBS_FAILURES.limit - 1; i++) await call({ ...dashboard, authorization: 'Bearer nope' }, { action: 'refresh' });
    expect((await call(dashboard, { action: 'refresh' })).code).toBe(200);
    expect(ADMIN_JOBS_FAILURES).toEqual({ limit: 20, windowMs: 10 * 60 * 1000 });
  });

  it('delete-account-on-request: refused without the admin secret, else passes only its fields on', async () => {
    const body = { action: 'delete-account-on-request', target: 'a@b.co', confirm: 'a@b.co', reason: 'email request', extra: 'x' };
    expect((await call({}, body)).code).toBe(401);
    expect((await call({ authorization: 'Bearer wrong!' }, body)).code).toBe(401);
    expect(deleteOnRequest).not.toHaveBeenCalled();
    const r = await call({ authorization: 'Bearer s3cret' }, body);
    expect(r.code).toBe(200);
    expect(r.body).toEqual({ ok: true, failed: 0, authDeleted: true, auditId: 'a1' });
    const [, , fields, opts] = deleteOnRequest.mock.calls[0];
    expect(fields).toEqual({ target: 'a@b.co', confirm: 'a@b.co', reason: 'email request' });
    expect(opts.bucket).toEqual({ name: 'b' });
  });
});
