// Links that open the right screen (item 8, 2026-12-15). The public share
// links are short, readable paths on the website:
//
//   https://landmarkhunters.com/l/<region>/<id>   a landmark's page
//   https://landmarkhunters.com/i/<shareId>       a shared itinerary
//
// The app routes on the # part (HashRouter), so each of these, an older
// https://landmarkhunters.com/#/... link and a landmarkhunters://... link
// from the iPhone app's own URL scheme all come down to one # route here.
// On the website main.jsx swaps /l/... and /i/... for its # route before
// the router starts; in the iPhone app the link arrives through
// @capacitor/app (installNativeDeepLinks below).

export const SITE_URL = 'https://landmarkhunters.com';
export const APP_SCHEME = 'landmarkhunters';

const SITE_HOSTS = new Set(['landmarkhunters.com', 'www.landmarkhunters.com']);
// Region ids are lowercase words with dashes; landmark ids add capitals,
// digits, dots and underscores (osm-w113657169, custom-1733...-ab12cd); a
// share id is a Firestore document id. Never a lone "." or "..".
const REGION_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const LANDMARK_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/;
const SHARE_RE = /^[A-Za-z0-9_-]{1,64}$/;

function decode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

// '/l/miami/vizcaya' (or '/landmarks/miami/vizcaya'), '/i/abc'
// (or '/shared/abc') -> its # route, else null.
export function routeForPath(path) {
  if (typeof path !== 'string') return null;
  const parts = path.split(/[?#]/)[0].split('/').filter(Boolean).map(decode);
  if (parts.some((p) => p == null)) return null;
  const [kind, a, b] = parts;
  if ((kind === 'l' || kind === 'landmarks') && parts.length === 3 && REGION_RE.test(a) && LANDMARK_RE.test(b)) {
    return `/landmarks/${a}/${b}`;
  }
  if ((kind === 'i' || kind === 'shared') && parts.length === 2 && SHARE_RE.test(a)) return `/shared/${a}`;
  return null;
}

// '#/landmarks/miami/vizcaya' -> '/landmarks/miami/vizcaya'. Any in-app #
// route is kept as it is (old shared links, ?signup=1 and all); never a
// '//' that could read as another site.
function routeForHash(hash) {
  const route = String(hash || '').replace(/^#/, '');
  if (!route.startsWith('/') || route.startsWith('//') || /[\s\\]/.test(route)) return null;
  return routeForPath(route) || route;
}

// Any link that should open a screen -> the # route it opens, or null for
// anything that isn't ours.
export function parseAppLink(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  const raw = url.trim();
  // landmarkhunters://l/miami/vizcaya, landmarkhunters:///i/abc,
  // landmarkhunters://#/landmarks/miami/vizcaya
  const scheme = raw.match(/^landmarkhunters:(?:\/\/)?(.*)$/i);
  if (scheme) {
    const rest = scheme[1];
    const hashAt = rest.indexOf('#');
    if (hashAt >= 0) {
      const fromHash = routeForHash(rest.slice(hashAt));
      if (fromHash) return fromHash;
    }
    const path = rest.replace(/^\/+/, '').split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
    // landmarkhunters://itinerary?city=<region> opens that city's itinerary.
    if (path === 'itinerary') {
      const city = new URLSearchParams(rest.split('?')[1]?.split('#')[0] || '').get('city');
      if (city && REGION_RE.test(city)) return `/itinerary?city=${city}`;
    }
    if (Object.hasOwn(SCREEN_ROUTES, path)) return SCREEN_ROUTES[path];
    return routeForPath(`/${rest.replace(/^\/+/, '')}`);
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(parsed.protocol) || !SITE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
  if (parsed.hash && parsed.hash !== '#' && parsed.hash !== '#/') return routeForHash(parsed.hash);
  return routeForPath(parsed.pathname);
}

// The app's own screens by a one-word landmarkhunters:// link
// (landmarkhunters://settings), for iPhone Spotlight (src/lib/spotlight.js,
// item 19). Scheme links only: the website has no such paths. Help is Mapr,
// same as Settings' Help row. The app icon's Home Screen shortcuts
// (item 10, ios/App/App/Info.plist) use plan, mapr and itinerary; plan
// opens the Itinerary tab's + planner.
export const SCREEN_ROUTES = {
  map: '/',
  landmarks: '/landmarks',
  mapr: '/mapr',
  itinerary: '/itinerary',
  favorites: '/favorites',
  profile: '/profile',
  settings: '/settings',
  help: '/mapr',
  plan: '/itinerary?plan=1',
};

export const buildScreenLink = (screen) => `${APP_SCHEME}://${screen}`;

export const buildAppItineraryLink = (regionId) => `${APP_SCHEME}://itinerary?city=${encodeURIComponent(regionId)}`;

export function buildAppLandmarkLink(regionId, landmarkId) {
  return `${APP_SCHEME}://l/${encodeURIComponent(regionId)}/${encodeURIComponent(landmarkId)}`;
}

const enc = encodeURIComponent;

// A missing or blank part (a place whose city isn't known) is no link at
// all: null, never ".../l/undefined/...".
const part = (v) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() && String(v) !== 'undefined' && String(v) !== 'null';

export function buildLandmarkLink(regionId, landmarkId) {
  if (!part(regionId) || !part(landmarkId)) return null;
  return `${SITE_URL}/l/${enc(regionId)}/${enc(landmarkId)}`;
}

export function buildItineraryLink(shareId) {
  return `${SITE_URL}/i/${enc(shareId)}`;
}

// The website, at boot (main.jsx, before the router mounts): a share link
// opened in a browser (/l/... or /i/..., served index.html by vercel.json)
// becomes '/#<route>' so HashRouter opens that screen. The query string
// (?ref=...) stays. Returns the route, or null when the path isn't a link.
export function rewriteDeepLinkPath(loc = window.location, history = window.history) {
  try {
    const path = loc.pathname || '/';
    if (!/^\/(l|i)\//.test(path)) return null;
    const route = routeForPath(path);
    // A /l/... or /i/... path that isn't a real link still goes to the app,
    // which shows its "This page wandered off" screen for it.
    const target = route || '/not-found';
    history.replaceState(null, '', `/${loc.search || ''}#${target}`);
    return target;
  } catch {
    return null;
  }
}

// The iPhone app: a landmarkhunters:// link (or, once universal links are
// on, an https share link) opens the right screen, whether the app was
// already running (appUrlOpen) or the link launched it (getLaunchUrl).
// `go` defaults to setting the # route, which HashRouter follows.
export async function installNativeDeepLinks(go = (route) => {
  window.location.hash = route;
}) {
  const { App } = await import('@capacitor/app');
  const open = (url) => {
    const route = parseAppLink(url);
    if (route) go(route);
    return route;
  };
  await App.addListener('appUrlOpen', ({ url } = {}) => open(url));
  try {
    const launch = await App.getLaunchUrl();
    if (launch?.url) open(launch.url);
  } catch {
    /* no launch URL: a plain start */
  }
  return open;
}
