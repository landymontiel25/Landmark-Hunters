import { doc, setDoc, updateDoc, arrayUnion, serverTimestamp } from 'firebase/firestore';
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
// Never the phone's clock: an append inside the window is tried first, and
// only when the rules refuse it (no doc yet, a day old, or full) is a new
// window started with the server's timestamp, which the rules refuse while
// the old window is still open. So a full window means "try tomorrow".
// Keep in step with firestore.rules (upload_quota) and storage.rules.
export const UPLOADS_PER_DAY = 60;
export const UPLOAD_LIMIT_MESSAGE = "You've added a lot of photos today. Try again tomorrow.";
const RESERVE_TIMEOUT_MS = 15000;

const denied = (e) => e?.code === 'permission-denied' || e?.code === 'not-found' || e?.code === 'firestore/permission-denied' || e?.code === 'firestore/not-found';

// Reserves `path` (a Storage path like checkin_photos/lm/{uid}_123.jpg) for
// the signed-in account. Throws { code: 'upload-limit', userMessage } when
// today's are used up; any other failure is thrown as it is (retryable).
export async function reserveUpload(path, { database = db, uid = auth?.currentUser?.uid, update = updateDoc, set = setDoc, timeoutMs = RESERVE_TIMEOUT_MS } = {}) {
  if (!database || !uid || typeof path !== 'string' || !path) return;
  const ref = doc(database, 'upload_quota', uid);
  try {
    await withTimeout(update(ref, { paths: arrayUnion(path) }), timeoutMs);
    return;
  } catch (e) {
    if (!denied(e)) throw e;
  }
  try {
    await withTimeout(set(ref, { windowStart: serverTimestamp(), paths: [path] }), timeoutMs);
  } catch (e) {
    if (!denied(e)) throw e;
    const err = new Error(UPLOAD_LIMIT_MESSAGE);
    err.code = 'upload-limit';
    err.userMessage = UPLOAD_LIMIT_MESSAGE;
    throw err;
  }
}

// uploadBytes, after reserving the file's path. Every counted upload goes
// through here.
export async function uploadCapped(storageRef, data, metadata, { reserve = reserveUpload, upload = uploadBytes } = {}) {
  await reserve(storageRef.fullPath);
  return upload(storageRef, data, metadata);
}
