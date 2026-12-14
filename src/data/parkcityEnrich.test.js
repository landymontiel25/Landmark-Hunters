import { describe, expect, it } from 'vitest';
import { PARK_CITY_LANDMARKS as ALL } from './landmarks.parkcity.js';
import { CITY_GUIDE } from './landmarks.parkcity.town.js';
import { checkPlace } from './factRules.js';

// The Park City winter city guide (owner, 2026-12-14) enriches 15 of the
// owner's existing places in place: new guide facts, no new pins and no
// moved pins. Each place keeps its coordinates and gains the guide's
// distinct facts, sourced to the guide PDF.

// [id, lat, lng, facts at least, [patterns the facts must hold]]
const ENRICHED = [
  ['park-city-museum', 40.644603, -111.49607, 15, [/sit in a real car from the skier's subway/, /basement jail/, /Historic Mine Route[^.]*starts at the Park City Museum/, /whistle tower/]],
  ['egyptian-theatre-park-city', 40.642529, -111.495024, 8, [/"Dirty Rat,"[^.]*north wall of the Egyptian Theatre/, /tunnel under Main Street connects the Egyptian Theatre/, /King Tut's tomb/, /opened on Christmas Day, December 25, 1926/]],
  ['town-lift-plaza', 40.647391, -111.498492, 15, [/Silver King mine's aerial tramway/, /39 towers and 80 buckets/, /32 towers/]],
  ['miners-park-park-city', 40.643341, -111.495803, 5, [/bronze miner statue/, /rock core sample/, /September 5, 1999/, /Jim Ivers III/]],
  ['snowed-inn-sleigh-company', 40.65165, -111.50616, 5, [/bottom of the PayDay lift at Mountain Village/, /cowboy/]],
  ['viking-yurt', 40.65191, -111.50684, 6, [/Viking Yurt dinner from Mountain Village/, /up to 40 guests/]],
  ['the-bridge-cafe-and-grill', 40.64764, -111.49877, 5, [/deck sits next to the Town Lift/]],
  ['yuki-yama-sushi', 40.64563, -111.49677, 6, [/sake/]],
  ['riverhorse-on-main', 40.64474, -111.4962, 6, [/buffalo steak/, /live music, per the Park City winter city guide/]],
  ['the-eating-establishment', 40.64222, -111.49526, 5, [/ribs/, /families with kids/]],
  ['firewood-on-main', 40.64218, -111.49465, 6, [/Nickel Bar[^.]*real nickel coins/]],
  ['grappa-park-city', 40.64073, -111.49436, 5, [/three-story house/, /wine list/]],
  ['handle-park-city', 40.64598, -111.49652, 5, [/creative seasonal plates and cocktails/, /small plates/]],
  ['high-west-saloon', 40.646576, -111.498673, 9, [/fire outside/, /21 and over/]],
  ['utah-olympic-park', 40.712398, -111.561888, 10, [/2002 Olympic/]],
];

const byId = (id) => ALL.filter((l) => l.id === id);

describe('Park City winter city guide enrichment', () => {
  it('keeps each enriched place once, at its unchanged pin', () => {
    for (const [id, lat, lng] of ENRICHED) {
      const hits = byId(id);
      expect([id, hits.length]).toEqual([id, 1]);
      expect([id, hits[0].lat, hits[0].lng]).toEqual([id, lat, lng]);
    }
  });

  it("adds the guide's key facts to each place, at 5 facts or more", () => {
    for (const [id, , , min, patterns] of ENRICHED) {
      const [l] = byId(id);
      expect([id, l.facts.length >= Math.max(5, min)]).toEqual([id, true]);
      for (const p of patterns) expect([id, String(p), l.facts.some((f) => p.test(f))]).toEqual([id, String(p), true]);
    }
  });

  it('cites the guide PDF for every guide fact, phrased as the guide', () => {
    expect(CITY_GUIDE).toBe('https://landmarkhunters.com/guides/Park-City-Winter-2026-27-City-Guide.pdf');
    for (const [id] of ENRICHED) {
      const [l] = byId(id);
      for (const f of l.facts.filter((x) => /per the Park City winter city guide\.$/.test(x))) expect([id, f, l.factSources[f]]).toEqual([id, f, CITY_GUIDE]);
      for (const f of l.facts.filter((x) => l.factSources[x] === CITY_GUIDE)) expect([id, f]).toEqual([id, expect.stringMatching(/per the Park City winter city guide\.$/)]);
    }
  });

  it('keeps every enriched place to the shared fact rules', () => {
    expect(ENRICHED.flatMap(([id]) => checkPlace(byId(id)[0]))).toEqual([]);
  });
});
