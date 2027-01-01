// "Download the App" (owner, 2026-12-31, A15): the App Store page once the
// app is live, our own /download page until then; never a dead link.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_STORE_URL, DOWNLOAD_PAGE_URL, appDownloadUrl, downloadStoreBlock } from './appLinks';

const root = new URL('../../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');

describe('appDownloadUrl', () => {
  it('goes to the download page while there is no App Store link', () => {
    expect(appDownloadUrl('')).toBe('https://landmarkhunters.com/download');
    expect(appDownloadUrl(null)).toBe(DOWNLOAD_PAGE_URL);
    expect(appDownloadUrl('not a url')).toBe(DOWNLOAD_PAGE_URL);
  });

  it('goes to the App Store once the link is set', () => {
    const store = 'https://apps.apple.com/us/app/landmark-hunters/id123';
    expect(appDownloadUrl(store)).toBe(store);
  });

  it('the live constant resolves to a real https destination', () => {
    expect(appDownloadUrl()).toMatch(/^https:\/\//);
    expect(appDownloadUrl()).toBe(APP_STORE_URL || DOWNLOAD_PAGE_URL);
  });
});

describe('the download page', () => {
  it('says coming soon with no link, and shows the App Store link only when set', () => {
    expect(downloadStoreBlock('')).toContain('Coming soon to the App Store');
    expect(downloadStoreBlock('')).not.toContain('<a');
    const block = downloadStoreBlock('https://apps.apple.com/us/app/x/id1?a="b"');
    expect(block).toContain('href="https://apps.apple.com/us/app/x/id1?a=&quot;b&quot;"');
    expect(block).not.toContain('Coming soon');
  });

  it('is a real page at /download: the app, what it is, the store block and the web app', () => {
    const html = read('download.html');
    expect(html).toContain('<h1>Landmark Hunters</h1>');
    expect(html).toContain('class="dl-what"');
    expect(html).toContain('<!--APP_STORE_BLOCK-->');
    expect(html).toContain('<a class="dl-web" href="/">Use the web app now</a>');
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).not.toMatch(/\u2014/);
    const vercel = JSON.parse(read('vercel.json'));
    expect(vercel.rewrites).toContainEqual({ source: '/download', destination: '/download.html' });
    expect(read('vite.config.js')).toContain("download: fileURLToPath(new URL('./download.html'");
  });
});
