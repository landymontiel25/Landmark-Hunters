// What a profile shows about you from Edit Profile: the bio, the one link,
// the home city and travel preferences (users/{uid}.bio, .link, .homeCity,
// .travelPrefs). All shown as plain text: the link only ever becomes an
// http(s) address, never javascript:, mailto: or anything else.

// One limit for the bio, shared with Edit Profile and firestore.rules.
import { BIO_MAX } from './editProfile';
import { INTERESTS } from '../data/regions';
import { cityById, cityName } from '../screens/officialOnboardingSteps';

export { BIO_MAX };

// The bio as it shows: trimmed, and never past BIO_MAX even if an older
// write stored more.
export function bioText(raw) {
  return typeof raw === 'string' ? raw.trim().slice(0, BIO_MAX) : '';
}

// { href, label } for a link that's safe to open in a new tab, else null.
// "example.com/me" becomes https://example.com/me; the label drops the
// scheme and a leading www.
export function safeExternalUrl(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s || s.length > 2048) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s.replace(/^\/+/, '')}`;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (!u.hostname || !u.hostname.includes('.') || u.username || u.password) return null;
  const path = u.pathname === '/' ? '' : u.pathname;
  const full = `${u.hostname.replace(/^www\./, '')}${path}`;
  return { href: u.href, label: full.length > 40 ? `${full.slice(0, 39)}…` : full };
}

// The home city as a coarse label: only a city from the app's own list, by
// its short name ("Villanova / Philly" shows as "Philly"). Anything else
// (an old free-text value, an address) shows nothing.
export function homeCityLabel(id) {
  const city = typeof id === 'string' && id ? cityById(id) : null;
  return city ? cityName(city) : '';
}

// Travel preferences as chips: the interests' own labels and icons, in the
// interests list's order, skipping ids it doesn't know.
export function travelPrefChips(ids) {
  if (!Array.isArray(ids) || !ids.length) return [];
  const wanted = new Set(ids);
  return INTERESTS.filter((i) => wanted.has(i.id)).map((i) => ({ id: i.id, label: i.label, icon: i.icon || '' }));
}
