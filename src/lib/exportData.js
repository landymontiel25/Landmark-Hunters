import { Capacitor } from '@capacitor/core';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Settings > Account > "Export my data" (owner, 2026-12-15): fetches the
// account's own data from api/account-export.js as one JSON file. On the
// web it downloads; in the iPhone app it's written to the app's cache and
// handed to the share sheet (Save to Files, AirDrop, Mail).

export const exportFileName = (now = new Date()) => `landmark-hunters-export-${now.toISOString().slice(0, 10)}.json`;

// The two native plugins arrive in their own PR (chore/capacitor-plugins).
// Until then the names are kept out of the bundler's sight so the web build
// doesn't need them; after it merges these can become plain
// import('@capacitor/filesystem') and import('@capacitor/share').
const FILESYSTEM = '@capacitor/filesystem';
const SHARE = '@capacitor/share';
export async function loadNativePlugins() {
  const [fs, share] = await Promise.all([import(/* @vite-ignore */ FILESYSTEM), import(/* @vite-ignore */ SHARE)]);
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

async function shareFile(blob, filename, plugins) {
  const { Filesystem, Directory, Encoding, Share } = await plugins();
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: await blob.text(),
    directory: Directory?.Cache ?? 'CACHE',
    encoding: Encoding?.UTF8 ?? 'utf8',
  });
  try {
    await Share.share({ title: 'Your Landmark Hunters data', url: uri, dialogTitle: 'Save your data' });
  } catch (e) {
    // Closing the share sheet isn't a failure: the file is ready to share again.
    if (/cancel/i.test(e?.message || '')) return false;
    throw e;
  }
  return true;
}

/** Fetches the export and saves it (web) or shares it (native). Returns
 * { filename, via: 'download' | 'share' | 'cancelled' }; throws an error
 * with a `userMessage` on any failure. */
export async function exportMyData({ fetchImpl = fetch, native = Capacitor.isNativePlatform(), plugins = loadNativePlugins, download = downloadBlob, now = new Date() } = {}) {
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
  const blob = await r.blob();
  const filename = fileNameFrom(r, now);
  if (!native) {
    download(blob, filename);
    return { filename, via: 'download' };
  }
  try {
    return { filename, via: (await shareFile(blob, filename, plugins)) ? 'share' : 'cancelled' };
  } catch (e) {
    console.error('Export share failed:', e?.message || e);
    throw Object.assign(new Error('export share failed'), { userMessage: "Couldn't save the file. Try again." });
  }
}
