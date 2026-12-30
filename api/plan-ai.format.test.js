// Mapr's reply layout end to end (owner, 2026-12-29): lists and headings
// survive the length cap and the fact guard, every place name in every
// line is a link, a day plan follows best_order, a comparison is checked,
// and "plan my trip for me" comes back as the open_planner action.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const requests = [];
let replies = [];
const order = vi.hoisted(() => ({ names: [] }));
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => ({ uid: 'u1' }) }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));
vi.mock('./_lib/routeLookup.js', async (orig) => ({
  ...(await orig()),
  routeBetween: async () => ({ from: { name: 'Your location' }, to: { name: 'Canyons Village at Park City Mountain' }, mode: 'driving', miles: 1.1, km: 1.8, minutes: 4, card_distance: '1.1 mi', source: 'Google Maps' }),
  placeHours: async (input) => ({ error: `Couldn't find "${input?.place}".` }),
  bestOrder: async () => ({ order: order.names, legs: [], totalMiles: 0.5, totalKm: 0.8, totalMinutes: 6, mode: 'walking', source: 'Google Maps' }),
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
const { default: handler, conciseReply, linkPlaceNames } = await import('./plan-ai.js');
import { COMPARE_ASK, COMPARE_REPLY, COMPARE_SERVER_REPLY, COMPARE_STOPS, SKI_ASK, SKI_REPLY, SKI_SERVER_REPLY, SKI_STOPS } from './_lib/maprFormat.fixtures.js';


async function ask(content, extra = {}) {
  let json;
  const res = { status() { return this; }, json(j) { json = j; } };
  await handler({ method: 'POST', body: { messages: [{ role: 'user', content }], caps: ['placeLinks'], ...extra } }, res);
  return json;
}
const say = (reply, stops = [], actions = []) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, stops, actions }) }], usage: {} });
const tool = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `t-${name}`, name, input }], usage: {} });

describe('conciseReply keeps lists and headings', () => {
  it('the ski sample comes through line for line', () => {
    expect(conciseReply(SKI_REPLY, SKI_ASK)).toBe(SKI_REPLY);
  });

  it('a comparison keeps its headings and bullets, even for a quick question', () => {
    expect(conciseReply(COMPARE_REPLY, 'lighthouse or museum?')).toBe(COMPARE_REPLY);
  });

  it('caps a list at 8 items and a paragraph at its sentences', () => {
    const items = Array.from({ length: 10 }, (_, i) => `${i + 1}. Item ${i + 1}`);
    const out = conciseReply(['One. Two. Three. Four.', ...items].join('\n'), 'what should I do tonight');
    expect(out.split('\n')).toEqual(['One. Two. Three.', ...items.slice(0, 8)]);
    expect(conciseReply(['One. Two. Three.', '- a', '- b'].join('\n'), 'hi')).toBe('One. Two.\n- a\n- b');
  });

  it('renumbers, normalizes bullets and turns a bold line into a heading', () => {
    expect(conciseReply('**Canyons Village**\n• Terrain: a\n* Lifts: b\n**Park City Base:**\n3) Terrain: c\n7) Lifts: d', 'compare')).toBe(
      '## Canyons Village\n- Terrain: a\n- Lifts: b\n## Park City Base\n1. Terrain: c\n2. Lifts: d'
    );
  });

  it('stays under the length cap by dropping whole items from the end', () => {
    const items = Array.from({ length: 8 }, (_, i) => `- ${'word '.repeat(40).trim()} ${i}`);
    const out = conciseReply(['Lead.', ...items].join('\n'), 'tell me what to do');
    expect(out.length).toBeLessThanOrEqual(1400);
    expect(out.split('\n').every((l) => l === 'Lead.' || /^- (word )+\d$/.test(l))).toBe(true);
  });

  it('a lone list marker is still just a sentence', () => {
    expect(conciseReply('- One thing', 'hi')).toBe('One thing');
  });
});

describe('linkPlaceNames links every line', () => {
  it('each list item and heading gets its own link, and a long name links by its short form', () => {
    const stops = [{ name: 'Mellow Moose' }, { name: 'Canyons Village at Park City Mountain' }, { name: 'High Meadow Express' }];
    expect(linkPlaceNames(SKI_REPLY, stops)).toBe(
      [
        "You're right by {{place:2}}, so start there:",
        '1. \u{1F7E2} {{place:1}}, off {{place:3}}, easy green for beginners',
        '2. \u{1F7E2} {{placeq:High Meadow Park|Canyons Village, Park City}}, dedicated learning area',
        'Your location to {{place:2}}: 1.1 mi, about 4 min driving with current traffic.',
      ].join('\n')
    );
  });

  it('still links a name once in a single line', () => {
    expect(linkPlaceNames('Autana, then Autana again.', [{ name: 'Autana' }])).toBe('{{place:1}}, then Autana again.');
  });
});

describe('Mapr reply layout through the whole chat handler', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    requests.length = 0;
  });

  it('the prompt carries REPLY STYLE and no longer forbids lists or emoji', async () => {
    replies = [say('Sure.')];
    await ask('hi', { regionIds: ['abacos'] });
    const system = JSON.stringify(requests[0].system);
    expect(system).toContain('REPLY STYLE (owner, 2026-12-29)');
    expect(system).toContain('{\\"type\\": \\"open_planner\\"}');
    expect(system).not.toMatch(/no bold, bullets, numbered lists, headings or emoji/);
  });

  it("run proof, the owner's ski sample: a list with every place name linked and the checked distance line", async () => {
    replies = [
      tool('route_between', { from: 'my location', to: 'Canyons Village at Park City Mountain' }),
      say(SKI_REPLY, [
        { match: 'park-city/mellow-moose-canyons', reason: 'Easy green.' },
        { match: 'park-city/canyons-village-park-city', reason: 'Where you are.' },
        { match: 'park-city/high-meadow-express-canyons', reason: 'The lift.' },
      ]),
    ];
    const r = await ask(SKI_ASK, { regionIds: ['park-city'], location: { lat: 40.6854, lng: -111.5563 } });
    expect(r.stops.map(({ region, id, name, lat, lng }) => ({ region, id, name, lat, lng }))).toEqual(SKI_STOPS);
    expect(r.reply).toBe(SKI_SERVER_REPLY);
  });

  it('run proof, a comparison: a heading per place, its bullets, the extras last', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    replies = [say(COMPARE_REPLY, [{ match: 'abacos/elbow-reef-lighthouse', reason: '' }, { match: 'abacos/wyannie-malone-historical-museum', reason: '' }])];
    const r = await ask(COMPARE_ASK, { regionIds: ['abacos'] });
    expect(r.stops.map(({ region, id, name, lat, lng }) => ({ region, id, name, lat, lng }))).toEqual(COMPARE_STOPS);
    expect(r.reply).toBe(COMPARE_SERVER_REPLY);
    expect(warn).not.toHaveBeenCalledWith('[mapr] comparison sections differ', expect.anything());
    warn.mockRestore();
  });

  it('a comparison with uneven sections is logged and still answered', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    replies = [say(COMPARE_REPLY.replace('- Inside: local history exhibits\n', ''), [])];
    const r = await ask(COMPARE_ASK, { regionIds: ['abacos'] });
    expect(r.reply).toContain('## Good to know');
    expect(warn).toHaveBeenCalledWith('[mapr] comparison sections differ', { counts: [2, 1], sameLabels: false });
    warn.mockRestore();
  });

  it("plan my day: the numbered list and the cards follow best_order's order from my location", async () => {
    order.names = ['Elbow Reef Lighthouse', 'Hope Town Harbour', 'Wyannie Malone Historical Museum'];
    replies = [
      tool('best_order', { stops: ['Wyannie Malone Historical Museum', 'Elbow Reef Lighthouse', 'Hope Town Harbour'] }),
      say('Here is your morning:\n1. \u{1F3DB}️ Wyannie Malone Historical Museum, local history\n2. \u{1F3DD}️ Elbow Reef Lighthouse, climb it\n3. ⛵ Hope Town Harbour, the water', [
        { match: 'abacos/wyannie-malone-historical-museum', reason: '' },
        { match: 'abacos/elbow-reef-lighthouse', reason: '' },
        { match: 'abacos/hope-town-harbour', reason: '' },
      ]),
    ];
    const r = await ask('Plan my morning in Hope Town', { regionIds: ['abacos'], location: { lat: 26.54, lng: -76.96 } });
    expect(r.stops.map((s) => s.id)).toEqual(['elbow-reef-lighthouse', 'hope-town-harbour', 'wyannie-malone-historical-museum']);
    expect(r.reply).toBe('Here is your morning:\n1. \u{1F3DD}️ {{place:1}}, climb it\n2. ⛵ {{place:2}}, the water\n3. \u{1F3DB}️ {{place:3}}, local history');
  });

  it('"plan my trip for me" can come back as the open_planner action', async () => {
    replies = [say('Opening Plan Your Trip for you.', [], [{ type: 'open_planner' }, { type: 'launch_rockets' }])];
    const r = await ask('plan my trip for me', { regionIds: ['abacos'] });
    expect(r.reply).toBe('Opening Plan Your Trip for you.');
    expect(r.actions.map((a) => a.type)).toEqual(['open_planner']);
  });

  it('an app without placeLinks never sees a placeq token, just the name', async () => {
    replies = [say('Walk to {{placeq:Hope Town Harbour|Hope Town}} after lunch.')];
    let json;
    const res = { status() { return this; }, json(j) { json = j; } };
    await handler({ method: 'POST', body: { messages: [{ role: 'user', content: 'what next?' }], regionIds: ['abacos'] } }, res);
    expect(json.reply).toBe('Walk to Hope Town Harbour after lunch.');
  });

  it('a placeq that is a catalog place gets its card like any named catalog place; an unknown one links by name and area', async () => {
    replies = [say('After lunch:\n- {{placeq:Hope Town Harbour|Hope Town}}, boats\n- {{placeq:Some Beach Bar|Hope Town}}, drinks')];
    const r = await ask('what next in Hope Town?', { regionIds: ['abacos'] });
    expect(r.stops.map((st) => st.id)).toEqual(['hope-town-harbour']);
    expect(r.reply).toBe('After lunch:\n- {{place:1}}, boats\n- {{placeq:Some Beach Bar|Hope Town}}, drinks');
  });

  it('a reply over 1,500 characters is cut at a whole item, never mid-item, even on "tell me more" (PR #1139 review)', async () => {
    const items = Array.from({ length: 8 }, (_, i) => `${i + 1}. Tip ${i}: ${'detail '.repeat(30).trim()} end${i}`);
    replies = [say(['Here is more:', ...items].join('\n'))];
    const r = await ask('tell me more about Hope Town', { regionIds: ['abacos'] });
    const lines = r.reply.split('\n');
    expect(lines[0]).toBe('Here is more:');
    expect(lines.length).toBeGreaterThan(2);
    lines.slice(1).forEach((l, i) => expect(l).toMatch(new RegExp(`^${i + 1}\\. Tip ${i}: (detail )+end${i}$`)));
  });

  it('a {{placeq}} name still counts as a named place for the open-now filter (#1137): a bar it cannot confirm open never shows', async () => {
    const reply = say('Open right now:\n- {{placeq:Some Beach Bar|Hope Town}}, drinks on the water');
    replies = [tool('place_hours', { place: 'Some Beach Bar, Hope Town' }), reply, reply, reply];
    const r = await ask('any bars open right now in Hope Town?', { regionIds: ['abacos'] });
    expect(typeof r.reply).toBe('string');
    expect(r.reply).not.toMatch(/Some Beach Bar|placeq/);
  });
});
