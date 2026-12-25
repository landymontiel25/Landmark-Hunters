import { describe, it, expect } from 'vitest';
import { CITY_RADIUS_KM, cityRadiusMeters, distanceToCityMeters, inCityRadius } from './cityRadius';
import { getRegion } from '../data/regions';

// Due north of a center, haversine distance is exactly R * dLat.
const north = (cityId, meters) => {
  const c = getRegion(cityId).center;
  return { lat: c.lat + ((meters / 6371000) * 180) / Math.PI, lng: c.lng };
};

describe('cityRadius (owner, 2026-12-25)', () => {
  it('has an explicit radius for Miami and Park City only', () => {
    expect(CITY_RADIUS_KM).toEqual({ miami: 25, 'park-city': 15 });
    expect(cityRadiusMeters('park-city')).toBe(15000);
    expect(cityRadiusMeters('philly')).toBeNull();
  });

  it('counts the edge as in and a meter past it as out', () => {
    expect(inCityRadius(north('park-city', 14999), 'park-city')).toBe(true);
    expect(inCityRadius(north('park-city', 15000 - 0.01), 'park-city')).toBe(true);
    expect(inCityRadius(north('park-city', 15001), 'park-city')).toBe(false);
    expect(inCityRadius(north('miami', 24999), 'miami')).toBe(true);
    expect(inCityRadius(north('miami', 25001), 'miami')).toBe(false);
  });

  it('widens by scale for the exit check', () => {
    expect(inCityRadius(north('park-city', 17900), 'park-city', 1.2)).toBe(true);
    expect(inCityRadius(north('park-city', 18001), 'park-city', 1.2)).toBe(false);
  });

  it('covers the places each radius is meant to', () => {
    // Miami International Airport, Miami Beach (South Pointe), Coral Gables.
    for (const p of [{ lat: 25.7959, lng: -80.287 }, { lat: 25.7663, lng: -80.1337 }, { lat: 25.7215, lng: -80.2684 }]) {
      expect(inCityRadius(p, 'miami')).toBe(true);
    }
    // Kimball Junction, Canyons Village, Deer Valley Snow Park.
    for (const p of [{ lat: 40.7247, lng: -111.5422 }, { lat: 40.6853, lng: -111.5563 }, { lat: 40.6374, lng: -111.4783 }]) {
      expect(inCityRadius(p, 'park-city')).toBe(true);
    }
    // Salt Lake City is not Park City; Fort Lauderdale is not Miami.
    expect(inCityRadius({ lat: 40.7608, lng: -111.891 }, 'park-city')).toBe(false);
    expect(inCityRadius({ lat: 26.1224, lng: -80.1373 }, 'miami')).toBe(false);
  });

  it('is never in for a city without a radius or a fix without coordinates', () => {
    expect(inCityRadius(getRegion('philly').center, 'philly')).toBe(false);
    expect(inCityRadius({ lat: NaN, lng: 1 }, 'miami')).toBe(false);
    expect(distanceToCityMeters(null, 'miami')).toBeNull();
  });
});
