import { describe, expect, it } from 'vitest';
import { getRegion } from '../data/regions';
import { tripName } from './planBuilder';
import { allTripLabels, autoTripName, autoTripNameFor, disambiguateTripNames, groupTripName, isAutoTripName, migrateItineraryNames } from './tripNames';

describe('autoTripName', () => {
  it('is the city', () => {
    expect(autoTripName(getRegion('park-city'))).toBe('Park City');
    expect(autoTripNameFor('villanova')).toBe('Villanova');
    expect(autoTripNameFor('nyc')).toBe('New York');
  });

  it('is the state for a region with no city (a state-wide or island region)', () => {
    expect(autoTripName({ id: 'keys', name: 'Florida Keys', city: '', state: 'Florida' })).toBe('Florida');
    expect(autoTripName({ id: 'x', name: 'Somewhere' })).toBe('Somewhere');
  });

  it('keeps the worldwide Formula 1 catalog its name, not "Worldwide"', () => {
    expect(autoTripNameFor('f1-circuits')).toBe('Formula 1 Circuits');
  });

  it('is a city label as it is, and empty for nothing', () => {
    expect(autoTripName(' Villanova / Philly ')).toBe('Villanova / Philly');
    expect(autoTripName(null)).toBe('');
    expect(autoTripNameFor('nowhere')).toBe('');
  });

  it('is what the planner names a trip', () => {
    expect(tripName('onboarding', 'Park City')).toBe('Park City');
    expect(tripName('itinerary', 'Park City')).toBe('Park City');
  });
});

describe('isAutoTripName', () => {
  it.each([
    'Your First Trip · Park City',
    'Your first trip · Park City',
    'Your First Trip · Somewhere else',
    'Park City trip',
    'Park City Trip',
    'Park City',
    '',
  ])('"%s" for Park City is app-made', (name) => {
    expect(isAutoTripName(name, 'park-city')).toBe(true);
  });

  it('knows the old names of a region whose city and name differ, and its planner card', () => {
    expect(isAutoTripName('Villanova University Trip', 'villanova')).toBe(true);
    expect(isAutoTripName('Villanova / Philly trip', 'philly')).toBe(true);
    expect(isAutoTripName('Philadelphia', 'philly')).toBe(true);
  });

  it.each(['Ski weekend with Dad', 'Utah', 'Miami trip', 'Your First Trip'])('"%s" for Park City is yours', (name) => {
    expect(isAutoTripName(name, 'park-city')).toBe(false);
  });
});

describe('migrateItineraryNames', () => {
  it('drops app-made names so they show the city, and keeps your renames', () => {
    const names = {
      'park-city': 'Your First Trip · Park City',
      miami: 'Miami trip',
      philly: 'Ski weekend with Dad',
      villanova: 'Villanova University',
    };
    expect(migrateItineraryNames(names)).toEqual({ philly: 'Ski weekend with Dad' });
  });

  it('gives an empty itinerary, which exists only by its name, the new automatic name', () => {
    const names = { 'park-city': 'Your First Trip · Park City', miami: 'Miami Trip', nyc: 'Big Apple' };
    const hasContent = (r) => r === 'miami';
    expect(migrateItineraryNames(names, hasContent)).toEqual({ 'park-city': 'Park City', nyc: 'Big Apple' });
  });

  it('is safe on nothing', () => {
    expect(migrateItineraryNames(undefined)).toEqual({});
  });
});

describe('groupTripName', () => {
  it('shows an app-made group name as the city and keeps a name you gave', () => {
    expect(groupTripName({ name: 'Park City Trip', regionId: 'park-city' })).toBe('Park City');
    expect(groupTripName({ name: 'Your First Trip · Park City', regionId: 'park-city' })).toBe('Park City');
    expect(groupTripName({ name: 'Ski weekend with Dad', regionId: 'park-city' })).toBe('Ski weekend with Dad');
  });
});

describe('disambiguateTripNames', () => {
  const dec = (day) => new Date(2026, 11, day, 12);

  it('leaves names that are already different alone', () => {
    const out = disambiguateTripNames([
      { key: 'a', name: 'Park City', date: dec(16) },
      { key: 'b', name: 'Miami', date: dec(16) },
    ]);
    expect([...out.values()]).toEqual(['Park City', 'Miami']);
  });

  it('adds the date to two trips with the same name', () => {
    const out = disambiguateTripNames([
      { key: 'g1', name: 'Park City', date: dec(16) },
      { key: 'g2', name: 'Park City', date: { seconds: dec(20).getTime() / 1000 } },
    ]);
    expect(out.get('g1')).toBe('Park City · Dec 16');
    expect(out.get('g2')).toBe('Park City · Dec 20');
  });

  it('a solo trip (no date) keeps the plain name next to a dated group trip', () => {
    const out = disambiguateTripNames([
      { key: 'g:1', name: 'Park City', date: dec(16) },
      { key: 's:park-city', name: 'Park City', date: null },
    ]);
    expect(out.get('s:park-city')).toBe('Park City');
    expect(out.get('g:1')).toBe('Park City · Dec 16');
  });

  it('numbers the ones still equal, oldest first, the first left as it is', () => {
    const out = disambiguateTripNames([
      { key: 'late', name: 'Park City', date: new Date(2026, 11, 16, 18) },
      { key: 'early', name: 'Park City', date: new Date(2026, 11, 16, 9) },
      { key: 'third', name: 'park city', date: new Date(2026, 11, 16, 20) },
    ]);
    expect(out.get('early')).toBe('Park City · Dec 16');
    expect(out.get('late')).toBe('Park City · Dec 16 (2)');
    expect(out.get('third')).toBe('park city · Dec 16 (3)');
  });

  it('numbers two undated trips with the same name in list order', () => {
    const out = disambiguateTripNames([
      { key: 'a', name: 'Weekend', date: null },
      { key: 'b', name: 'Weekend' },
    ]);
    expect(out.get('a')).toBe('Weekend');
    expect(out.get('b')).toBe('Weekend (2)');
  });
});

describe('allTripLabels', () => {
  const dec = (day) => new Date(2026, 11, day, 12);
  const nameOf = (rid) => ({ 'park-city': 'Park City', miami: 'Miami' })[rid];

  it('labels every trip, solo and group together, keyed s:<region> and g:<id>', () => {
    const out = allTripLabels(['park-city', 'miami'], nameOf, [
      { id: 'a', name: 'Park City Trip', regionId: 'park-city', createdAt: { seconds: dec(16).getTime() / 1000 } },
      { id: 'b', name: 'Ski weekend', regionId: 'park-city', createdAt: dec(18) },
    ]);
    expect(Object.fromEntries(out)).toEqual({
      'g:a': 'Park City · Dec 16',
      'g:b': 'Ski weekend',
      's:park-city': 'Park City',
      's:miami': 'Miami',
    });
  });

  it('a group trip is labelled the same whichever other trips a view shows', () => {
    const groups = [
      { id: 'a', name: 'Park City', regionId: 'park-city', createdAt: dec(16) },
      { id: 'b', name: 'Park City', regionId: 'park-city', createdAt: dec(20) },
    ];
    expect(allTripLabels(['park-city'], nameOf, groups).get('g:b')).toBe('Park City · Dec 20');
  });

  it('a group trip just made (no created date yet) counts as the newest, so the others keep their labels', () => {
    const groups = [
      { id: 'new', name: 'Park City', regionId: 'park-city', createdAt: null },
      { id: 'old', name: 'Park City', regionId: 'park-city', createdAt: dec(16) },
    ];
    const out = allTripLabels(['park-city'], nameOf, groups);
    expect(out.get('s:park-city')).toBe('Park City');
    expect(out.get('g:old')).toBe('Park City · Dec 16');
    expect(out.get('g:new')).toBe('Park City (2)');
  });
});
