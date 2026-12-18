import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: vi.fn() },
  CameraResultType: { Uri: 'uri' },
  CameraSource: { Prompt: 'PROMPT' },
}));

import { Camera } from '@capacitor/camera';
import { pickPhoto } from './imageUtils';
import { PHOTO_FORMAT_MESSAGE, PHOTO_MAX_BYTES } from './photoLimits';

afterEach(() => vi.restoreAllMocks());

describe('pickPhoto', () => {
  it('revokes the web fallback blob: URL after reading it', async () => {
    Camera.getPhoto.mockResolvedValue({ webPath: 'blob:http://x/abc', format: 'jpeg' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ blob: async () => new Blob(['x'], { type: 'image/jpeg' }) });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const file = await pickPhoto();
    expect(file).toBeInstanceOf(File);
    expect(revoke).toHaveBeenCalledWith('blob:http://x/abc');
  });

  it('leaves a native (non-blob) webPath alone', async () => {
    Camera.getPhoto.mockResolvedValue({ webPath: 'capacitor://localhost/_capacitor_file_/p.jpg', format: 'jpeg' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ blob: async () => new Blob(['x'], { type: 'image/jpeg' }) });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await pickPhoto();
    expect(revoke).not.toHaveBeenCalled();
  });
});

// Attack 5 (2026-12-18): a photo the browser can't shrink is never uploaded
// as the original; it's refused here in plain words.
describe('pickPhoto: a photo the browser cannot shrink', () => {
  // The browser can't decode it (HEIC on desktop Chrome): the redraw fails.
  const cannotDecode = () => {
    vi.stubGlobal('Image', class {
      set src(_) {
        queueMicrotask(() => this.onerror?.());
      }
    });
  };
  afterEach(() => vi.unstubAllGlobals());

  it('refuses one over the 3 MB cap with "That photo\'s too big. Try a different one."', async () => {
    cannotDecode();
    Camera.getPhoto.mockResolvedValue({ webPath: 'capacitor://localhost/p.heic', format: 'heic' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ blob: async () => new Blob([new Uint8Array(PHOTO_MAX_BYTES + 1)], { type: 'image/heic' }) });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await expect(pickPhoto()).rejects.toMatchObject({ userMessage: "That photo's too big. Try a different one." });
  });

  it('refuses a small one that is not a JPEG (storage.rules takes only JPEGs)', async () => {
    cannotDecode();
    Camera.getPhoto.mockResolvedValue({ webPath: 'capacitor://localhost/p.heic', format: 'heic' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ blob: async () => new Blob(['x'], { type: 'image/heic' }) });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await expect(pickPhoto()).rejects.toMatchObject({ userMessage: PHOTO_FORMAT_MESSAGE });
  });

  it('refuses a JPEG it could not shrink under the cap', async () => {
    cannotDecode();
    Camera.getPhoto.mockResolvedValue({ webPath: 'capacitor://localhost/p.jpg', format: 'jpeg' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ blob: async () => new Blob([new Uint8Array(PHOTO_MAX_BYTES)], { type: 'image/jpeg' }) });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await expect(pickPhoto()).rejects.toMatchObject({ userMessage: "That photo's too big. Try a different one." });
  });
});
