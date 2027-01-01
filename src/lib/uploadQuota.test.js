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
  getDoc: vi.fn(),
}));
vi.mock('firebase/storage', () => ({ uploadBytes: vi.fn() }));

const { reserveUpload, uploadCapped, windowFull, UPLOAD_LIMIT_MESSAGE, UPLOADS_PER_DAY } = await import('./uploadQuota.js');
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

  const NOW = Date.parse('2026-12-31T12:00:00Z');
  const ts = (ms) => ({ toMillis: () => ms });
  const refuse = () => vi.fn(async () => {
    throw denied();
  });
  const snapOf = (data) => vi.fn(async () => ({ exists: () => !!data, data: () => data }));
  const full = { windowStart: ts(NOW - 60 * 60 * 1000), paths: Array.from({ length: UPLOADS_PER_DAY }, (_, i) => `p${i}`) };

  it(`only a full (${UPLOADS_PER_DAY}) window the doc shows still open refuses: "try tomorrow", and the upload never starts`, async () => {
    const upload = vi.fn();
    const reserve = (path) => reserveUpload(path, { database: {}, uid: 'ann', update: refuse(), set: refuse(), read: snapOf(full), nowMs: () => NOW });
    await expect(uploadCapped({ fullPath: P }, new Uint8Array([1]), {}, { reserve, upload })).rejects.toMatchObject({ code: 'upload-limit', userMessage: UPLOAD_LIMIT_MESSAGE });
    expect(upload).not.toHaveBeenCalled();
  });

  it('phase 1 fails open: rules not deployed (permission-denied, no doc), a timeout or no signal never stop the upload', async () => {
    const offline = vi.fn(async () => {
      throw Object.assign(new Error('offline'), { code: 'unavailable' });
    });
    const cases = [
      { update: refuse(), set: refuse(), read: refuse() }, // rules not deployed: nothing readable either
      { update: refuse(), set: refuse(), read: snapOf(null) }, // no doc
      { update: offline, set: offline, read: offline }, // no signal
      { update: refuse(), set: refuse(), read: snapOf({ ...full, paths: ['a'] }) }, // not full
      { update: refuse(), set: refuse(), read: snapOf({ ...full, windowStart: ts(NOW - 25 * 60 * 60 * 1000) }) }, // a day old
    ];
    for (const c of cases) {
      const upload = vi.fn(async () => 'up');
      const reserve = (path) => reserveUpload(path, { database: {}, uid: 'ann', ...c, nowMs: () => NOW });
      await expect(uploadCapped({ fullPath: P }, new Uint8Array([1]), {}, { reserve, upload })).resolves.toBe('up');
      expect(upload).toHaveBeenCalledOnce();
    }
  });

  it('a reservation that times out goes ahead unreserved', async () => {
    const hang = vi.fn(() => new Promise(() => {}));
    await expect(reserveUpload(P, { database: {}, uid: 'ann', update: hang, set: hang, read: hang, timeoutMs: 5 })).resolves.toBe('unreserved');
  });

  it('windowFull reads the doc: full and under a day old', () => {
    expect(windowFull(full, NOW)).toBe(true);
    expect(windowFull({ ...full, paths: full.paths.slice(1) }, NOW)).toBe(false);
    expect(windowFull({ ...full, windowStart: ts(NOW - 24 * 60 * 60 * 1000) }, NOW)).toBe(false);
    expect(windowFull({ paths: full.paths }, NOW)).toBe(false);
    expect(windowFull(null, NOW)).toBe(false);
  });

  it('uploads after reserving, with the same path', async () => {
    const order = [];
    const reserve = vi.fn(async (p) => order.push(`reserve ${p}`));
    const upload = vi.fn(async () => order.push('upload'));
    await uploadCapped({ fullPath: P }, new Uint8Array([1]), { contentType: 'image/jpeg' }, { reserve, upload });
    expect(order).toEqual([`reserve ${P}`, 'upload']);
  });
});
