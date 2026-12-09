import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { isCleanFact } from '../lib/factBullets.js';
import { getRegion } from './regions';

// Miami facts pass (owner, 2026-12-08): every Miami place's landmark page
// shows plain facts. No opinion words, prices, opening hours, weekly
// schedules, ratings or rankings, "Address:" lines or em/en dashes; each
// fact cites an https page (pass 2, 2026-12-09: a fact without a source is
// dropped, built-in landmarks and packs alike).
const packed = PLACE_PACKS.filter((p) => p.region === 'miami').flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
const ALL = [...getRegion('miami').landmarks, ...packed];

const BANNED =
  /\b(best|famous|world-famous|iconic|must-see|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favou?rites?|delicious|popular)\b|[–—$]|^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\b24[- ]hours? (a day|daily|club|cafe|café|diner|restaurant|sidewalk|service|location|spot|bar|eatery|store)|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(ranked|rankings?|rated|ratings?)\b|\bcosts?\b|\bfees?\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Friday nights are ...", "every Tuesday", "Saturday nights",
// "first Friday of", "Friday is House Party Friday". "TGI Fridays", "Good
// Friday" and "Black Friday" are names.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const NAMED = '(?<!\\b(?:TGI|Good|Black)\\s)';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|(?<!\\bTGI\\s)\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\bnights\\s+are\\b` +
    `|\\bevery\\s+(?:other\\s+)?${DAY}\\b|${NAMED}\\b${DAY}\\s+(?:nights|mornings|afternoons|evenings)\\b|\\b(?:first|second|third|fourth|last)\\s+${DAY}\\s+of\\b`,
  'i'
);
const DAY_IS = new RegExp(`${NAMED}\\b(?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day\\s+(?:[a-z][\\w'’-]*\\s+){0,4}(?:is|are)\\b`);

describe('Miami facts', () => {
  it('has no opinion words, prices, hours, weekly schedules, ratings, address lines or dashes', () => {
    const bad = ALL.flatMap((l) => l.facts.filter((f) => BANNED.test(f) || SCHEDULE.test(f) || DAY_IS.test(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('summaries and tips follow the same rules', () => {
    const bad = ALL.flatMap((l) =>
      ['summary', 'tip'].filter((k) => typeof l[k] === 'string' && (BANNED.test(l[k]) || SCHEDULE.test(l[k]) || DAY_IS.test(l[k]))).map((k) => `${l.id} ${k}: ${l[k]}`)
    );
    expect(bad).toEqual([]);
  });

  it('cites an https page for every sourced fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL)
      for (const [f, url] of Object.entries(l.factSources || {})) {
        if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
        if (!/^https:\/\/[^\s"'<>]+$/.test(url)) bad.push(`${l.id}: ${url}`);
      }
    expect(bad).toEqual([]);
  });

  // Review, 2026-12-09: no street addresses, brunch or weekly runs, chain,
  // brand or restaurant-group lines, guide or review sites, or paid
  // admission (isCleanFact's rules, shared with the fact bullets).
  it('passes isCleanFact: addresses, recurring schedules, chain and brand lines, guides, admission', () => {
    const bad = ALL.flatMap((l) => l.facts.filter((f) => !isCleanFact(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('cites an https page for every fact, built-in and pack', () => {
    const bad = ALL.flatMap((l) => l.facts.filter((f) => !/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });
});
