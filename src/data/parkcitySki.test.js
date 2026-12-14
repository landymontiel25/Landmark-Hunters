import { describe, expect, it } from 'vitest';
import { PARK_CITY_LANDMARKS as ALL } from './landmarks.parkcity.js';
import { SKI_GUIDE, buildSkiPlaces } from './landmarks.parkcity.ski.js';
import { buildVillagePlaces } from './landmarks.parkcity.villages.js';
import { TOWN_GUIDE_PLACES } from './landmarks.parkcity.town.js';
import { IMAGE_CREDITS } from './imageCredits.js';
import PHOTOLESS from './photoless.json';
import { fanOutPins } from '../lib/fanOutPins';
import { getLandmark } from './regions.js';
import { TRIVIA_ANSWERS } from '../../api/_lib/triviaAnswers.js';
import { MIAMI_TRIVIA_ANSWERS } from '../../api/_lib/triviaAnswers.miami.js';
import { PARK_CITY_TRIVIA_ANSWERS } from '../../api/_lib/triviaAnswers.parkcity.js';
import AUTHORED from '../../scripts/missions/parkcity.json';

// The Park City ski guide places (owner, 2026-12-14): the runs, lifts and
// lodges of the Landmark Hunters "Park City & Canyons Village, 2026 Winter
// Ski Edition" guide, at the owner's verified OpenStreetMap points
// (2026-12-13). A run's pin is its check-in point; its top is the top of
// its mapped course. A lift's pin is its base terminal.

// [id, name, level, pin lat, pin lng, top lat, top lng]
const RUNS = [
  ['turtle-trail-park-city', 'Turtle Trail', 'green', 40.646952, -111.510417, 40.648655, -111.510834],
  ['first-time-run-park-city', 'First Time', 'green', 40.653573, -111.509468, 40.648601, -111.511181],
  ['homerun-park-city', 'Homerun', 'green', 40.653489, -111.509358, 40.625348, -111.530866],
  ['bonanza-run-park-city', 'Bonanza', 'green', 40.631366, -111.513184, 40.626103, -111.520474],
  ['bonanza-access-park-city', 'Bonanza Access', 'green', 40.6313, -111.513452, 40.635105, -111.508324],
  ['shortline-park-city', 'Shortline', 'green', 40.623343, -111.521493, 40.625543, -111.519747],
  ['flat-iron-park-city', 'Flat Iron', 'green', 40.62808, -111.516065, 40.624055, -111.521128],
  ['mellow-moose-canyons', 'Mellow Moose', 'green', 40.677952, -111.578483, 40.678827, -111.584917],
  ['jonesys-park-city', "Jonesy's", 'blue', 40.631366, -111.513184, 40.626518, -111.526899],
  ['muckers-park-city', 'Muckers', 'blue', 40.626103, -111.520474, 40.627226, -111.525329],
  ['powder-monkey-park-city', 'Powder Monkey', 'blue', 40.623222, -111.521299, 40.616162, -111.528856],
  ['mid-mountain-meadows-park-city', 'Mid-Mountain Meadows', 'blue', 40.623244, -111.524815, 40.626012, -111.526387],
  ['kokopelli-canyons', 'Kokopelli', 'blue', 40.679949, -111.587947, 40.674835, -111.593128],
  ['mainline-canyons', 'Mainline', 'blue', 40.677952, -111.578483, 40.679356, -111.58757],
  ['snow-dancer-canyons', 'Snow Dancer', 'blue', 40.677791, -111.581095, 40.6749, -111.593824],
  ['waterfall-park-city', 'Waterfall', 'black', 40.643122, -111.510878, 40.63697, -111.511692],
  ['mcconkeys-bowl-park-city', "McConkey's Bowl", 'black', 40.612389, -111.533992, 40.612389, -111.533992],
  ['blueslip-bowl-park-city', 'Blueslip Bowl', 'double-black', 40.623082, -111.530018, 40.622866, -111.532475],
  ['black-forest-park-city', 'Black Forest', 'double-black', 40.621986, -111.523181, 40.617919, -111.521928],
  ['tycoon-park-city', 'Tycoon', 'black', 40.623222, -111.521299, 40.615917, -111.524167],
  ['belmont-park-city', 'Belmont', 'black', 40.626103, -111.520474, 40.626768, -111.52633],
  ['the-pines-canyons', 'The Pines', 'black', 40.678809, -111.591407, 40.674835, -111.593128],
  ['ecstasy-canyons', 'Ecstasy', 'black', 40.674835, -111.593128, 40.674835, -111.593128],
];

// [id, name, type, base lat, base lng]
const LIFTS = [
  ['first-time-lift-park-city', 'First Time Lift', 'chair', 40.653573, -111.509468],
  ['payday-express-park-city', 'PayDay Express', 'chair', 40.650824, -111.50796],
  ['tommyknocker-carpet-park-city', 'Tommyknocker Carpet', 'carpet', 40.653573, -111.509468],
  ['bonanza-express-park-city', 'Bonanza Express', 'chair', 40.6313, -111.513452],
  ['mcconkeys-express-park-city', "McConkey's Express", 'chair', 40.623104, -111.521434],
  ['thaynes-lift-park-city', 'Thaynes', 'chair', 40.626658, -111.539226],
  // The Town Lift is the owner's Town Lift Plaza place, kept under its id.
  ['town-lift-plaza', 'Town Lift', 'chair', 40.647391, -111.498492],
  ['silverlode-express-park-city', 'Silverlode Express', 'chair', 40.640711, -111.528278],
  ['pioneer-lift-park-city', 'Pioneer', 'chair', 40.623608, -111.520262],
  ['quicksilver-gondola-park-city', 'Quicksilver Gondola', 'gondola', 40.641361, -111.528714],
  ['canyons-village-skyway', 'Canyons Village Skyway', 'gondola', 40.685397, -111.556316],
  ['red-pine-gondola', 'Red Pine Gondola', 'gondola', 40.685532, -111.556883],
  ['sunrise-gondola-canyons', 'Sunrise Gondola', 'gondola', 40.68325, -111.556494],
  ['saddleback-express-canyons', 'Saddleback Express', 'chair', 40.677048, -111.578016],
  ['high-meadow-express-canyons', 'High Meadow Express', 'chair', 40.677345, -111.577988],
  ['9990-express-canyons', '9990 Express', 'chair', 40.663438, -111.57723],
  ['hot-shot-carpet-canyons', 'Hot Shot Carpet', 'carpet', 40.67856, -111.578197],
  // The winter city guide's lift (2026-12-14, landmarks.parkcity.villages.js).
  ['orange-bubble-express-canyons', 'Orange Bubble Express', 'chair', 40.686934, -111.557052],
];

// The guide's ten Landmarks to Hunt (pages 11 and 12), by place id, at the
// owner's verified points.
const GUIDE_LANDMARKS = [
  ['historic-main-street-park-city', 40.645746, -111.497007],
  ['park-city-museum', 40.644603, -111.49607],
  ['high-west-saloon', 40.646576, -111.498673],
  ['quicksilver-gondola-park-city', 40.641361, -111.528714],
  ['miners-camp-park-city', 40.641757, -111.5283],
  ['mid-mountain-lodge-park-city', 40.623693, -111.523664],
  ['red-pine-lodge-canyons', 40.677894, -111.577312],
  ['canyons-village-park-city', 40.685397, -111.556316],
  ['utah-olympic-park', 40.712398, -111.561888],
  ['mcpolin-farm', 40.677228, -111.527224],
];
const LODGES = ['miners-camp-park-city', 'mid-mountain-lodge-park-city', 'red-pine-lodge-canyons', 'summit-house-park-city'];
// The owner's places the guide enriched in place (guide facts, and the
// verified pin where it moved).
const ENRICHED = [
  'park-city-mountain-village',
  'canyons-village-park-city',
  'town-lift-plaza',
  'historic-main-street-park-city',
  'high-west-saloon',
  'mcpolin-farm',
  'park-city-museum',
  'utah-olympic-park',
];
// The ski guide's own places, by the ski file's ids (the places only, so a
// stub `place` and `sourced` do).
const idsOf = (build) => build({ place: (p) => p, sourced: () => ({}) }).map((p) => p.id);
const NEW_IDS = idsOf(buildSkiPlaces);
// The winter city guide's new places (2026-12-14): its villages and town
// files. They carry missions and photoless entries like the ski guide's,
// and none of either guide's day-specific status.
const CITY_GUIDE_IDS = [...idsOf(buildVillagePlaces), ...TOWN_GUIDE_PLACES.map((l) => l.id)];

// Runs and lifts under the 5-fact floor (the same entries as SHORT in
// parkcityFacts.test.js, with the reason there).
const SHORT_SKI = { 'first-time-run-park-city': 4, 'snow-dancer-canyons': 4, 'ecstasy-canyons': 4, 'hot-shot-carpet-canyons': 4 };

// The places carrying an unverified or derived point or name.
const FLAGGED = ['bonanza-access-park-city', 'mcconkeys-bowl-park-city', 'ecstasy-canyons', 'tommyknocker-carpet-park-city', 'hot-shot-carpet-canyons'];

// The guide is dated Saturday, December 12, 2026: none of its day-specific
// status may show as a place's attribute. "Open space" (McPolin Farm) is a
// field, OpenStreetMap a source and "opened in 1963" history, not a status.
const DATED =
  /\b(?:re)?open(?!\s+space\b|StreetMap\b|ed in (?:1[89]|20)\d\d\b)|\bnot running\b|\btoday\b|\btonight\b|\bgroom(?:ed|ers?|ing)\b|\binch(?:es)?\b|\b\d+ ?in\.|\bnew snow\b|\bsnowfall\b|\bDec(?:ember)?\.? \d|\bNov(?:ember)?\.? \d|\b\d{1,2}(?::\d\d)? ?[AP]\.?M\.?(?![\p{L}])|\bsince opening day\b|\b\d+ (?:of \d+ )?(?:lifts|trails|runs)\b/iu;

const byId = (id) => ALL.find((l) => l.id === id);
const levelWords = { green: /\bgreen beginner\b/, blue: /\bblue intermediate\b/, black: /\bblack advanced\b/, 'double-black': /\bdouble black expert\b/ };

describe('Park City ski guide places', () => {
  it("reads the ski guide's 44 places and the city guide's 44 from their files", () => {
    expect([NEW_IDS.length, CITY_GUIDE_IDS.length]).toEqual([44, 44]);
    expect(ALL.slice(64, 108).map((l) => l.id)).toEqual(NEW_IDS);
    expect(ALL.slice(108).map((l) => l.id)).toEqual(CITY_GUIDE_IDS);
  });

  it('uses the production https URL of the guide PDF for every guide fact', () => {
    expect(SKI_GUIDE).toBe('https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf');
    const guideFacts = ALL.flatMap((l) => l.facts.filter((f) => l.factSources[f] === SKI_GUIDE));
    expect(guideFacts.length).toBeGreaterThan(100);
  });

  it('has every run exactly once, at its pin and top, with its level', () => {
    for (const [id, name, level, lat, lng, topLat, topLng] of RUNS) {
      const found = ALL.filter((l) => l.id === id || l.name === name);
      expect([id, found.length]).toEqual([id, 1]);
      const r = found[0];
      expect([r.id, r.name, r.parkCityGroup, r.ski, r.lat, r.lng]).toEqual([id, name, 'Run', true, lat, lng]);
      expect([id, r.skiRun.level, r.skiRun.top.lat, r.skiRun.top.lng]).toEqual([id, level, topLat, topLng]);
      expect(Number.isFinite(r.skiRun.top.elevFt) && Number.isFinite(r.skiRun.pinElevFt)).toBe(true);
      expect(r.skiRun.osmWay === null || /^https:\/\/www\.openstreetmap\.org\/way\/\d+$/.test(r.skiRun.osmWay)).toBe(true);
      expect([id, r.checkInRadiusMeters]).toEqual([id, 150]);
    }
    expect(ALL.filter((l) => l.skiRun).map((l) => l.id)).toEqual(RUNS.map(([id]) => id));
  });

  it('has every lift exactly once, at its base pin, with its type', () => {
    for (const [id, name, type, lat, lng] of LIFTS) {
      const found = ALL.filter((l) => l.id === id || l.name === name);
      expect([id, found.length]).toEqual([id, 1]);
      const l = found[0];
      expect([l.id, l.name, l.ski, l.lat, l.lng, l.lift.type]).toEqual([id, name, true, lat, lng, type]);
      expect(l.lift.osmWay === null || /^https:\/\/www\.openstreetmap\.org\/way\/\d+$/.test(l.lift.osmWay)).toBe(true);
    }
    expect(ALL.filter((l) => l.lift).map((l) => l.id).sort()).toEqual(LIFTS.map(([id]) => id).sort());
    // New lifts check in within 100 m, carpets 60 m.
    for (const [id, , type] of LIFTS.filter(([id]) => id !== 'town-lift-plaza')) expect([id, byId(id).checkInRadiusMeters]).toEqual([id, type === 'carpet' ? 60 : 100]);
  });

  it('only names lifts that exist for each run', () => {
    const liftIds = new Set(LIFTS.map(([id]) => id));
    for (const r of ALL.filter((l) => l.skiRun)) for (const id of r.skiRun.lifts) expect([r.id, liftIds.has(id)]).toEqual([r.id, true]);
  });

  it('keeps Homerun as one place, with Upper Homerun and Lower Home Run as its sections', () => {
    expect(ALL.filter((l) => /upper homerun|lower home ?run/i.test(l.name))).toEqual([]);
    const h = byId('homerun-park-city');
    expect(h.skiRun.sections.map((s) => s.name)).toEqual(['Upper Homerun', 'Lower Home Run']);
    expect(h.facts.some((f) => /writes Homerun as Home Run/.test(f))).toBe(true);
    expect(h.skiRun.guidePlan).toEqual([
      { level: 'beginner', step: 2, section: 'Lower Home Run' },
      { level: 'beginner', step: 5, section: 'Upper Homerun' },
      { level: 'intermediate', step: 5, section: 'Upper Homerun' },
    ]);
  });

  it('puts every step of the three five-run plans on a run, with a guide fact saying so', () => {
    const steps = {};
    for (const r of ALL.filter((l) => l.skiRun?.guidePlan))
      for (const { level, step } of r.skiRun.guidePlan) (steps[`${level} ${step}`] ||= []).push(r.id);
    expect(steps).toEqual({
      'beginner 1': ['turtle-trail-park-city'],
      'beginner 2': ['homerun-park-city'],
      'beginner 3': ['bonanza-run-park-city', 'bonanza-access-park-city'],
      'beginner 4': ['shortline-park-city', 'flat-iron-park-city'],
      'beginner 5': ['homerun-park-city'],
      'intermediate 1': ['jonesys-park-city'],
      'intermediate 2': ['muckers-park-city'],
      'intermediate 3': ['powder-monkey-park-city'],
      'intermediate 4': ['mid-mountain-meadows-park-city'],
      'intermediate 5': ['homerun-park-city'],
      'advanced 1': ['waterfall-park-city'],
      'advanced 2': ['mcconkeys-bowl-park-city'],
      'advanced 3': ['blueslip-bowl-park-city'],
      'advanced 4': ['black-forest-park-city'],
      'advanced 5': ['tycoon-park-city', 'belmont-park-city'],
    });
    for (const r of ALL.filter((l) => l.skiRun?.guidePlan))
      for (const { level, step } of r.skiRun.guidePlan) {
        const said = r.facts.some((f) => r.factSources[f] === SKI_GUIDE && f.includes(`step ${step} of`) && new RegExp(`\\b${level}\\b`).test(f));
        expect([r.id, level, step, said]).toEqual([r.id, level, step, true]);
      }
  });

  it("names each run's difficulty in its summary", () => {
    for (const r of ALL.filter((l) => l.skiRun)) expect([r.id, levelWords[r.skiRun.level].test(r.summary)]).toEqual([r.id, true]);
  });

  // The guide says Miners Camp and Mid-Mountain Lodge are on skis only with
  // no road access; no source says so for Red Pine Lodge (non-skiers ride
  // the gondola up) or Summit House, so their summaries say only how to get
  // there.
  it('says plainly how the mountain lodges are reached, and no road access only where the guide says so', () => {
    for (const id of LODGES) {
      const l = byId(id);
      expect([id, l.parkCityGroup, l.skiAccess, l.checkInRadiusMeters]).toEqual([id, 'Eating', 'lift-only', 80]);
      expect([id, /\bby (?:lift|gondola)\b/.test(l.summary)]).toEqual([id, true]);
      const noRoad = ['miners-camp-park-city', 'mid-mountain-lodge-park-city'].includes(id);
      expect([id, /\bno road access\b/.test(l.summary)]).toEqual([id, noRoad]);
    }
    const hotel = byId('grand-summit-hotel-canyons');
    expect([hotel.parkCityGroup, hotel.skiAccess, hotel.checkInRadiusMeters]).toEqual(['Ski', 'ski-in-ski-out', 80]);
  });

  it('has the Quicksilver Gondola as one place, both a lift and a guide landmark', () => {
    const q = ALL.filter((l) => /quicksilver/i.test(l.name));
    expect(q.map((l) => l.id)).toEqual(['quicksilver-gondola-park-city']);
    expect([q[0].parkCityGroup, q[0].lift.type]).toEqual(['Lift', 'gondola']);
    expect(GUIDE_LANDMARKS.map(([id]) => id)).toContain('quicksilver-gondola-park-city');
  });

  it("has the guide's ten landmarks, each at its verified pin with guide facts", () => {
    for (const [id, lat, lng] of GUIDE_LANDMARKS) {
      const l = byId(id);
      expect([id, l.lat, l.lng]).toEqual([id, lat, lng]);
      expect([id, l.facts.some((f) => l.factSources[f] === SKI_GUIDE)]).toEqual([id, true]);
    }
    // Miners Camp is the mountain lodge, not Miner's Park on Main Street:
    // Miner's Park has the city guide's facts, never the ski guide's.
    const mp = byId('miners-park-park-city');
    expect(mp.facts.filter((f) => mp.factSources[f] === SKI_GUIDE)).toEqual([]);
  });

  it('gives every new and enriched place guide facts, and every run and lift 5 facts or a SHORT entry', () => {
    for (const id of [...NEW_IDS, ...ENRICHED]) {
      const l = byId(id);
      expect([id, l.facts.filter((f) => l.factSources[f] === SKI_GUIDE).length > 0]).toEqual([id, true]);
    }
    for (const l of ALL.filter((p) => p.skiRun || p.lift)) expect([l.id, l.facts.length >= 5 || SHORT_SKI[l.id] === l.facts.length]).toEqual([l.id, true]);
    // Guide facts come first.
    for (const id of NEW_IDS) {
      const l = byId(id);
      const firstWeb = l.facts.findIndex((f) => l.factSources[f] !== SKI_GUIDE);
      const lastGuide = l.facts.map((f) => l.factSources[f]).lastIndexOf(SKI_GUIDE);
      expect([id, firstWeb === -1 || lastGuide < firstWeb]).toEqual([id, true]);
    }
  });

  it("carries none of the dated guide's day-specific status", () => {
    const bad = [];
    const lines = (l, onlyGuide) => [
      ...(onlyGuide ? [] : [l.summary, l.tip]),
      ...l.facts.filter((f) => !onlyGuide || l.factSources[f] === SKI_GUIDE),
    ];
    for (const l of ALL) {
      const isNew = NEW_IDS.includes(l.id) || CITY_GUIDE_IDS.includes(l.id);
      for (const s of lines(l, !isNew)) if (s && DATED.test(s)) bad.push(`${l.id}: ${s}`);
    }
    expect(bad).toEqual([]);
    // The rule catches the guide's own status lines.
    for (const s of ['Open since Nov 25', 'Opened Dec 7', 'Opens Dec 16', 'Reopened 9:09 AM Dec 11', 'Not running today', "Today's groomers' pick", '8 in. of new snow', '19 lifts and 64 trails open', 'scheduled 7 AM-6 PM'])
      expect([s, DATED.test(s)]).toEqual([s, true]);
    expect(DATED.test('McPolin Farm is a stop for photos and a walk in the open space.')).toBe(false);
    expect(DATED.test('the ski school when the resort opened in 1963.')).toBe(false);
  });

  it('flags the derived and unverified points and names', () => {
    expect(ALL.filter((l) => l.skiRun?.flag || l.lift?.flag).map((l) => l.id).sort()).toEqual([...FLAGGED].sort());
  });

  it('credits every stored photo and lists every new place with none as photoless', () => {
    for (const id of [...NEW_IDS, ...ENRICHED, ...CITY_GUIDE_IDS]) {
      const l = byId(id);
      const key = `catalog:park-city:${id}`;
      if (l.images.length) {
        expect([id, PHOTOLESS[key]]).toEqual([id, undefined]);
        for (const url of l.images) expect([id, IMAGE_CREDITS[url]?.pageUrl]).toEqual([id, expect.stringMatching(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)]);
      } else expect([id, typeof PHOTOLESS[key]]).toEqual([id, 'string']);
    }
  });

  it('fans apart the guide places that share one pin on the map', () => {
    const out = fanOutPins(ALL.map((l) => ({ id: l.id, lat: l.lat, lng: l.lng })));
    for (const group of [
      ['bonanza-run-park-city', 'jonesys-park-city'],
      ['bonanza-access-park-city', 'bonanza-express-park-city'],
      ['muckers-park-city', 'belmont-park-city'],
      ['powder-monkey-park-city', 'tycoon-park-city'],
      ['mellow-moose-canyons', 'mainline-canyons'],
      ['first-time-run-park-city', 'first-time-lift-park-city', 'tommyknocker-carpet-park-city'],
      ['park-city-mountain-village', 'payday-express-park-city'],
      ['canyons-village-park-city', 'canyons-village-skyway'],
    ]) {
      const spots = group.map((id) => out.get(id));
      expect([group, spots.every(Boolean)]).toEqual([group, true]);
      expect([group, new Set(spots.map(String)).size]).toEqual([group, group.length]);
    }
  });

  // Missions (scripts/missions/parkcity.json, applied by
  // scripts/apply-parkcity-missions.mjs).
  it('gives every new and enriched place a mission, photo for runs and lifts', () => {
    const want = [...NEW_IDS, ...ENRICHED, ...CITY_GUIDE_IDS];
    expect(Object.keys(AUTHORED).sort()).toEqual([...want].sort());
    for (const id of want) {
      const m = byId(id).mission;
      expect([id, ['trivia', 'photo'].includes(m?.type), typeof m?.text]).toEqual([id, true, 'string']);
      // The app finds it the same way the server does.
      expect([id, getLandmark('park-city', id)?.mission]).toEqual([id, m]);
    }
    // Runs and lifts are photo missions, except the two that are also
    // guide landmarks or enriched places (Quicksilver Gondola, Town Lift).
    for (const l of ALL.filter((p) => (p.skiRun || p.lift) && !['quicksilver-gondola-park-city', 'town-lift-plaza'].includes(p.id)))
      expect([l.id, l.mission.type]).toEqual([l.id, 'photo']);
    const photos = want.filter((id) => byId(id).mission.type === 'photo').map((id) => byId(id).mission.text.toLowerCase());
    expect(new Set(photos).size).toBe(photos.length);
    // Second person copy: no dashes, no dated status, no prices.
    const copy = JSON.stringify(want.map((id) => byId(id).mission));
    expect(copy).not.toMatch(/[\u2013\u2014]/);
    expect(copy).not.toMatch(/\btoday\b|\b(?:re)?open|\$\d/i);
  });

  it('keeps trivia answers server-side only, never in client data', () => {
    const trivia = [...NEW_IDS, ...ENRICHED, ...CITY_GUIDE_IDS].filter((id) => byId(id).mission.type === 'trivia');
    expect(trivia.length).toBeGreaterThan(0);
    for (const id of trivia) {
      const l = byId(id);
      const m = l.mission;
      const a = AUTHORED[id];
      expect([id, m.options.length, new Set(m.options).size]).toEqual([id, 4, 4]);
      expect([id, 'answer' in m, 'fact' in m]).toEqual([id, false, false]);
      const right = TRIVIA_ANSWERS[id];
      expect([id, Number.isInteger(right) && right >= 0 && right < 4]).toEqual([id, true]);
      expect([id, m.options[right]]).toEqual([id, a.options[a.answer]]);
      // The answer is one of the place's own facts, and the mission cites it.
      expect([id, l.facts.includes(a.fact), m.source]).toEqual([id, true, l.factSources[a.fact]]);
      expect([id, m.source]).toEqual([id, expect.stringMatching(/^https:\/\//)]);
    }
    // No Park City answer collides with (or is overridden by) another region's.
    for (const id of Object.keys(PARK_CITY_TRIVIA_ANSWERS)) expect([id, id in MIAMI_TRIVIA_ANSWERS, TRIVIA_ANSWERS[id]]).toEqual([id, false, PARK_CITY_TRIVIA_ANSWERS[id]]);
    // Nothing that ships to the app carries an answer index.
    expect(JSON.stringify(ALL)).not.toMatch(/"answer"|"fact":/);
  });
});
