import { doc, getDoc, setDoc, updateDoc, arrayUnion, serverTimestamp } from 'firebase/firestore';
import { uploadBytes } from 'firebase/storage';
import { auth, db } from './firebase';
import { withTimeout } from './withTimeout';

// A per-account cap on photo uploads (D6, 2026-12-31; open-work "Owner
// decision: per-user upload count"). Storage rules can't count files, so
// before each upload the app names the file in upload_quota/{uid}: a
// window that starts at the server's time and lasts a day, and the paths
// reserved in it, at most UPLOADS_PER_DAY. firestore.rules lets the list
// only grow inside a window and start over only once the window is a day
// old; storage.rules lets a check-in, rating, tip or landmark photo upload
// only when its path is on the current list, once app_config/upload_quota
// has enforce == true (phase 2, an owner step after this build ships;
// until then older builds with no reservation still upload). Avatars (one
// fixed file) and the Test tab's guide PDFs aren't counted.
//
// Never the phone's clock for the window: an append inside the window is
// tried first, and only when that fails is a new window started with the
// server's timestamp, which the rules refuse while the old one is open.
//
// Fails open (phase 1): a reservation that can't be made for any other
// reason (the rules not deployed yet, a timeout, no signal) never stops the
// upload; Storage decides, and it takes unreserved uploads until the cap is
// enforced. Only a window the quota doc itself shows as full and still open
// refuses ("try tomorrow").
// Keep in step with firestore.rules (upload_quota) and storage.rules.
export const UPLOADS_PER_DAY = 60;
export const UPLOAD_LIMIT_MESSAGE = "You've added a lot of photos today. Try again tomorrow.";
const RESERVE_TIMEOUT_MS = 15000;
const WINDOW_MS = 24 * 60 * 60 * 1000;

// The quota doc says today's uploads are used up: full, and its window
// (started at the server's time) less than a day old.
export function windowFull(data, nowMs = Date.now()) {
  const startMs = typeof data?.windowStart?.toMillis === 'function' ? data.windowStart.toMillis() : NaN;
  return Array.isArray(data?.paths) && data.paths.length >= UPLOADS_PER_DAY && Number.isFinite(startMs) && nowMs < startMs + WINDOW_MS;
}

// Reserves `path` (a Storage path like checkin_photos/lm/{uid}_123.jpg) for
// the signed-in account. Throws { code: 'upload-limit', userMessage } only
// when the quota doc shows a full, open window; otherwise returns (reserved,
// or not, and the upload goes ahead). -> 'reserved' | 'unreserved'.
export async function reserveUpload(path, { database = db, uid = auth?.currentUser?.uid, update = updateDoc, set = setDoc, read = getDoc, timeoutMs = RESERVE_TIMEOUT_MS, nowMs = () => Date.now() } = {}) {
  if (!database || !uid || typeof path !== 'string' || !path) return 'unreserved';
  const ref = doc(database, 'upload_quota', uid);
  try {
    await withTimeout(update(ref, { paths: arrayUnion(path) }), timeoutMs);
    return 'reserved';
  } catch {
    // No doc, a day-old or full window, or no answer: try a new window.
  }
  try {
    await withTimeout(set(ref, { windowStart: serverTimestamp(), paths: [path] }), timeoutMs);
    return 'reserved';
  } catch {
    // Look before refusing anything.
  }
  let snap = null;
  try {
    snap = await withTimeout(read(ref), timeoutMs);
  } catch {
    return 'unreserved';
  }
  if (snap?.exists?.() && windowFull(snap.data(), nowMs())) {
    const err = new Error(UPLOAD_LIMIT_MESSAGE);
    err.code = 'upload-limit';
    err.userMessage = UPLOAD_LIMIT_MESSAGE;
    throw err;
  }
  return 'unreserved';
}

// uploadBytes, after reserving the file's path. Every counted upload goes
// through here.
export async function uploadCapped(storageRef, data, metadata, { reserve = reserveUpload, upload = uploadBytes } = {}) {
  await reserve(storageRef.fullPath);
  return upload(storageRef, data, metadata);
}
