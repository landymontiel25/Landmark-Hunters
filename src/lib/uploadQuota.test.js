// D6 (2026-12-31): a photo upload first names its path in upload_quota/{uid}
// (firestore.rules and storage.rules hold the real cap; scripts/rules-test.mjs).
import { describe, it, expect, vi } from 'vitest';

vi.mock('./firebase', () => ({ auth: null, db: null }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, col, id) => ({ path: `${col}/${id}` }),
  arrayUnion: (...v) => ({ arrayUnion: v }),
  serverTimestamp: () => 'server-time',
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
}));
vi.mock('firebase/storage', () => ({ uploadBytes: vi.fn() }));

const { reserveUpload, uploadCapped, UPLOAD_LIMIT_MESSAGE, UPLOADS_PER_DAY } = await import('./uploadQuota.js');
const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });
const P = 'checkin_photos/lm/ann_1.jpg';

describe('reserveUpload', () => {
  it('adds the path to the open window first', async () => {
    const update = vi.fn(async () => {});
    const set = vi.fn();
    await reserveUpload(P, { database: {}, uid: 'ann', update, set });
    expect(update).toHaveBeenCalledWith({ path: 'upload_quota/ann' }, { paths: { arrayUnion: [P] } });
    expect(set).not.toHaveBeenCalled();
  });

  it('no window yet, or a day old: starts one at the server time (never the phone clock)', async () => {
    const update = vi.fn(async () => {
      throw denied();
    });
    const set = vi.fn(async () => {});
    await reserveUpload(P, { database: {}, uid: 'ann', update, set });
    expect(set).toHaveBeenCalledWith({ path: 'upload_quota/ann' }, { windowStart: 'server-time', paths: [P] });
  });

  it(`a full window (${UPLOADS_PER_DAY}) still open: "try tomorrow", and the upload never starts`, async () => {
    const update = vi.fn(async () => {
      throw denied();
    });
    const set = vi.fn(async () => {
      throw denied();
    });
    const upload = vi.fn();
    const reserve = (path) => reserveUpload(path, { database: {}, uid: 'ann', update, set });
    await expect(uploadCapped({ fullPath: P }, new Uint8Array([1]), {}, { reserve, upload })).rejects.toMatchObject({ code: 'upload-limit', userMessage: UPLOAD_LIMIT_MESSAGE });
    expect(upload).not.toHaveBeenCalled();
  });

  it('a network failure is thrown as it is (the photo queue retries it), never as the limit', async () => {
    const update = vi.fn(async () => {
      throw Object.assign(new Error('offline'), { code: 'unavailable' });
    });
    await expect(reserveUpload(P, { database: {}, uid: 'ann', update, set: vi.fn() })).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('uploads after reserving, with the same path', async () => {
    const order = [];
    const reserve = vi.fn(async (p) => order.push(`reserve ${p}`));
    const upload = vi.fn(async () => order.push('upload'));
    await uploadCapped({ fullPath: P }, new Uint8Array([1]), { contentType: 'image/jpeg' }, { reserve, upload });
    expect(order).toEqual([`reserve ${P}`, 'upload']);
  });
});
