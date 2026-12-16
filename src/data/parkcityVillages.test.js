import { describe, expect, it } from 'vitest';
import { PARK_CITY_LANDMARKS as ALL } from './landmarks.parkcity.js';
import { CITY_GUIDE } from './landmarks.parkcity.villages.js';
import { checkPlace } from './factRules.js';
import PHOTOLESS from './photoless.json';

// The winter city guide's Mountain Village and Canyons Village places
// (owner, 2026-12-14), at the owner's verified coordinates, used exactly.
// The Mountain Village Plaza & Eagle Statue, Flying Eagle Zipline, Canyons
// Village Forum and Build-A-Bear Workshop were deleted on 2026-12-16 (no
// correct, credited photo), leaving 22.
// [id, name, lat, lng]
const TABLE = [
  ['legacy-lodge-park-city', 'Legacy Lodge', 40.651263, -111.506784],
  ['legends-bar-and-grill-park-city', 'Legends Bar & Grill', 40.651158, -111.507469],
  ['jupiter-java-park-city', 'Jupiter Java', 40.651057, -111.507683],
  ['mountain-coaster-park-city', 'Mountain Coaster', 40.64869, -111.509159],
  ['harvest-at-the-base', 'Harvest at the Base', 40.651987, -111.507749],
  ['pig-pen-saloon', 'Pig Pen Saloon', 40.652454, -111.508023],
  ['corner-store-pub-and-grill', 'The Corner Store Pub & Grill', 40.651194, -111.506786],
  ['baja-cantina-park-city', 'Baja Cantina', 40.651535, -111.50703],
  ['bluebird-apres-cafe', 'Bluebird Après Café', 40.651263, -111.506784],
  ['ski-beach-canyons', 'Ski Beach', 40.686934, -111.557052],
  ['orange-bubble-express-canyons', 'Orange Bubble Express', 40.686934, -111.557052],
  ['umbrella-bar-canyons', 'Umbrella Bar', 40.684967, -111.556468],
  ['pendry-park-city', 'Pendry Park City', 40.683616, -111.555404],
  ['apres-pendry', 'Après Pendry', 40.683764, -111.555845],
  ['dos-olas-cantina', 'Dos Olas Cantina', 40.683365, -111.555969],
  ['kita-pendry-park-city', 'KITA', 40.683396, -111.55561],
  ['drafts-burger-bar', 'Drafts Burger Bar', 40.684718, -111.555812],
  ['westgate-park-city', 'Westgate Park City', 40.684093, -111.554475],
  ['the-farm-canyons', 'The Farm', 40.685705, -111.556474],
  ['red-tail-grill-canyons', 'Red Tail Grill', 40.686239, -111.556616],
  ['murdocks-cafe-pizzeria', "Murdock's Café & Pizzeria", 40.6852, -111.5564],
  ['edge-steakhouse-park-city', 'Edge Steakhouse', 40.684254, -111.555443],
];

// Places under 5 facts: no source past the guide was found (2026-12-14).
// Bluebird Après Café: the guide gives four distinct lines (deck, slope,
// mac and cheese bowl, après-ski stop); no web page names it.
const SHORT = {
  'bluebird-apres-cafe': 4,
};

// Points with no OpenStreetMap element of their own (or a wrong one) keep
// a pinNote until checked against the resort map.
const PIN_NOTES = [
  'bluebird-apres-cafe',
  'ski-beach-canyons',
  'murdocks-cafe-pizzeria',
];

const byId = (id) => ALL.find((l) => l.id === id);

describe('Park City village places (winter city guide)', () => {
  it('lists each of the 22 places exactly once, by id and by name', () => {
    expect(TABLE).toHaveLength(22);
    for (const [id, name] of TABLE) {
      expect([id, ALL.filter((l) => l.id === id).length]).toEqual([id, 1]);
      expect([name, ALL.filter((l) => l.name === name).length]).toEqual([name, 1]);
      expect([id, byId(id).name]).toEqual([id, name]);
    }
  });

  it('pins each place at the owner\'s coordinates exactly', () => {
    for (const [id, , lat, lng] of TABLE) expect([id, byId(id).lat, byId(id).lng]).toEqual([id, lat, lng]);
  });

  it('gives each place 5 facts (or its SHORT count), each with an https source, guide facts first', () => {
    for (const [id] of TABLE) {
      const l = byId(id);
      expect([id, l.facts.length]).toEqual([id, SHORT[id] ?? 5]);
      for (const f of l.facts) expect([id, f, l.factSources[f]]).toEqual([id, f, expect.stringMatching(/^https:\/\/\S+$/)]);
      expect([id, l.factSources[l.facts[0]]]).toEqual([id, CITY_GUIDE]);
      const sources = l.facts.map((f) => l.factSources[f]);
      const firstOther = sources.findIndex((s) => s !== CITY_GUIDE);
      expect([id, firstOther === -1 || sources.lastIndexOf(CITY_GUIDE) < firstOther]).toEqual([id, true]);
    }
  });

  it('keeps every fact and summary to the shared fact rules', () => {
    expect(TABLE.map(([id]) => byId(id)).flatMap(checkPlace)).toEqual([]);
  });

  it('flags the derived and unverified pins, and only those', () => {
    expect(TABLE.filter(([id]) => byId(id).pinNote).map(([id]) => id)).toEqual(PIN_NOTES);
    for (const id of PIN_NOTES) expect(byId(id).pinNote).toMatch(/^(DERIVED|UNVERIFIED):/);
  });

  it('models the Orange Bubble Express as a lift and the slope hotels as ski-in, ski-out', () => {
    const ob = byId('orange-bubble-express-canyons');
    expect([ob.parkCityGroup, ob.ski, ob.lift.type, ob.lift.osmWay]).toEqual(['Lift', true, 'chair', 'https://www.openstreetmap.org/way/10160855']);
    for (const id of ['pendry-park-city', 'apres-pendry', 'westgate-park-city']) expect([id, byId(id).skiAccess]).toEqual([id, 'ski-in-ski-out']);
  });

  // Ski Beach has its Commons photo (2026-12-16); the rest wait for the
  // photo pass in photoless.json.
  it('lists every place with no stored photo in photoless.json until the photo pass', () => {
    const withPhoto = TABLE.filter(([id]) => byId(id).images.length).map(([id]) => id);
    expect(withPhoto).toEqual(['ski-beach-canyons']);
    for (const [id] of TABLE.filter(([id]) => !withPhoto.includes(id)))
      expect([id, PHOTOLESS[`catalog:park-city:${id}`]]).toEqual([id, 'City guide 2026-12-14, photo pending']);
    expect(PHOTOLESS['catalog:park-city:ski-beach-canyons']).toBeUndefined();
  });
});
