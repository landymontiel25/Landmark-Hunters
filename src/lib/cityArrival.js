// "Tell me when my city is added" (onboarding's hometown step, 2026-12-07):
// the parts both sides share. No Firebase here, so the server
// (api/_lib/cityArrivals.js) imports it as well as the app (the hometown
// step and src/lib/cityRequests.js). firestore.rules checks the same
// shapes in match /city_requests/{uid}.
import { PICKABLE_REGIONS } from '../data/regions.js';

// The exact words of the in-app notice and the push.
export const CITY_ARRIVED_MESSAGE = "Good news, your city has been added to Landmark Hunters! Let's plan your first day and find hidden gems!";

export const CITY_KEY_MAX = 60;
export const CITY_LABEL_MAX = 80;
export const CITY_COUNTRY_MAX = 60;
export const CITY_KEY_RE = /^[a-z0-9-]{1,60}$/;

const slug = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// FNV-1a (32-bit) in base36, padded to 7 so it never ends a key as a
// 2-letter "country code". Stable everywhere, no crypto needed.
const hash36 = (s) => {
  let h = 0x811c9dc5;
  for (const ch of s) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
};

// "Austin" + "US" -> "austin-us"; "São Paulo" + "br" -> "sao-paulo-br".
// The name part is cut so the whole key fits in 60. A name with no Latin
// letter or digit (東京, say) becomes "city-" plus a hash of the name:
// "city-1x2y3z4-jp". '' only when there's no name at all.
export function cityKeyFor({ name, countryCode } = {}) {
  const raw = String(name || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!raw) return '';
  const n = slug(name) || `city-${hash36(raw)}`;
  let cc = slug(countryCode);
  if (cc && CITY_KEY_MAX - cc.length - 1 < 1) cc = '';
  const room = cc ? CITY_KEY_MAX - cc.length - 1 : CITY_KEY_MAX;
  const head = n.slice(0, room).replace(/-+$/g, '');
  return cc ? `${head}-${cc}` : head;
}

export const isCityKey = (k) => typeof k === 'string' && CITY_KEY_RE.test(k);

// Plain text, as firestore.rules' plainText(): no "<" right before a letter,
// "/", "!" or "?". "I <3 it" still passes.
export const isPlainText = (s) => typeof s === 'string' && !/<[a-zA-Z/!?]/.test(s);

// "United States" -> "us", and the short forms Google's suggestions use.
// '' for a name that isn't a country. Used for a city request's key
// (citySearch.js) and for each region's own country below, so the two
// always read a country the same way.
let codesByName = null;
const COUNTRY_ALIASES = { usa: 'us', us: 'us', uk: 'gb', uae: 'ae', 'czech republic': 'cz', turkey: 'tr', 'south korea': 'kr', 'north korea': 'kp', russia: 'ru' };
const foldCountry = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^the\s+/, '')
    .trim();
export function countryCodeFor(name) {
  const n = foldCountry(name);
  if (!n) return '';
  if (COUNTRY_ALIASES[n]) return COUNTRY_ALIASES[n];
  if (!codesByName) {
    codesByName = {};
    try {
      const names = new Intl.DisplayNames('en', { type: 'region' });
      for (let a = 65; a <= 90; a++) {
        for (let b = 65; b <= 90; b++) {
          const code = String.fromCharCode(a, b);
          let label;
          try {
            label = names.of(code);
          } catch {
            continue;
          }
          if (!label || label === code) continue;
          // A retired code reads as today's country ("DD" is "Germany"), so
          // map each to its current one: Germany is DE, the UK is GB.
          let now = code;
          try {
            now = Intl.getCanonicalLocales(`und-${code}`)[0].split('-')[1] || code;
          } catch {
            // Keep the code as it is.
          }
          if (!codesByName[foldCountry(label)]) codesByName[foldCountry(label)] = now.toLowerCase();
        }
      }
    } catch {
      // No Intl.DisplayNames: the key just goes without a country code.
    }
  }
  return codesByName[n] || '';
}

// US states by USPS code. A US region's `state` must match the second part
// of a label ("Miami, FL, USA"), so Miami, Oklahoma isn't Miami.
const US_STATES = {
  al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california', co: 'colorado', ct: 'connecticut', de: 'delaware', dc: 'district of columbia',
  fl: 'florida', ga: 'georgia', hi: 'hawaii', id: 'idaho', il: 'illinois', in: 'indiana', ia: 'iowa', ks: 'kansas', ky: 'kentucky', la: 'louisiana',
  me: 'maine', md: 'maryland', ma: 'massachusetts', mi: 'michigan', mn: 'minnesota', ms: 'mississippi', mo: 'missouri', mt: 'montana', ne: 'nebraska',
  nv: 'nevada', nh: 'new hampshire', nj: 'new jersey', nm: 'new mexico', ny: 'new york', nc: 'north carolina', nd: 'north dakota', oh: 'ohio',
  ok: 'oklahoma', or: 'oregon', pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina', sd: 'south dakota', tn: 'tennessee', tx: 'texas',
  ut: 'utah', vt: 'vermont', va: 'virginia', wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming', pr: 'puerto rico',
};

const fold = (s) =>
  ` ${String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

// The names a region goes by: its name, city ("Milan / Monza" is two) and
// searchNames. Not its tagline or state.
const regionNames = (r) => [r.name, ...String(r.city || '').split('/'), ...(r.searchNames || [])].map(fold).filter((n) => n.trim());

// Cities a region covers that aren't one of its names, folded (lowercase,
// no accents, words split by one space) -> region id. Add new aliases
// here, not as a looser match; a region's searchNames work too.
const CITY_ALIASES = {
  como: 'lake-como',
  'frankfurt am main': 'frankfurt',
};

// regionForCityRequest({ cityLabel, cityKey }, regions?) -> region | null
// The PICKABLE_REGIONS entry a city is in, or null. Used by the hometown
// step ("your city's already in Landmark Hunters") and by the server's
// nightly sender (api/_lib/cityArrivals.js), so they never disagree.
// cityLabel is the picked place's label, cityKey is cityKeyFor()'s key;
// regions defaults to PICKABLE_REGIONS (tests pass their own).
//
// The city is the label's first part ("Austin" of "Austin, Texas").
// Stricter than the app's city search (regionSearchText + matchesSearch): that one forgives typos and
// reads taglines, so "Rome" finds Miami and "Wayne" finds Cape Town, and a
// wrong "your city has been added" is worse than a late one. Here the city
// must be one of a region's names, or in CITY_ALIASES, in the same country
// when the key carries a country code, and for a US region in its state
// when the label names one ("Miami, OK" is not Miami). Never part of a
// name: "York, PA" is not New York.
export function regionForCityRequest({ cityLabel, cityKey } = {}, regions = PICKABLE_REGIONS) {
  const parts = String(cityLabel || '').split(',');
  const city = fold(parts[0]);
  if (!city.trim()) return null;
  const tail = String(cityKey || '').split('-').pop();
  const code = /^[a-z]{2}$/.test(tail) && String(cityKey).includes('-') ? tail : null;
  // The label's second part, its state ("FL" or "Florida"), when it has one
  // that isn't the country itself ("Miami, USA").
  const admin = fold(parts[1]).trim();
  const isLast = parts.length === 2;
  const inArea = (r) => {
    if (!admin || countryCodeFor(r.country) !== 'us') return true;
    const st = fold(r.state).trim();
    if (!st) return true;
    if (admin === st || US_STATES[admin] === st) return true;
    return isLast && !US_STATES[admin] && !Object.values(US_STATES).includes(admin) && !!countryCodeFor(admin);
  };
  const inCountry = regions.filter((r) => {
    const rc = countryCodeFor(r.country);
    return (!code || !rc || rc === code) && inArea(r);
  });
  const alias = CITY_ALIASES[city.trim()];
  return inCountry.find((r) => regionNames(r).some((n) => n === city)) || (alias && inCountry.find((r) => r.id === alias)) || null;
}
