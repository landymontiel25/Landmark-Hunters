import { describe, it, expect } from 'vitest';
import { reviewsMap, summaryScorer } from './maprChatRanking.js';

// Mapr chat's taste fit carries the rating-aspects boost (maprRank/aspectTaste.js)
// from the server-loaded aspects, like every other Mapr surface.
describe('Mapr chat: rating aspects', () => {
  const place = { id: 'b', regionId: 'milan', categories: ['food'] };
  const aspects = { 'milan/b': { n: 4, loved: { food: 4 }, disliked: {} } };
  const reviews = Array.from({ length: 10 }, (_, i) => ({ landmarkId: `r${i}`, region: 'milan', tier: 'highly-recommend', lovedOrder: ['food'], dislikedOrder: [] }));

  it('reviewsMap keeps lovedOrder / dislikedOrder (cleaned, at most 4)', () => {
    const m = reviewsMap([{ landmarkId: 'x', tier: 'worth-trying', lovedOrder: ['food', 3, '', 'price', 'location', 'atmosphere', 'extra'], dislikedOrder: 'bad' }]);
    expect(m.x.lovedOrder).toEqual(['food', 'price', 'location', 'atmosphere']);
    expect(m.x.dislikedOrder).toEqual([]);
  });

  it('summaryScorer includes the aspect boost', () => {
    const myReviews = reviewsMap(reviews);
    const plain = summaryScorer({ all: { food: 5 } })(place);
    expect(plain).toBe(5);
    const boosted = summaryScorer({ all: { food: 5 } }, null, { aspects, myReviews })(place);
    expect(boosted).toBeGreaterThan(plain);
    // No aspects doc, or reviews without aspects: unchanged.
    expect(summaryScorer({ all: { food: 5 } }, null, { aspects: {}, myReviews })(place)).toBe(plain);
    expect(summaryScorer({ all: { food: 5 } }, null, { aspects, myReviews: reviewsMap(reviews.map((r) => ({ ...r, lovedOrder: [] }))) })(place)).toBe(plain);
  });
});
