// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase', () => ({ db: null, storage: null, auth: null, appCheckInstance: null }));
vi.mock('./leaderboard', () => ({ uploadCheckinPhotoFile: vi.fn(), addCheckinPhotoURL: vi.fn(), MAX_CHECKIN_PHOTOS: 9 }));

const outbox = await import('./outbox');
const pq = await import('./photoQueue');

const landmark = { id: 'alburys-sail-shop', name: "Albury's Sail Shop", region: 'abacos' };
const review = (photoURLs = []) => ({ exists: () => true, data: () => ({ photoURLs }) });
const none = { exists: () => false };

describe("a rating's photo that couldn't upload waits on the phone (owner, 2026-11-24)", () => {
  beforeEach(() => outbox._resetOutboxForTests());

  it('waits for the rating to save, then uploads and attaches it on its own', async () => {
    let saved = false;
    const read = vi.fn(async () => (saved ? review([]) : none));
    let net = false;
    const upload = vi.fn(async () => {
      if (!net) throw new Error('offline');
      return 'https://firebasestorage.googleapis.com/v0/b/b/o/r.jpg';
    });
    const attach = vi.fn(async () => {});
    outbox.registerOutboxHandler('reviewPhotos', pq.makeReviewPhotosHandler({ read, upload, attach, checkinCount: async () => 0, checkinUpload: vi.fn(), checkinAttach: vi.fn() }));
    await pq.queueReviewPhotos({ userId: 'u1', landmark, files: [new Blob(['p'])] });

    await outbox.flushOutbox('u1'); // the rating isn't saved yet
    saved = true;
    await outbox.flushOutbox('u1'); // no connection for the photo
    expect(attach).not.toHaveBeenCalled();
    net = true;
    const notices = [];
    window.addEventListener(outbox.OUTBOX_NOTICE_EVENT, (e) => notices.push(e.detail.message));
    await outbox.flushOutbox('u1');
    expect(attach).toHaveBeenCalledWith('u1', landmark.id, ['https://firebasestorage.googleapis.com/v0/b/b/o/r.jpg']);
    expect(await outbox.listJobs('u1', 'reviewPhotos')).toEqual([]);
    expect(notices).toContain("Your photo for Albury's Sail Shop uploaded.");
    // Now that it's up, the photo bonus is checked in the background (owner, 2026-11-25).
    expect((await outbox.listJobs('u1', 'photoBonus')).map((j) => j.payload.landmarkId)).toEqual([landmark.id]);
  });

  it('never uploads or attaches twice when a later step fails, and overflow goes to the check-in once', async () => {
    const upload = vi.fn(async (_u, _l, f) => `https://x/${f.size}`);
    const attach = vi.fn(async () => {});
    let fail = true;
    const checkinUpload = vi.fn(async () => 'https://x/checkin');
    const checkinAttach = vi.fn(async () => {
      if (fail) throw new Error('drop');
    });
    // Two photos, one free slot on the rating.
    outbox.registerOutboxHandler('reviewPhotos', pq.makeReviewPhotosHandler({ read: async () => review(['a', 'b']), upload, attach, checkinCount: async () => 0, checkinUpload, checkinAttach }));
    await pq.queueReviewPhotos({ userId: 'u1', landmark, files: [new Blob(['1']), new Blob(['22'])] });
    await outbox.flushOutbox('u1');
    fail = false;
    await outbox.flushOutbox('u1');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledTimes(1);
    // The overflow photo went up once; attaching failed once, then landed.
    expect(checkinUpload).toHaveBeenCalledTimes(1);
    expect(checkinAttach).toHaveBeenCalledTimes(2);
    expect(checkinAttach).toHaveBeenLastCalledWith('u1', landmark.id, 'https://x/checkin');
    expect(await outbox.listJobs('u1', 'reviewPhotos')).toEqual([]);
  });

  it('a check-in photo waits too; a full gallery says so and stops', async () => {
    const upload = vi.fn(async () => 'https://x/c.jpg');
    outbox.registerOutboxHandler('checkinPhoto', pq.makeCheckinPhotoHandler({ count: async () => 9, upload, attach: vi.fn() }));
    const notices = [];
    window.addEventListener(outbox.OUTBOX_NOTICE_EVENT, (e) => notices.push(e.detail.message));
    await pq.queueCheckinPhoto({ userId: 'u1', landmarkId: landmark.id, landmarkName: landmark.name, file: new Blob(['x']) });
    await outbox.flushOutbox('u1');
    expect(upload).not.toHaveBeenCalled();
    expect(await outbox.listJobs('u1')).toEqual([]);
    expect(notices).toContain('This check-in already has 9 photos, the most it can hold.');
  });

  it('a check-in photo syncs exactly once across two flushes and a crash mid-flush', async () => {
    const gallery = new Set();
    const upload = vi.fn(async () => 'https://x/once.jpg');
    let crash = true;
    const attach = vi.fn(async (_u, _l, url) => {
      gallery.add(url); // arrayUnion
      // The phone closes right after the write, before the job is cleared.
      if (crash) throw new Error('app closed');
    });
    outbox.registerOutboxHandler('checkinPhoto', pq.makeCheckinPhotoHandler({ count: async () => gallery.size, upload, attach }));
    await pq.queueCheckinPhoto({ userId: 'u1', landmarkId: landmark.id, landmarkName: landmark.name, file: new Blob(['x']) });
    await outbox.flushOutbox('u1');
    expect((await outbox.listJobs('u1', 'checkinPhoto'))[0].payload.url).toBe('https://x/once.jpg');
    crash = false;
    // Two flushes at once (online event and app back to the front together).
    await Promise.all([outbox.flushOutbox('u1'), outbox.flushOutbox('u1')]);
    await outbox.flushOutbox('u1');
    expect(upload).toHaveBeenCalledTimes(1);
    expect([...gallery]).toEqual(['https://x/once.jpg']);
    expect(await outbox.listJobs('u1', 'checkinPhoto')).toEqual([]);
    // One bonus check for the place, however many runs.
    expect((await outbox.listJobs('u1', 'photoBonus')).length).toBeLessThanOrEqual(1);
  });
});
