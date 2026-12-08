import { describe, it, expect } from 'vitest';
import { PICKABLE_REGIONS } from '../data/regions.js';
import { countryCodeFor, regionForCityRequest } from './cityArrival.js';

const austin = { id: 'austin', name: 'Austin', city: 'Austin', state: 'Texas', country: 'USA', tagline: 'Live music & breakfast tacos', landmarks: [] };
const paris = { id: 'paris', name: 'Paris', city: 'Paris', country: 'France', tagline: 'Cafés', landmarks: [] };

describe('regionForCityRequest', () => {
  it('matches a city by its name, accents and case aside, in the same country', () => {
    expect(regionForCityRequest({ cityLabel: 'Austin, Texas', cityKey: 'austin-us' }, [paris, austin])?.id).toBe('austin');
    expect(regionForCityRequest({ cityLabel: 'PARÍS', cityKey: 'paris-fr' }, [paris, austin])?.id).toBe('paris');
    expect(regionForCityRequest({ cityLabel: 'Paris, Texas', cityKey: 'paris-us' }, [paris, austin])).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'Austin', cityKey: 'austin' }, [austin])?.id).toBe('austin');
  });

  it('finds today\'s regions by their other names, never by a typo or a tagline word', () => {
    expect(regionForCityRequest({ cityLabel: 'Coral Gables, Florida', cityKey: 'coral-gables-us' })?.id).toBe('miami');
    expect(regionForCityRequest({ cityLabel: 'Monza', cityKey: 'monza-it' })?.id).toBe('milan');
    expect(regionForCityRequest({ cityLabel: 'Como', cityKey: 'como-it' })?.id).toBe('lake-como');
    // The app's fuzzy city search finds these; a "your city was added" must not.
    for (const [cityLabel, cityKey] of [['Rome', 'rome-it'], ['Wayne', 'wayne-us'], ['Coral Springs', 'coral-springs-us'], ['Austin', 'austin-us'], ['York', 'york-gb'], ['', 'x']]) {
      expect(regionForCityRequest({ cityLabel, cityKey }), cityLabel).toBeNull();
    }
  });

  it('matches whole names or the alias table only, never part of a name', () => {
    expect(regionForCityRequest({ cityLabel: 'York, PA', cityKey: 'york-us' })).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'York', cityKey: 'york' })).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'Como', cityKey: 'como-it' })?.id).toBe('lake-como');
    expect(regionForCityRequest({ cityLabel: 'Como, Mississippi', cityKey: 'como-us' })).toBeNull(); // the alias keeps the country check
    expect(regionForCityRequest({ cityLabel: 'New York', cityKey: 'new-york-us' })?.id).toBe('nyc');
    expect(regionForCityRequest({ cityLabel: 'New York City, New York', cityKey: 'new-york-city-us' })?.id).toBe('nyc');
    expect(regionForCityRequest({ cityLabel: 'Lorenzo', cityKey: 'lorenzo-es' })).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'Frankfurt am Main, Hesse', cityKey: 'frankfurt-am-main-de' })?.id).toBe('frankfurt');
  });

  it('a US region needs its state when the label names one', () => {
    expect(regionForCityRequest({ cityLabel: 'Miami, OK, USA', cityKey: 'miami-us' })).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'Philadelphia, MS, USA', cityKey: 'philadelphia-us' })).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'Miami, Oklahoma', cityKey: 'miami-us' })).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'Miami, FL, USA', cityKey: 'miami-us' })?.id).toBe('miami');
    expect(regionForCityRequest({ cityLabel: 'Miami, Florida', cityKey: 'miami-us' })?.id).toBe('miami');
    expect(regionForCityRequest({ cityLabel: 'Philadelphia, PA, USA', cityKey: 'philadelphia-us' })?.id).toBe('philly');
    // No state in the label (or just the country): as before.
    expect(regionForCityRequest({ cityLabel: 'Miami', cityKey: 'miami-us' })?.id).toBe('miami');
    expect(regionForCityRequest({ cityLabel: 'Miami, USA', cityKey: 'miami-us' })?.id).toBe('miami');
    // Not US: the second part isn't checked.
    expect(regionForCityRequest({ cityLabel: 'Milan, Metropolitan City of Milan, Italy', cityKey: 'milan-it' })?.id).toBe('milan');
  });

  it('reads every pickable region\'s country as a 2-letter code, so none skips the country check', () => {
    for (const r of PICKABLE_REGIONS) expect(countryCodeFor(r.country), r.id).toMatch(/^[a-z]{2}$/);
  });

  it('returns null, never throws, with nothing to go on', () => {
    expect(regionForCityRequest()).toBeNull();
    expect(regionForCityRequest({})).toBeNull();
    expect(regionForCityRequest({ cityLabel: '  ,Texas' })).toBeNull();
    expect(regionForCityRequest({ cityLabel: 'Austin' }, [])).toBeNull();
  });
});
