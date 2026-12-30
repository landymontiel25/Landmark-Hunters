import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_EMAILS } from '../src/lib/admins.js';
import { PLAN_AI_FAST_MODEL, PLAN_AI_MODEL } from './_lib/aiModels.js';

// GET/POST /api/mapr-health (owner, 2026-12-29): the Test tab's Mapr
// provider card. Test tab accounts only; the key never leaves the server;
// the live check is one small call with the SDK faked (never real Spark).
const SECRET = 'sk-test-secret';
let caller = null;
let limitedKeys = [];
let diagDoc = null;
let diagFails = false;
const created = [];
let nextReply = null;
vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: (_req, key, opts) => limitedKeys.includes(key) && !!opts }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'ts' } }));
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminDb: () => ({
    collection: () => ({
      doc: () => ({
        get: async () => {
          if (diagFails) throw new Error(`firestore down ${SECRET}`);
          return { exists: !!diagDoc, data: () => diagDoc };
        },
      }),
    }),
  }),
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    constructor(opts) {
      this.opts = opts;
    }
    messages = {
      create: async (req) => {
        created.push({ opts: this.opts, req });
        if (nextReply instanceof Error) throw nextReply;
        return nextReply;
      },
    };
  },
}));
const { default: handler, MAPR_LIVE_LIMIT } = await import('./mapr-health.js');

const call = async (method = 'GET', body = {}) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader: vi.fn(), end: vi.fn() };
  await handler({ method, headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const OWNER = { uid: 'owner', email: ADMIN_EMAILS[0], emailVerified: true };
const THIRD = { uid: 'third', email: 'stranger@example.com', emailVerified: true };

describe('/api/mapr-health', () => {
  let logged;
  beforeEach(() => {
    caller = null;
    limitedKeys = [];
    diagDoc = null;
    diagFails = false;
    created.length = 0;
    nextReply = null;
    logged = [];
    vi.stubEnv('TEST_TAB_EMAILS', '');
    vi.stubEnv('MAPR_PROVIDER', 'spark');
    vi.stubEnv('MODEL_API_KEY', SECRET);
    for (const level of ['info', 'warn', 'error']) vi.spyOn(console, level).mockImplementation((...a) => logged.push(a.join(' ')));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('refuses no sign-in (401), other methods (405), too many tries (429) and a third account (403)', async () => {
    expect((await call()).code).toBe(401);
    caller = OWNER;
    expect((await call('PUT')).code).toBe(405);
    limitedKeys = ['mapr-health'];
    expect((await call()).code).toBe(429);
    limitedKeys = ['mapr-health-live'];
    expect((await call()).code).toBe(200);
    expect((await call('POST', { live: true })).code).toBe(429);
    limitedKeys = [];
    caller = THIRD;
    expect((await call()).code).toBe(403);
    expect((await call('POST', { live: true })).code).toBe(403);
    caller = { ...OWNER, uid: 'fake', emailVerified: false };
    expect((await call()).code).toBe(403);
    expect(created).toEqual([]);
  });

  it('holds the live check to 5 per 10 minutes', () => {
    expect(MAPR_LIVE_LIMIT).toEqual({ limit: 5, windowMs: 10 * 60 * 1000 });
  });

  it('GET reports the provider, model, switch, key presence and the last Spark error, never the key', async () => {
    caller = OWNER;
    diagDoc = { lastError: { status: 400, message: `bad key ${SECRET}`, at: { toDate: () => new Date('2026-12-29T10:00:00Z') }, model: 'muse-spark-1.3' } };
    const { code, body } = await call();
    expect(code).toBe(200);
    expect(body).toEqual({
      provider: 'spark',
      models: ['muse-spark-1.3'],
      rawProviderSet: true,
      keyPresent: true,
      lastSparkError: { status: 400, message: 'bad key [redacted]', at: '2026-12-29T10:00:00.000Z', model: 'muse-spark-1.3' },
      lastSparkSuccessAt: null,
      diagnosticsRead: true,
    });
    expect(JSON.stringify(body)).not.toContain(SECRET);
  });

  it('GET on Claude with no record, and a failed read still answers', async () => {
    caller = OWNER;
    vi.stubEnv('MAPR_PROVIDER', '');
    vi.stubEnv('MODEL_API_KEY', '');
    expect((await call()).body).toMatchObject({ provider: 'claude', models: [PLAN_AI_FAST_MODEL, PLAN_AI_MODEL], rawProviderSet: false, keyPresent: false, lastSparkError: null, diagnosticsRead: true });
    diagFails = true;
    expect((await call()).body).toMatchObject({ lastSparkError: null, diagnosticsRead: false });
    expect(logged.some((l) => l.includes(SECRET))).toBe(false);
  });

  it('POST live makes one small Spark call with the chat client settings', async () => {
    caller = OWNER;
    nextReply = { model: 'muse-spark-1.3', content: [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'OK' }] };
    const { code, body } = await call('POST', { live: true });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: true, status: 200, model: 'muse-spark-1.3', text: 'OK' });
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);
    expect(created).toHaveLength(1);
    expect(created[0].opts).toMatchObject({ baseURL: 'https://api.meta.ai', authToken: SECRET, maxRetries: 0 });
    expect(created[0].opts.timeout).toBeLessThanOrEqual(15000);
    expect(created[0].req).toMatchObject({ model: 'muse-spark-1.3', messages: [{ role: 'user', content: 'Reply with OK' }] });
    expect(created[0].req.max_tokens).toBeLessThanOrEqual(256);
  });

  it('POST live trims a long answer to 100 characters', async () => {
    caller = OWNER;
    nextReply = { content: [{ type: 'text', text: 'x'.repeat(300) }] };
    expect((await call('POST', { live: true })).body.text).toHaveLength(100);
  });

  it('POST live reports a Spark failure redacted', async () => {
    caller = OWNER;
    nextReply = Object.assign(new Error(`401 invalid key ${SECRET} (Authorization: Bearer ${SECRET})`), { status: 401 });
    const { code, body } = await call('POST', { live: true });
    expect(code).toBe(200);
    expect(body).toMatchObject({ ok: false, status: 401, model: 'muse-spark-1.3' });
    expect(body.error).toContain('[redacted]');
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(logged.some((l) => l.includes(SECRET))).toBe(false);
  });

  it('POST live without a key or without live:true makes no call', async () => {
    caller = OWNER;
    expect((await call('POST', {})).code).toBe(400);
    vi.stubEnv('MODEL_API_KEY', '');
    expect((await call('POST', { live: true })).body).toMatchObject({ ok: false, status: 0, error: 'MODEL_API_KEY is not set.' });
    expect(created).toEqual([]);
  });
});
