import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_HELP, QUIZZES_ON, QUIZ_HELP_CITY, QUIZ_HELP_ITINERARY, QUIZ_HELP_LANDMARK } from '../api/_lib/appHelp.js';
import { HELP_FAQ } from '../src/screens/helpFaq.js';

// The app must never promise a feature it doesn't have (App Store launch,
// 2026-12-31). This greps the user-facing source: every file under src/
// (tests and the place packs in src/data/ left out: place facts are history,
// not promises), Mapr's guide (api/_lib/appHelp.js) and the static pages in
// public/. When a feature listed here really ships, take its line out in the
// same PR that ships it.
const root = fileURLToPath(new URL('..', import.meta.url));
const SOURCE_EXT = /\.(jsx?|mjs|html)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const userFacing = () => {
  const src = walk(join(root, 'src')).filter((f) => {
    const rel = relative(root, f);
    return SOURCE_EXT.test(f) && !/\.test\.[jt]sx?$/.test(f) && !rel.startsWith(join('src', 'data'));
  });
  const pub = readdirSync(join(root, 'public'))
    .filter((f) => f.endsWith('.html'))
    .map((f) => join(root, 'public', f));
  return [...src, join(root, 'api', '_lib', 'appHelp.js'), ...pub];
};

// Features that don't exist anywhere in the app: never promised, anywhere.
const NEVER = [
  ['a contest or sweepstakes', /\bcontests?\b|\bsweepstakes?\b|\bgiveaways?\b/i],
  ['hunt mode', /\bhunt mode\b/i],
  ['a score engine', /\bscore engine\b/i],
  ['a Day 7 round', /\bday[ -]?7 round\b/i],
  ['a home screen widget', /\b(home|lock)[ -]?screen widgets?\b|\bapp widgets?\b/i],
  ['a language picker (the app is English only)', /\blanguage (picker|setting|settings|menu)\b|\b(choose|change|pick|switch) (your |the app's |the )?language\b/i],
];

// Features built but switched off: the words may only appear in the files
// that gate them behind their switch (or describe them as off).
const GATED = [
  [
    'Always location (ALWAYS_LOCATION_ON)',
    /Always Allow Location|Always Know Where You Are|Change to Always Allow/,
    [
      'src/components/LocationAlwaysStep.jsx', // only rendered while ALWAYS_LOCATION_ON
      'src/screens/SignupTutorialLab.jsx', // Test tab lab, admin only
      'src/screens/plannerList.js', // Test tab list of what's switched off
      'src/lib/backgroundLocation.js', // code comment
      'src/lib/featureFlags.js', // the switch's comment
    ],
  ],
  [
    'direct Stories sharing (STORIES_DIRECT)',
    /Share to (Instagram|Facebook) Stories/,
    [
      'src/components/ShareImageSheet.jsx', // only rendered while STORIES_DIRECT
      'src/lib/shareStories.js',
      'src/screens/plannerList.js',
      'src/lib/featureFlags.js',
      'api/_lib/appHelp.js', // says the buttons are switched off
    ],
  ],
];

describe('no user-facing promise of a feature the app does not have', () => {
  const files = userFacing();

  it('scans src/, appHelp.js and public/*.html', () => {
    expect(files.some((f) => f.endsWith(join('api', '_lib', 'appHelp.js')))).toBe(true);
    expect(files.some((f) => f.endsWith(join('public', 'support.html')))).toBe(true);
    expect(files.some((f) => f.endsWith(join('src', 'screens', 'Help.jsx')))).toBe(true);
    expect(files.some((f) => f.includes(`${join('src', 'data')}/`))).toBe(false);
  });

  it.each(NEVER)('never promises %s', (_name, re) => {
    const hits = files.filter((f) => re.test(readFileSync(f, 'utf8'))).map((f) => relative(root, f));
    expect(hits).toEqual([]);
  });

  it.each(GATED)('%s is only named where its switch gates it', (_name, re, allowed) => {
    const hits = files.filter((f) => re.test(readFileSync(f, 'utf8'))).map((f) => relative(root, f).split('\\').join('/'));
    expect(hits.filter((f) => !allowed.includes(f))).toEqual([]);
  });
});

describe("Mapr's guide and Help follow the switches", () => {
  it('APP_HELP leaves every quiz entry out while QUIZZES_ON is off', () => {
    if (QUIZZES_ON) return;
    for (const part of [QUIZ_HELP_CITY, QUIZ_HELP_LANDMARK, QUIZ_HELP_ITINERARY]) expect(APP_HELP).not.toContain(part);
    expect(APP_HELP).toContain('every quiz in the app is turned off for now');
  });

  it('APP_HELP says location is While Using only and the app is English only', () => {
    expect(APP_HELP).toContain('onboarding never asks for "Always"');
    expect(APP_HELP).toMatch(/English only/);
  });

  it('Help never offers a quiz, Always location or a language setting', () => {
    const text = HELP_FAQ.flatMap((f) => [f.q, ...f.a]).join('\n');
    expect(text).not.toMatch(/\bquiz|trivia\b/i);
    expect(text).not.toMatch(/\bAlways\b/);
    expect(text).not.toMatch(/\blanguage\b/i);
  });

  it("Help's day 7 streak bonus is a real milestone in the server's payout", () => {
    const close = readFileSync(join(root, 'api', '_lib', 'closeSoloStreakDay.js'), 'utf8');
    expect(close).toMatch(/SOLO_MILESTONE_POINTS = \{[^}]*\b7:\s*\d+/);
    expect(HELP_FAQ.find((f) => f.id === 'streaks').a.join(' ')).toContain('day 7');
  });
});
