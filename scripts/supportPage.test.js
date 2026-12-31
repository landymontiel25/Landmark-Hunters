import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { CONTACT_EMAIL, SUPPORT_URL } from '../src/lib/support.js';

// The public support page (https://landmarkhunters.com/support, the App
// Store's Support URL): a static file in public/ that works signed out,
// rewritten from /support in vercel.json ahead of any SPA rewrite.
const pagePath = new URL('../public/support.html', import.meta.url);
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const page = () => readFileSync(pagePath, 'utf8');

describe('public/support.html', () => {
  it('exists, in English, and light/dark aware', () => {
    expect(existsSync(pagePath)).toBe(true);
    const html = page();
    expect(html).toMatch(/<html lang="en">/);
    expect(html).toContain('name="color-scheme" content="light dark"');
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('name="viewport"');
  });

  it.each([
    ['contact', /Contact us/],
    ['delete-account', /Delete your account/],
    ['billing', /Billing and subscriptions/],
    ['location', /Location and check-ins/],
    ['report-abuse', /Report abuse/],
  ])('has the %s section with its heading', (id, heading) => {
    const html = page();
    const m = html.match(new RegExp(`<section id="${id}" aria-labelledby="([^"]+)">([\\s\\S]*?)</section>`));
    expect(m).not.toBeNull();
    expect(m[2]).toMatch(new RegExp(`<h2 id="${m[1]}">`));
    expect(m[2]).toMatch(heading);
  });

  it('gives the shared support address, the in-app deletion path and Apple billing links', () => {
    const html = page();
    expect(html).toContain(`mailto:${CONTACT_EMAIL}`);
    expect(html).toContain('Delete Account');
    expect(html).toContain('Delete my account');
    expect(html).toContain('https://apps.apple.com/account/subscriptions');
    expect(html).toContain('https://reportaproblem.apple.com');
    expect(html).toContain('Restore purchases');
  });

  it('is honest that the check-in distance check is off and location is While Using only', () => {
    const html = page();
    expect(html).toContain('honor system');
    expect(html).toContain('While Using the App');
    expect(html).toContain('never asks for');
  });

  it('runs no script (CSP: script-src self) and has no em dashes', () => {
    const html = page();
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\u2014/);
  });
});

describe('vercel.json /support route', () => {
  const rewrites = vercel.rewrites || [];
  const idx = (source) => rewrites.findIndex((r) => r.source === source);

  it('rewrites /support and /support/ to the static page', () => {
    for (const source of ['/support', '/support/']) {
      expect(idx(source)).toBeGreaterThanOrEqual(0);
      expect(rewrites[idx(source)].destination).toBe('/support.html');
    }
    expect(SUPPORT_URL).toBe('https://landmarkhunters.com/support');
  });

  it('comes before any catch-all or index.html rewrite', () => {
    const first = Math.min(idx('/support'), idx('/support/'));
    rewrites.forEach((r, i) => {
      const catchAll = /\(\.\*\)|:path\*|^\/:[^/]+\*?$/.test(r.source) || r.destination === '/index.html';
      if (catchAll) expect(i).toBeGreaterThan(first);
    });
  });
});
