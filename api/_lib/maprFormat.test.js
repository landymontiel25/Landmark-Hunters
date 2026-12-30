// Server side of Mapr's reply layout (owner, 2026-12-29): comparisons are
// checked, lists keep their lines through the sentence passes, and a day
// plan follows best_order.
import { describe, it, expect, vi } from 'vitest';
import { bestOrderOf, checkComparison, logComparisonShape, orderPlan, throughLines, unwrapPlaceq, wrapPlaceq } from './maprFormat.js';
import { guardReply } from './factGuard.js';

const COMPARISON = [
  "Here's how they compare:",
  '## Canyons Village at Park City Mountain',
  '- Terrain: fact A1',
  '- Getting there: fact A2',
  '## Park City Mountain Village',
  '- Terrain: fact B1',
  '- Getting there: fact B2',
  '## Good to know',
  '- an extra fact',
].join('\n');

describe('checkComparison', () => {
  it('reads each heading as a section with its bullets, and the extras last', () => {
    const c = checkComparison(COMPARISON);
    expect(c.isComparison).toBe(true);
    expect(c.ok).toBe(true);
    expect(c.sections.map((s) => s.heading)).toEqual(['Canyons Village at Park City Mountain', 'Park City Mountain Village']);
    expect(c.counts).toEqual([2, 2]);
    expect(c.extras).toEqual(['an extra fact']);
  });

  it('flags different bullet counts', () => {
    const c = checkComparison(COMPARISON.replace('- Getting there: fact B2\n', ''));
    expect(c.ok).toBe(false);
    expect(c.sameCount).toBe(false);
    expect(c.counts).toEqual([2, 1]);
  });

  it('flags labels in a different order', () => {
    const c = checkComparison(COMPARISON.replace('- Terrain: fact B1\n- Getting there: fact B2', '- Getting there: fact B2\n- Terrain: fact B1'));
    expect(c.sameCount).toBe(true);
    expect(c.sameLabels).toBe(false);
    expect(c.ok).toBe(false);
  });

  it('a reply with one heading or none is not a comparison', () => {
    expect(checkComparison('Try Autana.').isComparison).toBe(false);
    expect(checkComparison('## One\n- a\n- b').isComparison).toBe(false);
  });

  it('logs a mismatch and never changes the reply', () => {
    const log = vi.fn();
    logComparisonShape(COMPARISON, log);
    expect(log).not.toHaveBeenCalled();
    logComparisonShape(COMPARISON.replace('- Getting there: fact B2\n', ''), log);
    expect(log).toHaveBeenCalledWith('[mapr] comparison sections differ', { counts: [2, 1], sameLabels: false });
  });
});

describe('throughLines', () => {
  it('a reply with no line breaks goes straight through', () => {
    const fn = vi.fn((t) => `${t}!`);
    expect(throughLines('One. Two.', fn)).toBe('One. Two.!');
  });

  it('keeps the lines and markers through a sentence pass that changes nothing', () => {
    const text = 'Start here:\n1. \u{1F7E2} Mellow Moose, easy green\n2. \u{1F7E2} High Meadow Park, learning area\n## Heading';
    expect(throughLines(text, (t) => t.split(/(?<=[.!?])\s+/).join(' '))).toBe(text);
  });

  it('a dropped sentence drops only its line', () => {
    const text = 'Two picks:\n- Sunset Pizza, wood fired\n- Made Up Grill, steaks';
    const out = throughLines(text, (t) => t.split(/(?<=[.!?])\s+/).filter((s) => !s.includes('Made Up Grill')).join(' '));
    expect(out).toBe('Two picks:\n- Sunset Pizza, wood fired');
  });

  it('with the real fact guard: an unchecked distance in an item is cut, a checked one stays, and the list keeps its lines', () => {
    const route = { from: { name: 'Your location' }, to: { name: 'Canyons Village at Park City Mountain' }, mode: 'driving', miles: 1.1, km: 1.8, minutes: 4, card_distance: '1.1 mi', source: 'Google Maps' };
    const text = [
      "You're right by Canyons Village at Park City Mountain, so start there:",
      '1. \u{1F7E2} Mellow Moose, off High Meadow Express, easy green for beginners',
      '2. \u{1F7E2} High Meadow Park, dedicated learning area, 9 miles away',
      'Your location to Canyons Village at Park City Mountain: 1.1 mi, about 4 min driving with current traffic.',
    ].join('\n');
    const out = throughLines(text, (t) => guardReply(t, { routes: [route] }).reply);
    const lines = out.split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('1. \u{1F7E2} Mellow Moose, off High Meadow Express, easy green for beginners');
    expect(lines[2]).toMatch(/^2\. \u{1F7E2} High Meadow Park, dedicated learning area/u);
    expect(lines[2]).not.toMatch(/9 miles/);
    expect(lines[3]).toBe('Your location to Canyons Village at Park City Mountain: 1.1 mi, about 4 min driving with current traffic.');
  });

  it('text the pass adds at the end gets its own line', () => {
    expect(throughLines('Picks:\n- A thing\n- B thing', (t) => `${t} Added line.`)).toBe('Picks:\n- A thing\n- B thing\nAdded line.');
  });
});

describe('orderPlan (plan my day follows best_order)', () => {
  const stops = [{ name: 'Wyannie Malone Historical Museum' }, { name: 'Elbow Reef Lighthouse' }, { name: 'Hope Town Harbour' }];
  const reply = 'Here is your morning:\n1. Wyannie Malone Historical Museum, local history\n2. Elbow Reef Lighthouse, climb it\n3. Hope Town Harbour, the water\nYour address: {{address:2}}';

  it('puts the cards and the numbered list in best_order order and moves address tokens along', () => {
    const out = orderPlan(reply, stops, ['Elbow Reef Lighthouse', 'Hope Town Harbour', 'Wyannie Malone Historical Museum']);
    expect(out.stops.map((s) => s.name)).toEqual(['Elbow Reef Lighthouse', 'Hope Town Harbour', 'Wyannie Malone Historical Museum']);
    expect(out.reply).toBe('Here is your morning:\n1. Elbow Reef Lighthouse, climb it\n2. Hope Town Harbour, the water\n3. Wyannie Malone Historical Museum, local history\nYour address: {{address:1}}');
  });

  it('leaves a reply already in order alone', () => {
    const out = orderPlan(reply, stops, stops.map((s) => s.name));
    expect(out.reply).toBe(reply);
    expect(out.stops).toEqual(stops);
  });

  it('keeps the list when an item names no stop, and unknown stops go last', () => {
    const odd = 'Plan:\n1. Coffee first\n2. Elbow Reef Lighthouse';
    const out = orderPlan(odd, [...stops, { name: 'Somewhere Else' }], ['Hope Town Harbour', 'Elbow Reef Lighthouse']);
    expect(out.reply).toBe(odd);
    expect(out.stops.map((s) => s.name)).toEqual(['Hope Town Harbour', 'Elbow Reef Lighthouse', 'Wyannie Malone Historical Museum', 'Somewhere Else']);
  });

  it('bestOrderOf reads the latest best_order result', () => {
    expect(bestOrderOf([{ tool: 'route_between', out: {} }])).toBeNull();
    expect(bestOrderOf([{ tool: 'best_order', out: { order: ['A', 'B'] } }, { tool: 'best_order', out: { error: 'x' } }])).toEqual(['A', 'B']);
  });
});

describe('{{placeq:...}}: places with no card', () => {
  const catalog = [{ regionId: 'abacos', id: 'hope-town-harbour', name: 'Hope Town Harbour' }];

  it('unwraps to bare names, so every server pass (fact guard, open-now filter) reads the name', () => {
    const r = unwrapPlaceq('Try {{placeq:High Meadow Park|Canyons Village, Park City}} and {{placeq:Hope Town Harbour|Hope Town}}. {{place:1}} too.');
    expect(r.text).toBe('Try High Meadow Park and Hope Town Harbour. {{place:1}} too.');
    expect(r.named).toEqual([{ name: 'High Meadow Park', area: 'Canyons Village, Park City' }, { name: 'Hope Town Harbour', area: 'Hope Town' }]);
    expect(unwrapPlaceq('{{placeq:}} and {{placeq:X|}}').text).toBe(' and X');
  });

  it('wraps the first mention per line back, with the catalog place when the name is exact and unique', () => {
    const named = [{ name: 'High Meadow Park', area: 'Park City' }, { name: 'Hope Town Harbour', area: 'Hope Town' }];
    expect(wrapPlaceq('High Meadow Park, then High Meadow Park.\n- Hope Town Harbour', named, { catalog })).toBe(
      '{{placeq:High Meadow Park|Park City}}, then High Meadow Park.\n- {{placeq:Hope Town Harbour|Hope Town|abacos/hope-town-harbour}}'
    );
  });

  it('never wraps a card\'s name, inside another token, or inside a longer word', () => {
    const named = [{ name: 'Hope Town', area: 'Abacos' }, { name: 'Mellow Moose', area: '' }];
    expect(wrapPlaceq('{{place:1}} near Hope Towne and Mellow Moose.', named, { stops: [{ name: 'Mellow Moose' }] })).toBe('{{place:1}} near Hope Towne and Mellow Moose.');
    expect(wrapPlaceq('Plain text.', [], {})).toBe('Plain text.');
  });
});
