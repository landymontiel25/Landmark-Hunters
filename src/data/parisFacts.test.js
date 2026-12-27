import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';
import { problems, standAlone, DANGLING } from './factRules.js';

// Paris facts pass (owner, 2026-12-09), the same rules as Madrid's and
// Milan's: every Paris landmark page shows plain facts, each citing the https
// page that states it. No opinion words, prices, opening hours, weekly or
// hourly schedules (English or French day names), ratings or awards,
// rankings, street addresses, chain or parent-group facts, future plans or
// em/en dashes or "free", and the same for summaries and the tips that stay.
const REGION = getRegion('paris');
const ALL = REGION.landmarks;

// The rules themselves are shared with every city (src/data/factRules.js,
// 2026-12-09); this file keeps Paris's own counts and place checks.

// Kept with fewer than five: only these facts had a source (Le Duplex's
// DJ line was dropped in review, 2026-12-09: a dated event listing).
const FEW_FACTS = new Set(['le-duplex']);

describe('Paris facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(54); // 51 + Charles de Gaulle, Orly and Beauvais airports (2026-12-26)
    expect(ALL.every((l) => l.region === 'paris')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the one no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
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

  it('keeps the Eiffel Tower sparkle fact free of any schedule', () => {
    const l = ALL.find((x) => x.id === 'eiffel-tower');
    const sparkle = [...l.facts, l.summary, l.tip].filter((s) => s && /sparkl/i.test(s));
    expect(sparkle.filter((s) => /\bhours?\b|\bhourly\b|\bafter dark\b|\bnight(s|ly)?\b|\bevening\b|\bevery\b|\bdusk\b|\bsunset\b/i.test(s))).toEqual([]);
  });

  it('never says Accor Arena still hosts the Paris Masters', () => {
    // The Paris Masters left Bercy after 2024 (en.wikipedia.org/wiki/Accor_Arena).
    const l = ALL.find((x) => x.id === 'accor-arena');
    const masters = [...l.facts, l.summary, l.tip].filter((s) => s && /Paris Masters|\btennis\b/i.test(s));
    expect(masters.filter((s) => !/\buntil 2024\b/.test(s) || /\b(hosts|is home to|is the venue)\b/i.test(s))).toEqual([]);
  });
});
