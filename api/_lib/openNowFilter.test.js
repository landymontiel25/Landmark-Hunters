import { describe, it, expect, vi } from 'vitest';
import { asksNoWait, CANT_CONFIRM_OPEN, CANT_SEE_WAITS, isOpenNow, openNowFilter, openNowKind } from './openNowFilter.js';

// place_hours results, as routeLookup.placeHours returns them.
const OPEN = (name) => ({ name, address: '', openNow: true, closesAt: '10:00 PM', source: 'Google Maps' });
const SHUT = (name) => ({ name, address: '', openNow: false, opensAt: '5:00 PM', source: 'Google Maps' });
const NOW = Date.parse('2026-12-29T19:00:00Z');

// A fake lookup that answers by place name, recording every query.
function fakeLookup(table) {
  const calls = [];
  const lookup = vi.fn(async ({ place }) => {
    calls.push(place);
    const key = Object.keys(table).find((k) => place.toLowerCase().startsWith(k.toLowerCase()));
    const v = key ? table[key] : { error: `Couldn't find "${place}".` };
    if (v instanceof Error) throw v;
    return v;
  });
  return { lookup, calls };
}
const stop = (name, extra = {}) => ({ external: true, name, address: '', url: '', reason: '', ...extra });

describe('openNowFilter', () => {
  it('keeps only the places Google says are open now, and takes the closed one out of the words', async () => {
    const { lookup } = fakeLookup({ 'Versailles Restaurant': OPEN('Versailles Restaurant'), 'Kiki on the River': SHUT('Kiki on the River'), 'Pollos & Jarras': OPEN('Pollos & Jarras') });
    const r = await openNowFilter({
      reply: 'Versailles Restaurant is a Cuban classic {{address:1}}. Kiki on the River does Greek by the water. Pollos & Jarras is right downtown {{address:3}}.',
      stops: [stop('Versailles Restaurant'), stop('Kiki on the River'), stop('Pollos & Jarras')],
      lookup,
      ask: 'restaurants with no wait right now',
      near: { lat: 25.77, lng: -80.19 },
      now: NOW,
    });
    expect(r.stops.map((s) => s.name)).toEqual(['Versailles Restaurant', 'Pollos & Jarras']);
    expect(r.keptFrom).toEqual([1, 3]);
    expect(r.reply).not.toMatch(/Kiki/);
    // The third stop's address token now points at the second card.
    expect(r.reply).toContain('Pollos & Jarras is right downtown {{address:2}}.');
    expect(r.reply).toContain(CANT_SEE_WAITS);
    expect(r.none).toBe(false);
  });

  it('says plainly that none are open, with no cards, when every place is closed', async () => {
    const { lookup } = fakeLookup({ 'Kiki on the River': SHUT('Kiki on the River'), 'Joe\'s Stone Crab': { name: "Joe's Stone Crab", temporarilyClosed: true } });
    const r = await openNowFilter({
      reply: "Kiki on the River and Joe's Stone Crab both have no wait tonight.",
      stops: [stop('Kiki on the River'), stop("Joe's Stone Crab")],
      lookup,
      ask: 'restaurants open right now',
      near: { lat: 25.77, lng: -80.19 },
    });
    expect(r.stops).toEqual([]);
    expect(r.none).toBe(true);
    expect(r.reply).toBe("I couldn't find any restaurants open right now near you.");
  });

  it('drops a stop whose lookup failed, threw, or found a different place', async () => {
    const { lookup } = fakeLookup({
      'Versailles Restaurant': OPEN('Versailles Restaurant'),
      'Mystery Diner': { error: 'The hours lookup failed.' },
      'Thrown Cafe': new Error('boom'),
      'Little Bread': OPEN('Some Other Bakery'),
      'No Hours Grill': { name: 'No Hours Grill', error: 'Google has no hours listed for this place.' },
    });
    const r = await openNowFilter({
      reply: 'Try Versailles Restaurant. Mystery Diner is fun. Thrown Cafe has great coffee. Little Bread is cozy. No Hours Grill is new.',
      stops: [stop('Versailles Restaurant'), stop('Mystery Diner'), stop('Thrown Cafe'), stop('Little Bread'), stop('No Hours Grill')],
      lookup,
      ask: 'where can I eat right now',
    });
    expect(r.stops.map((s) => s.name)).toEqual(['Versailles Restaurant']);
    for (const gone of ['Mystery Diner', 'Thrown Cafe', 'Little Bread', 'No Hours Grill']) expect(r.reply).not.toContain(gone);
    expect(r.reply).toBe('Try Versailles Restaurant.');
  });

  it('reuses the lookups the model already made instead of looking them up again', async () => {
    const { lookup, calls } = fakeLookup({ 'Pollos & Jarras': OPEN('Pollos & Jarras') });
    const r = await openNowFilter({
      reply: 'Versailles Restaurant and Pollos & Jarras are both good.',
      stops: [stop('Versailles Restaurant'), stop('Pollos & Jarras')],
      lookups: [OPEN('Versailles Restaurant')],
      lookup,
      ask: 'any restaurants open now',
    });
    expect(calls).toEqual(['Pollos & Jarras']);
    expect(r.stops).toHaveLength(2);
  });

  it('never names a closed place the model looked up, even one with no card', async () => {
    const { lookup } = fakeLookup({ 'Versailles Restaurant': OPEN('Versailles Restaurant') });
    const r = await openNowFilter({
      reply: 'Versailles Restaurant is open. I skipped Kiki on the River since it opens later.',
      stops: [stop('Versailles Restaurant')],
      lookups: [SHUT('Kiki on the River')],
      lookup,
      ask: 'restaurants open right now',
    });
    expect(r.reply).not.toMatch(/Kiki/);
    expect(r.stops).toHaveLength(1);
  });

  it('removes list lines for dropped places and renumbers the rest', async () => {
    const { lookup } = fakeLookup({ 'Versailles Restaurant': OPEN('Versailles Restaurant'), 'Kiki on the River': SHUT('Kiki on the River'), 'Pollos & Jarras': OPEN('Pollos & Jarras') });
    const r = await openNowFilter({
      reply: 'Here you go:\n1. Versailles Restaurant\n2. Kiki on the River\n3. Pollos & Jarras',
      stops: [stop('Versailles Restaurant'), stop('Kiki on the River'), stop('Pollos & Jarras')],
      lookup,
      ask: 'restaurants open right now',
    });
    expect(r.reply).toBe('Here you go:\n1. Versailles Restaurant\n2. Pollos & Jarras');
  });

  it('names the open places itself when the only sentence naming one also named a closed one', async () => {
    const { lookup } = fakeLookup({ 'Versailles Restaurant': OPEN('Versailles Restaurant'), 'Kiki on the River': SHUT('Kiki on the River') });
    const r = await openNowFilter({
      reply: 'Try Versailles Restaurant or Kiki on the River, both with no wait.',
      stops: [stop('Versailles Restaurant'), stop('Kiki on the River')],
      lookup,
      ask: 'restaurants with no wait right now',
    });
    expect(r.reply).toBe(`Versailles Restaurant is open right now. ${CANT_SEE_WAITS}`);
  });

  it("says it couldn't confirm what's open when the lookups are paused (spend cap)", async () => {
    const lookup = () => ({ error: 'Google lookups are paused for the rest of today.' });
    const r = await openNowFilter({
      reply: 'Versailles Restaurant is a good pick.',
      stops: [stop('Versailles Restaurant')],
      lookup,
      ask: 'restaurants with no wait right now',
    });
    expect(r.stops).toEqual([]);
    expect(r.reply).toBe(CANT_CONFIRM_OPEN);
  });

  it('never promises no wait', async () => {
    const { lookup } = fakeLookup({ 'Versailles Restaurant': OPEN('Versailles Restaurant') });
    const r = await openNowFilter({
      reply: "Versailles Restaurant is open. There's usually no wait at this hour.",
      stops: [stop('Versailles Restaurant')],
      lookup,
      ask: 'restaurant with no wait',
    });
    expect(r.reply).toBe(`Versailles Restaurant is open. ${CANT_SEE_WAITS}`);
  });

  it('times out a lookup that never answers', async () => {
    const r = await openNowFilter({ reply: 'Try Slow Diner.', stops: [stop('Slow Diner')], lookup: () => new Promise(() => {}), ask: 'food right now', timeoutMs: 10 });
    expect(r.stops).toEqual([]);
    expect(r.reply).toBe(CANT_CONFIRM_OPEN);
  });
});

describe('open-now helpers', () => {
  it('counts only a lookup that says openNow, never a closed or failed one', () => {
    expect(isOpenNow(OPEN('A'))).toBe(true);
    expect(isOpenNow(SHUT('A'))).toBe(false);
    expect(isOpenNow({ name: 'A', openNow: true, temporarilyClosed: true })).toBe(false);
    expect(isOpenNow({ name: 'A', permanentlyClosed: true })).toBe(false);
    expect(isOpenNow({ error: 'x', openNow: true })).toBe(false);
    expect(isOpenNow(null)).toBe(false);
  });

  it('reads the kind of place and a wait ask', () => {
    expect(openNowKind('restaurants with no wait')).toBe('restaurants');
    expect(openNowKind('coffee right now')).toBe('cafes');
    expect(openNowKind('bars still open')).toBe('bars');
    expect(openNowKind('spots open now')).toBe('places');
    expect(asksNoWait('restaurant with no wait right now')).toBe(true);
    expect(asksNoWait('restaurants open now')).toBe(false);
  });
});
