import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Owner, 2026-12-14: users never see an error where a rating goes. A failed
// or missing Google rating shows nothing (docs/ratings.md), so:
// - no file that draws a rating may say "couldn't load", "could not load",
//   "failed to load" or "unable to load" anywhere, comments included;
// - no string or JSX text anywhere in src/ or api/ may say a rating or
//   review couldn't load, even split across lines.
// Tests are not scanned.
const FAILED_PHRASE = /(couldn['’]?t|could not|failed to|unable to) load/i;
const ABOUT_RATINGS = /\b(ratings?|reviews?)\b/i;
// A rating or review word and a failed-to-load phrase within a few words of
// each other, either order, in one piece of user text.
const NEAR = 60;
const saysRatingFailed = (t) =>
  new RegExp(`\\b(ratings?|reviews?)\\b.{0,${NEAR}}${FAILED_PHRASE.source}|${FAILED_PHRASE.source}.{0,${NEAR}}\\b(ratings?|reviews?)\\b`, 'i').test(t);
// Not a rating spot: whole lists of the app's own users' ratings and
// comments, whose load error is an error notice with a Try again button
// (your ratings, today's streak ratings, a landmark's Comments section).
const ALLOWED = new Set([
  "src/screens/MyMaprRatings.jsx: We couldn't load your ratings. Try again.",
  "src/screens/MyStreaks.jsx: Couldn't load today's ratings.",
  "src/screens/LandmarkDetail.jsx: Couldn't load reviews right now.",
]);

const repo = new URL('../..', import.meta.url).pathname;
const isTest = (name) => /\.test\.jsx?$/.test(name);
function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(jsx?|mjs)$/.test(name) && !isTest(name) ? [path] : [];
  });
}

// Every file that draws a rating.
const RATING_FILES = [
  ...sourceFiles(join(repo, 'src/components/ratings')),
  'src/components/StopCard.jsx',
  'src/components/nearbyPicks/PickCard.jsx',
  'src/components/planBuilder/LandmarkSummarySheet.jsx',
].map((f) => (f.startsWith('/') ? f : join(repo, f)));

// The user text around each failed-to-load phrase: the run of text it sits
// in (a string or JSX text, even across lines), cut at the code around it:
// a quote, a tag or a brace (an apostrophe inside a word, as in "couldn't",
// is text). Comments are removed first.
function userText(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const edge = (i) => {
    const c = code[i];
    if ('"`<>{}'.includes(c)) return true;
    return c === "'" && !(/\w/.test(code[i - 1] || '') && /\w/.test(code[i + 1] || ''));
  };
  const pieces = [];
  for (const m of code.matchAll(new RegExp(FAILED_PHRASE.source, 'gi'))) {
    let from = m.index;
    while (from > 0 && !edge(from - 1)) from -= 1;
    let to = m.index + m[0].length;
    while (to < code.length && !edge(to)) to += 1;
    pieces.push(code.slice(from, to).replace(/\s+/g, ' ').trim());
  }
  return pieces;
}

describe('rating error text (owner, 2026-12-14)', () => {
  it('the checks catch the old lines, a line split over two, and nothing else', () => {
    const says = (src) => userText(src).some(saysRatingFailed);
    expect(says(`const t = "Google Maps rating couldn't load";`)).toBe(true);
    expect(says(`<p className="x">Google Maps ratings couldn't load. Try again later.</p>`)).toBe(true);
    expect(says(`<p>\n  Google Maps ratings\n  could not load\n</p>`)).toBe(true);
    expect(says('const t = `Reviews unable to load`;')).toBe(true);
    // Comments are not user text; other lists keep their own messages.
    expect(says(`// rating couldn't load`)).toBe(false);
    expect(says(`const t = "We couldn't load your profile.";`)).toBe(false);
    expect(ABOUT_RATINGS.test('Google rating')).toBe(true);
  });

  it('no file that draws a rating says something could not load, anywhere', () => {
    expect(RATING_FILES.length).toBeGreaterThan(8);
    const hits = RATING_FILES.filter((f) => FAILED_PHRASE.test(readFileSync(f, 'utf8'))).map((f) => relative(repo, f));
    expect(hits).toEqual([]);
  });

  it('no string in src/ or api/ says a rating or review could not load', () => {
    const files = [...sourceFiles(join(repo, 'src')), ...sourceFiles(join(repo, 'api'))];
    expect(files.length).toBeGreaterThan(100);
    const hits = files.flatMap((f) =>
      userText(readFileSync(f, 'utf8'))
        .filter(saysRatingFailed)
        .map((t) => `${relative(repo, f)}: ${t.slice(0, 120)}`)
        .filter((hit) => !ALLOWED.has(hit))
    );
    expect(hits).toEqual([]);
  });
});
