// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase', () => ({ db: {} }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => p.join('/'),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  arrayUnion: (...v) => ({ union: v }),
  deleteField: () => 'DELETE',
}));

const { categoryResetPatch, clearTasteCaches, resetTaste, removeLearnedKind, removeLearnedCategory, TASTE_RESET_OFFLINE } = await import('./tasteReset');

beforeEach(() => localStorage.clear());

describe('correcting what Mapr learned (pre-launch, 2026-12-31)', () => {
  it('takes one category back to neutral in every city, and its "lean into it" answer', () => {
    const profile = { tagScores: { miami: { food: 60, beach: 20 }, all: { food: 30 }, philly: { beach: 5 } }, capAnswers: { food: 'yes' }, tagBoosts: { miami: { food: 'yes' } } };
    expect(categoryResetPatch(profile, 'food', 99)).toEqual({
      'tagScores.miami.food': 0,
      'tagScoresAt.miami.food': 99,
      'tagScores.all.food': 0,
      'tagScoresAt.all.food': 99,
      'capAnswers.food': 'DELETE',
      'tagBoosts.miami.food': 'DELETE',
    });
    expect(categoryResetPatch(profile, 'shopping', 99)).toEqual({});
  });

  it('writes the correction to the account and drops the picks worked out from it', async () => {
    localStorage.setItem('lh-nearby-picks:v1:me:3:x:10:', '{}');
    localStorage.setItem('lh-nearby-picks:v1:someone:3:x:10:', '{}');
    const write = vi.fn(async () => {});
    await removeLearnedKind('me', 'pizza', { write });
    expect(write).toHaveBeenCalledWith('users/me', { tasteRemovedKinds: { union: ['pizza'] } });
    expect(localStorage.getItem('lh-nearby-picks:v1:me:3:x:10:')).toBeNull();
    expect(localStorage.getItem('lh-nearby-picks:v1:someone:3:x:10:')).toBe('{}');
    const w2 = vi.fn(async () => {});
    await removeLearnedCategory('me', { tagScores: { miami: { food: 40 } } }, 'food', { nowMs: 1, write: w2 });
    expect(w2).toHaveBeenCalledWith('users/me', { 'tagScores.miami.food': 0, 'tagScoresAt.miami.food': 1 });
  });
});

describe('resetting what Mapr learned', () => {
  it('asks the server, then clears the taste kept on this phone', async () => {
    localStorage.setItem('landmarkhunters.profile.v1', JSON.stringify({ uid: 'me', tagScores: {} }));
    localStorage.setItem('lh-mapr-picks:v3:me:2::cell', '{}');
    localStorage.setItem('lh.draft.v1.mapr.planCache.me', '{"v":{},"t":1}');
    localStorage.setItem('lh.ratingQueue.me', '{}');
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, resetAt: 5 }) }));
    await expect(resetTaste('me', { fetchImpl, online: true })).resolves.toMatchObject({ ok: true });
    expect(fetchImpl.mock.calls[0][0]).toMatch(/\/api\/taste-reset$/);
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer t' } });
    expect(localStorage.getItem('landmarkhunters.profile.v1')).toBeNull();
    expect(localStorage.getItem('lh-mapr-picks:v3:me:2::cell')).toBeNull();
    expect(localStorage.getItem('lh.draft.v1.mapr.planCache.me')).toBeNull();
    // Not taste: a rating still waiting to sync stays.
    expect(localStorage.getItem('lh.ratingQueue.me')).toBe('{}');
  });

  it("offline, says it needs a connection and sends nothing; a refusal keeps the phone's copy", async () => {
    const fetchImpl = vi.fn();
    await expect(resetTaste('me', { fetchImpl, online: false })).rejects.toMatchObject({ userMessage: TASTE_RESET_OFFLINE });
    expect(fetchImpl).not.toHaveBeenCalled();
    localStorage.setItem('landmarkhunters.profile.v1', '{}');
    const refused = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ error: "Couldn't reset what I learned. Try again." }) }));
    await expect(resetTaste('me', { fetchImpl: refused, online: true })).rejects.toMatchObject({ userMessage: "Couldn't reset what I learned. Try again." });
    expect(localStorage.getItem('landmarkhunters.profile.v1')).toBe('{}');
    expect(clearTasteCaches(null)).toBe(0);
  });
});
