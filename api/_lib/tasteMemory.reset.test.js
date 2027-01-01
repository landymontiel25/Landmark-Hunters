import { describe, it, expect } from 'vitest';
import { loadTasteMemory } from './tasteMemory.js';

// Mapr chat's taste memory honors "What Mapr learned" (pre-launch,
// 2026-12-31): nothing from before a reset, no kind the traveler removed.
const RESET = Date.UTC(2026, 11, 1);
const ts = (ms) => ({ toMillis: () => ms });
const review = (id, name, ms) => ({ landmarkId: id, landmarkName: name, region: 'nowhere', categories: ['food'], ratingTier: 'highly-recommend', wouldReturn: 'yes', updatedAt: ts(ms) });

function fakeDb({ reviews = [], checkins = [], user = {} }) {
  const q = (rows) => ({ where: () => q(rows), select: () => q(rows), limit: () => q(rows), get: async () => ({ docs: rows.map((r) => ({ data: () => r })) }) });
  return {
    collection: (name) =>
      name === 'users' ? { doc: () => ({ get: async () => ({ exists: true, data: () => user }) }) } : q(name === 'reviews' ? reviews : checkins),
  };
}

describe("Mapr's taste memory after a reset or a correction", () => {
  const reviews = [review('a', 'Old Pizza', RESET - 1000), review('b', 'New Pizza', RESET + 1000), review('c', 'Corner Sushi', RESET + 2000)];

  it('counts only what came after the reset', async () => {
    const all = await loadTasteMemory(fakeDb({ reviews }), 'me');
    expect(all.rated).toBe(3);
    const since = await loadTasteMemory(fakeDb({ reviews, user: { tasteResetAt: RESET } }), 'me');
    expect(since.rated).toBe(2);
    expect(since.goBack).not.toContain('Old Pizza');
  });

  it('leaves out kinds the traveler removed', async () => {
    const pizzas = reviews.slice(1).concat(review('d', 'Other Pizza', RESET + 3000));
    expect((await loadTasteMemory(fakeDb({ reviews: pizzas }), 'me')).loves.map((e) => e.kind)).toContain('pizza');
    const m = await loadTasteMemory(fakeDb({ reviews: pizzas, user: { tasteRemovedKinds: ['pizza'] } }), 'me');
    expect(m.loves.map((e) => e.kind)).not.toContain('pizza');
  });
});
