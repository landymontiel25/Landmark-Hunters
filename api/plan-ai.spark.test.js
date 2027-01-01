// Mapr on Muse Spark (owner, 2026-12-26 switch, 2026-12-28 failure):
// Meta's Messages API rejects a name on the web_search tool and a named
// tool_choice, and if Spark fails anyway the traveler still gets a Claude
// answer in the same reply, never "AI request failed".
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const requests = [];
let replies = [];
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => true }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));
// Spark's failure and success are recorded for the Test tab; here only
// that they are asked for, never a real Firestore write.
const recorded = vi.hoisted(() => ({ errors: [], successes: 0 }));
vi.mock('./_lib/maprSpark.js', async (orig) => ({
  ...(await orig()),
  recordSparkError: (err, opts) => {
    recorded.errors.push({ status: err?.status, model: opts?.model });
    return Promise.resolve();
  },
  noteSparkSuccess: () => {
    recorded.successes += 1;
    return Promise.resolve(true);
  },
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    constructor(opts = {}) {
      this.baseURL = opts.baseURL || 'anthropic';
    }
    messages = {
      create: async (req) => {
        requests.push({ baseURL: this.baseURL, req: JSON.parse(JSON.stringify(req)) });
        const next = replies.shift();
        if (next instanceof Error) throw next;
        return next;
      },
    };
  },
}));

const { default: handler } = await import('./plan-ai.js');
const { resetSparkSearchCapForTests } = await import('./_lib/maprSpark.js');

async function ask(messages, extra = {}) {
  let status;
  let json;
  const res = { status(s) { status = s; return this; }, json(j) { json = j; } };
  await handler({ method: 'POST', body: { messages, regionIds: ['park-city'], ...extra } }, res);
  return { status, json };
}
const say = (reply) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, stops: [] }) }], usage: {} });
const SECRET = 'sk-test-secret';
// Every string console.info / warn / error was handed during a request.
let logged = [];
const logs = (re) => logged.filter((l) => re.test(l));
const Q = 'I want a quesadilla or like nachos and shredded cheese give me restaurants near me';

describe('Mapr Muse Spark provider', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    process.env.MAPR_PROVIDER = 'spark';
    process.env.MODEL_API_KEY = SECRET;
    requests.length = 0;
    recorded.errors.length = 0;
    recorded.successes = 0;
    resetSparkSearchCapForTests();
    logged = [];
    for (const level of ['info', 'warn', 'error', 'log']) {
      vi.spyOn(console, level).mockImplementation((...args) => {
        logged.push(args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? `${a.message} ${a.stack}` : JSON.stringify(a))).join(' '));
      });
    }
  });
  afterEach(() => {
    delete process.env.MAPR_PROVIDER;
    delete process.env.MODEL_API_KEY;
    vi.restoreAllMocks();
  });

  it('sends Meta a web_search tool with no name, capped at 3 uses, and no thinking disabled', async () => {
    replies = [say('Try the nachos at No Name Saloon.')];
    const { status, json } = await ask([{ role: 'user', content: Q }]);
    expect(status).toBe(200);
    expect(json.reply).toMatch(/nachos/);
    expect(requests).toHaveLength(1);
    expect(requests[0].baseURL).toBe('https://api.meta.ai');
    expect(requests[0].req.model).toBe('muse-spark-1.3');
    expect(requests[0].req.tools[0]).toEqual({ type: 'web_search', max_uses: 3 });
    expect(requests[0].req.thinking).toBeUndefined();
    expect(requests[0].req.max_tokens).toBeGreaterThan(1600);
    expect(logs(/^mapr provider=/)).toEqual(['mapr provider=spark model=muse-spark-1.3 raw=spark keyPresent=true']);
    expect(recorded.successes).toBe(1);
    expect(recorded.errors).toEqual([]);
    expect(logged.some((l) => l.includes(SECRET))).toBe(false);
  });

  it('logs Claude as the provider when the switch is off, without the key', async () => {
    process.env.MAPR_PROVIDER = '';
    replies = [say('Try the nachos at No Name Saloon.')];
    const { status } = await ask([{ role: 'user', content: Q }]);
    expect(status).toBe(200);
    expect(requests[0].baseURL).toBe('anthropic');
    const lines = logs(/^mapr provider=/);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^mapr provider=claude model=claude-\S+ raw=unset keyPresent=true$/);
    expect(logged.some((l) => l.includes(SECRET))).toBe(false);
  });

  it('falls back to Claude in the same reply when Spark fails', async () => {
    // Meta echoing the key back in its error must not reach a log line.
    const err = new Error(`invalid request for key ${SECRET} (Authorization: Bearer ${SECRET})`);
    err.status = 401;
    replies = [err, say('For quesadillas near Main Street, try these spots.')];
    const { status, json } = await ask([{ role: 'user', content: Q }]);
    expect(status).toBe(200);
    expect(json.reply).toMatch(/quesadillas/);
    expect(json.error).toBeUndefined();
    expect(requests).toHaveLength(2);
    expect(requests[1].baseURL).toBe('anthropic');
    expect(requests[1].req.model).toBe('claude-sonnet-5');
    expect(requests[1].req.tools[0]).toEqual({ type: 'web_search_20250305', name: 'web_search', max_uses: 3 });
    expect(logs(/^mapr provider=/)).toEqual(['mapr provider=spark model=muse-spark-1.3 raw=spark keyPresent=true', 'mapr provider=claude reason=spark-fallback status=401']);
    expect(logs(/spark failed/)[0]).toMatch(/\[redacted\]/);
    expect(recorded.errors).toEqual([{ status: 401, model: 'muse-spark-1.3' }]);
    expect(recorded.successes).toBe(0);
    expect(logged.some((l) => l.includes(SECRET))).toBe(false);
  });

  // Nothing in the repo proves Meta takes max_uses (api/_lib/maprSpark.js):
  // a 400 on a capped request is tried once more without the cap, and this
  // instance stops sending it once that works.
  it('retries a 400 once without the search cap, then stops sending it', async () => {
    const err = new Error('unknown field max_uses');
    err.status = 400;
    replies = [err, say('Try the nachos at No Name Saloon.'), say('Still the nachos.')];
    const first = await ask([{ role: 'user', content: Q }]);
    expect(first.status).toBe(200);
    expect(first.json.reply).toMatch(/nachos/);
    expect(requests.map((r) => [r.baseURL, r.req.tools[0]])).toEqual([
      ['https://api.meta.ai', { type: 'web_search', max_uses: 3 }],
      ['https://api.meta.ai', { type: 'web_search' }],
    ]);
    expect(logs(/spark-fallback/)).toEqual([]);
    await ask([{ role: 'user', content: Q }]);
    expect(requests[2].req.tools[0]).toEqual({ type: 'web_search' });
  });

  it('falls back to Claude when the uncapped retry fails too', async () => {
    const err = new Error('bad request');
    err.status = 400;
    replies = [err, err, say('For quesadillas near Main Street, try these spots.')];
    const { status, json } = await ask([{ role: 'user', content: Q }]);
    expect(status).toBe(200);
    expect(json.reply).toMatch(/quesadillas/);
    expect(requests.map((r) => r.baseURL)).toEqual(['https://api.meta.ai', 'https://api.meta.ai', 'anthropic']);
    expect(logs(/^mapr provider=claude reason=spark-fallback status=400$/)).toHaveLength(1);
  });

  it('forces a lookup on Spark with tool_choice any and only that tool', async () => {
    replies = [say('Searched live conditions for you.')];
    await ask([{ role: 'user', content: 'what are the snow conditions and which lifts are open now in Park City?' }]);
    expect(requests[0].req.tool_choice).toEqual({ type: 'any' });
    expect(requests[0].req.tools).toEqual([{ type: 'web_search', max_uses: 3 }]);
  });
});
