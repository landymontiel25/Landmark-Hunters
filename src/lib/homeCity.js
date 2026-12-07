import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

// "Where's home?" (onboarding's hometown step, 2026-12-06): the city id the
// user picked (a CITIES / OTHER_CITIES id like 'miami' or 'lake-como').
// Saved to the owner-only private doc (users/{uid}/private/main) as
// homeCity, never the public profile; FriendsContext merges it into
// myProfile. firestore.rules checks the same shape as isHomeCityId.
export const HOME_CITY_MAX = 40;

export function isHomeCityId(id) {
  return typeof id === 'string' && id.length >= 1 && id.length <= HOME_CITY_MAX && /^[a-z0-9-]+$/.test(id);
}

// Rejects (writing nothing) when there's no Firebase, no uid or a bad id, so
// the caller only says "I'll remember it" after a real save.
export async function saveHomeCity(uid, cityId) {
  if (!db) throw new Error('No Firebase: hometown not saved');
  if (!uid) throw new Error('Not signed in: hometown not saved');
  if (!isHomeCityId(cityId)) throw new Error(`Not a city id: ${String(cityId)}`);
  await setDoc(doc(db, 'users', uid, 'private', 'main'), { homeCity: cityId, updatedAt: serverTimestamp() }, { merge: true });
}
