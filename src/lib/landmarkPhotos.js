import { doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, arrayUnion, arrayRemove, serverTimestamp } from 'firebase/firestore';
import { ref, getDownloadURL, deleteObject } from 'firebase/storage';
import { uploadCapped } from './uploadQuota';
import { db, storage } from './firebase';
import { IMMUTABLE_CACHE } from './photoLimits';

// Personal landmark photos saved without checking in (owner, 2026-12-28):
// just to save photos at a place. Private to the owner, no points, and no
// fake check-in doc, so checked-in lists stay honest.
export const MAX_LANDMARK_PHOTOS = 9;
const col = 'user_landmark_photos';
const docId = (uid, landmarkId) => `${uid}_${landmarkId}`;

export async function getLandmarkPhotos(uid, landmarkId) {
  if (!db || !uid || !landmarkId) return [];
  const snap = await getDoc(doc(db, col, docId(uid, landmarkId)));
  return snap.exists() ? (snap.data().photoURLs || []) : [];
}
export async function getUserLandmarkPhotos(uid) {
  if (!db || !uid) return [];
  const snap = await getDocs(query(collection(db, col), where('userId', '==', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function addLandmarkPhoto(uid, landmarkId, file) {
  if (!db || !storage || !uid || !landmarkId || !file) return null;
  const existing = await getLandmarkPhotos(uid, landmarkId).catch(() => []);
  if (existing.length >= MAX_LANDMARK_PHOTOS) {
    const err = new Error(`This place already has ${MAX_LANDMARK_PHOTOS} of your photos, the most it can hold.`);
    err.userMessage = err.message; throw err;
  }
  const storageRef = ref(storage, `checkin_photos/${landmarkId}/${uid}_${Date.now()}${crypto.getRandomValues(new Uint32Array(2)).join('')}.jpg`);
  await uploadCapped(storageRef, file, { contentType: file.type || 'image/jpeg', cacheControl: IMMUTABLE_CACHE });
  const photoURL = await getDownloadURL(storageRef);
  await setDoc(doc(db, col, docId(uid, landmarkId)), {
    userId: uid, landmarkId, photoURLs: arrayUnion(photoURL), updatedAt: serverTimestamp(),
  }, { merge: true });
  return photoURL;
}
export async function removeLandmarkPhoto(uid, landmarkId, photoURL) {
  if (!db || !uid || !landmarkId || !photoURL) return;
  await updateDoc(doc(db, col, docId(uid, landmarkId)), { photoURLs: arrayRemove(photoURL), updatedAt: serverTimestamp() });
  if (storage) { try { await deleteObject(ref(storage, photoURL)); } catch { /* visibility already removed */ } }
}
