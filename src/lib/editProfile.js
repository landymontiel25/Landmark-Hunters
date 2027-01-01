import { doc, setDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { settleWrite } from './offlineWrite';
import { saveHomeCity } from './homeCity';
import { DISPLAY_NAME_MAX } from './friends';
import { screenText } from './textFilter';

// Edit Profile (owner, 2026-12-08): only what visitors see on your profile.
// The limits match firestore.rules (profileDetailsOk).
export { DISPLAY_NAME_MAX };
export const BIO_MAX = 150;
export const LINK_MAX = 200;
export const HOME_CITY_PUBLIC_MAX = 60;
export const TRAVEL_PREFS_MAX = 20;

// '' when fine, otherwise the reason, written for people.
export function displayNameProblem(name) {
  const v = (name || '').trim();
  if (!v) return 'Add a name.';
  if (v.length > DISPLAY_NAME_MAX) return `Keep it to ${DISPLAY_NAME_MAX} characters.`;
  // The word filter (textFilter.js; firestore.rules checks a changed name too).
  const check = screenText(v, 'displayName');
  if (check.verdict !== 'ok') return check.message;
  return '';
}

export function bioProblem(bio) {
  const v = (bio || '').trim();
  if (v.length > BIO_MAX) return `Keep it to ${BIO_MAX} characters.`;
  // Same as the rules' plainText(): no markup.
  if (/<[a-zA-Z/!?]/.test(v)) return "A bio can't hold HTML.";
  // The word filter (textFilter.js): a bio is public, so nothing it flags.
  const check = screenText(v, 'bio');
  if (check.verdict !== 'ok') return check.message;
  return '';
}

// A typed link as it's saved: trimmed, https:// added when there's no
// scheme, http:// moved to https://. '' stays '' (no link).
export function normalizeLink(raw) {
  const v = (raw || '').trim();
  if (!v) return '';
  if (/^https:\/\//i.test(v)) return `https://${v.slice(8)}`;
  if (/^http:\/\//i.test(v)) return `https://${v.slice(7)}`;
  return `https://${v.replace(/^\/+/, '')}`;
}

export function linkProblem(raw) {
  const v = normalizeLink(raw);
  if (!v) return '';
  if (v.length > LINK_MAX) return `Keep it to ${LINK_MAX} characters.`;
  if (/[\s<>"]/.test(v)) return "That doesn't look like a link.";
  try {
    const url = new URL(v);
    if (!url.hostname.includes('.') || url.hostname.startsWith('.') || url.hostname.endsWith('.')) {
      return "That doesn't look like a link.";
    }
  } catch {
    return "That doesn't look like a link.";
  }
  return '';
}

// The fields this screen edits, read off the PUBLIC profile doc.
export function profileDetailsFrom(pub) {
  return {
    displayName: pub?.displayName || '',
    bio: pub?.bio || '',
    link: pub?.link || '',
    homeCity: pub?.homeCity || '',
    travelPrefs: Array.isArray(pub?.travelPrefs) ? pub.travelPrefs : [],
  };
}

const sameList = (a, b) => a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');

// Only what changed, ready to save: '' means "remove it".
export function changedDetails(before, after) {
  const out = {};
  const name = after.displayName.trim();
  if (name !== before.displayName) out.displayName = name;
  const bio = after.bio.trim();
  if (bio !== before.bio) out.bio = bio;
  const link = normalizeLink(after.link);
  if (link !== before.link) out.link = link;
  if (after.homeCity !== before.homeCity) out.homeCity = after.homeCity;
  if (!sameList(after.travelPrefs, before.travelPrefs)) out.travelPrefs = [...after.travelPrefs];
  return out;
}

// Writes the changed fields to users/{uid} (empty ones are removed). A home
// city picked here also goes to the private doc, so "where's home" stays one
// answer across the app (FriendsContext merges the private one over this).
export async function saveProfileDetails(uid, changes) {
  if (!db || !uid) throw new Error('Not signed in: profile not saved');
  const keys = Object.keys(changes || {});
  if (!keys.length) return;
  const patch = { updatedAt: serverTimestamp() };
  for (const k of keys) {
    const v = changes[k];
    patch[k] = v === '' || (Array.isArray(v) && !v.length) ? deleteField() : v;
  }
  await settleWrite(setDoc(doc(db, 'users', uid), patch, { merge: true }));
  if (changes.homeCity) await saveHomeCity(uid, changes.homeCity).catch(() => {});
}
