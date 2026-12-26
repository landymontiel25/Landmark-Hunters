import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_LANDMARKS, REGIONS, getLandmark } from './regions.js';
import { AIRPORT_LANDMARKS } from './landmarks.airports.js';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { IMAGE_CREDITS } from './imageCredits.js';
import { checkPlace } from './factRules.js';
import { radiusFor } from '../lib/checkinRules.js';
import { pointsForPaidVisit } from '../lib/checkinPoints.js';

// Major airports (owner, 2026-12-25; added 2026-12-26, docs/airports.md):
// every airport a traveler would actually land at for each current city,
// state and region, one catalog entry each. A shared airport lives in its
// home region and names the neighboring regions in servesRegions, because
// landmark ids are looked up by id alone for check-ins.

const packed = PLACE_PACKS.flatMap((p) => JSON.parse(readFileSync(`public/${p.file}`, 'utf8')));
const catalogAirports = [...ALL_LANDMARKS, ...packed].filter((l) => (l.categories || []).includes('airports'));

// Home region -> airport names in the catalog (built-in plus place packs).
// Miami Seaplane Base was already in the Miami pack; it is not a major
// airport and stays as it was. Formula 1 Circuits is worldwide, not a
// place, so it has no airport. El Escorial, Aranjuez, Lake Como and
// Villanova have no major airport of their own; the airports that serve
// them live in Madrid, Milan and Philadelphia (servesRegions below).
const EXPECTED = {
  miami: [
    'Miami International Airport',
    'Miami Seaplane Base',
    'Fort Lauderdale-Hollywood International Airport',
    'President Donald J. Trump International Airport',
  ],
  'san-francisco': ['San Francisco International Airport', 'Oakland San Francisco Bay Airport'],
  'silicon-valley': ['San Jose Mineta International Airport'],
  nyc: ['John F. Kennedy International Airport', 'LaGuardia Airport', 'Newark Liberty International Airport'],
  'cape-town': ['Cape Town International Airport'],
  madrid: ['Adolfo Suárez Madrid-Barajas Airport'],
  'el-escorial': [],
  aranjuez: [],
  milan: ['Milan Malpensa Airport', 'Milan Linate Airport', 'Milan Bergamo Airport'],
  'lake-como': [],
  abacos: ['Leonard M. Thompson International Airport'],
  'park-city': ['Salt Lake City International Airport'],
  philly: ['Philadelphia International Airport'],
  villanova: [],
  frankfurt: ['Frankfurt Airport', 'Frankfurt-Hahn Airport'],
  paris: ['Paris Charles de Gaulle Airport', 'Paris Orly Airport', 'Paris Beauvais Airport'],
  switzerland: ['Zurich Airport', 'Geneva Airport', 'EuroAirport Basel-Mulhouse-Freiburg'],
  'f1-circuits': [],
};

describe('major airports', () => {
  it('has every major airport for every region, and no duplicates', () => {
    for (const region of REGIONS) {
      const names = catalogAirports
        .filter((l) => (l.regionId || l.region) === region.id)
        .map((l) => l.name)
        .sort();
      expect(names, region.id).toEqual([...EXPECTED[region.id]].sort());
    }
    const ids = catalogAirports.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = catalogAirports.map((l) => l.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(catalogAirports).toHaveLength(26);
  });

  it('names the neighboring regions a shared airport serves', () => {
    const serves = (id) => AIRPORT_LANDMARKS.find((l) => l.id === id)?.servesRegions;
    expect(serves('adolfo-suarez-madrid-barajas-airport')).toEqual(['madrid', 'el-escorial', 'aranjuez']);
    expect(serves('philadelphia-international-airport')).toEqual(['philly', 'villanova']);
    expect(serves('milan-linate-airport')).toContain('lake-como');
    expect(serves('milan-bergamo-airport')).toContain('lake-como');
    expect(serves('san-francisco-international-airport')).toContain('silicon-valley');
    expect(serves('salt-lake-city-international-airport')).toEqual(['park-city']);
    const regionIds = new Set(REGIONS.map((r) => r.id));
    for (const l of AIRPORT_LANDMARKS) {
      expect(l.servesRegions, l.id).toContain(l.region);
      for (const r of l.servesRegions) expect(regionIds.has(r), `${l.id} serves ${r}`).toBe(true);
    }
  });

  it('gives each new airport an address, an OpenStreetMap point and a code', () => {
    expect(AIRPORT_LANDMARKS).toHaveLength(21);
    for (const l of AIRPORT_LANDMARKS) {
      expect(l.address?.trim(), l.id).toBeTruthy();
      expect(l.osmUrl, l.id).toMatch(/^https:\/\/www\.openstreetmap\.org\/(way|relation|node)\/\d+$/);
      expect(l.iataCode, l.id).toMatch(/^[A-Z]{3}$/);
      expect(Number.isFinite(l.lat) && Number.isFinite(l.lng), l.id).toBe(true);
      expect(getLandmark(l.region, l.id)?.name, l.id).toBe(l.name);
    }
    const codes = AIRPORT_LANDMARKS.map((l) => l.iataCode);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('cites an https page for 5 or more plain facts on each new airport', () => {
    for (const l of AIRPORT_LANDMARKS) {
      expect(l.facts.length, l.id).toBeGreaterThanOrEqual(5);
      for (const f of l.facts) expect(l.factSources?.[f], `${l.id}: ${f}`).toMatch(/^https:\/\//);
    }
    expect(AIRPORT_LANDMARKS.flatMap(checkPlace)).toEqual([]);
  });

  it('stores a credited Commons photo for each new airport', () => {
    for (const l of AIRPORT_LANDMARKS) {
      expect(l.images, l.id).toHaveLength(1);
      const credit = IMAGE_CREDITS[l.images[0]];
      expect(credit?.license, l.id).toBeTruthy();
      expect(credit?.author, l.id).toBeTruthy();
      expect(credit?.pageUrl, l.id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
  });

  it('checks in like other landmarks, with a wide radius and the usual points', () => {
    for (const l of AIRPORT_LANDMARKS) {
      expect(l.categories, l.id).toEqual(['airports']);
      expect(l.checkInRadiusMeters, l.id).toBeGreaterThanOrEqual(1000);
      // The server caps verified presence at 1000 m (src/lib/presence.js).
      expect(radiusFor(l), l.id).toBe(1000);
    }
    expect(pointsForPaidVisit(0)).toBe(100);
    expect(pointsForPaidVisit(1)).toBe(20);
    expect(pointsForPaidVisit(2)).toBe(10);
  });
});
