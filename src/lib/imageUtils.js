import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { assertUploadable, PHOTO_MAX_BYTES } from './photoLimits';

export { PHOTO_MAX_BYTES, PHOTO_TOO_BIG_MESSAGE } from './photoLimits';

// Opens the native camera/photo-library prompt (an actual iOS action sheet
// once wrapped in Capacitor; the browser's own file picker on the web, via
// the plugin's web fallback) and returns a single File, or null if the user
// backed out without choosing one.
//
// webUseInput forces the web fallback straight to a plain <input type=file>
// instead of CameraSource.Prompt's action-sheet path, which depends on a
// <pwa-action-sheet> custom element from the separate @ionic/pwa-elements
// package. That package was never installed here, so the element is just an
// inert, unregistered tag -- Camera.getPhoto() would wait forever for an
// event it can never fire, and the button looked like it did nothing at all.
// Native iOS/Android ignore this flag and still show the real action sheet.
export async function pickPhoto() {
  let photo;
  try {
    photo = await Camera.getPhoto({
      quality: 85,
      resultType: CameraResultType.Uri,
      source: CameraSource.Prompt,
      // A photo taken with the camera also saves to the iPhone's Photos
      // (owner, 2026-11-29). The plugin skips the save for a photo picked
      // from the library, so nothing gets duplicated there.
      saveToGallery: true,
      webUseInput: true,
    });
  } catch (e) {
    const msg = String(e?.message || e || '');
    // Backing out of the picker is not an error; a refused permission is, and
    // swallowing it made the photo button look dead.
    if (/denied|not.?authori[sz]ed|permission/i.test(msg)) {
      const err = new Error(PHOTO_DENIED_MESSAGE);
      err.userMessage = PHOTO_DENIED_MESSAGE;
      throw err;
    }
    return null;
  }
  if (!photo.webPath) return null;
  let blob;
  try {
    blob = await (await fetch(photo.webPath)).blob();
  } finally {
    // The web fallback hands back a URL.createObjectURL() blob: URL; we've
    // copied the bytes, so free it or every pick leaks the full photo.
    if (photo.webPath.startsWith('blob:')) URL.revokeObjectURL(photo.webPath);
  }
  const ext = photo.format || 'jpeg';
  const original = new File([blob], `photo.${ext}`, { type: blob.type || `image/${ext}` });
  // A photo the browser couldn't shrink into a JPEG under the cap (HEIC on
  // most desktops) is refused here with a plain message, never uploaded as
  // the original: storage.rules would refuse it anyway.
  return assertUploadable(await downscalePhoto(original));
}

const PHOTO_DENIED_MESSAGE = "Landmark Hunters doesn't have access to your camera or photos. Turn it on in Settings, then try again.";

// Phone photos are routinely 5-12 MB. Redraws one at most `maxDim` px on its
// long side as a JPEG so it fits the upload cap (photoLimits.js) and uploads
// fast. A very grainy photo can still come out over the cap at 2000 px, so
// it's redrawn smaller and softer until it fits. Anything the browser can't
// decode (e.g. HEIC on desktop Chrome) comes back unchanged; a JPEG that
// doesn't get smaller and already fits also comes back unchanged.
export async function downscalePhoto(file, maxDim = 2000, quality = 0.85) {
  try {
    if (typeof document === 'undefined' || !file) return file;
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode'));
        el.src = url;
      });
      const steps = [[maxDim, quality], [maxDim, 0.72], [Math.min(maxDim, 1600), 0.7]];
      let blob = null;
      for (const [dim, q] of steps) {
        const scale = Math.min(1, dim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale) || 1;
        canvas.height = Math.round(img.height * scale) || 1;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
        if (!blob || blob.size < PHOTO_MAX_BYTES) break;
      }
      if (!blob || (blob.size >= file.size && file.type === 'image/jpeg' && file.size < PHOTO_MAX_BYTES)) return file;
      return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return file;
  }
}

// Shrinks an image file down to a small JPEG data URL for sending to the AI
// verification endpoint -- the original file still gets uploaded to Storage
// at full quality separately. Keeps the request tiny and fast regardless of
// how large the original photo is (a phone photo can be several MB).
export function fileToSmallDataUrl(file, maxSize = 768, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that photo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not read that photo.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale) || 1;
        canvas.height = Math.round(img.height * scale) || 1;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
