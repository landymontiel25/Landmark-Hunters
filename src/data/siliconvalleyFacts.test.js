import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { getRegion } from './regions';
import { checkPlace } from './factRules.js';

// Silicon Valley facts pass (owner, 2026-12-09): every Silicon Valley place's
// landmark page shows plain facts that pass the shared fact rules
// (src/data/factRules.js), each citing the https page that states it. A fact
// read off OpenStreetMap tags or a Wikidata item cites that element's or
// item's own page; any other fact without a source is dropped. A built-in
// landmark keeps only facts about its own site, not about a person, a road
// or a neighbor.
const BUILTIN = getRegion('silicon-valley').landmarks;
const packed = PLACE_PACKS.filter((p) => p.region === 'silicon-valley').flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
const ALL = [...BUILTIN, ...packed];
const byId = Object.fromEntries(BUILTIN.map((l) => [l.id, l]));
const HTTPS = /^https:\/\/[^\s"'<>]+$/;
const lines = (l) => [...l.facts, l.summary, l.tip].filter(Boolean);

// Built-in landmarks left under 5 facts, with why. Everything else has 5 or
// more.
const SHORT = {
  // Oracle's page lines that were left are about Nashville, the IPO and
  // Larry Ellison; the four kept are the Redwood Shores years and the
  // company's founding.
  'oracle-hq': 4,
  // Cisco's IPO lines and its "is headquartered in San Jose" line are out;
  // the four kept are its founding, name, first router and the 2024 move.
  'cisco-current-hq': 4,
  // The Boyer and Cohen lab work of 1973 is background, not the site.
  'genentech-founding-site': 4,
  // Its own history page's other lines name the owners who took it over
  // (Rossotti in 1933, three families in 2018).
  'alpine-inn-zotts-rossottis': 4,
  // Its own pages' other lines are private dining and event space.
  'rosewood-sand-hill-madera': 3,
  // Its own page's other lines are marketing (farmers, fair trade, dining,
  // roasting "locally").
  'coupa-cafe': 2,
  // evvia.net refuses the fetch, and no other page was found; OSM still has
  // it open (way 132527968), so it keeps its OSM line.
  'evvia-estiatorio': 1,
  // No page found that states a fact about the statue; the Nikola Tesla
  // biography lines were about the man.
  'nikola-tesla-statue': 0,
  // dutchgoose.com is a parked domain and no other page was found; OSM still
  // has it open (node 10218194795), so it keeps its OSM line.
  'dutch-goose': 1,
  // Its own page's other lines are its 2020 sale, open mic events and its
  // "home to caffeine, culture and community" slogan.
  'red-rock-coffee': 2,
  // Its own page's other lines are awards, the wine program, sourcing
  // claims and private dining.
  'the-village-pub': 2,
  // The Sand Hill Road lines were about the road, and the a16z founding line
  // is about the firm, not The Quad.
  'a16z-the-quad-expansion': 1,
  // RAMAC and IBM Research lines were about the computer and other IBM
  // sites; these four are about the Cottle Road campus and RAMAC Park.
  'ibm-building-025-memorial': 4,
  // The Sand Hill Road lines were about the road, not the restaurant, and
  // its "seasonal Bay Area ingredients" line is marketing.
  'sand-hill-sundeck': 2,
  // No page found that states a fact about the plaque; the Coyote Valley
  // lines were about the valley.
  'center-of-santa-clara-valley-plaque': 0,
  // Its Wikipedia page's other line is its 2010 sale to local entrepreneurs.
  'fox-theatre-redwood-city': 4,
  // Wikipedia's Original Joe's page says one thing about the San Jose
  // restaurant, its independent ownership since 1980, an ownership line.
  'original-joes-san-jose': 0,
  // Its own story page's other lines are about San Pedro Square in 1972,
  // not the market, and "local artisan restaurants", marketing.
  'san-pedro-square-market': 3,
  // "Helped launch the careers" of Joan Baez and others is a claim, not a
  // fact about the place.
  'st-michaels-alley': 4,
  // Its first fund, early investments and "lists its Menlo Park office
  // first" were money and padding lines.
  'a16z-menlo-park-headquarters': 3,
};

describe('Silicon Valley facts', () => {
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

  it('names the place in every pack fact', () => {
    const bad = packed.flatMap((p) => {
      const short = p.name.replace(/^The /, '').split(/[ ,(&]/)[0];
      return p.facts.filter((f) => !f.includes(short)).map((f) => `${p.id} ${p.name}: ${f}`);
    });
    expect(bad).toEqual([]);
  });

  it('has no Calafia Café (closed in 2018), Il Fornaio Palo Alto or Bird Dog (gone from OpenStreetMap)', () => {
    const gone = ['calafia-cafe', 'il-fornaio-palo-alto', 'bird-dog'];
    expect(ALL.filter((l) => gone.includes(l.id) || /calafia|il fornaio|bird dog/i.test(l.name)).map((l) => l.id)).toEqual([]);
  });

  it('claims no current headquarters that moved or ended: Oracle, Palantir, Y Combinator, Cisco, IBM, Atari and Loudcloud/Opsware', () => {
    const pins = ['oracle-hq', 'cisco-current-hq', 'palantir-original-palo-alto-office', 'y-combinator-mountain-view-office', 'ibm-building-025-memorial', 'atari-hq', 'loudcloud-opsware-hq'];
    expect(pins.flatMap((id) => lines(byId[id]).filter((s) => /\bis headquartered\b|\bheadquarters is\b/i.test(s)).map((s) => `${id}: ${s}`))).toEqual([]);
    expect(pins.map((id) => byId[id].name).filter((n) => /(?<!\bFormer )\bHQ\b|\bCurrent\b/.test(n))).toEqual([]);
    expect(byId['atari-hq'].name).toBe('Atari Former HQ, Moffett Park');
    expect(byId['loudcloud-opsware-hq'].name).toBe('Former Loudcloud/Opsware Office');
    expect(byId['oracle-hq'].name).toBe('Oracle Redwood Shores Campus');
    expect(byId['cisco-current-hq'].name).toBe('Cisco Tasman Drive Campus');
    expect(byId['oracle-hq'].summary).toMatch(/headquarters from 1989 until/);
    expect(byId['palantir-original-palo-alto-office'].summary).toMatch(/was Palantir's headquarters before/);
    expect(byId['y-combinator-mountain-view-office'].summary).toMatch(/was Y Combinator's office before/);
    expect(byId['cisco-current-hq'].summary).toMatch(/headquarters until/);
    expect(BUILTIN.flatMap(lines).filter((s) => /Almaden lab|Almaden Research/i.test(s))).toEqual([]);
  });

  it('has no stock listing, stock deal, IPO, share, deal size or one-billionth-mouse lines', () => {
    const re = /\bwent public\b|\bpublic offering\b|\bpublic company\b|\bstock\b|\bdirect listing\b|\bstock exchange\b|\bNasdaq\b|\bticker\b|\bshares\b|\bmillion\b|\bbillion\w*\b|\bmarket value\b|\bvaluation\b|\brevenue\b/i;
    expect(ALL.flatMap((l) => l.facts.filter((f) => re.test(f)).map((f) => `${l.id}: ${f}`))).toEqual([]);
  });

  it('names the creamery as OpenStreetMap and its own site do: Palo Alto Creamery', () => {
    const l = byId['peninsula-creamery'];
    expect(l.name).toBe('Palo Alto Creamery');
    expect(l.facts.filter((f) => !f.includes('Palo Alto Creamery'))).toEqual([]);
  });

  it('dates Infinite Loop as HQ from 1997, the Stanford Dish to 1961 and the Googleplex lease to 2003', () => {
    expect(byId['apple-original-hq'].summary).toMatch(/headquarters from 1997/);
    expect(lines(byId['apple-original-hq']).filter((s) => /store/i.test(s) && !/closed/.test(s))).toEqual([]);
    expect(byId['stanford-dish-trail'].summary).toMatch(/1961/);
    expect(byId['googleplex'].facts).toContain('Google began leasing the former Silicon Graphics campus in Mountain View in 2003 and bought it in 2006.');
  });

  it("keeps California's Great America with no closing date (no future facts)", () => {
    expect(lines(byId['californias-great-america']).filter((s) => /2027|close permanently|final seasons/i.test(s))).toEqual([]);
  });

  it('calls Filoli Georgian, never "free Georgian"', () => {
    expect(lines(byId['filoli-historic-house-and-garden']).filter((s) => /free Georgian/i.test(s))).toEqual([]);
  });
});
