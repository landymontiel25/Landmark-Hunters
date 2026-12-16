import { describe, it, expect, vi } from 'vitest';
import {
  PLAN_CITIES,
  categoriesFor,
  recommendedLandmarks,
  buildSchedule,
  planSummary,
  saveTripToItinerary,
  buildTrip,
  tripName,
  isNearTrip,
  nextStartTime,
  durationLabel,
  cityCover,
  planCityFor,
  planStops,
} from './planBuilder';
import { ALL_LANDMARKS } from '../data/regions';
import { CITIES } from '../screens/officialOnboardingSteps';

const IMG = 'https://example.com/a.jpg';
const MIAMI = CITIES.find((c) => c.id === 'miami');
const PHILLY = CITIES.find((c) => c.id === 'philly');

const L = (id, extra) => ({ id, name: id, regionId: 'miami', lat: 25.77, lng: -80.19, popularity: 5, typicalMinutes: 60, images: [IMG], categories: ['food'], ...extra });

const FIXTURE = [
  L('cafe', { popularity: 9, categories: ['food'] }),
  L('park', { popularity: 8, categories: ['parks-nature'] }),
  L('museum', { popularity: 7, categories: ['history-culture'] }),
  L('bar', { popularity: 6, categories: ['local-life'] }),
  L('nophoto', { popularity: 9, images: [], categories: ['food'] }),
  L('airport', { popularity: 10, categories: ['airports'] }),
  L('nyc-deli', { regionId: 'nyc', popularity: 10, categories: ['food'] }),
  L('villa', { regionId: 'villanova', popularity: 4, categories: ['food'] }),
  L('philly-park', { regionId: 'philly', popularity: 6, categories: ['parks-nature'] }),
];

describe('PLAN_CITIES', () => {
  it('are the onboarding city list, in order', () => {
    expect(PLAN_CITIES.map((c) => c.label)).toEqual(['Miami', 'Villanova / Philly', 'Milan / Monza', 'Lake Como', 'Abacos', 'Park City']);
    expect(PLAN_CITIES).toBe(CITIES);
  });

  it('planCityFor maps a region to the listed city that covers it, else its own city', () => {
    expect(planCityFor('villanova').id).toBe('philly');
    expect(planCityFor('nyc').regions).toEqual(['nyc']);
    expect(planCityFor('nowhere')).toBeNull();
  });
});

describe('categoriesFor', () => {
  it('only lists pickable categories that have places in the city', () => {
    const ids = categoriesFor(MIAMI, FIXTURE).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['food', 'parks-nature', 'history-culture', 'local-life']));
    expect(ids).not.toContain('airports');
    expect(categoriesFor(PHILLY, FIXTURE).map((c) => c.id).sort()).toEqual(['food', 'parks-nature']);
    expect(categoriesFor(null, FIXTURE)).toEqual([]);
  });
});

describe('recommendedLandmarks', () => {
  it('keeps only places in the city whose categories match the picks', () => {
    const ids = recommendedLandmarks(MIAMI, ['food'], { landmarks: FIXTURE }).map((l) => l.id);
    expect(ids.sort()).toEqual(['cafe', 'nophoto']);
    const philly = recommendedLandmarks(PHILLY, ['food', 'parks-nature'], { landmarks: FIXTURE }).map((l) => l.id);
    expect(philly.sort()).toEqual(['philly-park', 'villa']);
  });

  it('ranks by popularity, a photo breaking ties, and spreads the categories', () => {
    const ids = recommendedLandmarks(MIAMI, ['food', 'parks-nature', 'history-culture'], { landmarks: FIXTURE }).map((l) => l.id);
    expect(ids[0]).toBe('cafe');
    // A second food place right after the first pays the repeat cost.
    expect(ids[1]).toBe('park');
    expect(ids.indexOf('cafe')).toBeLessThan(ids.indexOf('nophoto'));
  });

  it('honors the limit and returns nothing without categories', () => {
    expect(recommendedLandmarks(MIAMI, ['food', 'parks-nature', 'history-culture', 'local-life'], { landmarks: FIXTURE, limit: 2 })).toHaveLength(2);
    expect(recommendedLandmarks(MIAMI, [], { landmarks: FIXTURE })).toEqual([]);
  });

  it('never offers a place closed for good, nor uses one as a city cover', () => {
    const withClosed = [L('gone', { popularity: 10, permanentlyClosed: true }), ...FIXTURE];
    const ids = recommendedLandmarks(MIAMI, ['food'], { landmarks: withClosed, limit: Infinity }).map((l) => l.id);
    expect(ids).not.toContain('gone');
    expect(ids).toContain('cafe');
    expect(cityCover(MIAMI, withClosed).id).not.toBe('gone');
    const real = recommendedLandmarks(planCityFor('miami'), ['food'], { limit: Infinity }).map((l) => l.id);
    expect(real).not.toContain('time-out-market-miami');
  });

  it('with no limit (the pick step) lists every match, the ranked top first', () => {
    const miami = planCityFor('miami');
    const cats = categoriesFor(miami).map((c) => c.id);
    const top = recommendedLandmarks(miami, cats).map((l) => l.id);
    const all = recommendedLandmarks(miami, cats, { limit: Infinity }).map((l) => l.id);
    expect(top).toHaveLength(12);
    expect(all.length).toBeGreaterThan(12);
    expect(all.slice(0, 12)).toEqual(top);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('cityCover', () => {
  it('is the most popular place with a photo, else the most popular place, never an airport', () => {
    expect(cityCover(MIAMI, FIXTURE).id).toBe('cafe');
    const none = FIXTURE.map((l) => ({ ...l, images: [] }));
    expect(cityCover(MIAMI, none).id).toBe('cafe');
    expect(cityCover(CITIES.find((c) => c.id === 'abacos'), FIXTURE)).toBeNull();
  });
});

describe('nextStartTime', () => {
  it('starts at the next half hour during the day', () => {
    expect(nextStartTime(new Date(2026, 11, 6, 10, 10)).getMinutes()).toBe(30);
    const top = nextStartTime(new Date(2026, 11, 6, 10, 40));
    expect([top.getHours(), top.getMinutes()]).toEqual([11, 0]);
  });

  it('starts at 9:00 AM the next day after 3 PM', () => {
    const t = nextStartTime(new Date(2026, 11, 6, 15, 30));
    expect([t.getDate(), t.getHours(), t.getMinutes()]).toEqual([7, 9, 0]);
  });

  it('never starts before 9:00 AM', () => {
    const t = nextStartTime(new Date(2026, 11, 6, 2, 0));
    expect([t.getDate(), t.getHours(), t.getMinutes()]).toEqual([6, 9, 0]);
  });
});

describe('buildSchedule', () => {
  const startAt = new Date(2026, 11, 7, 9, 0);
  const stops = [
    { id: 'a', lat: 25.77, lng: -80.19, typicalMinutes: 90 },
    { id: 'b', lat: 25.775, lng: -80.19, typicalMinutes: 45 },
    { id: 'c', lat: 25.775, lng: -80.19, typicalMinutes: 30 },
  ];

  it('times each stop after the last visit plus the travel to it', () => {
    const s = buildSchedule(stops, { startAt });
    expect(s.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(s[0]).toMatchObject({ startLabel: '9:00 AM', minutes: 90, travelMinutesFromPrev: 0 });
    expect(s[0].start).toBe(startAt.toISOString());
    expect(s[1].travelMinutesFromPrev).toBeGreaterThan(0);
    // 10:30 plus the walk, rounded up to the next 5 minutes.
    expect(s[1].startLabel).toMatch(/^10:(3[5-9]|4\d) AM$/);
    expect(new Date(s[1].start).getMinutes() % 5).toBe(0);
    expect(s[2].travelMinutesFromPrev).toBe(1);
  });

  it('labels afternoon times with PM and 12 as noon hour', () => {
    const s = buildSchedule([{ id: 'x', lat: 0, lng: 0, typicalMinutes: 30 }], { startAt: new Date(2026, 11, 7, 12, 30) });
    expect(s[0].startLabel).toBe('12:30 PM');
    const t = buildSchedule([{ id: 'x', lat: 0, lng: 0, typicalMinutes: 30 }], { startAt: new Date(2026, 11, 7, 14, 5) });
    expect(t[0].startLabel).toBe('2:05 PM');
  });

  it('is empty without stops', () => {
    expect(buildSchedule([], { startAt })).toEqual([]);
  });
});

describe('durationLabel', () => {
  it('reads minutes under an hour, half hours above', () => {
    expect(durationLabel(45)).toBe('45 min');
    expect(durationLabel(60)).toBe('1 h');
    expect(durationLabel(90)).toBe('1.5 h');
    expect(durationLabel(100)).toBe('1.5 h');
    expect(durationLabel(120)).toBe('2 h');
  });
});

describe('planSummary', () => {
  it('reads days, stops and hours', () => {
    expect(planSummary({ stops: [1, 2, 3, 4], totalMinutes: 360 })).toBe('1 day · 4 stops · ~6 hours');
    expect(planSummary({ stops: [1], totalMinutes: 60 })).toBe('1 day · 1 stop · ~1 hour');
    expect(planSummary({ stops: [1, 2], totalMinutes: 40 })).toBe('1 day · 2 stops · ~40 min');
  });
});

// Owner, 2026-12-14: a starting point you entered is stop 1, and the
// landmarks count on from 2. Waldorf Astoria Park City (Canyons Village; the
// point is approximate, it isn't a catalog place) and four real Park City
// landmarks.
describe('a start you entered (Park City)', () => {
  const WALDORF = { name: 'Waldorf Astoria Park City', lat: 40.6869, lng: -111.5478 };
  const IDS = ['the-hirsch-goldener-hirsch', 'riverhorse-on-main', 'historic-main-street-park-city', 'mcpolin-farm'];
  const picks = IDS.map((id) => ALL_LANDMARKS.find((l) => l.id === id));
  const city = planCityFor('park-city');
  const startAt = new Date(2026, 11, 14, 9, 0);

  it('orders from the start, and numbers it 1 with the landmarks from 2', () => {
    expect(picks.every(Boolean)).toBe(true);
    const trip = buildTrip({ mode: 'itinerary', city, picks, startAt, start: WALDORF });
    expect(trip.stops.map((s) => s.id)).toEqual(['mcpolin-farm', 'historic-main-street-park-city', 'riverhorse-on-main', 'the-hirsch-goldener-hirsch']);
    // trip.stops stay the landmarks; the start rides alongside.
    expect(trip.start).toMatchObject({ name: 'Waldorf Astoria Park City', lat: WALDORF.lat, lng: WALDORF.lng, startLabel: '9:00 AM' });
    const { entries, count } = planStops(trip);
    expect(entries.map((e) => `${e.n} ${e.kind === 'start' ? e.name : e.stop.name}`)).toEqual([
      '1 Waldorf Astoria Park City',
      '2 McPolin Farm',
      '3 Historic Main Street',
      '4 Riverhorse on Main',
      '5 The Hirsch, Goldener Hirsch',
    ]);
    expect(count).toBe(5);
  });

  it('times the drive from the start to the first landmark, and the total runs from leaving the start', () => {
    const trip = buildTrip({ mode: 'itinerary', city, picks, startAt, start: WALDORF });
    expect(trip.travelMode).toBe('car');
    expect(trip.schedule[0].travelMinutesFromPrev).toBeGreaterThan(0);
    const first = new Date(trip.schedule[0].start);
    expect(first.getTime()).toBeGreaterThan(startAt.getTime());
    expect(first.getMinutes() % 5).toBe(0);
    const last = trip.schedule.at(-1);
    expect(trip.totalMinutes).toBe(Math.round((new Date(last.start) - startAt) / 60000) + last.minutes);
    // Every leg (the start's one too) is on the numbered list.
    expect(planStops(trip).entries.slice(1).map((e) => e.legMinutes)).toEqual(trip.schedule.map((s) => s.travelMinutesFromPrev));
    const hours = Math.round(trip.totalMinutes / 60);
    expect(planSummary(trip)).toBe(`1 day · 5 stops · ~${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  });

  it('with no start, the numbering and the first stop are as before', () => {
    const trip = buildTrip({ mode: 'itinerary', city, picks, startAt });
    expect(trip.start).toBeNull();
    expect(trip.schedule[0]).toMatchObject({ startLabel: '9:00 AM', travelMinutesFromPrev: 0 });
    expect(planStops(trip).entries.map((e) => e.n)).toEqual([1, 2, 3, 4]);
    expect(planSummary(trip)).toMatch(/ · 4 stops · /);
  });

  it('a start more than 80 km away orders the trip but is not a stop: no trip.start, landmarks from 1, no first leg', () => {
    const home = { name: 'Home', lat: 39.9526, lng: -75.1652 };
    const trip = buildTrip({ mode: 'itinerary', city, picks, startAt, start: home });
    expect(trip.start).toBeNull();
    expect(trip.schedule[0]).toMatchObject({ startLabel: '9:00 AM', travelMinutesFromPrev: 0 });
    expect(planStops(trip).entries.map((e) => e.n)).toEqual([1, 2, 3, 4]);
    expect(planSummary(trip)).toMatch(/ · 4 stops · /);
    const plain = buildTrip({ mode: 'itinerary', city, picks, startAt });
    expect(trip.totalMinutes).toBeLessThan(12 * 60);
    expect(trip.stops).toHaveLength(plain.stops.length);
  });

  const actionsFor = (state = {}) => ({ trip: { byRegion: {}, placesByRegion: {}, ...state }, setRegionSelection: vi.fn(), renameItinerary: vi.fn(), updateTrip: vi.fn() });

  it('saving the trip saves its start for its own city only, never the shared start', () => {
    const trip = buildTrip({ mode: 'itinerary', city, picks, startAt, start: WALDORF });
    const miami = { name: 'Miami hotel', lat: 25.77, lng: -80.19 };
    const actions = actionsFor({ startsByRegion: { miami } });
    saveTripToItinerary(actions, trip);
    expect(actions.updateTrip).toHaveBeenCalledTimes(1);
    expect(actions.updateTrip).toHaveBeenCalledWith({
      startsByRegion: { miami, 'park-city': { name: 'Waldorf Astoria Park City', lat: WALDORF.lat, lng: WALDORF.lng } },
    });
    expect(actions.setRegionSelection).toHaveBeenCalledWith('park-city', trip.stops.map((s) => s.id));
  });

  it('with no start entered (or only a location fix, or a far start), the city is marked as having none', () => {
    for (const trip of [
      buildTrip({ mode: 'itinerary', city, picks, startAt }),
      buildTrip({ mode: 'itinerary', city, picks, startAt, origin: WALDORF }),
      buildTrip({ mode: 'itinerary', city, picks, startAt, start: { name: 'Home', lat: 39.9526, lng: -75.1652 } }),
    ]) {
      const actions = actionsFor();
      saveTripToItinerary(actions, trip);
      expect(actions.updateTrip).toHaveBeenCalledWith({ startsByRegion: { 'park-city': null } });
    }
  });

  it('a trip with no start added to a city that already has a planned start keeps that start', () => {
    const had = { name: 'Waldorf Astoria Park City', ...WALDORF };
    const actions = actionsFor({ startsByRegion: { 'park-city': had } });
    saveTripToItinerary(actions, buildTrip({ mode: 'itinerary', city, picks, startAt }));
    expect(actions.updateTrip).toHaveBeenCalledWith({ startsByRegion: { 'park-city': had } });
  });

  it('a location fix (origin) orders the trip but is not a numbered stop', () => {
    const trip = buildTrip({ mode: 'itinerary', city, picks, startAt, origin: WALDORF });
    expect(trip.start).toBeNull();
    expect(trip.stops[0].id).toBe('mcpolin-farm');
    expect(planStops(trip).count).toBe(4);
  });
});

describe('tripName', () => {
  it('is just the city in every mode (owner, 2026-12-16)', () => {
    expect(tripName('onboarding', 'Park City')).toBe('Park City');
    expect(tripName('lab', 'Miami')).toBe('Miami');
    expect(tripName('itinerary', 'Miami')).toBe('Miami');
  });
});

describe('buildTrip', () => {
  const picks = [
    L('far', { popularity: 3, lat: 25.9, lng: -80.19 }),
    L('top', { popularity: 9, lat: 25.77, lng: -80.19 }),
    L('near', { popularity: 4, lat: 25.78, lng: -80.19 }),
  ];

  it('starts at the most popular pick and goes nearest first', () => {
    const trip = buildTrip({ mode: 'onboarding', city: MIAMI, categoryIds: ['food'], picks, startAt: new Date(2026, 11, 7, 9, 0) });
    expect(trip.stops.map((s) => s.id)).toEqual(['top', 'near', 'far']);
    expect(trip).toMatchObject({ cityId: 'miami', regionId: 'miami', cityLabel: 'Miami', name: 'Miami', categoryIds: ['food'] });
    expect(trip.stops[0]).toEqual({ id: 'top', regionId: 'miami', name: 'top', lat: 25.77, lng: -80.19, image: IMG, typicalMinutes: 60 });
    expect(trip.schedule.map((s) => s.id)).toEqual(['top', 'near', 'far']);
    const last = trip.schedule[2];
    const end = (new Date(last.start) - new Date(trip.schedule[0].start)) / 60000 + last.minutes;
    expect(trip.totalMinutes).toBe(end);
  });

  it('without an origin, ignores where you are: the most popular pick still comes first', () => {
    const at = new Date(2026, 11, 7, 9, 0);
    const none = buildTrip({ mode: 'onboarding', city: MIAMI, picks, startAt: at });
    expect(none.stops.map((s) => s.id)).toEqual(['top', 'near', 'far']);
    // A missing or half-filled origin is the same as none.
    expect(buildTrip({ mode: 'onboarding', city: MIAMI, picks, startAt: at, origin: null }).stops).toEqual(none.stops);
    expect(buildTrip({ mode: 'onboarding', city: MIAMI, picks, startAt: at, origin: { lat: 26 } }).stops).toEqual(none.stops);
  });

  it('with an origin, starts at the pick nearest it and goes nearest next, with the same schedule math', () => {
    const at = new Date(2026, 11, 7, 9, 0);
    const trip = buildTrip({ mode: 'onboarding', city: MIAMI, picks, startAt: at, origin: { lat: 25.95, lng: -80.19 } });
    expect(trip.stops.map((s) => s.id)).toEqual(['far', 'near', 'top']);
    expect(trip.schedule.map((s) => s.id)).toEqual(['far', 'near', 'top']);
    // The first stop starts at the start time: no leg from the origin.
    expect(trip.schedule[0]).toMatchObject({ start: at.toISOString(), travelMinutesFromPrev: 0 });
    expect(trip.regionId).toBe('miami');
    // Near the middle pick: it leads.
    const mid = buildTrip({ mode: 'onboarding', city: MIAMI, picks, startAt: at, origin: { lat: 25.781, lng: -80.19 } });
    expect(mid.stops[0].id).toBe('near');
  });

  it('a fix counts as near the trip only within 50 km of a pick', () => {
    expect(isNearTrip({ lat: 25.95, lng: -80.19 }, picks)).toBe(true);
    // Philadelphia, planning Miami.
    expect(isNearTrip({ lat: 39.9526, lng: -75.1652 }, picks)).toBe(false);
    // About 60 km north of the farthest pick.
    expect(isNearTrip({ lat: 26.44, lng: -80.19 }, picks)).toBe(false);
    expect(isNearTrip(null, picks)).toBe(false);
    expect(isNearTrip({ lat: 25.9, lng: -80.19 }, [])).toBe(false);
  });

  it('names an itinerary trip after the city', () => {
    expect(buildTrip({ mode: 'itinerary', city: MIAMI, categoryIds: [], picks }).name).toBe('Miami');
  });
});

describe('saveTripToItinerary', () => {
  it('keeps an existing itinerary: its stops stay in order, new ones go on the end, the name stays', () => {
    const actions = {
      trip: { byRegion: { miami: ['A', 'B'] }, placesByRegion: {}, itineraryNames: { miami: 'Beach week' } },
      setRegionSelection: vi.fn(),
      renameItinerary: vi.fn(),
    };
    const trip = { regionId: 'miami', name: 'Miami', stops: [{ id: 'B', regionId: 'miami' }, { id: 'C', regionId: 'miami' }] };
    expect(saveTripToItinerary(actions, trip)).toBe('miami');
    expect(actions.setRegionSelection).toHaveBeenCalledWith('miami', ['A', 'B', 'C']);
    expect(actions.renameItinerary).not.toHaveBeenCalled();
  });

  it('an empty city gets the trip order and no stored name: the city name is automatic', () => {
    const actions = { trip: { byRegion: { nyc: ['x'] }, placesByRegion: {}, itineraryNames: {} }, setRegionSelection: vi.fn(), renameItinerary: vi.fn() };
    const trip = { regionId: 'miami', name: 'Miami', stops: [{ id: 'C', regionId: 'miami' }, { id: 'B', regionId: 'miami' }] };
    saveTripToItinerary(actions, trip);
    expect(actions.setRegionSelection).toHaveBeenCalledWith('miami', ['C', 'B']);
    expect(actions.renameItinerary).toHaveBeenCalledWith('miami', '');
  });

  it('an empty city keeps a trip name that is not the automatic one', () => {
    const actions = { trip: { byRegion: {}, placesByRegion: {}, itineraryNames: {} }, setRegionSelection: vi.fn(), renameItinerary: vi.fn() };
    const trip = { regionId: 'miami', name: 'Beach week', stops: [{ id: 'C', regionId: 'miami' }] };
    saveTripToItinerary(actions, trip);
    expect(actions.renameItinerary).toHaveBeenCalledWith('miami', 'Beach week');
  });

  it('merges each city of a two-city trip on its own', () => {
    const actions = { trip: { byRegion: { villanova: ['v0'] }, placesByRegion: {}, itineraryNames: {} }, setRegionSelection: vi.fn(), renameItinerary: vi.fn() };
    const trip = { regionId: 'philly', name: 'Villanova / Philly', stops: [{ id: 'p1', regionId: 'philly' }, { id: 'v1', regionId: 'villanova' }] };
    saveTripToItinerary(actions, trip);
    expect(actions.setRegionSelection.mock.calls).toEqual([
      ['villanova', ['v0', 'v1']],
      ['philly', ['p1']],
    ]);
    expect(actions.renameItinerary.mock.calls).toEqual([['philly', '']]);
  });

  it('sets the stops in order and leaves the automatic name unstored', () => {
    const actions = { setRegionSelection: vi.fn(), renameItinerary: vi.fn() };
    const trip = { regionId: 'miami', name: 'Miami', stops: [{ id: 'b', regionId: 'miami' }, { id: 'a', regionId: 'miami' }] };
    expect(saveTripToItinerary(actions, trip)).toBe('miami');
    expect(actions.setRegionSelection).toHaveBeenCalledWith('miami', ['b', 'a']);
    expect(actions.renameItinerary).toHaveBeenCalledWith('miami', '');
  });

  it('splits a trip over two app cities, the main city last so it ends up active', () => {
    const actions = { setRegionSelection: vi.fn(), renameItinerary: vi.fn() };
    const trip = { regionId: 'philly', name: 'Villanova / Philly', stops: [{ id: 'p1', regionId: 'philly' }, { id: 'v1', regionId: 'villanova' }, { id: 'p2', regionId: 'philly' }] };
    expect(saveTripToItinerary(actions, trip)).toBe('philly');
    expect(actions.setRegionSelection.mock.calls).toEqual([
      ['villanova', ['v1']],
      ['philly', ['p1', 'p2']],
    ]);
    expect(actions.renameItinerary).toHaveBeenCalledWith('philly', '');
    expect(actions.renameItinerary).toHaveBeenCalledWith('villanova', '');
  });
});
