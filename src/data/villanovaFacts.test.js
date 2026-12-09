import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { getRegion } from './regions';
import { checkPlace, checkText } from './factRules.js';

// Villanova facts pass (owner, 2026-12-09): every Villanova place's landmark
// page shows plain facts that pass the shared fact rules
// (src/data/factRules.js), each citing the https page that states it. A fact
// read off OpenStreetMap tags cites that element's own page; any other fact
// without a source is dropped.
const REGION = getRegion('villanova');
const BUILTIN = REGION.landmarks;
const packed = PLACE_PACKS.filter((p) => p.region === 'villanova').flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
const ALL = [...BUILTIN, ...packed];
const byId = Object.fromEntries(BUILTIN.map((l) => [l.id, l]));
const HTTPS = /^https:\/\/[^\s"'<>]+$/;
const lines = (l) => [...l.facts, l.summary, l.tip].filter(Boolean);

// Built-in landmarks left under 5 facts, with why. Everything else has 5 or
// more. A line that only says a building "does not appear on Villanova's
// official list of residence halls" states an absence, not a fact about
// the place, so it is not counted (or kept).
const SHORT = {
  // No page found that states a fact about them; still on campus.
  'the-villanova-grotto': 0,
  'the-awakening-the-oreo': 0,
  'riley-ellipse': 0,
  'mendel-field': 0,
  // Its 3 facts are Corr Hall's own page; nothing found on the arch itself.
  'corr-hall-arch': 3,
  // The old library building: only the move and the building's reuse are
  // about it. The library's own facts are Vic Maggitti Hall's (kennedy-hall).
  'falvey-memorial-library': 2,
  // Residence halls: each hall's Residence Life page has a few lines about
  // the building. Its "easy access to dining, library and classroom
  // facilities" line is padding, a namesake's biography is about the person
  // (at most one "named for ..., who ..." line stays), and twin or
  // women's-housing lines that repeat another fact are out.
  'alumni-hall': 4,
  'sullivan-hall': 4,
  'sheehan-hall': 4,
  'stanford-hall': 3,
  'caughlin-hall': 4,
  'good-counsel-hall': 4,
  'katharine-hall': 4,
  'mcguire-hall': 4,
  'st-monica-hall': 4,
  'farley-hall': 4,
  'gallen-hall': 3,
  'jackson-hall': 3,
  'klekotka-hall': 3,
  'moulden-hall': 3,
  'rudolph-hall': 3,
  'st-clare-hall': 3,
  'welsh-hall': 3,
  'austin-hall': 4,
  // Academic and student buildings: only the Villanova University Wikipedia
  // article, the residence-hall pages and the Connelly Center and Villanova
  // School of Business pages say anything about them.
  'tolentine-hall': 0,
  'mendel-hall': 1,
  'dougherty-hall': 2,
  'vasey-hall': 0,
  'connelly-center': 4,
  'driscoll-hall': 0,
  'bartley-hall': 3,
  'donahue-hall': 0,
  'burns-hall': 0,
  // Only its own page was found; the old lines were hours and reviewers'
  // words.
  'campus-corner': 2,
  // The Ithan Creek article states its size and its hiking and fishing;
  // of the creek's own lines only the trout-waters one, tied to the park,
  // stays.
  'ithan-valley-park': 3,
  // Its page's other lines are a distance from campus and marketing.
  'kellys-taproom': 4,
  // Its pages' other lines are ordering, shipping and ingredient claims.
  'hopes-cookies': 3,
  // No page found that states a fact about them; the old lines were
  // reviewers' opinions, a trivia night and a beer price.
  'the-grog-grill': 0,
  'erin-pub': 0,
};

describe('Villanova facts', () => {
  it('passes the shared fact rules on every built-in and pack place (checkPlace)', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

  it('keeps the region tagline plain, without "icons"', () => {
    expect(checkText(REGION.tagline, 'tagline')).toEqual([]);
    expect(REGION.tagline).not.toMatch(/\bicons?\b/i);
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

  it('keeps no absence lines ("not on the residence-hall list") or pin notes', () => {
    const bad = ALL.flatMap((l) =>
      lines(l).filter((s) => /\b(?:does not appear on|not one of|not on) Villanova's\b|official list of residence halls|\bplaceholder\b|drag (?:the pin|to fix)|position read from/i.test(s)).map((s) => `${l.id}: ${s}`)
    );
    expect(bad).toEqual([]);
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

  // Kennedy Hall was torn down for Vic Maggitti Hall (groundbreaking on its
  // site, https://villanovan.com/26315/news/vic-maggitti-hall-construction-commences/).
  // The kennedy-hall id stays on Vic Maggitti Hall so old check-ins and
  // ratings stay attached.
  it('has no Kennedy Hall: its id is Vic Maggitti Hall, and no place calls Kennedy Hall current', () => {
    expect(byId['kennedy-hall'].name).toBe('Vic Maggitti Hall');
    expect(ALL.some((l) => /^Kennedy Hall\b/i.test(l.name))).toBe(false);
    const bad = ALL.flatMap((l) => lines(l).filter((s) => /Kennedy Hall/.test(s) && !/former Kennedy Hall/.test(s)).map((s) => `${l.id}: ${s}`));
    expect(bad).toEqual([]);
  });

  // Falvey Library moved into Vic Maggitti Hall, opened on October 19, 2026
  // (https://www.villanova.edu/university/media/press-releases/2026/vmh.html).
  it('says Falvey Library moved into Vic Maggitti Hall, and no line calls the old building its current home', () => {
    const vmh = lines(byId['kennedy-hall']).join(' ');
    expect(vmh).toMatch(/October 19, 2026/);
    expect(vmh).toMatch(/former Kennedy Hall/);
    const falvey = byId['falvey-memorial-library'];
    expect(falvey.facts.filter((f) => !/moved into Vic Maggitti Hall|previous building/.test(f))).toEqual([]);
    expect(falvey.summary).toMatch(/former home of Villanova's Falvey Library, which moved into Vic Maggitti Hall/);
    const bad = ALL.flatMap((l) =>
      lines(l).filter((s) => /\b(?:main library serving|houses the university's archives)\b|quiet study floors/i.test(s)).map((s) => `${l.id}: ${s}`)
    );
    expect(bad).toEqual([]);
  });

  it('places Sullivan and Sheehan halls next to Bartley Hall, not the Connelly Center or the athletics complex', () => {
    for (const id of ['sullivan-hall', 'sheehan-hall']) {
      const l = byId[id];
      expect(l.facts.some((f) => /adjacent to Bartley Hall/.test(f)), id).toBe(true);
      expect(l.summary, id).toMatch(/next to Bartley Hall/);
      expect(lines(l).filter((s) => /Connelly Center|athletics complex/.test(s)), id).toEqual([]);
    }
  });

  it('gives Ithan Valley Park as 19 acres, not 20.5, with hiking and fishing', () => {
    const l = byId['ithan-valley-park'];
    expect(l.summary).toMatch(/19-acre/);
    expect(l.summary).toMatch(/with hiking and fishing\.$/);
    // Cited to the Ithan Creek article, whose Recreation section says
    // "Ithan Valley Park is a 19-acre park" (read 2026-12-09).
    expect(l.factSources[l.facts.find((f) => /19-acre/.test(f))]).toBe('https://en.wikipedia.org/wiki/Ithan_Creek');
    expect(l.facts.some((f) => /19-acre/.test(f))).toBe(true);
    expect(lines(l).filter((s) => /20\.5/.test(s))).toEqual([]);
  });

  it("names Eastern University's campus as the former Walmarthon estate", () => {
    const l = byId['eastern-university'];
    expect(l.summary).toMatch(/former Walmarthon estate/);
    expect(l.facts.some((f) => /Walmarthon/.test(f))).toBe(true);
  });

  it("keeps no foreclosure line on Kelly's Taproom", () => {
    expect(lines(byId['kellys-taproom']).filter((s) => /foreclos|sheriff'?s sale|auction/i.test(s))).toEqual([]);
  });
});
