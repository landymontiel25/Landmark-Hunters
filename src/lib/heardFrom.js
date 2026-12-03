import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { cleanHeardFromOther, isHeardFromId } from './heardFromOptions';

// "How did you hear about Landmark Hunters?" (owner, 2026-11-18): asked once,
// at the end of a new account's onboarding, after sign-up. One tap, optional.
// Saved to the owner-only private doc (users/{uid}/private/main), never the
// public profile. The answers live in heardFromOptions.js (shared with the
// Test tab's simulation, which saves nothing); firestore.rules checks the id
// against the same list.
export { HEARD_FROM, HEARD_FROM_OTHER_MAX, cleanHeardFromOther, isHeardFromId } from './heardFromOptions';

export async function saveHeardFrom(uid, id, otherText = '') {
  if (!db || !uid || !isHeardFromId(id)) return;
  const other = id === 'other' ? cleanHeardFromOther(otherText) : '';
  await setDoc(
    doc(db, 'users', uid, 'private', 'main'),
    { heardFrom: id, heardFromAt: Date.now(), ...(other ? { heardFromOther: other } : {}) },
    { merge: true },
  );
}
