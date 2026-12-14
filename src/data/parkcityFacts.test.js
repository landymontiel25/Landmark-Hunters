import { describe, expect, it } from 'vitest';
import { PARK_CITY_LANDMARKS as ALL } from './landmarks.parkcity.js';
import { checkPlace } from './factRules.js';

// Park City facts pass (owner, 2026-12-09): every Park City place, the
// owner's 34, the 30 restaurants added 2026-12-08 and the 44 ski guide
// places added 2026-12-14, shows plain facts that
// name the place, each citing the https page that states it. The rules are
// the shared ones (src/data/factRules.js); this file keeps Park City's own
// floor and checks.

// Places under the 5-fact floor, with how many they have and why. A place
// leaves this list only when it reaches 5 sourced facts.
const SHORT = {
  // The owner's 34 (re-checked 2026-12-09).
  'woodward-park-city': [4, 'the "for all ages" wording went and a line that restated the summary was dropped'],
  'miners-park-park-city': [0, 'no source confirmed its Holiday Lights line; no other source found'],
  'washington-school-house': [3, 'the National Register listing and the hotel site give three'],
  'bogan-boarding-house': [2, 'Wikipedia gives two; the "few surviving" lines were unconfirmed'],
  'riverhorse-on-main': [4, 'a second patio line was dropped as a duplicate'],
  'handle-park-city': [2, 'the Michelin line was dropped under the rules (awards); one source covers it'],
  'the-eating-establishment': [3, 'two dining guides and its own site give three'],
  'red-banjo-pizza': [3, 'one dining guide gives three'],
  'glitretind-stein-eriksen': [2, 'only lines about the restaurant stay; the lodge history lines went'],
  'lookout-cabin-park-city': [0, "Park City Mountain's page no longer confirms either line; no other source found"],
  'round-valley-quinns-junction': [2, 'one December guide gives two'],
  'kimball-art-center': [3, 'the free-admission line was dropped under the rules (price)'],
  'resort-center-ice-rink': [1, 'only the Park City Magazine line was confirmed'],
  'snowed-inn-sleigh-company': [3, 'the blankets and private-parties lines were dropped (padding)'],
  'viking-yurt': [4, 'the "fine dining experience" line was dropped (marketing)'],
  'fireside-dining-empire-canyon': [3, 'the repeated four-course lines were dropped (padding)'],
  // The 30 restaurants (2026-12-08): lines dropped under the shared rules.
  'nosh-park-city': [2, "owner-line drops: the founders' biography and the chef's past restaurants"],
  'big-dipper-park-city': [3, 'other-location and building-owner lines dropped'],
  'the-bridge-cafe-and-grill': [4, 'its sources give four'],
  five5eeds: [4, 'owner-line drops: its owner and his other restaurants'],
  'ruths-chris-park-city': [2, 'chain-history lines dropped (Ruth Fertel, New Orleans)'],
  'sterling-steak-and-lounge': [3, 'owner-line drops: its owners and their careers'],
  'twisted-fern': [2, 'owner-line drops: its chef-owner and his career'],
  'kuchu-shabu-park-city': [2, 'owner-line and sister-location drops; a line that restated the summary went'],
  'baan-thai-park-city': [3, 'second-location line dropped (chain)'],
  'sammys-bistro': [2, 'sister-location, owner-biography and Mileti\'s lines dropped'],
  'vessel-kitchen-park-city': [3, 'other-location line dropped (chain)'],
  'hearth-and-hill-park-city': [2, 'second-location line dropped; a line that restated the summary went'],
  'nelson-cottage-high-west': [2, 'Michelin, chef de cuisine and High West parent-company lines dropped'],
  'kaneo-park-city': [4, 'executive chef line dropped (staff)'],
  'fletchers-park-city': [3, 'chef-partner line dropped (staff)'],
  'saltbox-park-city': [2, 'same-creators line dropped (chain); a line that restated the summary went'],
  'matilda-park-city': [1, 'Michelin and same-team lines dropped'],
  'courchevel-bistro': [3, 'executive chef and operator lines dropped (staff)'],
  'billy-blancos': [4, 'its own site gives four'],
  davanzas: [3, 'owner-line drop: "family owned and operated"'],
  'fuego-bistro-and-pizzeria': [4, 'its own site gives four'],
  'freshies-lobster-park-city': [3, 'owner-line drop and other-locations drop'],
  'grappa-park-city': [3, 'parent-company line dropped (chain)'],
  'bartolos-park-city': [1, 'owner, other-location and family-recipe lines dropped; a line that restated the summary went'],
  'purple-sage-park-city': [4, 'its sources give four'],
  'cortona-park-city': [4, "owner-line drop: its owners' names"],
  'the-hirsch-goldener-hirsch': [2, 'wine director and "signature dishes" lines dropped'],
  'tupelo-park-city': [2, 'chef-owner and James Beard lines dropped; a line that restated the summary went'],
  // The ski guide places (2026-12-14).
  'first-time-run-park-city': [4, 'the guide names the run only as the start of Turtle Trail; OpenStreetMap and two USGS elevations give the rest'],
  'snow-dancer-canyons': [4, 'the guide names it only among the Saddleback blues; USGS reads 9,105 ft at its top point against the owner\'s 9,127, so no top elevation fact'],
  'ecstasy-canyons': [4, 'not yet confirmed on the official trail map; the guide names it only among the Saddleback blacks'],
  'hot-shot-carpet-canyons': [4, 'its exact position and name on the map are unconfirmed (no OpenStreetMap element named for it), so no map or elevation fact'],
};

// "First Time" is the name of a run and a lift at Mountain Village, not a
// "first" claim: the one proper name the summary rule lets through.
const withoutFirstTime = (s) => s.replace(/\bFirst Time\b/g, '');

describe('Park City facts', () => {
  it('checks every Park City place, the owner\'s 34, the 30 restaurants and the 44 ski guide places', () => {
    expect(ALL).toHaveLength(108);
  });

  it('keeps every place to the shared fact rules: facts, summaries and tips', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
      if (new Set(l.facts).size !== l.facts.length) bad.push(`${l.id}: a fact is listed twice`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every place but the SHORT list, at the counts it gives', () => {
    const ids = new Set(ALL.map((l) => l.id));
    expect(Object.keys(SHORT).filter((id) => !ids.has(id))).toEqual([]);
    for (const [id, [, why]] of Object.entries(SHORT)) expect([id, why.length > 0]).toEqual([id, true]);
    const byId = ([a], [b]) => a.localeCompare(b);
    const counts = ALL.filter((l) => l.facts.length < 5 || SHORT[l.id]).map((l) => [l.id, l.facts.length]);
    expect(counts.sort(byId)).toEqual(Object.entries(SHORT).map(([id, [n]]) => [id, n]).sort(byId));
  });

  // The festival held its last Park City edition in 2026 (Historic Park City
  // Alliance, historicparkcityutah.com/history). A Sundance line stays only
  // as dated past-tense history: "was a ... venue from <year> until 2026".
  it('makes no present-tense Sundance claim', () => {
    const bad = [];
    for (const l of ALL)
      for (const s of [...l.facts, l.summary, l.tip])
        if (s && /sundance/i.test(s) && !/\bwas\b[^.]*\bfrom (?:19|20)\d\d until 2026\b/.test(s)) bad.push(`${l.id}: ${s}`);
    expect(bad).toEqual([]);
  });

  it('keeps summaries and tips free of "free", "first" claims and dashes', () => {
    const bad = [];
    for (const l of ALL)
      for (const [k, s] of [['summary', l.summary], ['tip', l.tip]])
        if (s && /\bfree\b|\bfirst\b|[–—]/i.test(withoutFirstTime(s))) bad.push(`${l.id} ${k}: ${s}`);
    expect(bad).toEqual([]);
  });

  it('lets through only the name "First Time" under the summary "first" rule', () => {
    expect(withoutFirstTime('A green run off the First Time chair.')).not.toMatch(/\bfirst\b/i);
    for (const s of ['The first ski lift in town.', 'A lift for first-timers.', 'first time skiers', 'First Timers Corner'])
      expect([s, /\bfirst\b/i.test(withoutFirstTime(s))]).toEqual([s, true]);
  });
});
