import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { isCleanFact } from '../lib/factBullets.js';
import { problems, standAlone, DANGLING } from './factRules.js';

// Madrid facts pass (owner, 2026-12-09): every Madrid landmark page shows
// plain facts, each citing the https page that states it. No opinion words,
// prices, opening hours, weekly schedules, ratings, rankings, street
// addresses, chain-level facts or em/en dashes, and the same for summaries
// and tips.
const ALL = getRegion('madrid').landmarks;

// The rules themselves are shared with every city (src/data/factRules.js,
// 2026-12-09); this file keeps Madrid's own counts and place checks.

// Kept with no facts: no source found, and nothing shows them closed for good.
const NO_FACTS = new Set(['heladeria-veneta', 'casa-julio-croquetas']);

describe('Madrid facts', () => {
  it('has every landmark, without Rocambolesc (no Madrid shop on its own list)', () => {
    expect(ALL.length).toBe(115); // 114 + Madrid-Barajas Airport (2026-12-26)
    expect(ALL.some((l) => l.id === 'rocambolesc' || /rocambolesc/i.test(l.name))).toBe(false);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the two no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !NO_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
  });

  it('has no opinion words, rankings, prices, hours, ratings, addresses, chain facts or dashes', () => {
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
    const bad = ALL.flatMap((l) => l.facts.filter((f) => standAlone(f).length).map((f) => `${l.id} [${standAlone(f)}]: ${f}`));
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

  it('shows the moved and renamed places where they are now', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    // Café Central moved into the Ateneo de Madrid (OSM relation 22449567).
    expect(byId['cafe-central-jazz']).toMatchObject({ name: 'Café Central Ateneo', lat: 40.415241, lng: -3.6982345 });
    // Villa Rosa's tablao was renamed after a dispute over the old name.
    expect(byId['villa-rosa-tablao'].name).toBe('Tablao Flamenco 1911');
  });
});
