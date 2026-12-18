import { describe, it, expect } from 'vitest';
import { AVATAR_MAX_BYTES, PHOTO_FORMAT_MESSAGE, PHOTO_MAX_BYTES, PHOTO_TOO_BIG_MESSAGE, assertUploadable, isJpeg } from './photoLimits';

// Kept in step with storage.rules (attack 5, 2026-12-18).
describe('photo upload caps', () => {
  it('match storage.rules: 3 MB for photos, 1 MB for avatars', () => {
    expect(PHOTO_MAX_BYTES).toBe(3 * 1024 * 1024);
    expect(AVATAR_MAX_BYTES).toBe(1024 * 1024);
  });

  it('lets a JPEG under the cap through', () => {
    const f = { size: PHOTO_MAX_BYTES - 1, type: 'image/jpeg' };
    expect(assertUploadable(f)).toBe(f);
  });

  it('refuses one at or over the cap with the plain message', () => {
    expect(() => assertUploadable({ size: PHOTO_MAX_BYTES, type: 'image/jpeg' })).toThrow(PHOTO_TOO_BIG_MESSAGE);
    expect(PHOTO_TOO_BIG_MESSAGE).toBe("That photo's too big. Try a different one.");
    expect(() => assertUploadable({ size: AVATAR_MAX_BYTES, type: 'image/jpeg' }, AVATAR_MAX_BYTES)).toThrow(PHOTO_TOO_BIG_MESSAGE);
  });

  it('refuses a non-JPEG under the cap', () => {
    for (const type of ['image/heic', 'image/png', 'image/webp']) {
      expect(() => assertUploadable({ size: 10, type })).toThrow(PHOTO_FORMAT_MESSAGE);
    }
  });

  it('judges a file with no type by its name', () => {
    expect(isJpeg({ name: 'a.JPG' })).toBe(true);
    expect(isJpeg({ name: 'a.heic' })).toBe(false);
  });
});
