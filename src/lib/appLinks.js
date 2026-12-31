// Where "Download the App" goes (owner, 2026-12-31, A15). The one place the
// App Store link lives: set APP_STORE_URL to the app's App Store page once
// it is live. Until then it is empty and the button goes to our own
// download page (public page /download, download.html at the repo root),
// which says the app is coming soon and links to the web app. The download
// page reads this same constant when it is built (vite.config.js), so the
// App Store badge shows there only once this is set.

export const APP_STORE_URL = '';

export const DOWNLOAD_PAGE_URL = 'https://landmarkhunters.com/download';

/** The App Store page when the app is live, else our download page. */
export function appDownloadUrl(appStoreUrl = APP_STORE_URL) {
  const url = String(appStoreUrl || '').trim();
  return /^https:\/\//i.test(url) ? url : DOWNLOAD_PAGE_URL;
}

// The download page's App Store block, filled in at build time in place of
// the <!--APP_STORE_BLOCK--> marker in download.html. With no App Store
// link it says so honestly and points to the web app; never a dead link.
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function downloadStoreBlock(appStoreUrl = APP_STORE_URL) {
  const url = String(appStoreUrl || '').trim();
  if (/^https:\/\//i.test(url)) {
    // A plain pill in our own type, not a copy of Apple's badge art (that
    // artwork comes from Apple's marketing site when the app is live).
    return `<a class="dl-store" href="${escapeAttr(url)}">Get it on the App Store</a>`;
  }
  return `<p class="dl-soon">Coming soon to the App Store.</p>`;
}
