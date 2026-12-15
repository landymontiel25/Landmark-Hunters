import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Settings > Account > "Export my data" (owner, 2026-12-15): fetches the
// account's own data from api/account-export.js as one JSON file. On the
// web it downloads; in the iPhone app it's written to the app's cache and
// handed to the share sheet (Save to Files, AirDrop, Mail).
//
// A file too big for one response (over about 4 MB) comes back as a link
// instead: the server puts it in Storage and sends a signed URL good for 15
// minutes (EXPORT_LINK_TYPE). The web opens the link, which downloads it;
// the app fetches it natively (no CORS) and shares it the same way.

export const EXPORT_LINK_TYPE = 'application/vnd.landmark-hunters.export-link+json';

export const exportFileName = (now = new Date()) => `landmark-hunters-export-${now.toISOString().slice(0, 10)}.json`;

// Loaded only in the iPhone app, when an export is shared.
export async function loadNativePlugins() {
  const [fs, share] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  return { Filesystem: fs.Filesystem, Directory: fs.Directory, Encoding: fs.Encoding, Share: share.Share };
}

// The file name the server picked, or today's.
function fileNameFrom(r, now) {
  const m = /filename="?([^";]+)"?/.exec(r.headers?.get?.('Content-Disposition') || '');
  return m ? m[1] : exportFileName(now);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked a moment later: some browsers start the download after click()
  // returns.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// A big export's signed Storage link, when the bucket won't let the page
// fetch it (CORS): opened in a new tab, never this one, and the link itself
// answers with Content-Disposition: attachment, so it downloads.
export function downloadUrl(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// Only two answers are a success: the file itself (application/json) or
// the link to a big one (EXPORT_LINK_TYPE). Anything else with a 200 (a
// host's HTML or JS page, a proxy's error) is refused: saving it as the
// file, or following it, once left the page blank.
const PREPARE_FAILED = "Couldn't prepare your file. Try again.";
const failed = (why) => Object.assign(new Error(why), { userMessage: PREPARE_FAILED });
const typeOf = (r) => (r.headers?.get?.('Content-Type') || '').toLowerCase();
const isJsonFile = (r) => /^application\/json\s*(;|$)/.test(typeOf(r));

// Native GET of the signed link (CapacitorHttp skips the WebView's CORS).
async function nativeGetText(url) {
  const r = await CapacitorHttp.get({ url, responseType: 'text' });
  if (r.status < 200 || r.status >= 300) throw new Error(`export link ${r.status}`);
  const type = Object.entries(r.headers || {}).find(([k]) => k.toLowerCase() === 'content-type')?.[1] || '';
  if (!/^application\/json\s*(;|$)/i.test(type)) throw new Error(`export link answered ${type || 'no content type'}`);
  return typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
}

// The copy in the app's cache is deleted once the share sheet closes
// (shared or not): the file holds personal data, and wherever it was
// saved or sent has its own copy.
async function shareFile(text, filename, plugins) {
  const { Filesystem, Directory, Encoding, Share } = await plugins();
  const directory = Directory?.Cache ?? 'CACHE';
  const { uri } = await Filesystem.writeFile({ path: filename, data: text, directory, encoding: Encoding?.UTF8 ?? 'utf8' });
  try {
    await Share.share({ title: 'Your Landmark Hunters data', url: uri, dialogTitle: 'Save your data' });
  } catch (e) {
    // Closing the share sheet isn't a failure: Export can run again.
    if (/cancel/i.test(e?.message || '')) return false;
    throw e;
  } finally {
    await Filesystem.deleteFile({ path: filename, directory }).catch((e) => console.error('Export cache delete failed:', e?.message || e));
  }
  return true;
}

/** Fetches the export and saves it (web) or shares it (native). Returns
 * { filename, via: 'download' | 'share' | 'cancelled' }; throws an error
 * with a `userMessage` on any failure. */
export async function exportMyData({
  fetchImpl = fetch,
  native = Capacitor.isNativePlatform(),
  plugins = loadNativePlugins,
  download = downloadBlob,
  openUrl = downloadUrl,
  getText = nativeGetText,
  now = new Date(),
} = {}) {
  let r;
  try {
    r = await fetchImpl(`${API_BASE}/api/account-export`, { headers: await authHeaders(), cache: 'no-store' });
  } catch {
    throw Object.assign(new Error('export fetch failed'), { userMessage: "Couldn't reach the server. Check your connection and try again." });
  }
  if (!r.ok) {
    const out = await r.json().catch(() => ({}));
    throw Object.assign(new Error(out.error || `export ${r.status}`), { status: r.status, userMessage: out.error || "Couldn't export your data. Try again." });
  }
  const isLink = typeOf(r).startsWith(EXPORT_LINK_TYPE);
  if (!isLink && !isJsonFile(r)) throw failed(`export answered ${typeOf(r) || 'no content type'}`);
  const link = isLink ? await r.json().catch(() => null) : null;
  // A link is only ever an https URL (never javascript: or a page path).
  if (isLink && !/^https:\/\//.test(link?.url || '')) throw failed('export link missing');
  const filename = link?.filename || fileNameFrom(r, now);
  if (!native) {
    if (!link) {
      download(await r.blob(), filename);
      return { filename, via: 'download' };
    }
    // The big file: fetched into a blob and saved like a small one. A
    // bucket that refuses the page (CORS) gets the link in a new tab.
    let big = null;
    try {
      big = await fetchImpl(link.url, { cache: 'no-store' });
    } catch {
      openUrl(link.url, filename);
      return { filename, via: 'download' };
    }
    if (!big.ok || !isJsonFile(big)) throw failed(`export link answered ${big.status} ${typeOf(big)}`);
    download(await big.blob(), filename);
    return { filename, via: 'download' };
  }
  try {
    const text = link ? await getText(link.url) : await (await r.blob()).text();
    return { filename, via: (await shareFile(text, filename, plugins)) ? 'share' : 'cancelled' };
  } catch (e) {
    console.error('Export share failed:', e?.message || e);
    throw Object.assign(new Error('export share failed'), { userMessage: "Couldn't save the file. Try again." });
  }
}
