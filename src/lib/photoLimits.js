// Upload size caps, kept in step with storage.rules (attack 5, 2026-12-18).
// The caps sit just above what the app's own resize makes: a check-in or
// rating photo is redrawn at most 2000 px (imageUtils.downscalePhoto), a tip
// or landmark photo at most 1600 px (shrinkPhoto), an avatar at 512 px
// (AvatarEditor). Real photos come out around 0.5-1.5 MB, an avatar under
// 0.3 MB. Anything bigger is a file the app didn't make, so it's refused
// here before it uploads and by the rules if a caller skips the app.
export const PHOTO_MAX_BYTES = 3 * 1024 * 1024;
export const AVATAR_MAX_BYTES = 1 * 1024 * 1024;

export const PHOTO_TOO_BIG_MESSAGE = "That photo's too big. Try a different one.";
// A photo the browser couldn't turn into a JPEG (HEIC on most desktops).
// storage.rules only takes JPEGs, so it's refused before it uploads.
export const PHOTO_FORMAT_MESSAGE = "That photo's format can't be shown everywhere. Try a JPEG or a screenshot of it.";

// Check-in, rating and tip photos get a new random name on every upload and
// are never rewritten in place, so browsers and the CDN may keep them for good.
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

export const isJpeg = (f) => (f?.type ? f.type === 'image/jpeg' : /\.jpe?g$/i.test(f?.name || ''));

// Throws a plain message (err.userMessage) for a photo storage.rules would refuse.
export function assertUploadable(file, maxBytes = PHOTO_MAX_BYTES) {
  const msg = (file?.size || 0) >= maxBytes ? PHOTO_TOO_BIG_MESSAGE : !isJpeg(file) ? PHOTO_FORMAT_MESSAGE : null;
  if (msg) throw Object.assign(new Error(msg), { userMessage: msg });
  return file;
}
