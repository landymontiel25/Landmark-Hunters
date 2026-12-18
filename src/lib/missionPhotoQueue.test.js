// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase', () => ({ db: null, storage: null, auth: null, appCheckInstance: null }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./leaderboard', () => ({ addCheckinPhoto: vi.fn() }));

const outbox = await import('./outbox');
const { makeMissionPhotoHandler, missionPhotoState } = await import('./missionPhotoQueue');

const lm = { id: 'abaco-beach-resort', region: 'abacos', regionId: 'abacos', name: 'Abaco Beach Resort' };
const job = { id: 'j1', uid: 'u1', kind: 'missionPhoto', payload: { landmark: lm, photoURL: 'https://x/p.jpg' } };

describe('mission photo: another check still running (attack 6, 2026-12-18)', () => {
  beforeEach(() => {
    outbox._resetOutboxForTests();
    localStorage.clear();
  });

  it('says why in plain words, keeps the job and tries again later', async () => {
    const check = vi.fn(async () => ({ awarded: 0, reason: 'in-progress', why: 'x' }));
    const run = makeMissionPhotoHandler({ check, waiting: async () => false, markDone: vi.fn() });
    const out = await run(job);
    const msg = "This photo's already being checked. Give it a minute, then try again.";
    expect(out).toMatchObject({ retry: true, notice: msg });
    expect(missionPhotoState('u1', lm.id)).toMatchObject({ status: 'checking', note: msg });
  });
});
