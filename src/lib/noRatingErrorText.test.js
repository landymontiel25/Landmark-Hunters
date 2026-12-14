import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Owner, 2026-12-14: users never see an error where a rating goes. A failed
// or missing Google rating shows nothing (docs/ratings.md), so no text in the
// app may say a rating or review "couldn't load", "could not load" or
// "failed to load". Comment lines are skipped; tests are not scanned.
const SAYS_RATING_FAILED = /\b(google|ratings?|reviews?)\b[^\n<>{}]{0,40}?\b(couldn['’]?t|could not|failed to|can['’]?t|cannot) load/i;

const root = new URL('..', import.meta.url).pathname;
function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(jsx?)$/.test(name) && !/\.test\.jsx?$/.test(name) ? [path] : [];
  });
}
const isComment = (line) => /^\s*(\/\/|\/\*|\*)/.test(line);

describe('rating error text (owner, 2026-12-14)', () => {
  it('the check catches the old lines', () => {
    expect(SAYS_RATING_FAILED.test("Google Maps rating couldn't load")).toBe(true);
    expect(SAYS_RATING_FAILED.test('<p>Google Maps ratings couldn\'t load. Try again later.</p>')).toBe(true);
    expect(SAYS_RATING_FAILED.test('Ratings failed to load')).toBe(true);
    // Not about a rating: your own lists elsewhere keep their messages.
    expect(SAYS_RATING_FAILED.test("We couldn't load your profile.")).toBe(false);
  });

  it('no user-facing string in src/ says a rating could not load', () => {
    const files = sourceFiles(root);
    expect(files.length).toBeGreaterThan(50);
    const hits = files.flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => !isComment(line) && SAYS_RATING_FAILED.test(line))
        .map(({ i }) => `${relative(root, f)}:${i + 1}`)
    );
    expect(hits).toEqual([]);
  });
});
