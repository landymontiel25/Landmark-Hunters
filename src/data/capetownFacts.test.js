import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';
import { problems, standAlone, DANGLING } from './factRules.js';

// Cape Town facts pass (owner, 2026-12-09), the same rules as Madrid's and
// Milan's: every Cape Town landmark page shows plain facts, each citing the
// https page that states it. No opinion words, prices, opening hours, weekly
// schedules (English or Afrikaans day names), ratings or awards, rankings,
// street addresses, chain or parent-group facts, future plans or em/en
// dashes, and the same for summaries and tips. Review (2026-12-09) added
// tolls, evening timing, sundowners, "aims to", comparisons and staffing lines.
const REGION = getRegion('cape-town');
const ALL = REGION.landmarks;

// The rules themselves are shared with every city (src/data/factRules.js,
// 2026-12-09); this file keeps Cape Town's own counts and place checks.

// Kept with no facts: no source found, and nothing clearly shows them closed
// (checked 2026-12-09). Africa Café's domain is parked, but OSM still maps it
// as a restaurant; the Springbok Experience's domain is gone and OSM has no
// element for it, but no page says it closed.
const NO_FACTS = new Set(['africa-cafe', 'springbok-rugby-museum']);
// Kept with fewer than five: only these facts had a source.
const FEW_FACTS = new Set([
  'sea-point-pavilion',
  'harbour-house-kalk-bay',
  'the-bungalow-clifton',
  'baxter-theatre-centre',
  'la-colombe',
  'truth-coffee',
  'cape-town-science-centre',
]);

describe('Cape Town facts', () => {
  it("has every landmark, without Mzoli's (closed indefinitely since May 2021)", () => {
    expect(ALL.length).toBe(78); // 77 + Cape Town International Airport (2026-12-26)
    expect(ALL.every((l) => l.region === 'cape-town')).toBe(true);
    expect(ALL.some((l) => l.id === 'mzolis' || /mzoli/i.test(l.name))).toBe(false);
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
  it('passes isCleanFact, facts, summaries and tips', () => {
    const bad = ALL.flatMap((l) => [...l.facts, l.summary, l.tip].filter((f) => f && !isCleanFact(f)).map((f) => `${l.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('has facts that stand on their own, as full sentences', () => {
    const bad = ALL.flatMap((l) =>
      l.facts.filter((f) => standAlone(f).length).map((f) => `${l.id} [${standAlone(f)}]: ${f}`)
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

  it('shows the moved and renamed places as they are now', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    // The Cape Wheel on Breakwater Boulevard: OSM way 422170709.
    expect(byId['cape-wheel']).toMatchObject({ lat: -33.9026832, lng: 18.4192895 });
    // Oranjezicht City Farm Market across the road since December 2025: OSM
    // way 1456471920 (check_date 2025-12-06).
    expect(byId['oranjezicht-market']).toMatchObject({ lat: -33.9029354, lng: 18.4178306 });
    // Officially the DHL Stadium since 2021.
    expect(byId['cape-town-stadium'].name).toBe('DHL Stadium');
  });

  it('keeps nothing about places that are gone or plans that may change', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    const text = (l) => [...l.facts, l.summary, l.tip || ''];
    // Rhodes Memorial's café burned down in the 2021 Table Mountain fire.
    expect(text(byId['rhodes-memorial']).filter((s) => /caf[eé]|tea room|restaurant/i.test(s))).toEqual([]);
    // Muizenberg's beach huts are being replaced.
    expect(text(byId['muizenberg-beach']).filter((s) => /\bhuts?\b/i.test(s))).toEqual([]);
    // The Pot Luck Club: no sister-restaurant or group lines.
    expect(text(byId['pot-luck-club']).filter((s) => /sister|Test Kitchen|group/i.test(s))).toEqual([]);
  });
});
