// Direct upload.wikimedia.org URLs for a stored Wikimedia photo (item 20,
// 2026-12-15). The share image draws its photo on a canvas, so the photo has
// to load with CORS. Special:FilePath answers with a redirect (to
// Special:Redirect) that carries no Access-Control-Allow-Origin, and Chrome
// refuses it; upload.wikimedia.org sends `Access-Control-Allow-Origin: *`.
// A file lives at /wikipedia/<project>/<h1>/<h1h2>/<File_name>, where h1h2
// are the first two hex characters of the MD5 of the file name (spaces as
// underscores). Its thumbnails are at
// /wikipedia/<project>/thumb/<h1>/<h1h2>/<File_name>/<W>px-<File_name>
// (an SVG's as a PNG: <W>px-<File_name>.png). Only Wikimedia's standard
// widths are served (checked 2026-12-15: 960, 1280 and 1920 answer 200;
// 1080 and 1200 answer 400), and a width past the original's fails, so the
// share image tries 1920, then 1280, then the original.

export const THUMB_WIDTHS = [1920, 1280];

// MD5 of a string's UTF-8 bytes, as hex (RFC 1321). Only used for the path
// above, so no dependency for it.
const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

export function md5(text) {
  const bytes = new TextEncoder().encode(String(text));
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, bitLen >>> 0, true);
  view.setUint32(padded.length - 4, Math.floor(bitLen / 2 ** 32), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  for (let off = 0; off < padded.length; off += 64) {
    const M = Array.from({ length: 16 }, (_, i) => view.getUint32(off + i * 4, true));
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let i = 0; i < 64; i += 1) {
      let f;
      let g;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const t = d;
      d = c;
      c = b;
      const sum = (a + f + K[i] + M[g]) >>> 0;
      b = (b + ((sum << S[i]) | (sum >>> (32 - S[i])))) >>> 0;
      a = t;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  const hex = (n) => Array.from({ length: 4 }, (_, i) => ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')).join('');
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

// The project and file name behind a stored URL: a Special:FilePath URL
// (commons.wikimedia.org or a language Wikipedia) or an upload.wikimedia.org
// original or thumbnail. Null for anything else.
export function commonsFileOf(src) {
  let url;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  const decode = (s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return null;
    }
  };
  if (url.hostname === 'upload.wikimedia.org') {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] !== 'wikipedia' || !parts[1]) return null;
    const rest = parts.slice(parts[2] === 'thumb' ? 3 : 2);
    if (rest.length < 3 || !/^[0-9a-f]$/.test(rest[0]) || !/^[0-9a-f]{2}$/.test(rest[1])) return null;
    const file = decode(rest[2]);
    return file ? { project: parts[1], file: file.replace(/ /g, '_') } : null;
  }
  const m = url.pathname.match(/^\/wiki\/Special:FilePath\/(.+)$/);
  if (!m) return null;
  const file = decode(m[1]);
  if (!file) return null;
  let project = null;
  if (url.hostname === 'commons.wikimedia.org') project = 'commons';
  else {
    const lang = url.hostname.match(/^([a-z]{2,3}(?:-[a-z]+)?)\.wikipedia\.org$/);
    if (lang) project = lang[1];
  }
  return project ? { project, file: file.replace(/ /g, '_') } : null;
}

// Path segment for a file name, as Wikimedia writes it (letters, digits and
// most punctuation as is; the rest percent-encoded).
const segment = (file) => encodeURIComponent(file).replace(/%2C/g, ',').replace(/%3A/gi, ':').replace(/%40/g, '@').replace(/%24/g, '$').replace(/%26/g, '&').replace(/%2B/g, '+').replace(/%3D/g, '=');

/**
 * Direct upload.wikimedia.org URLs for a stored photo, best first: the
 * standard-width thumbnails, then the original (left out for an SVG, which
 * only has PNG thumbnails here). [] when the URL isn't a Wikimedia file.
 */
export function commonsUploadUrls(src) {
  const parsed = commonsFileOf(src);
  if (!parsed) return [];
  const { project, file } = parsed;
  const h = md5(file);
  const dir = `${h[0]}/${h.slice(0, 2)}`;
  const name = segment(file);
  const base = `https://upload.wikimedia.org/wikipedia/${project}`;
  const svg = /\.svg$/i.test(file);
  // TIFF and PDF thumbnails are named differently and an original can't be
  // drawn on a canvas: none.
  if (/\.(tiff?|pdf|djvu)$/i.test(file)) return [];
  const thumbs = THUMB_WIDTHS.map((w) => `${base}/thumb/${dir}/${name}/${w}px-${name}${svg ? '.png' : ''}`);
  return svg ? thumbs : [...thumbs, `${base}/${dir}/${name}`];
}
