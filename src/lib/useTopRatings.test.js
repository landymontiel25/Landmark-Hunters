import { describe, it, expect, vi } from 'vitest';

vi.mock('./landmarkRatings', () => ({ loadLandmarkRatings: vi.fn() }));
const { topCandidates, TOP_RANK_MAX, PICKER_RANK_MAX } = await import('./useTopRatings');

describe('topCandidates (which places Top Landmarks looks up on Google)', () => {
  const lm = (id, extra = {}) => ({ id, regionId: 'miami', ...extra });
  it('looks up every place in a city that fits the cap', () => {
    const miami = Array.from({ length: TOP_RANK_MAX - 1 }, (_, i) => lm(`p${i}`));
    expect(topCandidates(miami)).toHaveLength(TOP_RANK_MAX - 1);
  });
  it('past the cap, hand-picked places go first, then imported ones', () => {
    const imported = Array.from({ length: TOP_RANK_MAX }, (_, i) => lm(`osm-w${i}`, { source: 'osm' }));
    const out = topCandidates([...imported, lm('vizcaya'), lm('wynwood-walls')]);
    expect(out).toHaveLength(TOP_RANK_MAX);
    expect(out.slice(0, 2).map((l) => l.id)).toEqual(['vizcaya', 'wynwood-walls']);
  });
  it("the planner's own cap: a 65-place list is looked up whole; the Landmarks tab's stays 50", () => {
    expect(TOP_RANK_MAX).toBe(50);
    expect(PICKER_RANK_MAX).toBe(200);
    const list = Array.from({ length: 65 }, (_, i) => lm(`p${i}`));
    expect(topCandidates(list)).toHaveLength(50);
    expect(topCandidates(list, PICKER_RANK_MAX)).toHaveLength(65);
    expect(topCandidates(Array.from({ length: 250 }, (_, i) => lm(`q${i}`)), PICKER_RANK_MAX)).toHaveLength(200);
  });
});
