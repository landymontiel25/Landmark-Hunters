import { PHOTO_MAX_BYTES } from './photoLimits';

// Downscales a photo to a JPEG Blob small enough for Storage (storage.rules
// takes only JPEGs under 3 MB for tip and landmark photos, see
// photoLimits.js). A grainy photo that still comes out over the cap is
// redrawn softer until it fits. Falls back to the original file whenever the
// browser can't decode it (HEIC, no canvas, etc.); the caller then refuses it
// with a plain message (assertUploadable) instead of uploading the original.
export async function shrinkPhoto(file, maxSize = 1600, quality = 0.82) {
  try {
    if (!file || typeof document === 'undefined' || typeof Image === 'undefined') return file;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onerror = reject;
      el.onload = () => resolve(el);
      el.src = dataUrl;
    });
    const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale) || 1;
    canvas.height = Math.round(img.height * scale) || 1;
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    let blob = null;
    for (const q of [quality, 0.7, 0.6]) {
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', q));
      if (!blob || blob.size < PHOTO_MAX_BYTES) break;
    }
    // Keep the original only when it's already a JPEG that fits and the
    // redraw didn't help; anything else uploads as the redrawn JPEG.
    const keep = !blob || (blob.size >= file.size && file.type === 'image/jpeg' && file.size < PHOTO_MAX_BYTES);
    return keep ? file : blob;
  } catch {
    return file;
  }
}
