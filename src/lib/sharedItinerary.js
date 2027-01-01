import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { buildItineraryLink } from './deepLinks';
import { haversineMeters as distanceMeters } from './haversine';
import { CURRENT_LOCATION_LABEL } from './startSource';
import { screenText, textRefused } from './textFilter';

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
// The start never gives away where you live or where you are (security
// audit attack 13, 2026-12-18): a start that is your current location
// ("Your Current Location", a GPS or home start) or sits at your saved home
// or where you are right now goes out as no start at all. Only a named
// place you picked (a hotel, a station) is shared. The rules need a start's
// name, lat and lng together, and a home's name is its address, so the
// whole start goes, not just its point.

export const SHARED_ITINERARIES = 'shared_itineraries';
export const MAX_SHARED_STOPS = 50;
const MAX_TITLE = 80;
const MAX_NAME = 120;

const cleanText = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

// Within this of your home or where you are, a start counts as either.
export const PRIVATE_START_METERS = 250;

const sameText = (a, b) => {
  const x = cleanText(a, 400).toLowerCase();
  return !!x && x === cleanText(b, 400).toLowerCase();
};

// True when `start` is your home or your current location. `home`:
// { homeCoords, homeAddress } (your private profile); `here`: { lat, lng }.
export function isPrivateStart(start, { home = null, here = null } = {}) {
  if (!start) return false;
  if (start.here || start.source === 'gps' || start.source === 'home') return true;
  if (sameText(start.name, CURRENT_LOCATION_LABEL)) return true;
  if (home?.homeAddress && sameText(start.name, home.homeAddress)) return true;
  if (!isPoint(start)) return false;
  for (const p of [home?.homeCoords, here]) {
    if (isPoint(p) && distanceMeters(start.lat, start.lng, p.lat, p.lng) <= PRIVATE_START_METERS) return true;
  }
  return false;
}

// The stops that may go out in a share: every stop but one marked private.
export const publicStops = (stops = []) => (Array.isArray(stops) ? stops : []).filter((s) => s && s.private !== true);

// What gets written for an itinerary. `stops`: its stops in visit order
// ({ id, name, external?, private? }); a place Mapr found on the web
// (external) has no page anyone else can open, so it stays out, and so does
// a stop marked private (private: true, like one of your My Places): it
// never leaves the phone in a shared copy. `start`: { name, lat, lng }
// or null. `home` and `here`: see isPrivateStart; such a start is dropped.
export function shareDocFor({ ownerUid, title, regionId, stops = [], start = null, home = null, here = null }) {
  const kept = publicStops(stops).filter((s) => !s.external && !s.private && typeof s.id === 'string' && s.id).slice(0, MAX_SHARED_STOPS);
  return {
    ownerUid,
    title: cleanText(title, MAX_TITLE) || 'Shared trip',
    regionId,
    stopIds: kept.map((s) => s.id),
    stopNames: kept.map((s) => cleanText(s.name, MAX_NAME) || s.id),
    start: isPoint(start) && !isPrivateStart(start, { home, here }) ? { name: cleanText(start.name, 200) || 'Start', lat: start.lat, lng: start.lng } : null,
  };
}

// Writes the share and returns its id. Needs a signed-in account (not a
// guest: a guest is never public).
export async function createShare({ ownerUid, title, regionId, stops, start, home = null, here = null }) {
  if (!db) throw new Error('Sharing needs a connection to the server.');
  if (!ownerUid) throw new Error('Sign in to share a trip.');
  const data = shareDocFor({ ownerUid, title, regionId, stops, start, home, here });
  if (!data.stopIds.length) throw new Error('Add a stop before sharing this trip.');
  // Anyone with the link reads the title and start: the word filter
  // (textFilter.js; firestore.rules checks it too).
  const titleCheck = screenText(data.title, 'itineraryTitle');
  if (titleCheck.verdict !== 'ok') throw textRefused(titleCheck);
  if (data.start && screenText(data.start.name, 'groupName').verdict === 'block') data.start = null;
  // A stop name the filter blocks goes out as the place's id instead.
  data.stopNames = data.stopNames.map((n, i) => (screenText(n, 'groupName').verdict === 'block' ? data.stopIds[i] : n));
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
    ownerUid: d.ownerUid || null,
    regionId: d.regionId,
    stops: ids.map((id, i) => ({ id, name: names[i] || id })),
    start: isPoint(d.start) ? d.start : null,
  };
}
