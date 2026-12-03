import { describe, it, expect, vi } from 'vitest';

const runTransaction = vi.fn();
vi.mock('firebase/firestore', () => ({ doc: (_db, ...p) => ({ path: p.join('/') }), runTransaction, serverTimestamp: () => 'ts' }));
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('./reviews', () => ({ syncMyReviewVisibility: async () => {} }));
const { claimUsername, GUEST_USERNAME_MESSAGE } = await import('./friends.js');

describe('claimUsername for a guest', () => {
  it('refuses with a message people can read, before touching the database', async () => {
    const err = await claimUsername({ uid: 'g', isAnonymous: true }, 'ann_g').catch((e) => e);
    expect(err.userMessage).toBe(GUEST_USERNAME_MESSAGE);
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('a linked account goes on to claim it', async () => {
    runTransaction.mockResolvedValueOnce(undefined);
    expect(await claimUsername({ uid: 'g', isAnonymous: false, email: 'a@b.co' }, '@Ann_G')).toBe('ann_g');
    expect(runTransaction).toHaveBeenCalledOnce();
  });
});
