// "AI in a loop all night" (security pass, 2026-12-18): what actually stops
// one account, or many guests, from running Mapr up. The real gate
// (aiGuard.js -> usageQuota.js -> spendCap.js) runs against the in-memory
// Firestore (fakeDb), with the Anthropic API mocked: no real call is made.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

const h = vi.hoisted(() => ({ account: null, db: null, usage: { input_tokens: 1, output_tokens: 1 }, calls: 0 }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminDb: () => {
    if (!h.db) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set.');
    return h.db;
  },
}));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => h.account }));
vi.mock('./_lib/appCheck.js', async (orig) => ({ ...(await orig()), appCheckGate: async () => true }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (fn) => fn }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async () => {
        h.calls += 1;
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply: 'Try the Wynwood Walls.', stops: [] }) }], usage: h.usage };
      },
    };
  },
}));

const { default: handler } = await import('./plan-ai.js');
const { resetRateLimitsForTests } = await import('./_lib/rateLimit.js');
const { resetGlobalCacheForTests, QUOTA_COLLECTION, takeDailyQuota } = await import('./_lib/usageQuota.js');
const { guardAiRequest } = await import('./_lib/aiGuard.js');
const { MAPR_SPEND_BREAK, SPEND_COLLECTION } = await import('./_lib/spendCap.js');

// 9 AM Pacific, on a 10-minute boundary (the burst windows are fixed).
const T0 = Date.parse('2026-12-18T17:00:00Z');
const DAY = '2026-12-18';
const TEN_MIN = 10 * 60 * 1000;
const ACCOUNT = { uid: 'looper', isAnonymous: false };
const spendSum = (field) =>
  Object.entries(h.db.docs)
    .filter(([k]) => k.startsWith(`${SPEND_COLLECTION}/${DAY}_`))
    .reduce((sum, [, d]) => sum + (d[field] || 0), 0);
const GUEST = { uid: 'guest1', isAnonymous: true, signInProvider: 'anonymous' };

async function ask() {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader() {} };
  await handler({ method: 'POST', headers: { 'x-forwarded-for': '9.9.9.9' }, body: { messages: [{ role: 'user', content: 'hi' }] } }, res);
  return res;
}

// One account calling Mapr over and over. Every call is a cold start (the
// in-memory limiter is emptied first), so only the Firestore counts can stop
// it. Returns how many got a reply and the first refusal of each kind.
async function loop({ perWindow = 12, windows = 40 } = {}) {
  let through = 0;
  const burstRefusals = [];
  for (let w = 0; w < windows; w++) {
    vi.setSystemTime(T0 + w * TEN_MIN);
    for (let i = 0; i < perWindow; i++) {
      resetRateLimitsForTests();
      const r = await ask();
      if (r.code === 200) through += 1;
      else if (r.body.code === 'daily-limit') return { through, daily: r, burstRefusals, window: w };
      else burstRefusals.push(r);
    }
  }
  return { through, daily: null, burstRefusals };
}

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = 'test';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  resetRateLimitsForTests();
  resetGlobalCacheForTests();
  h.db = fakeDb({}, { serialTransactions: true });
  h.account = ACCOUNT;
  h.usage = { input_tokens: 1, output_tokens: 1 };
  h.calls = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete process.env.AI_DAILY_SPEND_CAP_USD;
});

describe('Mapr in a loop (one account, every call a cold start)', () => {
  it('the shared burst limit lets exactly 10 per 10 minutes through, then the daily cap stops it at exactly 150', async () => {
    const out = await loop();
    // 15 windows of 10, then the 151st call is refused for the day.
    expect(out.through).toBe(150);
    expect(h.calls).toBe(150);
    expect(out.window).toBe(15);
    // 2 refused per full window (calls 11 and 12), in plain words.
    expect(out.burstRefusals).toHaveLength(30);
    expect(out.burstRefusals[0].code).toBe(429);
    expect(out.burstRefusals[0].body).toEqual({ error: 'Too many requests in a row — take a short break and try again.' });
    expect(out.daily.code).toBe(429);
    expect(out.daily.body).toEqual({ code: 'daily-limit', reason: 'user', error: "You've hit today's limit for mapr. It resets at midnight Pacific time." });
    expect(h.db.docs[`${QUOTA_COLLECTION}/${DAY}_ai-plan_uid-looper`].count).toBe(150);
  });

  it('a guest gets the guest cap: 15 a day', async () => {
    h.account = GUEST;
    const out = await loop();
    expect(out.through).toBe(15);
    expect(h.calls).toBe(15);
    expect(out.daily.body).toMatchObject({ code: 'daily-limit', reason: 'user' });
  });

  it('the next Pacific day starts over', async () => {
    h.db.docs[`${QUOTA_COLLECTION}/${DAY}_ai-plan_uid-looper`] = { count: 150 };
    expect((await ask()).body).toMatchObject({ code: 'daily-limit', reason: 'user' });
    vi.setSystemTime(T0 + 24 * 60 * 60 * 1000);
    expect((await ask()).code).toBe(200);
  });
});

describe('Mapr calls in parallel', () => {
  it('100 at once with 7 left today: exactly 7 get through', async () => {
    h.db.docs[`${QUOTA_COLLECTION}/${DAY}_ai-plan_uid-looper`] = { count: 143 };
    const out = await Promise.all(Array.from({ length: 100 }, () => ask()));
    const ok = out.filter((r) => r.code === 200);
    expect(ok).toHaveLength(7);
    expect(h.calls).toBe(7);
    // The rest: the burst limit (10 in this window) or the daily cap.
    expect(out.filter((r) => r.body?.code === 'daily-limit' && r.body.reason === 'user')).toHaveLength(3);
    expect(out.filter((r) => r.code === 429 && !r.body.code)).toHaveLength(90);
    expect(h.db.docs[`${QUOTA_COLLECTION}/${DAY}_ai-plan_uid-looper`].count).toBe(150);
  });
});

describe('daily dollar breaker', () => {
  it('stops Mapr at the cap with a plain-words reply, and every other AI feature with its own message', async () => {
    process.env.AI_DAILY_SPEND_CAP_USD = '1';
    // 40 web searches a reply: $0.40 each whatever the model.
    h.usage = { input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 40 } };
    const replies = [];
    for (let i = 0; i < 4; i++) replies.push(await ask());
    // $0, $0.40, $0.80 before calls 1-3; $1.20 >= $1 before call 4.
    expect(replies.slice(0, 3).map((r) => r.body.reply)).toEqual(Array(3).fill('Try the Wynwood Walls.'));
    expect(replies[3].code).toBe(200);
    expect(replies[3].body).toEqual({ reply: MAPR_SPEND_BREAK, stops: [], quickReplies: [], actions: [] });
    expect(MAPR_SPEND_BREAK).toBe("Mapr's taking a break for the rest of today. Try again tomorrow.");
    expect(h.calls).toBe(3);
    // Spent before the model was asked: not counted against the account.
    expect(h.db.docs[`${QUOTA_COLLECTION}/${DAY}_ai-plan_uid-looper`].count).toBe(3);
    await new Promise((r) => setTimeout(r, 0));
    expect(spendSum('aiUsd')).toBeCloseTo(1.2, 6);

    const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    expect(await guardAiRequest({ headers: {} }, res, { key: 'smart-search', limit: 40, windowMs: TEN_MIN })).toBeNull();
    expect(res.code).toBe(429);
    expect(res.body).toEqual({ code: 'daily-limit', reason: 'global', error: 'Mapr is paused for everyone for the rest of today. Try again tomorrow.' });
  });

  it('reads the spend another instance wrote', async () => {
    h.db.docs[`${SPEND_COLLECTION}/${DAY}_3`] = { aiUsd: 120 };
    h.db.docs[`${SPEND_COLLECTION}/${DAY}_7`] = { aiUsd: 80 };
    expect((await ask()).body.reply).toBe(MAPR_SPEND_BREAK);
    expect(h.calls).toBe(0);
  });
});

describe('Firestore down', () => {
  it('refuses Mapr with the plain message and never calls the model', async () => {
    h.db = null;
    const r = await ask();
    expect(r.code).toBe(429);
    expect(r.body).toEqual({ code: 'daily-limit', reason: 'unavailable', error: "Mapr isn't available right now. Try again in a few minutes." });
    expect(h.calls).toBe(0);
  });

  it('refuses when only the spend doc cannot be read', async () => {
    const db = h.db;
    const collection = db.collection;
    db.collection = (name) => {
      const c = collection(name);
      if (name !== SPEND_COLLECTION) return c;
      return { ...c, doc: (id) => ({ ...c.doc(id), get: async () => { throw new Error('unavailable'); } }) };
    };
    db.getAll = async (...refs) => Promise.all(refs.map((r) => r.get()));
    expect((await ask()).body).toMatchObject({ code: 'daily-limit', reason: 'unavailable' });
    expect(h.calls).toBe(0);
    // Photos and the Google ratings still fail open (usageQuota.test.js pins it).
    expect(await takeDailyQuota('google-photos', { uid: 'u1', db, now: T0 })).toEqual({ ok: true });
  });
});
