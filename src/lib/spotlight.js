import { Capacitor, registerPlugin } from '@capacitor/core';
import { buildAppLandmarkLink, buildScreenLink } from './deepLinks';

// iPhone Spotlight (item 19, 2026-12-15): the app's key screens, the current
// city's public landmarks and, signed in, your own itineraries and favorites
// show up in Spotlight; tapping one opens its landmarkhunters:// link
// (ios/App/App/SpotlightPlugin.swift, SceneDelegate.swift), which
// deepLinks.js routes to its screen. Only your own things and public
// landmarks: never a friend's or anyone else's data. No-op on the web.

// One Spotlight domain per kind, so sign-out can drop just your own.
export const DOMAINS = ['screen', 'landmark', 'itinerary', 'favorite'];
export const OWN_DOMAINS = ['itinerary', 'favorite'];
// The current city's catalog in its own order (hand-picked places first,
// then imported packs), cut off here.
export const LANDMARK_CAP = 200;
export const FAVORITE_CAP = 200;
const HASH_KEY = (domain) => `lh-spotlight.${domain}`;

export const SCREENS = [
  { key: 'map', title: 'Map', subtitle: 'Landmarks around you on the map', keywords: ['map', 'explore', 'nearby'] },
  { key: 'landmarks', title: 'Landmarks', subtitle: "Browse a city's landmarks", keywords: ['landmarks', 'places', 'city'] },
  { key: 'mapr', title: 'Mapr', subtitle: 'Picks and trip ideas from Mapr', keywords: ['mapr', 'ai', 'chat', 'picks'] },
  { key: 'itinerary', title: 'Itinerary', subtitle: 'Your trips and saved places', keywords: ['itinerary', 'trip', 'plan'] },
  { key: 'profile', title: 'Profile', subtitle: 'Your check-ins, badges and streaks', keywords: ['profile', 'badges', 'check-ins'] },
  { key: 'settings', title: 'Settings', subtitle: 'Account, privacy and notifications', keywords: ['settings', 'account', 'privacy'] },
  { key: 'help', title: 'Help', subtitle: 'Ask Mapr how anything in the app works', keywords: ['help', 'support', 'how to'] },
];

// Registered on first use, like purchases.js.
let plugin = null;
const Spotlight = () => (plugin ??= registerPlugin('Spotlight'));

export function spotlightAvailable() {
  try {
    return Capacitor.isNativePlatform() === true;
  } catch {
    return false;
  }
}

// The id is "<domain>|<url>": the native side opens the part after the "|",
// and the same place can be both a public landmark and a favorite.
const item = (kind, url, title, subtitle, keywords) => ({
  id: `${kind}|${url}`,
  kind,
  url,
  title,
  ...(subtitle ? { subtitle } : {}),
  ...(keywords?.length ? { keywords: keywords.filter(Boolean) } : {}),
});

export function screenItems() {
  return SCREENS.map((s) => item('screen', buildScreenLink(s.key), s.title, s.subtitle, ['Landmark Hunters', ...s.keywords]));
}

// region: { id, name, landmarks } from data/regions.
export function landmarkItems(region, cap = LANDMARK_CAP) {
  if (!region?.id || !Array.isArray(region.landmarks)) return [];
  const out = [];
  for (const l of region.landmarks) {
    if (out.length >= cap) break;
    if (!l?.id || !l.name) continue;
    out.push(item('landmark', buildAppLandmarkLink(region.id, l.id), l.name, l.facts?.[0] || region.name, [region.name, l.topic]));
  }
  return out;
}

// itineraries: [{ regionId, name, city, stops }] -- the signed-in user's own.
export function itineraryItems(itineraries) {
  return (itineraries || [])
    .filter((it) => it?.regionId)
    .map((it) => {
      const stops = Number(it.stops) || 0;
      const subtitle = `${it.city || it.name} · ${stops} ${stops === 1 ? 'stop' : 'stops'}`;
      const url = `${buildScreenLink('itinerary')}?city=${encodeURIComponent(it.regionId)}`;
      return item('itinerary', url, it.name || it.city, subtitle, ['itinerary', 'trip', it.city]);
    });
}

// favorites: rows from the user's own favorites ({ region, id, name }).
export function favoriteItems(favorites, cap = FAVORITE_CAP) {
  return (favorites || [])
    .filter((f) => f?.region && f.id && f.name)
    .slice(0, cap)
    .map((f) => item('favorite', buildAppLandmarkLink(f.region, f.id), f.name, 'Saved in your favorites', ['favorite', 'saved']));
}

// Everything to index, by domain. Signed out (or a guest), own domains are
// empty, which removes whatever was there.
export function buildSpotlightItems({ signedIn = false, region = null, itineraries = [], favorites = [] } = {}) {
  return {
    screen: screenItems(),
    landmark: landmarkItems(region),
    itinerary: signedIn ? itineraryItems(itineraries) : [],
    favorite: signedIn ? favoriteItems(favorites) : [],
  };
}

// A short, stable fingerprint of a domain's items (FNV-1a).
export function hashItems(items) {
  const s = JSON.stringify(items);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${items.length}:${(h >>> 0).toString(36)}`;
}

function readHash(domain) {
  try {
    return localStorage.getItem(HASH_KEY(domain));
  } catch {
    return null;
  }
}
function writeHash(domain, hash) {
  try {
    if (hash) localStorage.setItem(HASH_KEY(domain), hash);
    else localStorage.removeItem(HASH_KEY(domain));
  } catch {
    /* storage unavailable: the next sync indexes again */
  }
}

// Re-index only the domains whose items changed since the last sync on this
// device (a hash per domain in localStorage). A changed domain is cleared
// first, so a place that left the list leaves Spotlight too. Returns the
// domains it touched. Never throws.
export async function syncSpotlight(input) {
  if (!spotlightAvailable()) return [];
  const byDomain = buildSpotlightItems(input);
  const touched = [];
  for (const domain of DOMAINS) {
    const items = byDomain[domain] || [];
    const hash = items.length ? hashItems(items) : null;
    if (hash === readHash(domain)) continue;
    try {
      await Spotlight().removeDomain({ domain });
      if (items.length) await Spotlight().index({ items });
      writeHash(domain, hash);
      touched.push(domain);
    } catch {
      /* Spotlight unavailable right now: try again on the next sync */
    }
  }
  return touched;
}

// Sign-out: drop your itineraries and favorites from Spotlight.
export async function clearOwnSpotlight() {
  if (!spotlightAvailable()) return;
  for (const domain of OWN_DOMAINS) {
    try {
      await Spotlight().removeDomain({ domain });
      writeHash(domain, null);
    } catch {
      /* best effort */
    }
  }
}

// Account deletion: everything the app put in Spotlight goes.
export async function clearAllSpotlight() {
  if (!spotlightAvailable()) return;
  try {
    await Spotlight().removeAll();
  } catch {
    /* best effort */
  }
  DOMAINS.forEach((d) => writeHash(d, null));
}
