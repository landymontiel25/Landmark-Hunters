// Pure helpers for scripts/find-commons-photos.mjs and find-pack-photos.mjs:
// decide whether a Wikimedia Commons file is a free-licensed photo of one
// specific landmark (matchEvidence). Every match is still reviewed by eye
// before it is applied (docs/photos.md). Also used by
// scripts/backfill-commons-credits.mjs to credit photos already in use.

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'at', 'in', 'on', 'de', 'la', 'le', 'el', 'los', 'las', 'di', 'del', 'der', 'die', 'das', 'les']);

export const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const nameTokens = (s) => norm(s).split(' ').filter((t) => t && !STOP.has(t));

export const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();

const LICENSE_OK = /^(public domain|cc0|pd\b|cc[ -]by(?:[ -]sa)?\b)/i;
export const licenseOk = (short) => LICENSE_OK.test(String(short || '').trim()) && !/\b(nc|nd)\b/i.test(short);
const needsAuthor = (short) => !/^(public domain|cc0|pd)/i.test(String(short || '').trim());

// The credit fields of one imageinfo page (author, license, licenseUrl,
// pageUrl), as stored in src/data/imageCredits.js. Untrimmed author; no
// license check (callers gate on licenseOk).
export function creditFields(page) {
  const ii = page?.imageinfo?.[0];
  const meta = ii?.extmetadata || {};
  const title = String(page?.title || '');
  return {
    author: stripHtml(meta.Artist?.value),
    license: stripHtml(meta.LicenseShortName?.value),
    licenseUrl: stripHtml(meta.LicenseUrl?.value),
    pageUrl: ii?.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
  };
}

// Why a license short name can't be used: 'nc-nd' (NonCommercial or
// NoDerivatives), 'missing' (no license metadata), 'unknown' (anything else
// licenseOk rejects: GFDL-only, fair use, ...), or null when licenseOk passes.
export function licenseProblem(short) {
  const s = String(short || '').trim();
  if (licenseOk(s)) return null;
  if (!s) return 'missing';
  if (/\b(nc|nd)\b/i.test(s) || /non-?commercial|no-?deriv/i.test(s)) return 'nc-nd';
  return 'unknown';
}

// Public domain and CC0 have no license deed Commons always links, so their
// credits may store licenseUrl: ''. Every CC BY / CC BY-SA credit needs one.
export const licenseUrlOptional = (short) => /^(public domain|cc0|pd\b)/i.test(String(short || '').trim());

// True when an Artist field names nobody a credit can stand on: empty,
// "Unknown author", "see below", only a URL, or Commons' "No machine-readable
// author provided. X assumed" guess.
export const authorUnclear = (author) => {
  const a = String(author || '').trim();
  return !a || /^(unknown|anonymous|see (below|above)|author)\b/i.test(a) || /unknown author|no machine-readable author/i.test(a) || /^https?:\/\/\S+$/.test(a);
};

// A stored Wikimedia image URL -> the file it shows:
//   { wiki, title: 'File:<name with spaces>', name: '<name_with_underscores>', hash: 'a/ab' | null }
// wiki is 'commons' or a local wiki ('en', 'es', ...) for /wikipedia/<lang>/
// uploads. Handles Special:FilePath/<name>, upload.wikimedia.org (and
// thumb.wikimedia.org) /<a>/<ab>/<name> and /thumb/<a>/<ab>/<name>/<size>-<name>.
// Returns null for anything else.
export function commonsFileFromUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const dec = (s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return null;
    }
  };
  const out = (wiki, raw, hash) => {
    const name = dec(raw)?.replace(/ /g, '_');
    if (!name || name.includes('/')) return null;
    return { wiki, title: `File:${name.replace(/_/g, ' ')}`, name, hash };
  };
  if (u.hostname === 'commons.wikimedia.org') {
    const m = u.pathname.match(/^\/wiki\/Special:FilePath\/([^/]+)$/);
    return m ? out('commons', m[1], null) : null;
  }
  if (u.hostname !== 'upload.wikimedia.org' && u.hostname !== 'thumb.wikimedia.org') return null;
  const m =
    u.pathname.match(/^\/wikipedia\/([a-z-]+)\/thumb\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)\/[^/]+$/) ||
    u.pathname.match(/^\/wikipedia\/([a-z-]+)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/);
  if (!m || m[3][0] !== m[2]) return null;
  return out(m[1], m[4], `${m[2]}/${m[3]}`);
}

// One imageinfo entry (with extmetadata) -> a plain candidate, or null if it
// can never be used (wrong type, too small, non-free license, no author).
export function toCandidate(page) {
  const ii = page?.imageinfo?.[0];
  if (!ii) return null;
  const meta = ii.extmetadata || {};
  const { license, author, licenseUrl, pageUrl } = creditFields(page);
  if (!/^image\/(jpeg|png)$/.test(ii.mime || '')) return null;
  if ((ii.width || 0) < 800 || (ii.width || 0) < (ii.height || 0) * 0.9) return null; // small, or clearly portrait
  if (!licenseOk(license)) return null;
  if (needsAuthor(license) && !author) return null;
  const title = String(page.title || '');
  return {
    title,
    width: ii.width,
    height: ii.height,
    license,
    licenseUrl,
    author: author.slice(0, 200),
    pageUrl,
    text: norm([title.replace(/^File:/, ''), stripHtml(meta.ObjectName?.value), stripHtml(meta.ImageDescription?.value), stripHtml(meta.Categories?.value)].join(' ')),
    titleNorm: norm(title.replace(/^File:|\.[a-z]+$/gi, '')),
    // The file's own words about what it shows (its object name and
    // description), and its categories, kept apart: only a geotagged file
    // may be matched by a category (matchEvidence).
    descNorm: norm([stripHtml(meta.ObjectName?.value), stripHtml(meta.ImageDescription?.value)].join(' ')),
    catNorm: norm(stripHtml(meta.Categories?.value)),
  };
}

// The furthest a geotagged file may have been taken from the place.
export const NEAR_METERS = 150;

// True when normalized text names the place exactly: every distinctive word
// of its name, in order and next to each other ("Coral Gables Garden Club
// Park" is not named by a file about Coral Gables, a garden or a club).
export function namesExactly(name, text) {
  const want = nameTokens(name);
  if (!want.length) return false;
  const have = String(text || '').split(' ').filter((t) => t && !STOP.has(t));
  for (let i = 0; i + want.length <= have.length; i++) if (want.every((t, j) => have[i + j] === t)) return true;
  return false;
}

// How a file shows it is a photo of THIS place, or null when it doesn't
// (owner, 2026-12-11: a photo that only names the area, or was only taken
// near the place, is never taken):
//   'geotag' - geotagged within NEAR_METERS and its title, description or
//              categories name the place exactly;
//   'name'   - not geotagged, its title or description names the place
//              exactly (categories alone are not enough), and the file also
//              names the place's area (`area`, a regex on normalized text),
//              so a namesake elsewhere (Campus Corner in Norman, Oklahoma, for
//              Villanova's) is never taken. The area is never enough alone.
// A file geotagged further away is never this place's photo. A one-word name
// ("Vossen", "Hall") needs 6+ letters and the geotag.
// meters: the file's distance from the place, or null if it has no geotag.
// area: the place's area words; without one, only a geotagged file counts.
export function matchEvidence(landmark, c, meters, area = null) {
  const tokens = nameTokens(landmark.name);
  if (!tokens.length) return null;
  const geotagged = meters != null && Number.isFinite(meters);
  if (geotagged && meters > NEAR_METERS) return null;
  if (tokens.length === 1 && (tokens[0].length < 6 || !geotagged)) return null;
  const inOwnWords = namesExactly(landmark.name, c.titleNorm) || namesExactly(landmark.name, c.descNorm);
  if (geotagged) return inOwnWords || namesExactly(landmark.name, c.catNorm) ? 'geotag' : null;
  return inOwnWords && !!area && area.test(c.text) ? 'name' : null;
}

// Score a candidate for a landmark; <= 0 means "not this place" (see
// matchEvidence for what is accepted). meters: the file's distance from the
// landmark if it is geotagged (from any lookup, not only a geosearch), else
// null. area: as for matchEvidence.
export function scoreCandidate(landmark, c, meters, area = null) {
  const evidence = matchEvidence(landmark, c, meters, area);
  if (!evidence) return 0;
  const inTitle = namesExactly(landmark.name, c.titleNorm);
  return 10 + (inTitle ? 6 : 0) + (evidence === 'geotag' ? 4 : 0) + Math.min(3, c.width / 1500);
}

export function pickBest(landmark, scored) {
  const ok = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  return ok[0] || null;
}

export function resultFor(landmark, best) {
  const base = { region: landmark.region, id: landmark.id, name: landmark.name };
  if (!best) return { ...base, status: 'none', why: 'no verified free-licensed photo of this exact place on Commons' };
  const c = best.candidate;
  const file = c.title.replace(/^File:/, '');
  return {
    ...base,
    status: 'found',
    fileTitle: c.title,
    // encodeURIComponent leaves ' alone; it would break the quoted image
    // strings in the landmark files, so it's encoded too.
    imageUrl: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_')).replace(/'/g, '%27')}?width=1200`,
    pageUrl: c.pageUrl,
    author: c.author,
    license: c.license,
    licenseUrl: c.licenseUrl,
    confidence: best.score >= 20 ? 'high' : 'medium',
    // A name-only match (no geotag) may be another branch of a chain or
    // another place of the same name: the by-eye review checks it.
    why: best.near ? `the file names this place and was taken within ${NEAR_METERS} m` : 'the file names this place exactly but has no geotag: check it is this place, not a namesake',
  };
}
