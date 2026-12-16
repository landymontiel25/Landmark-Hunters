import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { blobToBase64 } from './shareStories';

// The city guide PDFs Mapr recommends once per city (api/_lib/cityGuides.js),
// downloaded from the buttons under that reply (MaprGuideDownloads.jsx).
//
// The PDFs ship in public/guides/, so the web site and the iPhone app (whose
// bundle holds the same files) both read them from their own origin, with
// no CORS. In order:
//   1. iPhone app: the PDF is written to the cache folder (@capacitor/
//      filesystem) and handed to the share sheet (@capacitor/share), where
//      Save to Files and Books show up. The copy goes once the sheet closes.
//      A bundle without the file fetches the full URL natively instead.
//   2. Browser: the PDF is downloaded with an <a download> link.
// Closing the share sheet is not an error ({ cancelled: true }). Anything
// else throws, so the buttons can say the download failed.

// No account: the cities whose guide line this device has had (the server
// reads it from body.guidesShown when it can't keep the flag itself).
export const GUIDES_SHOWN_KEY = 'lh.guidesShown';

export function readGuidesShown() {
  try {
    const list = JSON.parse(localStorage.getItem(GUIDES_SHOWN_KEY) || '[]');
    return Array.isArray(list) ? list.filter((c) => typeof c === 'string').slice(0, 50) : [];
  } catch {
    return [];
  }
}

export function markGuideShown(city) {
  if (!city) return;
  try {
    const list = readGuidesShown();
    if (!list.includes(city)) localStorage.setItem(GUIDES_SHOWN_KEY, JSON.stringify([...list, String(city)]));
  } catch {
    /* storage full or off: the server's flag still holds for an account */
  }
}

// The reply that carries the guides ends with the recommendation as its own
// paragraph; the chat bubble doesn't keep line breaks, so it's shown as a
// second paragraph: [answer, line]. Any other reply: [text, null].
export function splitGuideLine(text) {
  const t = String(text || '');
  const at = t.lastIndexOf('\n\n');
  return at < 0 ? [t, null] : [t.slice(0, at).trim(), t.slice(at + 2).trim() || null];
}

// "https://landmarkhunters.com/guides/X.pdf" -> "/guides/X.pdf" (this
// origin's copy), and its file name.
export function guidePath(url) {
  try {
    const u = new URL(url, 'https://landmarkhunters.com');
    return u.pathname.startsWith('/guides/') ? u.pathname : u.href;
  } catch {
    return url;
  }
}
export const guideFileName = (url) => decodeURIComponent(String(guidePath(url)).split('/').pop() || 'guide.pdf');

const isCancel = (e) => e?.name === 'AbortError' || /cancel/i.test(String(e?.message || e || ''));

function isNative() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// The PDF itself, never a page the host answers a missing path with.
async function fetchPdf(path, fetchImpl) {
  const r = await fetchImpl(path);
  if (!r.ok) throw new Error(`guide ${r.status}`);
  const type = (r.headers?.get?.('Content-Type') || '').toLowerCase();
  if (!type.includes('pdf')) throw new Error(`guide answered ${type || 'no content type'}`);
  return r.blob();
}

async function loadPlugins() {
  const [fs, share] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  return { Filesystem: fs.Filesystem, Directory: fs.Directory, Share: share.Share };
}

// Native GET of the full URL (CapacitorHttp skips the WebView's CORS).
async function nativePdfBase64(url, http) {
  const r = await http.get({ url, responseType: 'blob' });
  if (r.status < 200 || r.status >= 300) throw new Error(`guide ${r.status}`);
  if (typeof r.data !== 'string' || !r.data) throw new Error('guide came back empty');
  return r.data;
}

function downloadBlob(blob, filename) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    // Some browsers start the download after click() returns.
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  }
}

/**
 * Downloads one guide ({ title, url }). Returns { method: 'native' | 'web' },
 * with cancelled: true when the share sheet was closed. Throws on failure.
 */
export async function downloadGuide({ title, url }, { native = isNative(), fetchImpl = (...a) => fetch(...a), plugins = loadPlugins, http = CapacitorHttp } = {}) {
  const filename = guideFileName(url);
  const path = guidePath(url);
  if (!native) {
    downloadBlob(await fetchPdf(path, fetchImpl), filename);
    return { method: 'web' };
  }
  let data;
  try {
    data = await blobToBase64(await fetchPdf(path, fetchImpl));
  } catch {
    data = await nativePdfBase64(url, http);
  }
  const { Filesystem, Directory, Share } = await plugins();
  const directory = Directory?.Cache ?? 'CACHE';
  const { uri } = await Filesystem.writeFile({ path: filename, data, directory });
  try {
    await Share.share({ title, files: [uri], dialogTitle: `Save the ${title}` });
    return { method: 'native' };
  } catch (e) {
    if (isCancel(e)) return { method: 'native', cancelled: true };
    throw e;
  } finally {
    Filesystem.deleteFile({ path: filename, directory }).catch(() => {});
  }
}
