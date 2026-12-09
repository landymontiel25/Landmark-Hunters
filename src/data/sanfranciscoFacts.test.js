import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { getRegion } from './regions';
import { checkPlace } from './factRules.js';

// San Francisco facts pass (owner, 2026-12-09): every San Francisco place's
// landmark page shows plain facts that pass the shared fact rules
// (src/data/factRules.js), each citing the https page that states it. A fact
// read off OpenStreetMap tags or a Wikidata item cites that element's or
// item's own page; any other fact without a source is dropped.
const BUILTIN = getRegion('san-francisco').landmarks;
const packed = PLACE_PACKS.filter((p) => p.region === 'san-francisco').flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
const ALL = [...BUILTIN, ...packed];
const byId = Object.fromEntries(BUILTIN.map((l) => [l.id, l]));
const HTTPS = /^https:\/\/[^\s"'<>]+$/;

// Built-in landmarks left under 5 facts, with why. Everything else has 5 or
// more.
const SHORT = {
  // Only the turntable's own lines are kept; the cable car system's history
  // was padding.
  'powell-street-cable-car-turntable': 3,
  // Only the pagoda's own lines; the Japantown history was padding.
  'japantown-peace-pagoda': 3,
  // Company pins keep company history tied to the site or the company, not
  // stock listings, deal sizes, funding or member counts.
  'airbnb-hq': 4,
  'pinterest-hq': 4,
  'doordash-hq': 2,
  'lyft-hq': 4,
  'instacart-hq': 4,
  'a16z-san-francisco-office': 4,
  // The tuxedo and Seput family lines went (staff, owners).
  'sams-grill': 4,
  // Its other lines were its own descriptions or about the company.
  'the-battery-sf': 4,
  'frontier-tower': 4,
  'sightglass-coffee-flagship': 4,
  // The Haight closure, Four Barrel and roasting-style lines were about other
  // places or the company.
  'ritual-coffee-roasters': 3,
  // The OSM lot (way 243464482) and the 2024 SoMa honking complaint; the
  // rest was about the company.
  'waymo-depot': 2,
  // The boutique's own goods; the AI-owner and press lines went. Still a
  // gift shop in OpenStreetMap (node 14102617318).
  'andon-market': 1,
  // Only its own site and the insurer's say anything checkable.
  'corgi-cafe': 2,
  // Review, 2026-12-09: each lost a second founding line that repeated the
  // first; Tartine also lost its Tartine Bread line (no page states its date
  // and title).
  'tartine-bakery': 4,
  'saint-frank-coffee': 4,
  // No page states anything about the kiosk itself (its facts were about
  // Blue Bottle the company); still a cafe in OpenStreetMap (node
  // 2411698457, checked 2025).
  'blue-bottle-coffee-original-kiosk': 0,
  // No page states any of their old facts. Both are still in OpenStreetMap
  // and not tagged closed (Caffe Centro node 317124805, Cafe Tosca node
  // 366711368, both checked in 2026), so they stay.
  'caffe-centro': 0,
  'tosca-cafe': 0,
};

// Removed in this pass, with why. They must not come back.
const REMOVED = {
  // Its 5 checkable facts were about Salesforce Tower, not the club, and
  // OpenStreetMap has no Institute at the pin.
  'the-institute': /\bThe Institute\b/,
  // Removal began in April 2026 (Wikipedia); OpenStreetMap way 27146056 notes
  // the sculpture was removed in 2026.
  'vaillancourt-fountain': /\bVaillancourt\b/,
  // No page or OpenStreetMap feature puts the company at the pin, and their
  // facts were about the company (review, 2026-12-09).
  'openai-office': /\bOpenAI\b/,
  'anthropic-office': /\bAnthropic\b/,
  'world-flagship-store': /^World\b/,
};

describe('San Francisco facts', () => {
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

  it("cites a pack place's own OpenStreetMap element or Wikidata item, never another one", () => {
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

  it('keeps the removed landmarks gone, by id and by name', () => {
    for (const [id, name] of Object.entries(REMOVED)) {
      expect(ALL.some((l) => l.id === id), id).toBe(false);
      expect(BUILTIN.filter((l) => name.test(l.name)).map((l) => l.id), id).toEqual([]);
    }
  });

  it("doesn't call the LinkedIn office the company's headquarters (that is in Mountain View)", () => {
    const l = byId['linkedin-hq'];
    expect([l.name, l.summary, l.tip].filter((s) => /\b(HQ|headquarters)\b/i.test(s || ''))).toEqual([]);
  });

  it('keeps the corrected dates: Castro reopening, Pier 39 sea lions, Mission Dolores founding', () => {
    expect(byId['castro-theatre'].facts.some((f) => /reopened after renovation on February 6, 2026/.test(f))).toBe(true);
    expect(byId['pier-39'].facts.some((f) => /sea lions began hauling out on the Pier 39 docks in September 1989, before the Loma Prieta earthquake/.test(f))).toBe(true);
    expect(byId['mission-dolores'].facts.some((f) => /founded on October 9, 1776/.test(f))).toBe(true);
    expect(byId['mission-dolores'].summary).toMatch(/October 9, 1776/);
    const all = BUILTIN.flatMap((l) => [...l.facts, l.summary, l.tip].filter(Boolean));
    expect(all.filter((s) => /five days before|sea lions[^.]*1990|reopened[^.]*Castro[^.]*2025/i.test(s))).toEqual([]);
  });

  it('describes the closed Cliff House restaurant and the former Twitter offices in the past tense', () => {
    expect(byId['cliff-house'].summary).toMatch(/closed in December 2020/);
    expect(byId['twitter-x-hq'].name).toMatch(/^Former /);
    expect(byId['twitter-x-hq'].summary).toMatch(/until X left in September 2024/);
  });
});
