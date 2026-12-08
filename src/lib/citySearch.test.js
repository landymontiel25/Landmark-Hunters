import { describe, it, expect } from 'vitest';
import { PICKABLE_REGIONS } from '../data/regions';
import { planCityFor } from './planBuilder';
import { cityOptions, cityRequestFor, countryCodeFor, supportedCities, supportedCityForSuggestion } from './citySearch';

const g = (primary, secondary, placeId = `p-${primary}`) => ({ placeId, primary, secondary });

describe('the hometown city search', () => {
  it('with nothing typed, lists every supported city once, as the planner city (A to Z)', () => {
    const all = supportedCities('');
    const ids = all.map((c) => c.id);
    const expected = [...new Set(PICKABLE_REGIONS.map((r) => planCityFor(r.id).id))];
    expect([...ids].sort()).toEqual([...expected].sort());
    expect(new Set(ids).size).toBe(ids.length);
    // Villanova and Philadelphia are one planner city.
    expect(ids).toContain('philly');
    expect(ids).not.toContain('villanova');
    expect(all.map((c) => c.label)).toEqual([...all.map((c) => c.label)].sort((a, b) => a.localeCompare(b)));
    expect(all.every((c) => c.supported)).toBe(true);
  });

  it('filters the supported cities by their names only (prefix or word), not taglines, states or countries', () => {
    expect(supportedCities('como').map((c) => c.id)).toEqual(['lake-como']);
    expect(supportedCities('lake').map((c) => c.id)).toEqual(['lake-como']);
    expect(supportedCities('lake co').map((c) => c.id)).toEqual(['lake-como']);
    expect(supportedCities('gables').map((c) => c.id)).toEqual(['miami']);
    expect(supportedCities('monza').map((c) => c.id)).toEqual(['milan']);
    expect(supportedCities('philly').map((c) => c.id)).toEqual(['philly']);
    // Tagline, state and country words find nothing.
    expect(supportedCities('alpine')).toEqual([]);
    expect(supportedCities('florida')).toEqual([]);
    expect(supportedCities('usa')).toEqual([]);
    expect(supportedCities('park').map((c) => c.id)).toEqual(['park-city']);
  });

  it('filters the supported cities as you type', () => {
    expect(supportedCities('lake como').map((c) => c.id)).toEqual(['lake-como']);
    expect(supportedCities('villanova').map((c) => c.id)).toEqual(['philly']);
    expect(supportedCities('coral gables').map((c) => c.id)).toEqual(['miami']);
    expect(supportedCities('zzzzqqqq')).toEqual([]);
  });

  it('a Google city that is a supported city counts as supported; others are new cities', () => {
    expect(supportedCityForSuggestion(g('Miami', 'FL, USA'))?.id).toBe('miami');
    expect(supportedCityForSuggestion(g('Philadelphia', 'PA, USA'))?.id).toBe('philly');
    expect(supportedCityForSuggestion(g('Paris', 'France'))?.id).toBe('paris');
    // Strict: not the fuzzy matcher's Miami for Rome, and not Paris for Paris, Texas.
    expect(supportedCityForSuggestion(g('Rome', 'Metropolitan City of Rome Capital, Italy'))).toBeNull();
    expect(supportedCityForSuggestion(g('Paris', 'TX, USA'))).toBeNull();
    expect(supportedCityForSuggestion(g('Austin', 'TX, USA'))).toBeNull();
    // Same name, another state.
    expect(supportedCityForSuggestion(g('Miami', 'OK, USA'))).toBeNull();
    expect(supportedCityForSuggestion(g('Philadelphia', 'MS, USA'))).toBeNull();
  });

  it("Google's labels for today's cities still find them", () => {
    for (const [primary, secondary, id] of [
      ['Miami', 'FL, USA', 'miami'],
      ['Kendall', 'FL, USA', 'miami'],
      ['Coral Gables', 'FL, USA', 'miami'],
      ['Villanova', 'PA, USA', 'philly'],
      ['Philadelphia', 'PA, USA', 'philly'],
      ['Park City', 'UT, USA', 'park-city'],
      ['New York', 'NY, USA', 'nyc'],
      ['San Francisco', 'CA, USA', 'san-francisco'],
      ['Milan', 'Metropolitan City of Milan, Italy', 'milan'],
      ['Milan', 'Italy', 'milan'],
      ['Paris', 'France', 'paris'],
      ['Como', 'Province of Como, Italy', 'lake-como'],
      ['Como', 'Italy', 'lake-como'],
    ]) {
      expect(supportedCityForSuggestion(g(primary, secondary))?.id, `${primary}, ${secondary}`).toBe(id);
    }
  });

  it('lists supported cities first, then each new Google city once; a Google city in the app joins the supported ones', () => {
    const rows = cityOptions('mi', [g('Miami', 'FL, USA'), g('Milwaukee', 'WI, USA'), g('Milwaukee', 'WI, USA', 'p-dup'), g('Paris', 'France')]);
    const firstNew = rows.findIndex((r) => !r.supported);
    expect(rows.slice(0, firstNew).every((r) => r.supported)).toBe(true);
    expect(rows.slice(firstNew).every((r) => !r.supported)).toBe(true);
    expect(rows.filter((r) => r.id === 'miami')).toHaveLength(1);
    expect(rows.find((r) => r.id === 'paris')?.supported).toBe(true);
    expect(rows.filter((r) => r.label === 'Milwaukee')).toHaveLength(1);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('a new city becomes a city request: key with the country code, the full label, the country', () => {
    expect(cityRequestFor(g('Austin', 'TX, USA'))).toEqual({ cityKey: 'austin-us', cityLabel: 'Austin, TX, USA', country: 'USA' });
    expect(cityRequestFor(g('São Paulo', 'State of São Paulo, Brazil'))).toEqual({ cityKey: 'sao-paulo-br', cityLabel: 'São Paulo, State of São Paulo, Brazil', country: 'Brazil' });
    // No Latin letter or digit: a hashed key, still with the country code.
    expect(cityRequestFor(g('東京', 'Japan')).cityKey).toMatch(/^city-[a-z0-9]{7}-jp$/);
  });

  it('reads Google country names as ISO codes', () => {
    expect(countryCodeFor('USA')).toBe('us');
    expect(countryCodeFor('UK')).toBe('gb');
    expect(countryCodeFor('United Kingdom')).toBe('gb');
    expect(countryCodeFor('The Bahamas')).toBe('bs');
    expect(countryCodeFor('Italy')).toBe('it');
    // Today's code, never a retired one that reads the same ("DD" is Germany too).
    expect(countryCodeFor('Germany')).toBe('de');
    expect(countryCodeFor('Serbia')).toBe('rs');
    expect(countryCodeFor('Nowhere')).toBe('');
  });
});
