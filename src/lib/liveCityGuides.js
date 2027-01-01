import { useSyncExternalStore } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from './firebase';
import { withGuideTitleFix } from '../data/cityGuides';

// The guides published from the Test tab's PDF DROPPER (owner, 2026-12-25;
// docs/guides.md): every live city_guides doc, from one shared onSnapshot on
// status == 'live' (firestore.rules lets anyone read live ones, and a list
// has to filter on it). However many screens read it, there is one
// listener; it stops when the last one leaves and the last list stays
// cached, so the next screen shows it at once. Retired guides (removed or
// replaced) drop out on the next snapshot.
//   [{ guideId, cityId, title, type, url, fileName, pageCount, sizeBytes, createdAtMs }]

const EMPTY = [];
let guides = EMPTY;
let unsub = null;
const listeners = new Set();

const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : 0);

// A doc as the app uses it, or null when it isn't a usable live guide.
export function guideFromDoc(id, d) {
  if (!d || d.status !== 'live' || typeof d.cityId !== 'string' || typeof d.title !== 'string' || typeof d.url !== 'string') return null;
  if (!/^https:\/\//.test(d.url)) return null;
  // A title being corrected shows corrected (GUIDE_TITLE_FIXES).
  return withGuideTitleFix({
    guideId: id,
    cityId: d.cityId,
    title: d.title,
    type: ['city', 'ski', 'other'].includes(d.type) ? d.type : 'other',
    url: d.url,
    fileName: typeof d.fileName === 'string' ? d.fileName : '',
    pageCount: Number(d.pageCount) || 0,
    sizeBytes: Number(d.sizeBytes) || 0,
    createdAtMs: ms(d.createdAt),
  });
}

function emit(next) {
  guides = next;
  for (const fn of listeners) fn();
}

function start() {
  if (unsub || !db) return;
  try {
    unsub = onSnapshot(
      query(collection(db, 'city_guides'), where('status', '==', 'live')),
      (snap) => {
        const list = [];
        snap.forEach((d) => {
          const g = guideFromDoc(d.id, d.data());
          if (g) list.push(g);
        });
        // Oldest first, so a city's guides keep their order as new ones come.
        list.sort((a, b) => a.createdAtMs - b.createdAtMs || a.title.localeCompare(b.title));
        emit(list);
      },
      (e) => {
        // Offline or refused: the static guides still show; the last list stays.
        console.warn('live city guides unavailable:', e?.code || e?.message || e);
      }
    );
  } catch (e) {
    console.warn('live city guides unavailable:', e?.message || e);
    unsub = null;
  }
}

export function subscribeLiveGuides(fn) {
  listeners.add(fn);
  start();
  return () => {
    listeners.delete(fn);
    if (!listeners.size && unsub) {
      unsub();
      unsub = null;
    }
  };
}

export const getLiveGuides = () => guides;

// For tests: forget the cached list and any listener.
export function resetLiveGuidesForTests() {
  unsub?.();
  unsub = null;
  guides = EMPTY;
  listeners.clear();
}

// The live published guides, re-rendering when they change.
export function useLiveCityGuides() {
  return useSyncExternalStore(subscribeLiveGuides, getLiveGuides, getLiveGuides);
}
