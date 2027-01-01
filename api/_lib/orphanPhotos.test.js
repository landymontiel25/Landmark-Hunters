import { describe, it, expect } from 'vitest';
import { pathsInString, collectPaths, findOrphans } from './orphanPhotos.js';

const URL = (path) => `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(path)}?alt=media&token=abc`;
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-31T12:00:00Z');

describe('orphan photo cleanup (scripts/cleanup-orphan-photos.mjs)', () => {
  it('reads a path from a download URL, a gs:// URL and a bare path', () => {
    expect(pathsInString(URL('checkin_photos/lm/ann_1.jpg'))).toEqual(['checkin_photos/lm/ann_1.jpg']);
    expect(pathsInString('gs://demo.appspot.com/review_photos/lm/ann_2.jpg')).toEqual(['review_photos/lm/ann_2.jpg']);
    expect(pathsInString('tip_photos/ann/x.jpg')).toEqual(['tip_photos/ann/x.jpg']);
    expect(pathsInString('avatars/ann.jpg')).toEqual([]);
    expect(pathsInString(42)).toEqual([]);
  });

  it('collects paths from any field, at any depth', () => {
    const doc = { photoURL: URL('checkin_photos/a/u_1.jpg'), photoURLs: [URL('checkin_photos/a/u_2.jpg')], tip: { photo: { url: URL('tip_photos/u/t.jpg') } }, n: 3, at: new Date(0) };
    expect([...collectPaths(doc)].sort()).toEqual(['checkin_photos/a/u_1.jpg', 'checkin_photos/a/u_2.jpg', 'tip_photos/u/t.jpg']);
  });

  it('only old, unreferenced files in the photo folders are orphans; a file with no date is kept', () => {
    const files = [
      { path: 'checkin_photos/a/u_1.jpg', createdMs: NOW - 30 * DAY }, // still on its check-in
      { path: 'checkin_photos/a/u_2.jpg', createdMs: NOW - 30 * DAY }, // its check-in was deleted
      { path: 'review_photos/a/u_3.jpg', createdMs: NOW - 2 * DAY }, // too new: an offline check-in may still sync
      { path: 'tip_photos/u/t.jpg', createdMs: NaN },
      { path: 'avatars/u.jpg', createdMs: NOW - 90 * DAY },
      { path: 'landmark_photos/a/u.jpg', createdMs: NOW - 60 * DAY },
    ];
    const referenced = new Set(['checkin_photos/a/u_1.jpg']);
    expect(findOrphans({ files, referenced, nowMs: NOW }).map((f) => f.path)).toEqual(['landmark_photos/a/u.jpg', 'checkin_photos/a/u_2.jpg']);
    expect(findOrphans({ files, referenced, nowMs: NOW, minAgeMs: 1 * DAY }).map((f) => f.path)).toContain('review_photos/a/u_3.jpg');
  });
});
