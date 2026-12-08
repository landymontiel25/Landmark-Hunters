// Wikimedia throttles hotlinked full-size originals on upload.wikimedia.org
// (HTTP 429), so a tile pointing at one could stay grey for good, while the
// same file through Special:FilePath?width=1200 (a redirect to a standard
// 1280px thumb) loads (2026-12-08: the last six grey Miami tiles). Stored
// photos keep their original URL everywhere (credits are keyed by it); only
// the URL the <img> loads changes.

const UPLOAD_HOST = 'upload.wikimedia.org';
export const FILE_PATH_WIDTH = 1200;

// /wikipedia/<project>/[thumb/]<a>/<ab>/<File>[/<N>px-<File>]
function parseUpload(src) {
  if (typeof src !== 'string' || !src) return null;
  let url;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.hostname !== UPLOAD_HOST) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'wikipedia' || !parts[1]) return null;
  const project = parts[1];
  const thumb = parts[2] === 'thumb';
  const rest = parts.slice(thumb ? 3 : 2);
  // Hash directories, then the file name (a thumb has its sized copy after it).
  if (rest.length !== (thumb ? 4 : 3) || !/^[0-9a-f]$/.test(rest[0]) || !/^[0-9a-f]{2}$/.test(rest[1])) return null;
  let file;
  try {
    file = decodeURIComponent(rest[2]);
  } catch {
    return null;
  }
  if (!file) return null;
  // Commons files are served by Commons; a wiki's own files by that wiki.
  const site = project === 'commons' ? 'commons.wikimedia.org' : /^[a-z]{2,3}(-[a-z]+)?$/.test(project) ? `${project}.wikipedia.org` : null;
  if (!site) return null;
  return { site, file, thumb };
}

/**
 * The Special:FilePath?width=1200 URL for the same file as an
 * upload.wikimedia.org original or /thumb/ URL (the file name decoded, then
 * encoded once, the way the catalog writes them). Null for anything else,
 * a Special:FilePath URL included.
 */
export function commonsFilePathUrl(src) {
  const parsed = parseUpload(src);
  if (!parsed) return null;
  const name = encodeURIComponent(parsed.file.replace(/ /g, '_'));
  return `https://${parsed.site}/wiki/Special:FilePath/${name}?width=${FILE_PATH_WIDTH}`;
}

/** Whether src is a full-size original on upload.wikimedia.org (not a /thumb/). */
export function isWikimediaOriginal(src) {
  const parsed = parseUpload(src);
  return !!parsed && !parsed.thumb;
}

/**
 * The URLs to try, in order, for one stored photo. An original is loaded
 * through FilePath up front (same file, fewer bytes), then as itself once if
 * that fails; a thumb as itself, then once through FilePath. Anything else
 * is loaded as is.
 */
export function photoAttempts(src) {
  const filePath = commonsFilePathUrl(src);
  if (!filePath) return [src];
  return isWikimediaOriginal(src) ? [filePath, src] : [src, filePath];
}

/** The URL an <img> loads first for a stored photo. */
export function displayPhotoUrl(src) {
  return photoAttempts(src)[0];
}
