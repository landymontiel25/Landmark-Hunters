import { describe, it, expect } from 'vitest';
import { ALL_LANDMARKS } from '../data/regions';
import { landmarkShareLink, landmarkShareText } from './landmarkShare';

describe('landmark share', () => {
  it('names the place and city, says what it is, and links a map', () => {
    const t = landmarkShareText({ id: 'x', name: 'Vizcaya', summary: 'A bayfront estate.', lat: 25.74, lng: -80.21 }, 'miami');
    expect(t).toMatch(/^📍 Vizcaya, Miami/);
    expect(t).toContain('A bayfront estate.');
    expect(t).toContain('https://www.google.com/maps/search/?api=1&query=25.74,-80.21');
  });

  it('links the place page, finding its city when the caller has none', () => {
    expect(landmarkShareLink({ id: 'vizcaya' }, 'miami')).toBe('https://landmarkhunters.com/l/miami/vizcaya');
    expect(landmarkShareLink({ id: 'vizcaya', regionId: 'miami' }, undefined)).toBe('https://landmarkhunters.com/l/miami/vizcaya');
    expect(landmarkShareLink({ id: 'vizcaya', region: 'miami' })).toBe('https://landmarkhunters.com/l/miami/vizcaya');
    // Only one city has this id in the catalog: that city.
    const counts = ALL_LANDMARKS.reduce((m, l) => m.set(l.id, (m.get(l.id) || 0) + 1), new Map());
    const one = ALL_LANDMARKS.find((l) => counts.get(l.id) === 1);
    expect(landmarkShareLink({ id: one.id }, undefined)).toBe(`https://landmarkhunters.com/l/${one.regionId}/${encodeURIComponent(one.id)}`);
  });

  it("has no link, never 'undefined', when the city can't be found", () => {
    expect(landmarkShareLink({ id: 'custom-123-nowhere' }, undefined)).toBeNull();
    expect(landmarkShareLink({ id: 'custom-123-nowhere' }, 'undefined')).toBeNull();
    expect(landmarkShareLink({}, undefined)).toBeNull();
  });
});
