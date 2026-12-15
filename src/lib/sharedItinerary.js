import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { buildItineraryLink } from './deepLinks';

// A shared itinerary (item 8, 2026-12-15): a public, read-only copy of one
// city's itinerary at the moment it was shared, at
// https://landmarkhunters.com/i/<shareId> (the app's /shared/<shareId>).
// Anyone with the link can read it, signed in or not, so it holds only what
// the itinerary shows: its title, its city, its stops in order (id and name)
// and the start it was planned from. No member names or emails, no notes.
// Each share is a new document; changing the itinerary later doesn't change
// a link already sent. firestore.rules pins the shape (shared_itineraries).
// Names are written with spaces collapsed (cleanText): the rules rely on a
// name never holding two spaces in a row.

export const SHARED_ITINERARIES = 'shared_itineraries';
export const MAX_SHARED_STOPS = 50;
const MAX_TITLE = 80;
const MAX_NAME = 120;

const cleanText = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

// What gets written for an itinerary. `stops`: its stops in visit order
// ({ id, name, external? }); a place Mapr found on the web (external) has no
// page anyone else can open, so it stays out. `start`: { name, lat, lng }
// or null.
export function shareDocFor({ ownerUid, title, regionId, stops = [], start = null }) {
  const kept = stops.filter((s) => s && !s.external && typeof s.id === 'string' && s.id).slice(0, MAX_SHARED_STOPS);
  return {
    ownerUid,
    title: cleanText(title, MAX_TITLE) || 'Shared trip',
    regionId,
    stopIds: kept.map((s) => s.id),
    stopNames: kept.map((s) => cleanText(s.name, MAX_NAME) || s.id),
    start: isPoint(start) ? { name: cleanText(start.name, 200) || 'Start', lat: start.lat, lng: start.lng } : null,
  };
}

// Writes the share and returns its id. Needs a signed-in account (not a
// guest: a guest is never public).
export async function createShare({ ownerUid, title, regionId, stops, start }) {
  if (!db) throw new Error('Sharing needs a connection to the server.');
  if (!ownerUid) throw new Error('Sign in to share a trip.');
  const data = shareDocFor({ ownerUid, title, regionId, stops, start });
  if (!data.stopIds.length) throw new Error('Add a stop before sharing this trip.');
  const ref = await addDoc(collection(db, SHARED_ITINERARIES), { ...data, createdAt: serverTimestamp() });
  return ref.id;
}

export const shareLink = (shareId) => buildItineraryLink(shareId);

// The share, or null when there's no such link (deleted, mistyped).
export async function getShare(shareId) {
  if (!db) throw new Error('Could not load this trip.');
  const snap = await getDoc(doc(db, SHARED_ITINERARIES, shareId));
  if (!snap.exists()) return null;
  const d = snap.data();
  const ids = Array.isArray(d.stopIds) ? d.stopIds : [];
  const names = Array.isArray(d.stopNames) ? d.stopNames : [];
  return {
    id: snap.id,
    title: d.title || 'Shared trip',
    regionId: d.regionId,
    stops: ids.map((id, i) => ({ id, name: names[i] || id })),
    start: isPoint(d.start) ? d.start : null,
  };
}
