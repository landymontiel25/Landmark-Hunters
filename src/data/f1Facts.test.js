import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { problems, standAlone, checkPlace, DANGLING } from './factRules.js';

// Formula 1 circuits facts pass (owner, 2026-12-09): every circuit page shows
// plain facts, each citing the https page that states it, under the shared
// fact rules (src/data/factRules.js) every city uses. This file keeps the F1
// catalog's own counts, names and checks.
const REGION = getRegion('f1-circuits');
const ALL = REGION.landmarks;

// Each fact names its circuit (Albert Park's 1950s races name the park).
const NAMES = {
  'albert-park-circuit': /Albert Park/,
  'shanghai-international-circuit': /Shanghai International Circuit/,
  'suzuka-circuit': /Suzuka Circuit/,
  'bahrain-international-circuit': /Bahrain International Circuit/,
  'jeddah-corniche-circuit': /Jeddah Corniche Circuit/,
  'circuit-gilles-villeneuve': /Circuit Gilles Villeneuve/,
  'circuit-de-monaco': /Circuit de Monaco/,
  'circuit-de-barcelona-catalunya': /Circuit de Barcelona-Catalunya/,
  'red-bull-ring': /Red Bull Ring/,
  'silverstone-circuit': /Silverstone Circuit/,
  'circuit-de-spa-francorchamps': /Circuit de Spa-Francorchamps/,
  hungaroring: /Hungaroring/,
  'circuit-zandvoort': /Circuit Zandvoort/,
  'baku-city-circuit': /Baku City Circuit/,
  'marina-bay-street-circuit': /Marina Bay Street Circuit/,
  'circuit-of-the-americas': /Circuit of the Americas/,
  'autodromo-hermanos-rodriguez': /Autódromo Hermanos Rodríguez/,
  interlagos: /Interlagos/,
  'las-vegas-strip-circuit': /Las Vegas Strip Circuit/,
  'lusail-international-circuit': /Lusail International Circuit/,
  'yas-marina-circuit': /Yas Marina Circuit/,
};

// Kept with fewer than five facts: none. Add an id here, with the reason,
// only when no source states five facts that pass these rules.
const FEW_FACTS = new Set([]);

// The calendar changes from season to season, so no fact says a circuit is
// on it now: "hosts the Dutch Grand Prix", "home of", "since 2004", "from
// 2024 onward", "to the present", "currently", "the season opener".
// History stays, dated as the source states it ("hosted the Chinese Grand
// Prix from 2004 to 2019, and the race returned in 2024").
const CALENDAR =
  /\b(?:hosts|holds|stages|is home to|home of|home to)\b|\bsince \d{4}\b|\bonwards?\b|\bto (?:the )?present\b|\bcurrently\b|\b(?:is|are|remains?) on the (?:F1 |Formula One |Formula 1 )?calendar\b|\bseason (?:opener|finale|-ending)\b|\bfinal round\b|\btraditional(?:ly)?\b/i;
// Lap records, win records and "fastest" or "longest" are rankings.
const F1_RANKING = /\brecords?\b|\bmost (?:wins|poles|victories)\b|\bfastest\b|\bslowest\b|\bshortest\b|\bquickest\b|\bhighest\b|\bsteepest\b/i;
// Time-bound lines go stale: a cancelled 2026 race, sponsor names, contracts.
const TIME_BOUND = /\b2026\b|\bcancel(?:l?ed|lation)\b(?! when only one driver entered)|\bsponsor\w*|\bcontracts?\b|\bdeal\b|\bextended\b|\buntil 20[3-9]\d\b/i;
// Staffing goes stale: "led by", "CEO", "managing director", "staff".
const STAFF = /\bstaff(?:ed|ing|s)?\b|\bemploy(?:s|ees?)\b|\bled by\b|\bCEO\b|\b(?:managing|executive) director\b|\bmanagement\b/i;
// Recurring activities go stale: "track days", "guided tours", "an annual
// festival", "hosts concerts".
const RECURRING = /\btrack days?\b|\bguided tours?\b|\bannual(?:ly)?\b|\bpre-season testing\b|\bconcerts?\b|\bfestivals?\b/i;
// Visiting information: how to get there, booking, opening to visitors.
const VISITING = /\bvisitors? can\b|\bopen to (?:the )?(?:public|visitors)\b|\bbook(?:ed|ing)?\b|\breached by\b|\bmetro\b|\bshuttle\b|\bparking\b(?! lot)|\bby train\b|\bminutes from\b|\bgrandstand seats?\b/i;
// Side businesses: karting, amusement parks, driving experiences, shops.
const SIDE = /\bkarting\b|\bgo-karts?\b|\bamusement park\b|\btheme park\b|\bferris wheel\b|\bdriving experiences?\b|\bhot laps?\b|\bshop\b|\bmerchandise\b/i;
// Meal times and dining go stale.
const MEALS = /\bbreakfast\b|\blunch\b|\bdinner\b|\brestaurants?\b|\bdining\b/i;
// US spelling, like every other city.
const UK = /\b\w*(?:metre|colour|flavour|centre|theatre|honour|artefact|storey|neighbour|favour|harbour|organis|tyre|kerb|programme|anti-clockwise)\w*\b/i;

const f1Problems = (s) =>
  [
    CALENDAR.test(s) && 'calendar',
    F1_RANKING.test(s) && 'ranking',
    TIME_BOUND.test(s) && 'time-bound',
    STAFF.test(s) && 'staff',
    RECURRING.test(s) && 'recurring',
    VISITING.test(s) && 'visiting',
    SIDE.test(s) && 'side business',
    MEALS.test(s) && 'meals',
    UK.test(s) && 'spelling',
  ].filter(Boolean);

const lines = (l) => [...l.facts.map((f) => ['fact', f]), ['summary', l.summary], ['tip', l.tip]].filter(([, s]) => s);

describe('F1 circuits facts', () => {
  it('has every circuit', () => {
    expect(ALL.length).toBe(21);
    expect(ALL.every((l) => l.region === 'f1-circuits')).toBe(true);
    expect(Object.keys(NAMES).sort()).toEqual(ALL.map((l) => l.id).sort());
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every circuit but the listed exceptions', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
  });

  it('passes the shared fact rules on facts, summaries and tips', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain facts, plans or dashes', () => {
    const bad = ALL.flatMap((l) => l.facts.flatMap((f) => problems(f).map((p) => `${l.id} [${p}]: ${f}`)));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences ending in a period, naming the circuit', () => {
    const bad = ALL.flatMap((l) =>
      l.facts
        .map((f) => [f, [...standAlone(f), !/\.$/.test(f) && 'period', !NAMES[l.id]?.test(f) && 'unnamed'].filter(Boolean)])
        .filter(([, p]) => p.length)
        .map(([f, p]) => `${l.id} [${p}]: ${f}`)
    );
    expect(bad).toEqual([]);
  });

  it('never says a circuit is on the calendar now, and has no records, time-bound, staffing, recurring, visiting, side business, meal or UK-spelled lines', () => {
    const bad = ALL.flatMap((l) => lines(l).flatMap(([k, s]) => f1Problems(s).map((p) => `${l.id} ${k} [${p}]: ${s}`)));
    expect(bad).toEqual([]);
  });

  it('keeps summaries and tips just as plain, with no "free"', () => {
    const bad = [];
    for (const l of ALL)
      for (const [k, s] of [['summary', l.summary], ['tip', l.tip]]) {
        if (!s) continue;
        const p = problems(s);
        if (/\bfree\b/i.test(s)) p.push('free');
        if (DANGLING.test(s)) p.push('dangling');
        if (p.length) bad.push(`${l.id} ${k} [${p.join(',')}]: ${s}`);
      }
    expect(bad).toEqual([]);
  });

  it('keeps the region tagline plain, with no calendar claim', () => {
    expect([...problems(REGION.tagline), ...f1Problems(REGION.tagline)]).toEqual([]);
  });

  it('catches calendar, record and time-bound lines', () => {
    expect(f1Problems('Hosts the Australian Grand Prix, on the calendar since 1996.')).toContain('calendar');
    expect(f1Problems('Circuit Zandvoort hosts the Dutch Grand Prix.')).toContain('calendar');
    expect(f1Problems('Shanghai International Circuit hosted the Chinese Grand Prix from 2024 onward.')).toContain('calendar');
    expect(f1Problems('Lewis Hamilton holds the lap record at Silverstone Circuit.')).toContain('ranking');
    expect(f1Problems('The 2026 Bahrain Grand Prix at Bahrain International Circuit was cancelled.')).toContain('time-bound');
    expect(f1Problems('Circuit Zandvoort hosted the Dutch Grand Prix from 1958 to 1985, except in 1972.')).toEqual([]);
  });
});
