import { describe, it, expect, beforeEach } from 'vitest';
import { CITY_ENTRY_KEY, MIN_REPROMPT_MS, readCityEntryState, saveCityEntryState, stepCityEntry } from './cityEntry';
import { getRegion } from '../data/regions';

const north = (cityId, km) => {
  const c = getRegion(cityId).center;
  return { lat: c.lat + ((km * 1000) / 6371000) * (180 / Math.PI), lng: c.lng, accuracy: 20 };
};
const quizCities = (id) => id === 'park-city';

// Runs fixes through stepCityEntry the way the prompt does, keeping state.
function run(fixes, { canPrompt = quizCities, start = {}, t0 = 1e12, gap = 60 * 1000 } = {}) {
  let state = start;
  const prompts = [];
  fixes.forEach((fix, i) => {
    const r = stepCityEntry(fix, state, { canPrompt, now: t0 + i * gap });
    state = r.state;
    if (r.promptCityId) prompts.push(r.promptCityId);
  });
  return { state, prompts };
}

describe('stepCityEntry (owner, 2026-12-25)', () => {
  it('asks once on outside -> inside', () => {
    const { prompts, state } = run([north('park-city', 40), north('park-city', 10)]);
    expect(prompts).toEqual(['park-city']);
    expect(state['park-city'].inside).toBe(true);
    expect(state['park-city'].lastPromptAt).toBeGreaterThan(0);
  });

  it('counts a first launch already inside as one arrival', () => {
    expect(run([north('park-city', 1)]).prompts).toEqual(['park-city']);
  });

  it("doesn't ask again while you stay inside, or after a restart inside", () => {
    const first = run([north('park-city', 2), north('park-city', 5), north('park-city', 1)]);
    expect(first.prompts).toEqual(['park-city']);
    expect(run([north('park-city', 3)], { start: first.state, t0: 2e12 }).prompts).toEqual([]);
  });

  it("doesn't ask again for jitter at the edge", () => {
    const edge = [14.9, 15.1, 14.95, 16, 17.5, 14.8, 17.9, 15.2, 14.99];
    expect(run(edge.map((km) => north('park-city', km))).prompts).toEqual(['park-city']);
  });

  it('asks again after a real exit (past radius + 20%) and re-entry', () => {
    const gap = MIN_REPROMPT_MS;
    const { prompts } = run([north('park-city', 5), north('park-city', 18.5), north('park-city', 5)], { gap });
    expect(prompts).toEqual(['park-city', 'park-city']);
  });

  it('holds a re-entry within the minimum gap', () => {
    const { prompts } = run([north('park-city', 5), north('park-city', 30), north('park-city', 5)], { gap: 60 * 1000 });
    expect(prompts).toEqual(['park-city']);
  });

  it('never asks for a city without a quiz', () => {
    // Miami has a radius but no quiz file yet.
    const { prompts, state } = run([north('miami', 40), north('miami', 1), north('miami', 40), north('miami', 1)], { gap: MIN_REPROMPT_MS });
    expect(prompts).toEqual([]);
    expect(state.miami).toBeUndefined();
    expect(run([north('park-city', 1)], { canPrompt: () => false }).prompts).toEqual([]);
  });

  it('ignores a fix too rough to trust', () => {
    expect(run([{ ...north('park-city', 1), accuracy: 5000 }]).prompts).toEqual([]);
  });
});

describe('city entry storage', () => {
  beforeEach(() => {
    const m = new Map();
    globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  });

  it('round-trips and survives junk', () => {
    expect(readCityEntryState()).toEqual({});
    saveCityEntryState({ 'park-city': { inside: true, lastPromptAt: 5 } });
    expect(readCityEntryState()).toEqual({ 'park-city': { inside: true, lastPromptAt: 5 } });
    localStorage.setItem(CITY_ENTRY_KEY, 'not json');
    expect(readCityEntryState()).toEqual({});
  });
});
