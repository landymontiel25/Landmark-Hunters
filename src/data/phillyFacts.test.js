import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { getRegion } from './regions';
import { checkPlace } from './factRules.js';

// Philly facts pass (owner, 2026-12-09): every Philadelphia place's landmark
// page shows plain facts that pass the shared fact rules
// (src/data/factRules.js), each citing the https page that states it. A fact
// read off OpenStreetMap tags or a Wikidata item cites that element's or
// item's own page; any other fact without a source is dropped.
const BUILTIN = getRegion('philly').landmarks;
const packed = PLACE_PACKS.filter((p) => p.region === 'philly').flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
const ALL = [...BUILTIN, ...packed];
const byId = Object.fromEntries(BUILTIN.map((l) => [l.id, l]));
const HTTPS = /^https:\/\/[^\s"'<>]+$/;

// Built-in landmarks left under 5 facts, with why. Everything else has 5 or
// more.
const SHORT = {
  // No page reachable that states a fact about it (radnor.com refused the
  // fetch); still a park in OpenStreetMap (way 23528279), so it stays.
  'the-willows-park-and-mansion': 0,
  // Hilton's own page refused the fetch; only the Ellis Preserve pages say
  // anything about its site.
  'hilton-garden-inn-newtown-square': 3,
  // Its own page's other lines are menus, prices and group dining.
  'fogo-de-chao-philadelphia': 4,
};

describe('Philly facts', () => {
  it('passes the shared fact rules on every built-in and pack place (checkPlace)', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

  it('cites an https page for every fact, built-in and pack, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!HTTPS.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every built-in landmark, except the listed ones', () => {
    const short = Object.fromEntries(BUILTIN.filter((l) => l.facts.length < 5).map((l) => [l.id, l.facts.length]));
    expect(short).toEqual(SHORT);
  });

  it('cites a pack place\'s own OpenStreetMap element or Wikidata item, never another one', () => {
    const bad = packed.flatMap((p) =>
      Object.entries(p.factSources || {})
        .filter(([, u]) => (/openstreetmap\.org/.test(u) && u !== p.osmUrl) || (/wikidata\.org/.test(u) && u !== `https://www.wikidata.org/wiki/${p.wikidata}`))
        .map(([f, u]) => `${p.id}: ${u}: ${f}`)
    );
    expect(bad).toEqual([]);
  });

  it('keeps no short OSM lines: "Official name", "Open 24 hours", "Address:" or chain lines', () => {
    const bad = packed.flatMap((p) => p.facts.filter((f) => /^Official name: |^Open 24 hours|^Address: |^Part of the .* chain/.test(f)).map((f) => `${p.id}: ${f}`));
    expect(bad).toEqual([]);
  });

  it('has no Trocadero Theatre (closed in May 2019)', () => {
    expect(ALL.some((l) => l.id === 'trocadero-theatre' || /trocadero/i.test(l.name))).toBe(false);
  });

  it('keeps the Prince Music Theater building as the Philadelphia Film Center', () => {
    expect(byId['philadelphia-film-center'].name).toBe('Philadelphia Film Center');
  });

  it('places the Rocky statue nowhere: no claim it sits at the base or the top of the steps', () => {
    const l = byId['rocky-steps-and-rocky-statue'];
    const lines = [...l.facts, l.summary, l.tip].filter(Boolean);
    expect(lines.filter((s) => /statue/i.test(s) && /\b(base|bottom|foot|top)\b/i.test(s))).toEqual([]);
  });
});
