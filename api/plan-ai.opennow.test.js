// Run proof for "restaurants with no wait right now" (owner, 2026-12-29):
// the whole plan-ai handler, with the AI and Google's hours mocked. The AI
// proposes three places and calls them all open; Google says one is closed.
// What reaches the traveler names only the two open ones, never promises no
// wait, and when nothing is open says so with no cards.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const requests = [];
let replies = [];
const hoursCalls = [];
let hours = {};
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => true }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));
vi.mock('./_lib/routeLookup.js', async (orig) => ({
  ...(await orig()),
  // A plan's best_order: the stops in the order given, 12 min in all.
  bestOrder: async (input) => ({ order: input.stops, legs: [], totalMiles: 3, totalKm: 4.8, totalMinutes: 12, mode: 'driving', source: 'Google Maps' }),
  placeHours: async (input) => {
    hoursCalls.push(input.place);
    const key = Object.keys(hours).find((k) => String(input.place).toLowerCase().startsWith(k.toLowerCase()));
    return key ? hours[key] : { error: `Couldn't find "${input.place}".` };
  },
}));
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

async function ask(text) {
  let json;
  const res = { status() { return this; }, json(j) { json = j; } };
  await handler({ method: 'POST', body: { messages: [{ role: 'user', content: text }], regionIds: ['miami'], location: { lat: 25.7617, lng: -80.1918 } } }, res);
  return json;
}

const OPEN = (name, address) => ({ name, address, openNow: true, closesAt: '10:00 PM', today: 'Tuesday: 11:00 AM – 10:00 PM', source: 'Google Maps' });
const SHUT = (name, address) => ({ name, address, openNow: false, opensAt: '5:00 PM', opensAtIsToday: true, today: 'Tuesday: 5:00 PM – 11:00 PM', source: 'Google Maps' });
const lookupAll = (names) => ({
  stop_reason: 'tool_use',
  content: names.map((place, i) => ({ type: 'tool_use', id: `h${i}`, name: 'place_hours', input: { place } })),
  usage: { input_tokens: 1, output_tokens: 1 },
});
const answer = (reply, stops) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, stops, quickReplies: [] }) }], usage: { input_tokens: 1, output_tokens: 1 } });
const webStop = (name, address) => ({ name, address, place: 'Miami', url: '', reason: 'Close by.' });

const PLACES = ['Versailles Restaurant', 'Kiki on the River', 'Pollos & Jarras'];
const ADDR = {
  'Versailles Restaurant': '3555 SW 8th St, Miami, FL 33135',
  'Kiki on the River': '450 NW North River Dr, Miami, FL 33128',
  'Pollos & Jarras': '115 NE 3rd Ave, Miami, FL 33132',
};

describe('Mapr: restaurants with no wait right now', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    requests.length = 0;
    hoursCalls.length = 0;
  });

  it('tells the AI to check hours for every place and never promise no wait', async () => {
    hours = Object.fromEntries(PLACES.map((p) => [p, OPEN(p, ADDR[p])]));
    replies = [lookupAll(PLACES), answer('Versailles Restaurant is open.', [webStop('Versailles Restaurant', ADDR['Versailles Restaurant'])])];
    await ask('restaurants with no wait right now');
    const system = requests[0].system.map((b) => b.text).join('\n');
    expect(system).toMatch(/OPEN NOW OR NO WAIT/);
    expect(system).toMatch(/call place_hours for every place before you name it/);
    expect(system).toMatch(/never promise no wait/);
  });

  it('returns zero closed places: 1 closed and 2 open in, the 2 open out', async () => {
    hours = {
      'Versailles Restaurant': OPEN('Versailles Restaurant', ADDR['Versailles Restaurant']),
      'Kiki on the River': SHUT('Kiki on the River', ADDR['Kiki on the River']),
      'Pollos & Jarras': OPEN('Pollos & Jarras', ADDR['Pollos & Jarras']),
    };
    replies = [
      lookupAll(PLACES),
      answer(
        'Versailles Restaurant is a Cuban staple with no wait right now. Kiki on the River has Greek food by the water. Pollos & Jarras does Peruvian downtown.',
        PLACES.map((p) => webStop(p, ADDR[p]))
      ),
    ];
    const r = await ask('restaurants with no wait right now');
    const closed = Object.values(hours).filter((h) => h.openNow !== true).map((h) => h.name);
    const out = JSON.stringify(r);
    // The run proof: no closed place anywhere in the final JSON.
    for (const name of closed) expect(out).not.toContain(name);
    expect(r.stops.map((s) => s.name)).toEqual(['Versailles Restaurant', 'Pollos & Jarras']);
    expect(r.reply).not.toMatch(/no wait right now/i);
    expect(r.reply).toMatch(/I can't see live wait times/);
    expect(r.reply).toMatch(/Pollos & Jarras|\{\{place:2\}\}/);
  });

  it('says plainly that nothing is open, with no cards, when all are closed', async () => {
    hours = Object.fromEntries(PLACES.map((p) => [p, SHUT(p, ADDR[p])]));
    replies = [lookupAll(PLACES), answer('All three are open now with short waits.', PLACES.map((p) => webStop(p, ADDR[p])))];
    const r = await ask('restaurants with no wait right now');
    expect(r.stops).toEqual([]);
    expect(r.reply).toBe("I couldn't find any restaurants open right now near you.");
    for (const p of PLACES) expect(JSON.stringify(r)).not.toContain(p);
  });

  it('looks up a card the AI never checked, and drops it when the lookup fails', async () => {
    hours = { 'Pollos & Jarras': OPEN('Pollos & Jarras', ADDR['Pollos & Jarras']) };
    replies = [
      lookupAll(['Pollos & Jarras']),
      answer('Versailles Restaurant and Pollos & Jarras are both good picks.', [{ match: 'miami/versailles-restaurant', reason: 'Cuban.' }, webStop('Pollos & Jarras', ADDR['Pollos & Jarras'])]),
    ];
    const r = await ask('where can I eat right now');
    // The catalog card the AI never checked was looked up by code, and failed.
    expect(hoursCalls).toEqual(['Pollos & Jarras', 'Versailles Restaurant']);
    expect(r.stops.map((s) => s.name)).toEqual(['Pollos & Jarras']);
    expect(r.reply).not.toContain('Versailles');
  });

  it('never returns place names it could not check when the AI gave no cards (regression, leak C)', async () => {
    hours = {};
    replies = [answer('Mandolin Aegean Bistro and Pubbelly Sushi are great picks right now.', [])];
    const r = await ask('restaurants with no wait right now');
    expect(r.stops).toEqual([]);
    expect(r.reply).toBe("I couldn't confirm what's open right now, so I won't guess.");
  });

  it('leaves other asks alone', async () => {
    hours = { 'Kiki on the River': SHUT('Kiki on the River', ADDR['Kiki on the River']) };
    replies = [lookupAll(['Kiki on the River']), answer('Kiki on the River does Greek food by the water.', [webStop('Kiki on the River', ADDR['Kiki on the River'])])];
    const r = await ask('greek food in miami for dinner tomorrow');
    expect(r.stops.map((s) => s.name)).toEqual(['Kiki on the River']);
  });

  it("a closed stop dropped from a best_order plan takes the plan's old total travel time with it (PR #1139 review)", async () => {
    hours = {
      'Versailles Restaurant': OPEN('Versailles Restaurant', ADDR['Versailles Restaurant']),
      'Kiki on the River': SHUT('Kiki on the River', ADDR['Kiki on the River']),
      'Pollos & Jarras': OPEN('Pollos & Jarras', ADDR['Pollos & Jarras']),
    };
    replies = [
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'b1', name: 'best_order', input: { stops: PLACES } }], usage: { input_tokens: 1, output_tokens: 1 } },
      lookupAll(PLACES),
      answer(
        'Your night, in order:\n1. Versailles Restaurant, Cuban classics\n2. Kiki on the River, Greek by the water\n3. Pollos & Jarras, Peruvian downtown\nTotal travel time: about 12 min driving.',
        PLACES.map((p) => webStop(p, ADDR[p]))
      ),
    ];
    const r = await ask('plan my night: restaurants open right now');
    expect(r.stops.map((s) => s.name)).toEqual(['Versailles Restaurant', 'Pollos & Jarras']);
    expect(JSON.stringify(r)).not.toContain('Kiki on the River');
    expect(r.reply).not.toMatch(/total travel time|12 min/i);
    expect(r.reply).toMatch(/^Your night, in order:\n/);
  });
});
