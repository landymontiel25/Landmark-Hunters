import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';

// NYC facts pass (owner, 2026-12-09), the same rules as Cape Town's and
// Paris's: every New York landmark page shows plain facts, each citing the
// https page that states it. No opinion words, prices, tickets or "free",
// opening hours, weekly or yearly schedules, ratings or awards, rankings,
// street addresses, chain, brand or operator-company facts, staff and owner
// lines, comparisons, future plans or em/en dashes, and the same for
// summaries and tips. Every fact is a full sentence that names its place.
const REGION = getRegion('nyc');
const ALL = REGION.landmarks;

const OPINION =
  /\b(best|famous|world-famous|iconic|must-see|must-visit|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favorite|favourite|delicious|popular|finest|unique|vibrant|trendy|upscale|lively|bustling|gleaming|sleek|masterpieces?|lavish|magnificent|impressive|breathtaking|world-class|coveted|elegant|refined|striking|important|classic|reputation|dramatic|scenic|bohemian|authoritative|affectionately|distinctive)\b|\bknown for\b|\bwell known\b|\bnoted for\b/i;
// Lowercase only: "Grand Central", "Grand Army Plaza" and a "grand piano" are
// names, not praise.
const GRAND = /\bgrand\b(?! piano)/;
const LEANING = /\bmajor\b|\bambition\b/i;
// "A landmark restaurant" is praise; "designated a landmark in 1966",
// "landmark status" and "National Historic Landmark" are records.
const LANDMARK_ADJ = /\blandmark (?!(?:status|designation|in|on|by|and|of|since|under|for|that|with|after|as|to)\b)[a-z]+/;
// "The historic Plaza" is praise; a "historic district" or "National
// Historic Landmark" is a designation.
const HISTORIC = /\b(?:a|an|the|its|most|this)\s+historic\b(?!\s+(?:district|site|landmark|places|preservation|register)\b)/i;
const isOpinion = (s) => OPINION.test(s) || GRAND.test(s) || LEANING.test(s) || LANDMARK_ADJ.test(s) || HISTORIC.test(s);
const RANKING =
  /\b(tallest|largest|oldest|biggest|longest|busiest|highest|greatest|finest)\b|\bmost[- ](visited|photographed|filmed|popular|famous|important|beautiful|prestigious|emblematic|acclaimed)\b|\bone of the\b|\bthe only\b|\bin the world\b|\bNo\. ?\d+ (in|on|of)\b|#\d/i;
// "The first pizzeria in the United States", "the first of its kind", "New
// York's first", "Brooklyn's only lake", "one of only four ...".
const RANKING_MORE = [
  /\bfirst\b[^.]*\bin (the US|the U\.S\.|the United States|America|North America|the country|the nation|New York|the city|Europe|the world)\b/i,
  // Case-sensitive: "The park's first areas" is history, "Brooklyn's only lake" a rank.
  /\b(?:[A-Z][a-z]+(?: [A-Z][a-z]+)?|the (?:city|nation|country|world))['’]s (?:first|only)\b/,
  /\bfirst of its kind\b|\bfirst U\.S\. (?:national monument|museum)\b/i,
  /\bone of only\b/i,
  /\bonly\b[^.]*\bin the (world|country|United States|US)\b/i,
];
const isRanking = (s) => RANKING.test(s) || RANKING_MORE.some((r) => r.test(s));
// "Free" as a cost; "free-range" and "gluten-free" are food terms.
const PRICE = /[$€£]|\bcosts?\b|\bfees?\b|\bprices?d?\b|\bcheap(er)?\b|\binexpensive\b|\baffordable\b|\blow-cost\b|\badmission\b|\btickets?\b|\btoll\b|\b\d+ cents\b/i;
const FREE = /\bfree\b(?!-range)/i;
const freeIn = (s) => FREE.test(s.replace(/\b\w+-free\b/gi, ''));
const HOURS =
  /^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|after midnight|around the clock|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(brunch|weekly|weekends?|weekdays?|nightly)\b/i;
// Weekly schedules: "Open Sunday through Friday", "Closed on Mondays", "on
// Thursdays", "Monday nights". An album called "Sunday at the Village
// Vanguard" is a title.
const DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day';
const SCHEDULE = new RegExp(
  `\\b(?:open|closed)\\s+(?:on\\s+)?${DAY}s?\\b|\\b${DAY}s\\b|\\b${DAY}\\s+(?:through|to)\\s+${DAY}\\b|\\b${DAY}\\s+(?:nights?|evenings?|mornings?)\\b|\\bnights\\s+are\\b`,
  'i'
);
// Timing that goes stale: "club nights", "every year", "an annual contest",
// "each winter", "seasonal lighting", "25 minutes each way", "every week",
// "each September 11".
const TIMING =
  /\b(club|music|movie) nights\b|\bnights\b|\bnight (races|shows)\b|\blate-night\b|\b(each|every) (year|week|day|season|summer|winter|spring|fall|autumn|January|February|March|April|May|June|July|August|September|October|November|December)\b|\bannual(ly)?\b|\bseasonal(ly)?\b|\beach way\b|\bseason opens\b|\bnight lighting\b|\bthrough the day\b|\b\d+-minute (visit|slot|tour|ride|trip)s?\b|\bfor (roughly |about )?\d+ minutes\b|\b(changes|served) monthly\b|\bconcerts a year\b|\b(allow|takes?) (around |about |under )?(an? |\d+(\.\d+)? )?hours?\b|\bunder an hour\b/i;
// Ratings and awards: Michelin, Zagat, Times stars, awards shows.
const RATING =
  /\bMichelin\b|\bZagat\b|\bYelp\b|\bTripadvisor\b|\bTimes rating\b|\bJames Beard\b|\b(?:[1-5]|one|two|three|four|five)[- ](?:Michelin[- ])?stars?\b|\bstar rating\b|\bawards?\b|\bawarded\b/i;
// A house number on a street ("89 Broadway", "32 Spring Street", "1 West
// 72nd Street", "Bleecker Street 12"); years such as "the 1929 Wall Street
// crash" are not addresses.
const ADDRESS =
  /\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,5}[A-Za-z½]? (?:East |West |North |South )?(?:[A-Z0-9][\w'-]* ){0,3}(?:Street|Avenue|Place|Road|Boulevard|Drive|Lane|Plaza|Square|Terrace)\b|\b(?!1[0-9]\d\d\b|20\d\d\b)\d{1,5}½? Broadway\b|\b(?:Street|Road|Avenue|Boulevard),? (?!1[0-9]\d\d\b|20\d\d\b)\d{1,5}\b/;
// Chain, brand and operator lines: "other locations", "the flagship store",
// "92 locations", "mail order", "a retail line", sauces sold in
// "supermarkets", "packaged foods".
const CHAIN =
  /\b(outposts?|franchis\w*|other locations|additional locations|parent company|sister restaurants?|restaurant chain|branches|flagship|the (brand|chain)|mail[- ]order|retail line|supermarkets?|packaged foods?|prepared foods)\b|\boriginal location\b|\b\d+ locations\b|\bgroup of (?:restaurants|museums|theaters|theatres)\b/i;
// Capitalized, after a name: "a school group" and "the Morgan's holdings"
// are not companies; "MSG Entertainment" and the "Chrysler Corporation" are.
const GROUP = /\b[A-Z][\w&]* (?:Group|Entertainment|Holdings|Inc|LLC|Corporation|Corp)\b/;
// Comparisons and claims: "drew comparisons to", "more organic than". A
// count ("more than 2,500 stars") is a number, not a comparison.
const REVIEW = [/\bcomparisons?\b|\bcompared (to|with)\b/i, /\bmore\b(?! than (?:\d|a |an |one|two|three|four|five|six|seven|eight|nine|ten|twenty|half|hundreds?|thousands?))[^.]*\bthan\b/i, /\bthroughout the evening\b/i, /\bsundowners?\b|\bgolden hour\b/i, /\baims to\b/i, /\bas many as in\b/i];
// Staff and owners go stale: "led by chef ...", "executive chef", "co-owner",
// "owned by Frank Pellegrino", "still family-owned", "as of July 2024".
const STAFF =
  /\b(currently )?led by\b|\bexecutive chef\b|\bhead chef\b|\bchef[- ]owner\b|\bco-?owners?\b|\bowners?\b|\b(?:owned|run|ran|operated) by (?:[A-Z][a-z]+ ){1,3}|\bran the\b|\bfamily-owned\b|\bfounding family\b/;
const AS_OF = /\bas of (?:[A-Z][a-z]+ )?(?:19|20)\d\d\b/i;
const DASH = /[–—]/;
// Plans go stale: "will host", "plans to".
const FUTURE = /\bwill\b|\bplans? to\b|\bslated\b|\b(?:is|are) (?:set|due|scheduled) to\b/i;
// Each fact stands on its own: no "It ...", "This is ...", "Also hosts ...".
const DANGLING = /^(He|She|It|Its|His|Her|They|Their|This|That|These|Those|Also|The same)\b/;
// Facts only: "was signed here" needs the place's name.
const HERE = /\bhere\b/i;
// A subject-less fragment ("Opened in 1904", "Home to ...", "Now a
// designated landmark", "A National Historic Landmark") names nothing.
const FRAGMENT =
  /^(Is|Was|Has|Had|Opened|Founded|Sits|Hosts|Host of|Hosted|Holds|Displays|Makes|Serves|Spreads|Occupies|Covers|Designed|Completed|Features|Featured|Brings|Traces|Specializes|Named|Nicknamed|Home (?:to|of)|Part of|Lies|Located|Built|Rises|Stood|Stands|Contains|Includes|Houses|Housed|Spans|Stretches|Began|Started|Created|Moved|Known|Originally|Once|Became|Launched|Established|Dedicated|Inspired|Famed|Used|Seen|Rebuilt|Restored|Renamed|Reopened|Recovered|Replaced|Runs|Run by|Offers|Connects|Carries|Links|Crosses|Overlooks|Surrounds|Marks|Measures|Symbolizes|Symbolized|Installed|Faced|Appears|Passes|Previously|Focused|Devoted|Blends|Officially|Directly|Cantilevers|Gives|Helped|Reached|Clad|Set|Said|Sometimes|Still|Now|Namesake|Resting place|Centered|Funded|(?:A|An) (?:designated|National Historic|UNESCO|gift))\b/;

const problems = (s) =>
  [
    isOpinion(s) && 'opinion',
    isRanking(s) && 'ranking',
    (PRICE.test(s) || freeIn(s)) && 'price',
    (HOURS.test(s) || SCHEDULE.test(s) || TIMING.test(s)) && 'hours',
    RATING.test(s) && 'rating',
    ADDRESS.test(s) && 'address',
    (CHAIN.test(s) || GROUP.test(s)) && 'chain',
    FUTURE.test(s) && 'future',
    REVIEW.some((r) => r.test(s)) && 'review',
    (STAFF.test(s) || AS_OF.test(s)) && 'staff',
    DASH.test(s) && 'dash',
  ].filter(Boolean);

describe('NYC facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(122); // 119 + JFK, LaGuardia and Newark airports (2026-12-26)
    expect(ALL.every((l) => l.region === 'nyc')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark', () => {
    expect(ALL.filter((l) => l.facts.length < 5).map((l) => l.id)).toEqual([]);
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain or staff facts, plans or dashes', () => {
    const bad = ALL.flatMap((l) => l.facts.flatMap((f) => problems(f).map((p) => `${l.id} [${p}]: ${f}`)));
    expect(bad).toEqual([]);
  });

  // The fact bullets' own rules (src/lib/factBullets.js), shared with every
  // city: address lines, recurring schedules, chain lines, guides, admission.
  it('passes isCleanFact, facts, summaries and tips', () => {
    const bad = ALL.flatMap((l) => [...l.facts, l.summary, l.tip].filter((f) => f && !isCleanFact(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences', () => {
    const bad = ALL.flatMap((l) =>
      l.facts.filter((f) => DANGLING.test(f) || HERE.test(f) || /\balso\b/i.test(f) || FRAGMENT.test(f) || !/\.$/.test(f)).map((f) => `${l.id}: ${f}`)
    );
    expect(bad).toEqual([]);
  });

  it('keeps summaries and tips just as plain', () => {
    const bad = [];
    for (const l of ALL)
      for (const [k, s] of [['summary', l.summary], ['tip', l.tip]]) {
        if (!s) continue;
        const p = problems(s);
        if (DANGLING.test(s)) p.push('dangling');
        if (p.length) bad.push(`${l.id} ${k} [${p.join(',')}]: ${s}`);
      }
    expect(bad).toEqual([]);
  });

  it('keeps the region tagline plain', () => {
    expect(problems(REGION.tagline)).toEqual([]);
  });
});
