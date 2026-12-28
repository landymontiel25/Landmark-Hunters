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

async function ask(messages, extra = {}) {
  let status;
  let json;
  const res = { status(s) { status = s; return this; }, json(j) { json = j; } };
  await handler({ method: 'POST', body: { messages, regionIds: ['park-city'], ...extra } }, res);
  return { status, json };
}
const say = (reply) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, stops: [] }) }], usage: {} });
const Q = 'I want a quesadilla or like nachos and shredded cheese give me restaurants near me';

describe('Mapr Muse Spark provider', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    process.env.MAPR_PROVIDER = 'spark';
    process.env.MODEL_API_KEY = 'test';
    requests.length = 0;
  });
  afterEach(() => {
    delete process.env.MAPR_PROVIDER;
    delete process.env.MODEL_API_KEY;
  });

  it('sends Meta a web_search tool with no name and no thinking disabled', async () => {
    replies = [say('Try the nachos at No Name Saloon.')];
    const { status, json } = await ask([{ role: 'user', content: Q }]);
    expect(status).toBe(200);
    expect(json.reply).toMatch(/nachos/);
    expect(requests).toHaveLength(1);
    expect(requests[0].baseURL).toBe('https://api.meta.ai');
    expect(requests[0].req.model).toBe('muse-spark-1.3');
    expect(requests[0].req.tools[0]).toEqual({ type: 'web_search' });
    expect(requests[0].req.thinking).toBeUndefined();
    expect(requests[0].req.max_tokens).toBeGreaterThan(1600);
  });

  it('falls back to Claude in the same reply when Spark fails', async () => {
    const err = new Error('invalid request');
    err.status = 400;
    replies = [err, say('For quesadillas near Main Street, try these spots.')];
    const { status, json } = await ask([{ role: 'user', content: Q }]);
    expect(status).toBe(200);
    expect(json.reply).toMatch(/quesadillas/);
    expect(json.error).toBeUndefined();
    expect(requests).toHaveLength(2);
    expect(requests[1].baseURL).toBe('anthropic');
    expect(requests[1].req.model).toBe('claude-sonnet-5');
    expect(requests[1].req.tools[0]).toEqual({ type: 'web_search_20250305', name: 'web_search', max_uses: 3 });
  });

  it('forces a lookup on Spark with tool_choice any and only that tool', async () => {
    replies = [say('Searched live conditions for you.')];
    await ask([{ role: 'user', content: 'what are the snow conditions and which lifts are open now in Park City?' }]);
    expect(requests[0].req.tool_choice).toEqual({ type: 'any' });
    expect(requests[0].req.tools).toEqual([{ type: 'web_search' }]);
  });
});
