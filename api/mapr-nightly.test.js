import { describe, it, expect, vi, beforeEach } from 'vitest';

const runDaily = vi.fn(async () => ({ date: '2026-10-04' }));
const runWeekly = vi.fn(async () => ({ ncf: { action: 'promoted' } }));
vi.mock('./_lib/maprNightly.js', () => ({ runDaily: (...a) => runDaily(...a), runWeekly: (...a) => runWeekly(...a) }));
vi.mock('./_lib/statsData.js', () => ({ loadStatsData: async () => ({ truncated: [] }) }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => ({}), adminAuth: async () => ({}), adminBucket: async () => null, SERVICE_ACCOUNT_MISSING: 'FIREBASE_SERVICE_ACCOUNT is not set' }));
const backfill = vi.fn(async () => ({ checked: 0, moved: 0 }));
const sweep = vi.fn(async () => ({ checked: 0, wiped: 0, withErrors: 0 }));
vi.mock('./_lib/privateProfileBackfill.js', () => ({ backfillPrivateProfiles: (...a) => backfill(...a) }));
vi.mock('./_lib/accountWipe.js', () => ({ sweepDeletedAccounts: (...a) => sweep(...a) }));
const { default: handler, CRON_FAILURES } = await import('./mapr-nightly.js');
const { resetRateLimitsForTests } = await import('./_lib/rateLimit.js');

function call(headers = {}, query = {}) {
  const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  return handler({ method: 'GET', headers, query }, res).then(() => res);
}

describe('api/mapr-nightly', () => {
  beforeEach(() => {
    runDaily.mockClear();
    runWeekly.mockClear();
    resetRateLimitsForTests();
    process.env.CRON_SECRET = 'sekret';
  });

  it('refuses without the cron secret', async () => {
    expect((await call()).code).toBe(401);
    delete process.env.CRON_SECRET;
    expect((await call({ authorization: 'Bearer sekret' })).code).toBe(503);
  });

  it('runs the daily part every night and the weekly part on Mondays or ?weekly=1', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-06T00:23:00Z')); // Tuesday
    let r = await call({ authorization: 'Bearer sekret' });
    expect(r.code).toBe(200);
    expect(runDaily).toHaveBeenCalledOnce();
    expect(runWeekly).not.toHaveBeenCalled();
    r = await call({ authorization: 'Bearer sekret' }, { weekly: '1' });
    expect(runWeekly).toHaveBeenCalledOnce();
    vi.setSystemTime(new Date('2026-10-05T00:23:00Z')); // Monday
    await call({ authorization: 'Bearer sekret' });
    expect(runWeekly).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('still runs the daily report when the weekly models fail', async () => {
    runWeekly.mockImplementationOnce(async () => { throw new Error('training blew up'); });
    const r = await call({ authorization: 'Bearer sekret' }, { weekly: '1' });
    expect(runDaily).toHaveBeenCalledOnce();
    expect(r.code).toBe(500);
    expect(r.body.daily).toEqual({ date: '2026-10-04' });
  });

  it('blocks an IP after 20 wrong secrets (429 JSON, even with the right one next), leaving other IPs alone', async () => {
    const guesser = { 'x-forwarded-for': '203.0.113.8', authorization: 'Bearer guess' };
    for (let i = 0; i < CRON_FAILURES.limit; i++) expect((await call(guesser)).code).toBe(401);
    const blocked = await call({ ...guesser, authorization: 'Bearer sekret' });
    expect(blocked.code).toBe(429);
    expect(blocked.body.error).toMatch(/too many failed attempts/i);
    expect(runDaily).not.toHaveBeenCalled();
    expect((await call({ 'x-forwarded-for': '198.51.100.3', authorization: 'Bearer sekret' })).code).toBe(200);
    expect(CRON_FAILURES).toEqual({ limit: 20, windowMs: 10 * 60 * 1000 });
  });

  it('never counts a right secret', async () => {
    const cron = { 'x-forwarded-for': '198.51.100.10', authorization: 'Bearer sekret' };
    for (let i = 0; i < 50; i++) expect((await call(cron)).code).toBe(200);
  });

  it('keeps error text from the backfill and sweep out of the response, in the logs', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    backfill.mockRejectedValueOnce(new Error('secret path users/x'));
    sweep.mockRejectedValueOnce(new Error('secret path mapr_chats/y'));
    const r = await call({ authorization: 'Bearer sekret' });
    expect(r.code).toBe(200);
    expect(r.body.privacy).toEqual({ failed: true });
    expect(r.body.deletedAccounts).toEqual({ failed: true });
    expect(JSON.stringify(r.body)).not.toContain('secret path');
    expect(log).toHaveBeenCalledWith('private profile backfill failed:', 'secret path users/x');
    expect(log).toHaveBeenCalledWith('deleted account sweep failed:', 'secret path mapr_chats/y');
    log.mockRestore();
  });
});
