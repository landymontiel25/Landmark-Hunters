import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { getRegion } from './regions';

// Miami facts pass (owner, 2026-12-08): every Miami place's landmark page
// shows plain facts. No opinion words, prices, opening hours, weekly
// schedules, ratings or rankings, "Address:" lines or em/en dashes; each
// sourced fact cites an https page.
const packed = PLACE_PACKS.filter((p) => p.region === 'miami').flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
const ALL = [...getRegion('miami').landmarks, ...packed];

const BANNED =
  /\b(best|famous|world-famous|iconic|must-see|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular)\b|[–—$]|^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\b24[- ]hours? (a day|daily|club|cafe|café|diner|restaurant|sidewalk|service|location|spot|bar|eatery|store)|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(ranked|rankings?|rated|ratings?)\b|\bcosts?\b|\bfees?\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Friday nights are ...". "TGI Fridays" is a name.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(`\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|(?<!\\bTGI\\s)\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\bnights\\s+are\\b`, 'i');

// Facts a trivia mission's answer comes from (scripts/missions/miami.json
// `fact`, kept verbatim): they stay until the mission is rewritten.
const MISSION_FACTS = new Set([
  "Opened in 1971 and calls itself 'The World's Most Famous Cuban Restaurant'",
  'A 24-hour sidewalk café on Ocean Drive, opened in 1988',
  'Known for a no-reservations policy and long waits at peak hours',
  'Famous for the pan con minuta, a fried snapper filet on a Cuban roll',
  "Operates as Mary's Cafe and Coin Laundry, a 24-hour cafe inside a laundromat.",
]);

describe('Miami facts', () => {
  it('has no opinion words, prices, hours, weekly schedules, ratings, address lines or dashes', () => {
    const bad = ALL.flatMap((l) => l.facts.filter((f) => (BANNED.test(f) || SCHEDULE.test(f)) && !MISSION_FACTS.has(f)).map((f) => `${l.id}: ${f}`));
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
});
