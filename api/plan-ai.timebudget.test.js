// Mapr chat's time budget (owner, 2026-12-31: a Park City Banksy question
// sat on the typing dots and never answered). Every reply lands inside
// ~45 s: each model call gets the time left (first one 35 s at most), a
// guard's retry is skipped with under 15 s left, and a Spark timeout is
// answered in Mapr's words, never handed to Claude. The clock is faked
// (Date only); each mocked model call moves it on by as long as it "took".
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ALL_LANDMARKS } from '../src/data/regions.js';

const requests = [];
let replies = [];
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => true }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));
vi.mock('./_lib/maprSpark.js', async (orig) => ({
  ...(await orig()),
  recordSparkError: () => Promise.resolve(),
  noteSparkSuccess: () => Promise.resolve(true),
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    constructor(opts = {}) {
      this.baseURL = opts.baseURL || 'anthropic';
    }
    messages = {
      create: async (req, opts = {}) => {
        requests.push({ baseURL: this.baseURL, timeout: opts.timeout, req: JSON.parse(JSON.stringify(req)) });
        const next = replies.shift();
        if (!next) throw new Error('no reply queued');
        vi.setSystemTime(Date.now() + (next.takes || 0));
        if (next.error) throw next.error;
        return next.reply;
      },
    };
  },
}));

const { default: handler } = await import('./plan-ai.js');
const { resetSparkSearchCapForTests } = await import('./_lib/maprSpark.js');
const { TIME_UP_REPLY } = await import('./_lib/maprBudget.js');

async function ask(content, extra = {}) {
  let status;
  let json;
  const res = { status(s) { status = s; return this; }, json(j) { json = j; } };
  const started = Date.now();
  await handler({ method: 'POST', body: { messages: [{ role: 'user', content }], regionIds: ['park-city'], ...extra } }, res);
  return { status, json, tookMs: Date.now() - started };
}
const answer = (obj, takes = 0) => ({ takes, reply: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(obj) }], usage: {} } });
const say = (reply, takes = 0) => answer({ reply, stops: [] }, takes);
const timedOut = (takes) => ({ takes, error: Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' }) });
const failed = (status, takes = 0) => ({ takes, error: Object.assign(new Error(`HTTP ${status}`), { status }) });
// A draft that trips the "no data" guard, which asks again with a search.
const NO_DATA = "I don't have that detail.";
const Q = 'Does the Egyptian Theatre have a coat check?';

let logged = [];
const logs = (re) => logged.filter((l) => re.test(l));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-31T12:00:00Z'));
  process.env.ANTHROPIC_API_KEY = 'test';
  process.env.MAPR_PROVIDER = 'spark';
  process.env.MODEL_API_KEY = 'sk-test-secret';
  requests.length = 0;
  replies = [];
  resetSparkSearchCapForTests();
  logged = [];
  for (const level of ['info', 'warn', 'error', 'log']) {
    vi.spyOn(console, level).mockImplementation((...args) => {
      logged.push(args.map((a) => (typeof a === 'string' ? a : String(a?.message || JSON.stringify(a)))).join(' '));
    });
  }
});
afterEach(() => {
  vi.useRealTimers();
  delete process.env.MAPR_PROVIDER;
  delete process.env.MODEL_API_KEY;
  vi.restoreAllMocks();
});

describe('Mapr time budget', () => {
  it('caps the first call at 35 s and gives the next one only the time left', async () => {
    replies = [say(NO_DATA, 20_000), say('It has a coat check in winter, per its site.')];
    const { status } = await ask(Q);
    expect(status).toBe(200);
    expect(requests.map((r) => r.timeout)).toEqual([35_000, 23_000]);
    // Provider, model, each call's ms and the total, and never the key.
    expect(logs(/^mapr timing /)).toEqual(['mapr timing outcome=reply provider=spark model=muse-spark-1.3 calls=spark:20000,spark:0 modelMs=20000 totalMs=20000']);
    expect(logged.some((l) => l.includes('sk-test-secret'))).toBe(false);
  });

  it('skips a guard retry with under 15 s left and answers with the draft', async () => {
    replies = [say(NO_DATA, 31_000)];
    const { status, json, tookMs } = await ask(Q);
    expect(status).toBe(200);
    expect(requests).toHaveLength(1);
    expect(json.reply).toBeTruthy();
    expect(json.timing.steps).toContain('skip:no-data-time');
    expect(tookMs).toBeLessThan(45_000);
  });

  it('runs the same retry when there is time for it', async () => {
    replies = [say(NO_DATA, 1_000), say('It has a coat check in winter.')];
    await ask(Q);
    expect(requests).toHaveLength(2);
  });

  it('keeps the draft when the retry itself times out', async () => {
    // Plain text where places belong: the format guard asks again for JSON.
    const plain = { takes: 1_000, reply: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Here are some spots on Main Street: the Egyptian Theatre.' }], usage: {} } };
    replies = [plain, timedOut(23_000)];
    const { status, json, tookMs } = await ask(Q);
    expect(status).toBe(200);
    expect(requests).toHaveLength(2);
    expect(json.timing.steps).toContain('timeout:kept-draft');
    expect(json.reply).toMatch(/Egyptian Theatre/);
    expect(tookMs).toBeLessThan(45_000);
  });

  it('answers a Spark timeout in Mapr\'s words, with no Claude call', async () => {
    replies = [timedOut(35_000), say('Claude must never be asked.')];
    const { status, json, tookMs } = await ask(Q);
    expect(status).toBe(200);
    expect(json.reply).toBe(TIME_UP_REPLY);
    expect(json.quickReplies).toEqual(['Try again']);
    expect(json.timedOut).toBe(true);
    expect(requests.map((r) => r.baseURL)).toEqual(['https://api.meta.ai']);
    expect(logs(/spark-fallback/)).toEqual([]);
    expect(logs(/^mapr timing outcome=timeout provider=spark model=muse-spark-1\.3 calls=spark:35000! /)).toHaveLength(1);
    expect(tookMs).toBeLessThan(45_000);
  });

  it('falls back to Claude on a fast 4xx, inside the budget', async () => {
    replies = [failed(401, 800), say('It has a coat check in winter.', 3_000)];
    const { status, json } = await ask(Q);
    expect(status).toBe(200);
    expect(json.reply).toMatch(/coat check/);
    expect(requests.map((r) => r.baseURL)).toEqual(['https://api.meta.ai', 'anthropic']);
    expect(requests[1].timeout).toBe(30_000);
    expect(logs(/^mapr provider=claude reason=spark-fallback status=401$/)).toHaveLength(1);
  });

  it('never starts the Claude fallback with under 20 s left', async () => {
    replies = [failed(500, 26_000), say('Claude must never be asked.')];
    const { status, json } = await ask(Q);
    expect(status).toBe(200);
    expect(json.reply).toBe(TIME_UP_REPLY);
    expect(requests.map((r) => r.baseURL)).toEqual(['https://api.meta.ai']);
    expect(json.timing.steps).toContain('skip:spark-fallback-time');
  });

  it('stops before another tool round with under 10 s left', async () => {
    const toolUse = { takes: 36_000, reply: { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'place_hours', input: { place: 'Egyptian Theatre' } }], usage: {} } };
    replies = [toolUse];
    const { status, json, tookMs } = await ask(Q);
    expect(status).toBe(200);
    expect(json.reply).toBe(TIME_UP_REPLY);
    expect(requests).toHaveLength(1);
    expect(tookMs).toBeLessThan(45_000);
  });
});

// The question that hung (owner, 2026-12-31). Both Banksys are in the app's
// own data with their addresses, and Park City's guide text (in the prompt
// for any Park City chat) gives both street numbers, so Mapr can answer
// without a web search.
describe('the Park City Banksy question', () => {
  const BANKSY_Q = 'What are the addresses of the two Banksy places in Park City? Add them to my itinerary.';
  const itineraries = [{ kind: 'solo', ref: 'pc1', name: 'Park City weekend', city: 'Park City', stops: [] }];
  const CAMERA_MAN = 'park-city/banksy-camera-man-and-flower';
  const EGYPTIAN = 'park-city/egyptian-theatre-park-city';
  const byKey = (key) => ALL_LANDMARKS.find((l) => `${l.regionId}/${l.id}` === key);

  it('has both places, with addresses, in the data Mapr reads', () => {
    expect(byKey(CAMERA_MAN)?.address).toBe('Alley beside 402 Main St, Park City, UT');
    expect(byKey(EGYPTIAN)?.address).toBe('328 Main St, Park City, UT');
    expect(byKey(EGYPTIAN).facts.some((f) => /Banksy called "Dirty Rat/.test(f))).toBe(true);
  });

  it('a valid Spark reply comes back as two stops with their addresses, inside the budget', async () => {
    replies = [
      answer(
        {
          reply: "The two Banksys are Camera Man and Flower, in the alley at {{address:1}}, and Dirty Rat on the Egyptian Theatre's north wall at {{address:2}}. I added both to your Park City itinerary.",
          stops: [
            { match: CAMERA_MAN, reason: 'Banksy behind glass in the alley by Java Cow.' },
            { match: EGYPTIAN, reason: 'Dirty Rat is on its north wall.' },
          ],
          quickReplies: [],
          actions: [
            { type: 'add_stop', stop: byKey(CAMERA_MAN).name, itinerary: 'pc1' },
            { type: 'add_stop', stop: 'Egyptian Theatre', itinerary: 'pc1' },
          ],
        },
        6_000
      ),
    ];
    const { status, json, tookMs } = await ask(BANKSY_Q, { itineraries });
    expect(status).toBe(200);
    expect(requests).toHaveLength(1);
    // Park City's guide text, with both street numbers, was in the prompt.
    const system = requests[0].req.system.map((b) => b.text).join('\n');
    expect(system).toContain('402 Main');
    expect(system).toContain('328 MAIN STREET');
    expect(json.stops.map((s) => `${s.region}/${s.id}`)).toEqual([CAMERA_MAN, EGYPTIAN]);
    expect(json.stops.map((s) => byKey(`${s.region}/${s.id}`).address)).toEqual(['Alley beside 402 Main St, Park City, UT', '328 Main St, Park City, UT']);
    expect(json.reply).toContain('{{address:1}}');
    expect(json.reply).toContain('{{address:2}}');
    expect(json.actions.map((a) => [a.type, a.itinerary])).toEqual([
      ['add_stop', 'pc1'],
      ['add_stop', 'pc1'],
    ]);
    expect(tookMs).toBeLessThan(45_000);
  });

  it('a Spark timeout still answers inside the budget, with no Claude call started', async () => {
    replies = [timedOut(35_000), say('Claude must never be asked.')];
    const { status, json, tookMs } = await ask(BANKSY_Q, { itineraries });
    expect(status).toBe(200);
    expect(json.reply).toBe(TIME_UP_REPLY);
    expect(requests.map((r) => r.baseURL)).toEqual(['https://api.meta.ai']);
    expect(replies).toHaveLength(1);
    expect(tookMs).toBeLessThan(45_000);
  });
});
