import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';

// NYC facts pass (owner, 2026-12-09): every New York landmark page shows plain
// facts, each citing the https page that states it. No opinion words, prices,
// opening hours, weekly schedules, ratings, rankings, street addresses,
// chain-level facts or em/en dashes, and the same for summaries and tips.
const ALL = getRegion('nyc').landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|gleaming|sleek|masterpieces?|lavish|coveted)\b/i;
// Lowercase only: "Grand Central", "Grand Army Plaza" and a "grand piano" are
// names, not praise.
const GRAND = /\bgrand\b(?! piano)/;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s);
const RANKING = /\b(tallest|largest|oldest|biggest|longest|busiest|highest)\b|\bmost[- ](visited|photographed|filmed|popular|famous)\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
const PRICE = /[$€£]|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bfree admission\b|\badmission (is|fee|costs?)\b|\b\d+ cents\b/i;
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly)\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights". An album called "Sunday at the Village
// Vanguard" is a title.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(`\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b`, 'i');
const RATING = /\bMichelin\b|\bZagat\b|\bYelp\b|\bTimes rating\b|\b(?:[1-4]|one|two|three|four)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b/i;
// A house number on a street ("89 Broadway", "32 Spring Street"); years such
// as "the 1929 Wall Street crash" are not addresses.
const ADDRESS = /\b(?!1[6-9]\d\d\b|20\d\d\b)\d{1,5}½? (?:East |West )?[A-Z0-9]\w* (?:Street|Avenue|Place|Road|Boulevard)\b|\b(?!1[6-9]\d\d\b|20\d\d\b)\d{1,5} Broadway\b/;
const CHAIN = /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurant|restaurant chain|the (brand|chain))\b|\boriginal location\b/i;
const DASH = /[–—]/;
// Each fact stands on its own: no "This is ...", "Also hosts ...", "She ...".
const DANGLING = /^(He|She|They|This|That|These|Those|Also)\b/;

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    RANKING.test(s) && 'ranking',
    PRICE.test(s) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    CHAIN.test(s) && 'chain',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

describe('NYC facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(119);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain facts or dashes', () => {
    const bad = ALL.flatMap((l) => l.facts.flatMap((f) => problems(f).map((p) => `${l.id} [${p}]: ${f}`)));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own', () => {
    const bad = ALL.flatMap((l) => l.facts.filter((f) => DANGLING.test(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('keeps summaries and tips just as plain, with no "free"', () => {
    const bad = [];
    for (const l of ALL)
      for (const [k, s] of [['summary', l.summary], ['tip', l.tip]]) {
        if (!s) continue;
        const p = problems(s);
        if (/\bfree\b/i.test(s)) p.push('free');
        if (p.length) bad.push(`${l.id} ${k} [${p.join(',')}]: ${s}`);
      }
    expect(bad).toEqual([]);
  });
});
