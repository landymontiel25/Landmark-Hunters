import { describe, expect, it } from 'vitest';
import { PARK_CITY_LANDMARKS } from './landmarks.parkcity.js';
import { getRegion, getLandmark, PICKABLE_REGIONS, ALL_LANDMARKS } from './regions';
import { regionTimezone } from '../lib/timezones';
import { REGION_AREAS } from './cityAreas';
import { CITIES } from '../screens/officialOnboardingSteps';
import { isClosedForSeason } from '../lib/closedPlace';
import { isClosedNow } from '../lib/nearbyPicks';
import { rankPlaces } from '../lib/maprRank/surfaces';
import RATING_SOURCE_IDS from './ratingSourceIds.json';
import { checkPlace } from './factRules.js';

// The owner's 34 Park City places (2026-12-01), in the owner's order, with
// 30 restaurants added 2026-12-08 after the owner's Eating group (64 in all),
// the owner's coordinates. Three were far from OpenStreetMap's point and use
// OSM's instead (owner's call, 2026-12-01), and Guardsman Pass is OSM's pass
// summit (the owner's table had no verified point for it). The ski guide
// (2026-12-14) moved seven of them to the owner's verified OpenStreetMap
// pins (Mountain Village, Canyons Village, Town Lift, Historic Main Street,
// High West, Park City Museum, Utah Olympic Park; Town Lift Plaza became
// the Town Lift) and added 44 places after them: 23 runs, 16 lifts and 5
// lodges (108 in all; parkcitySki.test.js checks them in detail). The
// winter city guide (2026-12-14) added 44 more: 26 in Mountain Village and
// Canyons Village (among them the Orange Bubble Express lift), then 18 on
// Main Street and at Ecker Hill (152 in all).
const TABLE = [
  ['Park City Mountain Resort, Mountain Village', 'Ski', 40.650824, -111.50796], // OSM, ski guide
  ['Canyons Village at Park City Mountain', 'Ski', 40.685397, -111.556316], // OSM, ski guide
  ['Town Lift', 'Ski', 40.647391, -111.498492], // OSM, ski guide
  ['Deer Valley Resort, Snow Park Lodge', 'Ski', 40.637292, -111.478334], // OSM
  ['Deer Valley East Village', 'Ski', 40.63612, -111.45155],
  ['Woodward Park City', 'Ski', 40.75457, -111.58539],
  ['Historic Main Street', 'Main Street', 40.645746, -111.497007], // OSM, ski guide
  ['Egyptian Theatre', 'Main Street', 40.642529, -111.495024],
  ["Miner's Park", 'Main Street', 40.643341, -111.495803],
  ['Washington School House', 'Main Street', 40.64458, -111.49749],
  ['Bogan Boarding House', 'Main Street', 40.64121, -111.4947],
  ['Riverhorse on Main', 'Eating', 40.64474, -111.4962],
  ['Handle', 'Eating', 40.64598, -111.49652],
  ['Firewood on Main', 'Eating', 40.64218, -111.49465],
  ['The Eating Establishment', 'Eating', 40.64222, -111.49526],
  ['Red Banjo Pizza', 'Eating', 40.64238, -111.49488],
  ['High West Distillery & Saloon', 'Eating', 40.646576, -111.498673], // OSM, ski guide
  ['Glitretind Restaurant, Stein Eriksen Lodge', 'Eating', 40.62239, -111.49147],
  ['Royal Street Café, Silver Lake Lodge', 'Eating', 40.62306, -111.48858],
  ['Lookout Cabin', 'Eating', 40.683255, -111.575235],
  // 30 restaurants added 2026-12-08, at OpenStreetMap's (Nominatim) points;
  // only their Google place IDs are stored (ratingSourceIds.json).
  ['Nosh', 'Eating', 40.66126, -111.49983],
  ['Big Dipper', 'Eating', 40.64135, -111.49467],
  ['The Bridge Cafe & Grill', 'Eating', 40.64764, -111.49877],
  ['Five5eeds', 'Eating', 40.66253, -111.50976],
  ["Ruth's Chris Steak House", 'Eating', 40.66217, -111.51364],
  ['Sterling Steak & Lounge', 'Eating', 40.7213, -111.53857],
  ['Twisted Fern', 'Eating', 40.66203, -111.50766],
  ['Kuchu Shabu', 'Eating', 40.68475, -111.55731],
  ['Baan Thai Cuisine & Bar', 'Eating', 40.64739, -111.49739],
  ["Sammy's Bistro", 'Eating', 40.66126, -111.50073],
  ['Vessel Kitchen', 'Eating', 40.72427, -111.54209],
  ['Hearth and Hill', 'Eating', 40.72045, -111.53918],
  ['The Nelson Cottage by High West', 'Eating', 40.64622, -111.49838],
  ['Yuki Yama Sushi', 'Eating', 40.64563, -111.49677],
  ['KANEO', 'Eating', 40.64435, -111.49605],
  ["Fletcher's", 'Eating', 40.64531, -111.49659],
  ['Saltbox', 'Eating', 40.66245, -111.49848],
  ['Matilda', 'Eating', 40.66253, -111.50976],
  ['Courchevel Bistro', 'Eating', 40.64642, -111.49693],
  ["Billy Blanco's", 'Eating', 40.74995, -111.5717],
  ["Davanza's", 'Eating', 40.64652, -111.49816],
  ['Fuego Bistro and Pizzeria', 'Eating', 40.66368, -111.49582],
  ["Butcher's Chop House & Bar", 'Eating', 40.64706, -111.49816],
  ['Freshies Lobster Co.', 'Eating', 40.66235, -111.49695],
  ['Grappa', 'Eating', 40.64073, -111.49436],
  ["Bartolo's", 'Eating', 40.72163, -111.539],
  ['Purple Sage', 'Eating', 40.64373, -111.49551],
  ['Cortona Italian Cafe', 'Eating', 40.72516, -111.54243],
  ['The Hirsch, Goldener Hirsch', 'Eating', 40.6225, -111.48889],
  ['Tupelo', 'Eating', 40.66388, -111.50008],
  ['Guardsman Pass Overlook', 'Viewpoint', 40.606735, -111.554929], // OSM
  ['McPolin Farm', 'Viewpoint', 40.677228, -111.527224], // OSM
  ['Jordanelle State Park, Hailstone', 'Viewpoint', 40.619964, -111.409709],
  ["Round Valley, Quinn's Junction Trailhead", 'Viewpoint', 40.67942, -111.47004],
  ['Swaner Preserve & EcoCenter', 'Viewpoint', 40.721755, -111.537981],
  ['Park City Museum', 'Museum', 40.644603, -111.49607], // OSM
  ['Utah Olympic Park', 'Museum', 40.712398, -111.561888], // OSM, ski guide
  ['Alf Engen Ski Museum', 'Museum', 40.71272, -111.5613],
  ['Kimball Art Center', 'Museum', 40.660523, -111.504051],
  ['Resort Center Ice Skating Rink', 'Winter', 40.65236, -111.50741],
  ['Park City Ice Arena', 'Winter', 40.682299, -111.470698],
  ['Snowed Inn Sleigh Company', 'Winter', 40.65165, -111.50616],
  ['The Viking Yurt', 'Winter', 40.65191, -111.50684],
  ['Fireside Dining, Empire Canyon Lodge', 'Winter', 40.6152, -111.50994],
  // The ski guide's places (2026-12-14): runs, lifts, then the lodges and
  // the Grand Summit Hotel, at the owner's verified OpenStreetMap points.
  ['Turtle Trail', 'Run', 40.646952, -111.510417],
  ['First Time', 'Run', 40.653573, -111.509468],
  ['Homerun', 'Run', 40.653489, -111.509358],
  ['Bonanza', 'Run', 40.631366, -111.513184],
  ['Bonanza Access', 'Run', 40.6313, -111.513452],
  ['Shortline', 'Run', 40.623343, -111.521493],
  ['Flat Iron', 'Run', 40.62808, -111.516065],
  ['Mellow Moose', 'Run', 40.677952, -111.578483],
  ["Jonesy's", 'Run', 40.631366, -111.513184],
  ['Muckers', 'Run', 40.626103, -111.520474],
  ['Powder Monkey', 'Run', 40.623222, -111.521299],
  ['Mid-Mountain Meadows', 'Run', 40.623244, -111.524815],
  ['Kokopelli', 'Run', 40.679949, -111.587947],
  ['Mainline', 'Run', 40.677952, -111.578483],
  ['Snow Dancer', 'Run', 40.677791, -111.581095],
  ['Waterfall', 'Run', 40.643122, -111.510878],
  ["McConkey's Bowl", 'Run', 40.612389, -111.533992],
  ['Blueslip Bowl', 'Run', 40.623082, -111.530018],
  ['Black Forest', 'Run', 40.621986, -111.523181],
  ['Tycoon', 'Run', 40.623222, -111.521299],
  ['Belmont', 'Run', 40.626103, -111.520474],
  ['The Pines', 'Run', 40.678809, -111.591407],
  ['Ecstasy', 'Run', 40.674835, -111.593128],
  ['First Time Lift', 'Lift', 40.653573, -111.509468],
  ['PayDay Express', 'Lift', 40.650824, -111.50796],
  ['Tommyknocker Carpet', 'Lift', 40.653573, -111.509468],
  ['Bonanza Express', 'Lift', 40.6313, -111.513452],
  ["McConkey's Express", 'Lift', 40.623104, -111.521434],
  ['Thaynes', 'Lift', 40.626658, -111.539226],
  ['Silverlode Express', 'Lift', 40.640711, -111.528278],
  ['Pioneer', 'Lift', 40.623608, -111.520262],
  ['Quicksilver Gondola', 'Lift', 40.641361, -111.528714],
  ['Canyons Village Skyway', 'Lift', 40.685397, -111.556316],
  ['Red Pine Gondola', 'Lift', 40.685532, -111.556883],
  ['Sunrise Gondola', 'Lift', 40.68325, -111.556494],
  ['Saddleback Express', 'Lift', 40.677048, -111.578016],
  ['High Meadow Express', 'Lift', 40.677345, -111.577988],
  ['9990 Express', 'Lift', 40.663438, -111.57723],
  ['Hot Shot Carpet', 'Lift', 40.67856, -111.578197],
  ['Miners Camp', 'Eating', 40.641757, -111.5283],
  ['Mid-Mountain Lodge', 'Eating', 40.623693, -111.523664],
  ['Red Pine Lodge', 'Eating', 40.677894, -111.577312],
  ['Summit House', 'Eating', 40.624578, -111.530855],
  ['Grand Summit Hotel', 'Ski', 40.686123, -111.555995],
  // The winter city guide's Mountain Village and Canyons Village places
  // (2026-12-14, parkcityVillages.test.js checks them in detail).
  ['Mountain Village Plaza & Eagle Statue', 'Winter', 40.651, -111.5073],
  ['Legacy Lodge', 'Ski', 40.651263, -111.506784],
  ['Legends Bar & Grill', 'Eating', 40.651158, -111.507469],
  ['Jupiter Java', 'Eating', 40.651057, -111.507683],
  ['Mountain Coaster', 'Winter', 40.64869, -111.509159],
  ['Flying Eagle Zipline', 'Winter', 40.647584, -111.508659],
  ['Harvest at the Base', 'Eating', 40.651987, -111.507749],
  ['Pig Pen Saloon', 'Eating', 40.652454, -111.508023],
  ['The Corner Store Pub & Grill', 'Eating', 40.651194, -111.506786],
  ['Baja Cantina', 'Eating', 40.651535, -111.50703],
  ['Bluebird Après Café', 'Eating', 40.651263, -111.506784],
  ['Canyons Village Forum', 'Winter', 40.6852, -111.5564],
  ['Ski Beach', 'Winter', 40.686934, -111.557052],
  ['Orange Bubble Express', 'Lift', 40.686934, -111.557052],
  ['Umbrella Bar', 'Eating', 40.684967, -111.556468],
  ['Pendry Park City', 'Ski', 40.683616, -111.555404],
  ['Après Pendry', 'Eating', 40.683764, -111.555845],
  ['Dos Olas Cantina', 'Eating', 40.683365, -111.555969],
  ['KITA', 'Eating', 40.683396, -111.55561],
  ['Drafts Burger Bar', 'Eating', 40.684718, -111.555812],
  ['Westgate Park City', 'Ski', 40.684093, -111.554475],
  ['The Farm', 'Eating', 40.685705, -111.556474],
  ['Red Tail Grill', 'Eating', 40.686239, -111.556616],
  ["Murdock's Café & Pizzeria", 'Eating', 40.6852, -111.5564],
  ['Edge Steakhouse', 'Eating', 40.684254, -111.555443],
  ['Build-A-Bear Workshop (Canyons Village)', 'Winter', 40.6852, -111.5564],
  // The winter city guide's Main Street and Pinebrook places (2026-12-14,
  // parkcityTown.test.js checks them in detail).
  ['No Name Saloon & Grill', 'Eating', 40.643845, -111.496227],
  ['Java Cow Café & Bakery', 'Eating', 40.643251, -111.495332],
  ['Old Town Cellars', 'Eating', 40.643347, -111.495317],
  ['Alpine Distilling Social Aid & Pleasure Club', 'Eating', 40.643109, -111.495081],
  ['Le Depot', 'Eating', 40.646708, -111.497416],
  ["Dolly's Bookstore", 'Main Street', 40.644507, -111.49586],
  ['Atticus Coffee & Teahouse', 'Eating', 40.647248, -111.497823],
  ['Mountain Town Olive Oil Co', 'Main Street', 40.645956, -111.497371],
  ['Burns Cowboy Shop', 'Main Street', 40.642951, -111.49568],
  ['Summit Gallery', 'Main Street', 40.647529, -111.498447],
  ['Trove Gallery', 'Main Street', 40.647792, -111.498173],
  ['Montgomery-Lee Fine Art', 'Main Street', 40.645827, -111.496922],
  ['Gallery MAR', 'Main Street', 40.643749, -111.49564],
  ['Banksy "Camera Man and Flower"', 'Main Street', 40.643153, -111.495421],
  ['Franz the Bear', 'Main Street', 40.645239, -111.49659],
  ['A Pantheon of Muses', 'Main Street', 40.646363, -111.49578],
  ['Snowglobe Stroll', 'Winter', 40.645746, -111.497007],
  ['Ecker Hill', 'Museum', 40.740781, -111.575202],
];
const byName = (n) => PARK_CITY_LANDMARKS.find((l) => l.name === n);
const SKI_AREAS = TABLE.slice(0, 6).map(([n]) => n);
// The 30 restaurants added 2026-12-08: the rows after Lookout Cabin.
const NEW_RESTAURANTS = TABLE.slice(20, 50).map(([n]) => n);
// The ski guide's runs and lifts, and the city guide's Orange Bubble
// Express: ski areas too.
const SKI_GUIDE_RUNS_LIFTS = TABLE.filter(([, g]) => g === 'Run' || g === 'Lift').map(([n]) => n);
// The guide's run Powder Monkey is a name, not a snow report: the one
// proper name the "no powder" rule lets through.
const withoutRunNames = (text) => text.replace(/\bPowder Monkey\b/g, '');

describe('Park City', () => {
  it("lists the 152 places in order, one pin each, at the listed coordinates", () => {
    expect(PARK_CITY_LANDMARKS.map((l) => l.name)).toEqual(TABLE.map(([n]) => n));
    for (const [name, , lat, lng] of TABLE) expect([name, byName(name).lat, byName(name).lng]).toEqual([name, lat, lng]);
    expect(new Set(PARK_CITY_LANDMARKS.map((l) => l.id)).size).toBe(152);
    // On the map: every one is in the app-wide catalog under Park City.
    expect(ALL_LANDMARKS.filter((l) => l.regionId === 'park-city')).toHaveLength(152);
  });

  it('is a city like the others: picker, onboarding, time zone, map area', () => {
    const r = getRegion('park-city');
    expect([r.city, r.state, r.country]).toEqual(['Park City', 'Utah', 'USA']);
    expect(PICKABLE_REGIONS.some((p) => p.id === 'park-city')).toBe(true);
    expect(CITIES.find((c) => c.id === 'park-city')?.regions).toEqual(['park-city']);
    expect(regionTimezone('park-city')).toBe('America/Denver');
    expect(REGION_AREAS['park-city']).toBeTruthy();
    expect(getLandmark('park-city', 'egyptian-theatre-park-city')?.name).toBe('Egyptian Theatre');
    // Every pin sits inside the map area's circle.
    const a = REGION_AREAS['park-city'];
    const meters = (l) => Math.hypot((l.lat - a.lat) * 111320, (l.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));
    for (const l of PARK_CITY_LANDMARKS) expect(meters(l)).toBeLessThan(a.radius);
  });

  it("files each of the owner's groups under one app category, and the filter finds exactly them", () => {
    const expected = {
      sports: TABLE.filter(([, g]) => g === 'Ski' || g === 'Run' || g === 'Lift'),
      'history-culture': TABLE.filter(([, g]) => g === 'Main Street' || g === 'Museum'),
      food: TABLE.filter(([, g]) => g === 'Eating'),
      'parks-nature': TABLE.filter(([, g]) => g === 'Viewpoint'),
      attractions: TABLE.filter(([, g]) => g === 'Winter'),
    };
    for (const [cat, rows] of Object.entries(expected)) {
      // The Landmarks/Map filter: l.categories.includes(key).
      const found = PARK_CITY_LANDMARKS.filter((l) => l.categories.includes(cat)).map((l) => l.name);
      expect([cat, found]).toEqual([cat, rows.map(([n]) => n)]);
    }
    for (const [name, group] of TABLE) expect(byName(name).parkCityGroup).toBe(group);
  });

  it('flags only the six ski areas and the guides\' runs and lifts as ski, never Utah Olympic Park, and tags Woodward ski + tubing', () => {
    expect(PARK_CITY_LANDMARKS.filter((l) => l.ski === true).map((l) => l.name)).toEqual([...SKI_AREAS, ...SKI_GUIDE_RUNS_LIFTS]);
    for (const l of PARK_CITY_LANDMARKS) expect(typeof l.ski).toBe('boolean');
    const uop = byName('Utah Olympic Park');
    expect(uop.ski).toBe(false);
    expect(uop.tags).not.toContain('ski');
    expect(uop.skiAccess).toBeUndefined();
    const woodward = PARK_CITY_LANDMARKS.filter((l) => /woodward/i.test(l.name));
    expect(woodward).toHaveLength(1);
    expect(woodward[0].tags).toEqual(['ski', 'tubing']);
    for (const n of SKI_AREAS) expect(byName(n).tags).toContain('ski');
    expect(PARK_CITY_LANDMARKS.filter((l) => l.tags.includes('ski')).map((l) => l.name)).toEqual([...SKI_AREAS, ...SKI_GUIDE_RUNS_LIFTS]);
    // The Grand Summit Hotel is ski-in, ski-out lodging, not a ski area.
    expect(byName('Grand Summit Hotel').ski).toBe(false);
    expect(Object.fromEntries(PARK_CITY_LANDMARKS.filter((l) => l.skiAccess).map((l) => [l.name, l.skiAccess]))).toEqual({
      'High West Distillery & Saloon': 'ski-in-ski-out',
      'Glitretind Restaurant, Stein Eriksen Lodge': 'ski-in-ski-out',
      'Royal Street Café, Silver Lake Lodge': 'ski-in-ski-out',
      'Lookout Cabin': 'lift-only',
      'Miners Camp': 'lift-only',
      'Mid-Mountain Lodge': 'lift-only',
      'Red Pine Lodge': 'lift-only',
      'Summit House': 'lift-only',
      'Grand Summit Hotel': 'ski-in-ski-out',
      // The city guide's slope hotels and the Pendry's lounge.
      'Pendry Park City': 'ski-in-ski-out',
      'Après Pendry': 'ski-in-ski-out',
      'Westgate Park City': 'ski-in-ski-out',
    });
  });

  it('never suggests Guardsman Pass in Christmas week (closed November to May), but keeps it on the map', () => {
    const pass = byName('Guardsman Pass Overlook');
    expect(pass.seasonalClosure).toMatchObject({ fromMonth: 11, toMonth: 5 });
    for (const day of [20, 24, 25, 27, 31]) expect(isClosedForSeason(pass, new Date(2026, 11, day, 12))).toBe(true);
    expect(isClosedForSeason(pass, new Date(2027, 4, 20, 12))).toBe(true);
    expect(isClosedForSeason(pass, new Date(2027, 6, 4, 12))).toBe(false);
    // The Map sheet's "Picked for you" skips it...
    expect(isClosedNow(pass, new Date(2026, 11, 25, 12))).toBe(true);
    // ...and so does every surface that ranks through rankPlaces (trip
    // planner, landmark list, Mapr chat, feed).
    const places = PARK_CITY_LANDMARKS.map((l) => ({ ...l, regionId: 'park-city' }));
    const christmas = rankPlaces({ places, now: new Date(2026, 11, 25, 12).getTime() }).ranked.map((p) => p.id);
    expect(christmas).not.toContain('guardsman-pass-overlook');
    expect(christmas).toHaveLength(151);
    const july = rankPlaces({ places, now: new Date(2027, 6, 4, 12).getTime() }).ranked.map((p) => p.id);
    expect(july).toContain('guardsman-pass-overlook');
    // The only other place closed for the season is the Snowglobe Stroll
    // (up December to early January): suggested at Christmas, not in July.
    expect(PARK_CITY_LANDMARKS.filter((l) => l.seasonalClosure).map((l) => l.name)).toEqual(['Guardsman Pass Overlook', 'Snowglobe Stroll']);
    expect(christmas).toContain('snowglobe-stroll');
    expect(july).not.toContain('snowglobe-stroll');
    expect(july).toHaveLength(151);
  });

  it('links every Park City food place to its Google place ID, and stores no Google rating', () => {
    const food = PARK_CITY_LANDMARKS.filter((l) => l.categories.includes('food'));
    // 43, then the city guide's 16 village and 6 Main Street food places.
    expect(food).toHaveLength(65);
    const missing = NEW_RESTAURANTS.filter((n) => !RATING_SOURCE_IDS[`park-city/${byName(n).id}`]?.googlePlaceId);
    expect(missing).toEqual([]);
    for (const n of NEW_RESTAURANTS) expect(RATING_SOURCE_IDS[`park-city/${byName(n).id}`].googlePlaceId).toMatch(/^ChIJ/);
    // Google's terms: only the place ID may be stored; ratings load live.
    const text = JSON.stringify(PARK_CITY_LANDMARKS);
    expect(text).not.toMatch(/googleRating|googleReviewCount|userRatingCount|"rating"/);
  });

  it('gives the added restaurants ids and names no other landmark uses', () => {
    const added = NEW_RESTAURANTS.map(byName);
    const others = ALL_LANDMARKS.filter((l) => !added.some((a) => a.id === l.id && l.regionId === 'park-city'));
    const otherIds = new Set(others.map((l) => l.id));
    const otherNames = new Set(others.map((l) => l.name.toLowerCase()));
    expect(added.filter((l) => otherIds.has(l.id)).map((l) => l.id)).toEqual([]);
    expect(added.filter((l) => otherNames.has(l.name.toLowerCase())).map((l) => l.name)).toEqual([]);
    expect(new Set(added.map((l) => l.id)).size).toBe(30);
  });

  // Lookout Cabin keeps no facts: no source confirmed it (2026-12-09, see
  // parkcityFacts.test.js). Miner's Park gained its facts from the winter
  // city guide (2026-12-14).
  it('gives every place a summary and sourced facts', () => {
    const noFacts = ['lookout-cabin-park-city'];
    expect(PARK_CITY_LANDMARKS.filter((l) => !l.facts.length).map((l) => l.id)).toEqual(noFacts);
    for (const l of PARK_CITY_LANDMARKS) {
      expect(l.summary).toBe(l.whatItIs);
      expect(l.summary).toMatch(/\.$/);
      expect(l.address).toBeTruthy();
      expect(l.neighborhood).toBeTruthy();
      for (const f of l.facts) expect(l.factSources[f]).toMatch(/^https:\/\//);
    }
  });

  // The shared fact rules (src/data/factRules.js, 2026-12-09) on the 30
  // restaurants added 2026-12-08: no staffing, Michelin or James Beard
  // lines, other or numbered locations, owners' other restaurants, street
  // numbers or meal times.
  it("keeps the added restaurants' facts and summaries to the shared fact rules", () => {
    expect(NEW_RESTAURANTS.map(byName).flatMap(checkPlace)).toEqual([]);
  });

  it('has no em dashes, opinion words, rankings, run counts, snow or opening promises', () => {
    const text = JSON.stringify(PARK_CITY_LANDMARKS.map(({ name, summary, facts }) => ({ name, summary, facts })));
    expect(text).not.toMatch(/—/);
    expect(text).not.toMatch(/\b(best|famous|iconic|must-see|hidden gem|amazing|largest|oldest|longest|only)\b/i);
    expect(withoutRunNames(text)).not.toMatch(/\bruns? (are |is )?open|\b\d+ (of \d+ )?(runs|trails|lifts)\b|\bopen (now|today)\b|\blive now\b|\bsnow (is|report)|\bpowder\b|\bopens? (on|dec)/i);
    expect(text).not.toMatch(/350/);
  });

  it('lets through only the run name Powder Monkey under the "no powder" rule', () => {
    expect(withoutRunNames('Powder Monkey is a blue run.')).not.toMatch(/\bpowder\b/i);
    for (const s of ['A powder day on McConkey\'s.', 'Powder fell overnight.', 'The Powder Monkeys bowl.', 'powder monkey'])
      expect([s, /\bpowder\b/i.test(withoutRunNames(s))]).toEqual([s, true]);
  });
});
