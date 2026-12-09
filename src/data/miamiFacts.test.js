import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { getRegion } from './regions';
import { checkPlace } from './factRules.js';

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

// Miami's own stricter rules (re-review, 2026-12-09). isCleanFact is
// app-wide, so it only flags a sentence that is nothing but an address; here
// any street number is out. No rankings ("largest", "oldest", "one of the
// most", "third-largest", "bills itself as the first"), no chain lines
// ("third South Florida location of", "flagship of", "This Coral Gables
// location", "Hospitality", "sister company", "The first La Carreta
// opened"), and no "known for", "authentic", awards, all-day or late-night
// service, tolls or ticketing. A plaque's inscription is quoted as is.
const STREET_NUMBER = /(?<!\b(?:[Ii]n|[Ss]ince|[Uu]ntil|[Bb]y|[Ff]rom|[Oo]f|[Tt]o|[Bb]efore|[Aa]fter|[Aa]round|[Cc]irca)\s)\b\d{1,5}(?:\s*(?:and|&)\s*\d{1,5})?\s+(?:(?:[NSEW]{1,2}\.?|North|South|East|West)\s+)?(?:\d{1,3}(?:st|nd|rd|th)|[A-Z][\w'.]*)(?:\s+[A-Z][\w'.]*){0,2}\s+(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Dr|Drive|Way|Ct|Court|Pl|Place|Ter|Terrace|Hwy|Highway|Causeway|Plaza|Lane|Ln|Trail|Circle|Parkway|Pkwy|Run|Mile)\b/;
const RANKING = /^(?!Inscription:).*(?:\b(?:largest|biggest|oldest|tallest|longest|highest|busiest|smallest|newest|highest-grossing)\b|\b(?:second|third|fourth|fifth)-(?:largest|oldest|tallest|biggest)\b|\bone of the (?:\w+est|most|largest)\b|\b(?:among|some of) the (?:\w+est|most)\b|\b(?:bills|billed|describes|described|calls) (?:itself |it )?as (?:the |an? )?(?:\w+'s )?(?:first|only|oldest|largest|most|original)\b)/i;
const CHAIN_MIAMI = /\b(?:first|second|third|fourth|fifth|sixth|seventh|\d+(?:st|nd|rd|th)) (?:[\w&'.+-]+ ){0,4}(?:location|outpost|branch)s?\b|\b[Ff]lagship of\b|\b[Ff]lagship (?:gallery|concept|location|store|restaurant|theater)\b|\b(?:[Tt]his|[Ii]ts|[Aa]) (?:[A-Z][\w&'.+-]* ){1,4}location\b|\b(?:[Ww]ith|[Hh]as) a location\b|\bsister company\b|\bHospitality\b|\brestaurant brand\b|\bThe first [A-Z][\w&'.]*(?: [A-Z][\w&'.]*)* (?:opened|location)\b/;
const OPINION_MIAMI = /\bknown for\b|\bauthentic\b|\belaborate\b|\bJames Beard\b|\ball[- ]day\b|\baround the clock\b|\blate[- ]night\b|\btolls?\b(?! plaza)|\bseparate tickets\b/i;

// "Free" as a cost is a price too (owner: no prices): "free parking", "free
// live musical acts", "free fitness classes", "free Wi-Fi". Other senses
// stay: free-range, gluten-free, contact-free, "fly free", "free land"
// given in 1890s history, "free New Granada", free-press.
const FREE_COST =
  /\bfree\s+(?:[\w-]+\s+){0,3}?(?:parking|admission|entry|wi-?fi|classes|events?|acts|programs?|courts|walks|membership|rides?|tours?)\b|\bfree to (?:visit|enter|use|play)\b/i;

// Miami facts pass 3 follow-up (2026-12-09): no fact opens on a bare verb
// or past participle with no subject ("Focuses on wood-fired cooking.",
// "Funded by a gift from ...", "Offers catering."), beyond the shared
// FRAGMENT list. A participle clause before a named subject stays ("Built in
// 1924, Brickell Mausoleum ..."), and so does "Today the park has ...".
const BARE_START = /^(?:Accepts|Added|Anchored|Attached|Attacked|Backed|Bakes|Began|Begins|Believed|Bills|Blends|Bought|Brews|Brought|Burned|Calls|Carries|Carves|Centered|Certified|Closed|Co-created|Co-founded|Co-owned|Combines|Comes|Commissioned|Completed|Conceived|Connects|Constantly|Contains|Cooks|Covered|Created|Crosses|Cruises|Dates|Debuted|Decorated|Delivers|Departs|Described|Describes|Designated|Developed|Discovered|Dismantled|Donated|Draws|Emphasizes|Encompasses|Established|Explores|Family-owned|Family-run|Featured|Fed|Focuses|Formerly|Funded|Furnished|Fuses|Gifted|Got|Handles|Harvests|Held|Honors|Hosted|Housed|Houses|Includes|Initiated|Involved|Keeps|Known|Laid|Launched|Lets|Listed|Looks|Managed|Mixes|Mostly|Mounts|Moved|Nicknamed|Offers|Officially|Operated|Operates|Organized|Originally|Overlooks|Owned|Paid|Pairs|Passes|Pours|Preserved|Preserves|Pressed|Presses|Previously|Promises|Protects|Rebuilt|Recognized|Redesigned|Redeveloped|Relocated|Renamed|Renovated|Reopened|Replaced|Roasted|Roasts|Run|Runs|Said|Says|Sculpted|Seats|Sells|Served|Set|Shows|Spans|Sparks|Stands|Started|States|Stocks|Takes|Thought|Took|Typically|Unveiled|Uses|Welcomes)\b/;
const BARE_START_NOW = /^(?:Now|Today|Once) (?!the\b|a\b|an\b|it\b|its\b)/;
// After the clause's comma comes the place's own name (as listed, without a
// parenthetical or " - <area>" suffix, or a short name below) or "the
// <noun>" ("Built in 1925, the tower ..."), not any capitalized word:
// "Sweet Art by Lucila, Bird Road" is "Sweet Art by Lucila" here too.
// "Offers wines from Spain, Italy ..." has no subject.
const namesOf = (l) =>
  [l?.name, l?.name?.replace(/ \([^)]*\)/g, '').replace(/ - [^-]+$/, '').replace(/, [^,]+$/, '').trim()].filter(Boolean);
const hasSubject = (f, l) => {
  const m = f.match(/^[^,.]+, (.*)$/);
  if (!m) return false;
  const rest = m[1];
  return /^[Tt]he [a-z]/.test(rest) || namesOf(l).some((n) => rest.startsWith(n));
};
const bareStart = (f, l) => (BARE_START.test(f) || BARE_START_NOW.test(f)) && !hasSubject(f, l);

describe('Miami facts', () => {
  // The shared fact rules (src/data/factRules.js, owner 2026-12-09), the
  // same set Madrid, Milan, Paris, Cape Town and NYC use: content rules, full
  // stand-alone sentences, and the fact bullets' own isCleanFact, on every
  // fact, summary and tip. The tests after it are Miami's own, stricter ones.
  it('passes the shared fact rules on every built-in and pack place (checkPlace)', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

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

  it('has no fact opening on a bare verb or past participle', () => {
    expect(ALL.flatMap((l) => l.facts.filter((f) => bareStart(f, l)).map((f) => `${l.id}: ${f}`))).toEqual([]);
    const place = { id: 'x', name: 'Brickell Mausoleum (Brickell Park)' };
    for (const f of [
      'Focuses on wood-fired cooking.',
      'Funded by a gift from Marjorie Korach.',
      'Offers catering for events.',
      'Now operates as NOMA Beach at Redfish.',
      'Offers wines from Spain, Italy and France.',
      'Launched by two Parisians, Quentin and Paul opened it in 2015.',
    ])
      expect(bareStart(f, place), f).toBe(true);
    for (const f of [
      'Built in 1924, Brickell Mausoleum is associated with the Brickell family.',
      'Built in 1924, the mausoleum is associated with the Brickell family.',
      'Today the street consists of restaurants and shops.',
      'Mayfair Grill focuses on wood-fired cooking.',
    ])
      expect(bareStart(f, place), f).toBe(false);
  });

  it('has no street numbers, rankings, chain lines or "known for" wording', () => {
    const rules = { STREET_NUMBER, RANKING, CHAIN_MIAMI, OPINION_MIAMI, FREE_COST };
    const bad = ALL.flatMap((l) => l.facts.flatMap((f) => Object.entries(rules).filter(([, re]) => re.test(f)).map(([k]) => `${k} ${l.id}: ${f}`)));
    expect(bad).toEqual([]);
  });

  it('those rules catch what they are meant to', () => {
    for (const f of [
      'One of the largest performing arts centers in the U.S.',
      'The third-largest national park in the lower 48 states',
      "Bills itself as Miami's oldest brewpub.",
      "The Dadeland Macy's is the largest Macy's in Florida.",
      'It is the third South Florida location of Café Bastille.',
      'Flagship of the Bodega taqueria group.',
      'This Coral Gables location offers a kids menu.',
      'The first La Carreta opened on Calle Ocho in 1976.',
      'Run by Groot Hospitality.',
      'This downtown cafe at 240 North Miami Avenue opened in 2024.',
      'Known for elaborate, theatrical food presentations.',
      'Southbound drivers pay a toll.',
      'The calm beach has concession stands, free parking and views of the skyline.',
      'Its PIER 5 venue features free live musical acts.',
      'Offers free public pickleball courts.',
      "Offers a children's menu, free Wi-Fi and TVs.",
      'Players get free lifetime membership to play.',
    ])
      expect([STREET_NUMBER, RANKING, CHAIN_MIAMI, OPINION_MIAMI, FREE_COST].some((re) => re.test(f)), f).toBe(true);
    for (const f of [
      'Spans about 750 acres in a cageless, free-range style',
      'Offers a dedicated gluten-free menu.',
      'Offers pickup as well as delivery, including a contact-free delivery option.',
      "The butterflies it overlooks fly free in Fairchild's 25,000-square-foot Clinton Family Conservatory.",
      'Tuttle gave Henry Flagler free land for a hotel and railroad station.',
      'His campaign to free New Granada included the Battle of Boyaca in 1819.',
      'Dan Paul won the Supreme Court free-press case Miami Herald Publishing Co. v. Tornillo.',
    ])
      expect(FREE_COST.test(f), f).toBe(false);
  });

  it('cites an https page for every fact, built-in and pack', () => {
    const bad = ALL.flatMap((l) => l.facts.filter((f) => !/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });
});
