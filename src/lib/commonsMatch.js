// Pure helpers for scripts/find-commons-photos.mjs: decide whether a Wikimedia
// Commons file is a free-licensed photo of one specific landmark. Also used by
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
  };
}

// Score a candidate for a landmark; <= 0 means "not this place".
// nearMeters: distance of a geosearch hit from the landmark (null if not one).
export function scoreCandidate(landmark, c, nearMeters) {
  const tokens = nameTokens(landmark.name);
  if (!tokens.length) return 0;
  const hit = tokens.filter((t) => c.text.split(' ').includes(t)).length;
  const share = hit / tokens.length;
  const inTitle = c.titleNorm.includes(norm(landmark.name));
  // Every distinctive word of the name must appear (title, description or
  // categories); a lone one-word name needs 6+ letters so "Hall" never matches.
  if (share < 1) return 0;
  if (tokens.length === 1 && tokens[0].length < 6) return 0;
  const near = nearMeters != null && nearMeters <= 150;
  if (!inTitle && !near) return 0; // text match alone, with no location evidence, is too weak
  return 10 + (inTitle ? 6 : 0) + (near ? 4 : 0) + Math.min(3, c.width / 1500);
}

// Extra guard for bulk-imported places, whose names are often short or
// generic ("Cinema 6", "Vossen"): the photo must be geotagged within 150 m,
// or the file must name the area; a one-word name needs the geotag.
export function localEnough(landmark, c, nearMeters, area) {
  const near = nearMeters != null && nearMeters <= 150;
  if (near) return true;
  if (nameTokens(landmark.name).length < 2) return false;
  return area.test(c.text);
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
    why: `name words match the file${best.near ? ' and it was taken within 150 m' : ''}`,
  };
}
