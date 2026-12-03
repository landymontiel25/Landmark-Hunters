import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

// "How did you hear about Landmark Hunters?" (owner, 2026-11-18): asked once,
// at the end of a new account's onboarding, after sign-up. One tap, optional.
// Saved to the owner-only private doc (users/{uid}/private/main), never the
// public profile. firestore.rules checks the id against this same list.
export const HEARD_FROM = [
  { id: 'tv', label: 'T.V.' },
  { id: 'airline', label: 'Airline' },
  { id: 'hotel', label: 'Hotel' },
  { id: 'airport', label: 'Airport' },
  { id: 'tour-guide', label: 'Tour guide' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'friend-family', label: 'Friend or family' },
  { id: 'google', label: 'Google search' },
  { id: 'app-store', label: 'App Store' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'news-blog', label: 'News article or blog' },
  { id: 'other', label: 'Other' },
];

export const isHeardFromId = (id) => HEARD_FROM.some((o) => o.id === id);

// "Other": where they heard about us, in their own words (owner, 2026-12-02).
// Short, one line, plain text: no angle brackets or control characters, so
// it can never carry markup. firestore.rules checks the same limits.
export const HEARD_FROM_OTHER_MAX = 100;
export function cleanHeardFromOther(text) {
  return String(text ?? '')
    // eslint-disable-next-line no-control-regex -- stripping them is the point
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, HEARD_FROM_OTHER_MAX)
    .trim();
}

export async function saveHeardFrom(uid, id, otherText = '') {
  if (!db || !uid || !isHeardFromId(id)) return;
  const other = id === 'other' ? cleanHeardFromOther(otherText) : '';
  await setDoc(
    doc(db, 'users', uid, 'private', 'main'),
    { heardFrom: id, heardFromAt: Date.now(), ...(other ? { heardFromOther: other } : {}) },
    { merge: true },
  );
}
