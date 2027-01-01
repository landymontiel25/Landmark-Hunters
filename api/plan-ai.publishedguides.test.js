// Mapr chat reads the guides published from the Test tab's PDF DROPPER
// (owner, 2026-12-25): a chat about Miami gets the Miami guide's text and
// its guide-first rules in the prompt (in the one guide block, so the four
// cache markers hold), and the one-time download line; a chat about another
// city gets neither. Fake Firestore and model only.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

const h = vi.hoisted(() => ({ db: null }));
const requests = [];
let replies = [];
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => ({ uid: 'u1' }) }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (fn) => fn }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => h.db }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (req) => {
        requests.push(JSON.parse(JSON.stringify(req)));
        return replies.shift();
      },
    };
  },
}));

const { default: handler } = await import('./plan-ai.js');
const { GUIDE_CAP } = await import('./_lib/cityGuides.js');
const { resetCityGuideCacheForTests } = await import('./_lib/cityGuideText.js');

const TEXT = 'Miami City Guide. Start at the Wynwood Walls, then cafecito at Versailles.';
const LINE = 'For a more detailed overview, we also offer a complimentary Miami guide, the Miami City Guide, which you may download below.';
async function ask(content, regionIds) {
  let json;
  const res = { status() { return this; }, json(j) { json = j; } };
  await handler({ method: 'POST', body: { messages: [{ role: 'user', content }], caps: [GUIDE_CAP], regionIds } }, res);
  return json;
}
const say = (reply) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, stops: [] }) }], usage: {} });
const systemText = () => requests[0].system.map((b) => b.text).join('\n');

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = 'test';
  requests.length = 0;
  resetCityGuideCacheForTests();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  h.db = fakeDb({
    'city_guides/g_miami0001': { cityId: 'miami', title: 'Miami City Guide', type: 'city', url: 'https://x/m.pdf', fileName: 'Miami-City-Guide.pdf', status: 'live' },
    'city_guide_text/g_miami0001/chunks/0': { text: TEXT },
  });
});

describe('Mapr reads published guides', () => {
  it("a Miami chat: the guide's text and rules in the prompt, cache markers within four, and the download line once", async () => {
    replies = [say('Start with a cafecito at Versailles.')];
    const json = await ask('where should I get coffee?', ['miami']);
    expect(systemText()).toContain(TEXT);
    expect(systemText()).toContain('PUBLISHED CITY GUIDE RULES.');
    expect(requests[0].system.filter((b) => b.cache_control).length).toBeLessThanOrEqual(4);
    expect(json.reply).toBe(`Start with a cafecito at Versailles.\n\n${LINE}`);
    expect(json.guide).toEqual({ city: 'miami', items: [{ title: 'Miami City Guide', url: 'https://x/m.pdf', fileName: 'Miami-City-Guide.pdf' }] });
  });

  // Prompt weight (owner, 2026-12-31): guide text only when the message
  // could use it. A guide or place question keeps it.
  it('a question about the guide or a place in it still gets the guide text', async () => {
    for (const q of ['What does the guide say about Wynwood?', 'tell me about Versailles', 'any tips for Miami?']) {
      requests.length = 0;
      replies = [say('Start at the Wynwood Walls.')];
      await ask(q, ['miami']);
      expect(systemText(), q).toContain(TEXT);
      expect(systemText(), q).toContain('PUBLISHED CITY GUIDE RULES.');
    }
  });

  it('small talk, a distance or hours question, or an app question with no place skips the guide text', async () => {
    for (const q of ['thanks!', 'How far is Wynwood Walls from Versailles?', 'is Versailles open right now?', 'How do I turn on notifications?']) {
      requests.length = 0;
      replies = [say('Sure.'), say('Sure.')];
      await ask(q, ['miami']);
      expect(systemText(), q).not.toContain(TEXT);
      expect(systemText(), q).not.toContain('PUBLISHED CITY GUIDE RULES.');
    }
  });

  it('a Madrid chat: no Miami text, no rules, no line', async () => {
    replies = [say('Try the Prado in the morning.')];
    const json = await ask('what should I see?', ['madrid']);
    expect(systemText()).not.toContain(TEXT);
    expect(systemText()).not.toContain('PUBLISHED CITY GUIDE RULES.');
    expect(json.reply).toBe('Try the Prado in the morning.');
    expect(json.guide).toBeUndefined();
  });
});
