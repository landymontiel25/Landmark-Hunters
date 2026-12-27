// The whole book in chat (security audit, 2026-12-18): a newest message over
// 2,000 characters, or a body over the cap (pasted picture room included), is refused with a 413 in plain
// words before any model call. History and itineraries are capped by size.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const requests = [];
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => ({ uid: 'u1' }) }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (req) => {
        requests.push(JSON.parse(JSON.stringify(req)));
        return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply: 'Sure.', stops: [] }) }], usage: {} };
      },
    };
  },
}));
const {
  default: handler,
  trimTurns,
  capItineraries,
  itineraryLine,
  TOO_LONG_MESSAGE,
  MAX_HISTORY_CHARS,
  MAX_ITINERARY_CHARS,
} = await import('./plan-ai.js');

async function post(body, headers = {}) {
  const out = { status: 200, json: null };
  const res = {
    status(s) {
      out.status = s;
      return this;
    },
    json(j) {
      out.json = j;
    },
    setHeader() {},
  };
  await handler({ method: 'POST', headers, body }, res);
  return out;
}
const user = (content) => ({ messages: [{ role: 'user', content }] });

describe('Mapr refuses a message that is too long', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    requests.length = 0;
  });

  it('the message is plain words, Mapr voice', () => {
    expect(TOO_LONG_MESSAGE).toBe("That message is too long for me. Keep it under 500 characters and I'll take a look.");
    expect(TOO_LONG_MESSAGE).not.toMatch(/[—!]|--/);
  });

  it('a 120,000-token paste (~480k characters): 413 with the message, no model call', async () => {
    const r = await post(user('word '.repeat(96000)));
    expect(r.status).toBe(413);
    expect(r.json.message).toBe(TOO_LONG_MESSAGE);
    expect(r.json.error).toBe(TOO_LONG_MESSAGE);
    expect(requests).toHaveLength(0);
  });

  it('a body over the cap (pasted picture room included) by its Content-Length: 413, no model call', async () => {
    const r = await post(user('hi'), { 'content-length': String(1536 * 1024 + 1) });
    expect(r.status).toBe(413);
    expect(r.json.message).toBe(TOO_LONG_MESSAGE);
    expect(requests).toHaveLength(0);
  });

  it('2,001 characters: 413, no model call', async () => {
    const r = await post(user('a'.repeat(2001)));
    expect(r.status).toBe(413);
    expect(r.json.message).toBe(TOO_LONG_MESSAGE);
    expect(requests).toHaveLength(0);
  });

  it('1,999 characters: accepted, the model is called with all of it', async () => {
    const r = await post(user('a'.repeat(1999)));
    expect(r.status).toBe(200);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests[0].messages.at(-1).content).toHaveLength(1999);
  });

  it('a long OLD turn is still trimmed silently, not refused', async () => {
    const r = await post({ messages: [{ role: 'user', content: 'x'.repeat(5000) }, { role: 'assistant', content: 'Ok.' }, { role: 'user', content: 'and now?' }] });
    expect(r.status).toBe(200);
    expect(requests[0].messages[0].content).toHaveLength(800);
  });

  it('itineraries sent to the model stay under the cap', async () => {
    const itineraries = Array.from({ length: 20 }, (_, i) => ({
      ref: `r${i}`,
      name: 'n'.repeat(80),
      city: 'c'.repeat(60),
      kind: 'group',
      members: Array.from({ length: 10 }, () => 'm'.repeat(40)),
      stops: Array.from({ length: 30 }, (_, j) => `${i}-${j}-`.padEnd(80, 's')),
    }));
    await post({ ...user('plan my day'), itineraries });
    const system = JSON.stringify(requests[0].system);
    const block = /YOUR ITINERARIES \(ref \| name \| city \| stops\):\\n([\s\S]*?)(?:\\n\\n|")/.exec(system)[1];
    expect(block.replace(/\\n/g, '\n').length).toBeLessThanOrEqual(MAX_ITINERARY_CHARS);
    // Every itinerary still shows, minus its oldest stops.
    for (let i = 0; i < 20; i++) expect(block).toContain(`- r${i} |`);
    expect(block).not.toContain('0-0-');
    expect(block).toContain('0-29-');
  });
});

describe('trimTurns caps history by size', () => {
  it('keeps at most 6,000 characters, dropping the oldest turns first, and starts on a user turn', () => {
    const chat = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `${i}`.padEnd(800, '.') }));
    chat[9] = { role: 'user', content: 'newest'.padEnd(1500, '!') };
    chat[8] = { role: 'assistant', content: 'reply'.padEnd(800, '.') };
    const turns = trimTurns(chat);
    const total = turns.reduce((n, t) => n + t.content.length, 0);
    expect(total).toBeLessThanOrEqual(MAX_HISTORY_CHARS);
    expect(turns[0].role).toBe('user');
    expect(turns.at(-1).content).toHaveLength(1500);
    expect(turns.length).toBeLessThan(10);
    // The newest ones are what's left.
    expect(turns.at(-2).content.startsWith('reply')).toBe(true);
  });

  it('a short chat is untouched', () => {
    const chat = [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hey' }, { role: 'user', content: 'dinner?' }];
    expect(trimTurns(chat)).toEqual(chat);
  });
});

describe('capItineraries', () => {
  const it1 = (ref, n) => ({ kind: 'solo', ref, name: 'Trip', city: 'Miami', members: [], stops: Array.from({ length: n }, (_, j) => `${ref}-stop-${j}`.padEnd(80, '.')) });

  it('drops the oldest stops of the longest itinerary first, then whole itineraries', () => {
    const out = capItineraries([it1('a', 30), it1('b', 5)], 1500);
    const size = out.reduce((n, it) => n + itineraryLine(it).length + 1, 0);
    expect(size).toBeLessThanOrEqual(1500);
    expect(out.map((i) => i.ref)).toEqual(['a', 'b']);
    expect(out[0].stops.at(-1)).toContain('a-stop-29');
    expect(out[0].stops[0]).not.toContain('a-stop-0.');
    expect(capItineraries([it1('a', 1), it1('b', 1)], 150).map((i) => i.ref)).toEqual(['b']);
  });

  it('leaves a small list alone', () => {
    const list = [it1('a', 3)];
    expect(capItineraries(list)).toEqual(list);
  });
});
