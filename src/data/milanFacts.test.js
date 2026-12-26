import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';
import { problems, standAlone, DANGLING } from './factRules.js';

// Milan facts pass (owner, 2026-12-09), the same rules as Madrid's: every
// Milan and Monza landmark page shows plain facts, each citing the https page
// that states it. No opinion words, prices, opening hours, weekly schedules
// (English or Italian day names), ratings or awards, rankings, street
// addresses, chain or parent-group facts, future plans or em/en dashes, and
// the same for summaries. Tips were dropped.
const REGION = getRegion('milan');
const ALL = REGION.landmarks;

// The rules themselves are shared with every city (src/data/factRules.js,
// 2026-12-09); this file keeps Milan's own counts and place checks.

// Kept with no facts: no source states anything that passes these rules, and
// OpenStreetMap still maps each one as open (checked 2026-12-09).
const NO_FACTS = new Set(['trattoria-milanese', 'san-giorgio-ristorante-pizzeria', 'latteria-san-marco', 'mag-cafe-navigli', 'gelateria-la-romana-monza']);
// Kept with fewer than five: only these facts had a source.
// Ristorante Savini and Antica Trattoria dell'Uva lost their owner lines
// (the Gatto and Villa families) to the shared owner rule on 2026-12-09.
const FEW_FACTS = new Set(['gelateria-marghera', 'via-italia-monza', 'saint-georges-premier-monza', 'ratana-milano', 'ristorante-savini', 'antica-trattoria-delluva-monza']);

describe('Milan facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(110); // 108 + Linate and Bergamo airports (2026-12-26)
    expect(ALL.every((l) => l.region === 'milan')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the ones no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !NO_FACTS.has(l.id) && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
    expect(ALL.filter((l) => l.facts.length === 0).map((l) => l.id).sort()).toEqual([...NO_FACTS].sort());
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain facts, plans or dashes', () => {
    const bad = ALL.flatMap((l) => l.facts.flatMap((f) => problems(f).map((p) => `${l.id} [${p}]: ${f}`)));
    expect(bad).toEqual([]);
  });

  // The fact bullets' own rules (src/lib/factBullets.js), shared with every
  // city: address lines, recurring schedules, chain lines, guides, admission.
  it('passes isCleanFact, facts and summaries', () => {
    const bad = ALL.flatMap((l) => [...l.facts, l.summary].filter((f) => f && !isCleanFact(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences', () => {
    const bad = ALL.flatMap((l) =>
      l.facts.filter((f) => standAlone(f).length).map((f) => `${l.id} [${standAlone(f)}]: ${f}`)
    );
    expect(bad).toEqual([]);
  });

  it('keeps summaries just as plain, with no "free", and has no tips', () => {
    const bad = [];
    for (const l of ALL) {
      const p = problems(l.summary);
      if (/\bfree\b/i.test(l.summary)) p.push('free');
      if (DANGLING.test(l.summary)) p.push('dangling');
      if (p.length) bad.push(`${l.id} [${p.join(',')}]: ${l.summary}`);
    }
    expect(bad).toEqual([]);
    expect(ALL.filter((l) => l.tip).map((l) => l.id)).toEqual([]);
  });

  it('keeps the region tagline plain', () => {
    expect(problems(REGION.tagline)).toEqual([]);
  });

  it('pins Gelateria La Romana at its Monza shop, not in Milan', () => {
    // OSM node 2371151034, Via Carlo Alberto, Monza.
    const l = ALL.find((x) => x.id === 'gelateria-la-romana-monza');
    expect(l).toMatchObject({ lat: 45.5851465, lng: 9.2753564 });
  });

  it('keeps nothing about the Ratanà building it leaves on 15 January 2027', () => {
    const l = ALL.find((x) => x.id === 'ratana-milano');
    expect([...l.facts, l.summary].filter((s) => /de Castillia|Catella/i.test(s))).toEqual([]);
  });
});
