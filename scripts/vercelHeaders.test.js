import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

// Cache-Control for the big static files in public/ (attack 8, 2026-12-18).
// Without a rule Vercel sends `max-age=0, must-revalidate`, so every open of
// the app asked again for the intro photos and every guide tap re-checked
// a 13 MB PDF. The names under these folders aren't hashed (unlike
// /places and /covers), so a week in the browser, not forever. Guides: a day
// in the browser, a year at Vercel's edge, which a new deploy clears, so an
// updated PDF under the same name goes out on the next deploy.
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const WEEK = 'public, max-age=604800, stale-while-revalidate=86400';
const GUIDES = 'public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800';
const FOREVER = 'public, max-age=31536000, immutable';

// These sources have no :params, so each is also a plain regular expression.
const matches = (source, path) => new RegExp(`^${source}$`).test(path);
const cacheControlFor = (path) => {
  let value = null;
  for (const rule of vercel.headers) {
    if (!matches(rule.source, path)) continue;
    const h = rule.headers.find((x) => x.key.toLowerCase() === 'cache-control');
    if (h) value = h.value;
  }
  return value;
};
const ruleFor = (source) => vercel.headers.find((r) => r.source === source);
const files = (dir) => readdirSync(new URL(`../public/${dir}/`, import.meta.url)).filter((f) => !f.startsWith('.'));

describe('vercel.json Cache-Control', () => {
  it.each([
    ['/guides/(.*)', GUIDES],
    ['/intro/(.*)', WEEK],
    ['/onboarding/([^/]+\\.(?:jpg|jpeg|png|webp))', WEEK],
    ['/landmarks/([^/]+\\.(?:jpg|jpeg|png|webp))', WEEK],
    ['/brand/(.*)', WEEK],
    ['/icons/(.*)', WEEK],
    ['/places/(.*)', FOREVER],
    ['/covers/(.*)', FOREVER],
  ])('%s sends %s', (source, value) => {
    const rule = ruleFor(source);
    expect(rule, source).toBeTruthy();
    expect(rule.headers).toEqual([{ key: 'Cache-Control', value }]);
  });

  it('only hashed folders are immutable', () => {
    const immutable = vercel.headers.filter((r) => r.headers.some((h) => /immutable/.test(h.value))).map((r) => r.source);
    expect(immutable.sort()).toEqual(['/covers/(.*)', '/places/(.*)']);
  });

  it('every file in those folders gets its header', () => {
    for (const f of files('guides')) expect(cacheControlFor(`/guides/${f}`), f).toBe(GUIDES);
    for (const dir of ['intro', 'onboarding', 'landmarks']) {
      for (const f of files(dir)) expect(cacheControlFor(`/${dir}/${f}`), `${dir}/${f}`).toBe(WEEK);
    }
    for (const f of files('brand').filter((f) => f.endsWith('.png'))) expect(cacheControlFor(`/brand/${f}`), f).toBe(WEEK);
  });

  it('never caches the app page served for a route', () => {
    // /landmarks/:region/:id and /onboarding are app routes (index.html):
    // a week-long cache there would pin an old build.
    for (const path of ['/', '/landmarks', '/landmarks/', '/landmarks/miami/pl-1', '/landmarks/miami/pl-1.jpg', '/onboarding', '/onboarding/', '/l/miami/pl-1', '/index.html']) {
      expect(cacheControlFor(path), path).toBe(null);
    }
  });
});
