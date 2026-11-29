import { describe, it, expect, vi, beforeEach } from 'vitest';

// Camera photos also save to the iPhone's Photos (owner, 2026-11-29): every
// Camera.getPhoto call asks for it. The plugin skips the save for a photo
// picked from the library.
const getPhoto = vi.fn();
vi.mock('@capacitor/camera', () => ({
  Camera: { getPhoto: (...a) => getPhoto(...a) },
  CameraResultType: { Uri: 'uri' },
  CameraSource: { Camera: 'CAMERA', Prompt: 'PROMPT', Photos: 'PHOTOS' },
  CameraDirection: { Rear: 'REAR' },
}));
vi.mock('@capacitor/geolocation', () => ({ Geolocation: { getCurrentPosition: vi.fn() } }));

beforeEach(() => {
  getPhoto.mockReset();
  getPhoto.mockRejectedValue(new Error('User cancelled photos app'));
});

describe('saveToGallery', () => {
  it('is on for the mission camera (camera only, never the library)', async () => {
    const { takeMissionPhoto } = await import('./missionPhoto');
    expect(await takeMissionPhoto()).toBeNull();
    expect(getPhoto).toHaveBeenCalledWith(expect.objectContaining({ saveToGallery: true, source: 'CAMERA' }));
  });

  it('is on for the check-in, rating and landmark photo picker', async () => {
    const { pickPhoto } = await import('./imageUtils');
    expect(await pickPhoto()).toBeNull();
    expect(getPhoto).toHaveBeenCalledWith(expect.objectContaining({ saveToGallery: true, source: 'PROMPT' }));
  });
});
