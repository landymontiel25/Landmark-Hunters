// Orphan photo cleanup (D6, 2026-12-31): photo files in Storage that no
// Firestore doc points at any more (a check-in, rating, tip or landmark
// photo whose doc was deleted, or an upload that never got attached).
// scripts/cleanup-orphan-photos.mjs runs it, a dry run unless --apply.
//
// Conservative on purpose: a file counts as used if its path shows up in
// ANY string in ANY scanned doc (a download URL, a gs:// URL or the bare
// path), and a file younger than the minimum age is never touched (an
// offline check-in uploads its photos before the server makes its doc).

// The folders whose files belong to a doc. Avatars (one fixed file per
// account, replaced in place), guides and exports aren't scanned.
export const ORPHAN_FOLDERS = ['checkin_photos', 'review_photos', 'landmark_photos', 'tip_photos'];
export const DEFAULT_MIN_AGE_DAYS = 7;

const FOLDER_RE = new RegExp(`(?:${ORPHAN_FOLDERS.join('|')})/[^?#\\s"']+`, 'g');

// Every Storage path one string mentions: download URLs carry the path
// URL-encoded after /o/, gs:// URLs and bare paths carry it as is.
export function pathsInString(s) {
  if (typeof s !== 'string' || !s) return [];
  const out = new Set();
  let decoded = s;
  try {
    decoded = decodeURIComponent(s);
  } catch {
    // Not URL-encoded (or broken): read it as it is.
  }
  for (const text of new Set([s, decoded])) {
    for (const m of text.matchAll(FOLDER_RE)) out.add(m[0]);
  }
  return [...out];
}

// Adds every path any string inside `value` mentions (objects, arrays, at
// any depth) to `into`. Cycles and non-plain values (timestamps, refs) are
// skipped.
export function collectPaths(value, into = new Set(), seen = new Set()) {
  if (typeof value === 'string') {
    for (const p of pathsInString(value)) into.add(p);
    return into;
  }
  if (!value || typeof value !== 'object' || seen.has(value)) return into;
  seen.add(value);
  const items = Array.isArray(value) ? value : Object.values(value);
  for (const v of items) collectPaths(v, into, seen);
  return into;
}

// files: [{ path, createdMs }]. referenced: Set of paths. -> the files no
// doc mentions and older than minAgeMs, oldest first. A file with no
// readable creation time is kept.
export function findOrphans({ files, referenced, nowMs = Date.now(), minAgeMs = DEFAULT_MIN_AGE_DAYS * 24 * 60 * 60 * 1000 }) {
  return files
    .filter((f) => ORPHAN_FOLDERS.some((folder) => f.path.startsWith(`${folder}/`)))
    .filter((f) => Number.isFinite(f.createdMs) && nowMs - f.createdMs >= minAgeMs)
    .filter((f) => !referenced.has(f.path))
    .sort((a, b) => a.createdMs - b.createdMs);
}
