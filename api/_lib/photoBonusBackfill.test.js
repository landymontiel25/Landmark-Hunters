import { describe, it, expect, vi } from 'vitest';

vi.mock('./photoBonus.js', () => ({ awardPhotoBonus: vi.fn(), CHECKED_FIELD: 'checkedUrls' }));
const { runPhotoBonusBackfill } = await import('./photoBonusBackfill.js');

// Just what runPhotoBonusBackfill reads: four collections, each .get().
function fakeDb(cols) {
  const snap = (rows) => ({ docs: rows.map((r, i) => ({ id: r.id || String(i), data: () => r })) });
  return { collection: (n) => ({ select: () => ({ get: async () => snap(cols[n] || []) }), get: async () => snap(cols[n] || []) }) };
}
const verified = (userId, landmarkId) => ({ userId, landmarkId, photoURLs: [`https://x/${userId}.jpg`], presence: { verified: true } });

describe('photo bonus back-pay with Mapr AI off (2026-12-31)', () => {
  it("never sends the photos of an account that turned Mapr AI off, and doesn't count them as left", async () => {
    const db = fakeDb({ checkins: [verified('on', 'a'), verified('off', 'b')] });
    const award = vi.fn(async () => ({ awarded: 10 }));
    const consentRefused = vi.fn(async (uid) => uid === 'off');
    const out = await runPhotoBonusBackfill(db, { award, consentRefused });
    expect(award.mock.calls.map((c) => c[1])).toEqual(['on']);
    expect(out).toMatchObject({ paid: 1, aiOff: 1, checkedThisRun: 1, leftAfterThisRun: 0, done: true });
  });
});
