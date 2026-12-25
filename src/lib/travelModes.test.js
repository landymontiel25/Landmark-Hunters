// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { travelModesFor, effectiveMode, legMinutes, legLabel, travelMode, recentTravelMode, rememberTravelMode, SHOW_BOAT_AND_FLY } from './travelModes';
import { googleMapsLink, appleMapsLink } from './routing';

const at = (id, lat, lng, extra = {}) => ({ id, lat, lng, region: 'miami', ...extra });
// Brickell: three stops a few hundred meters apart.
const brickell = [at('a', 25.7617, -80.1918), at('b', 25.765, -80.1935), at('c', 25.7585, -80.1905)];
// Miami to Key West, about 250 km.
const keyWest = [at('kw', 24.5551, -81.78)];
// The Abacos: Marsh Harbour to Hope Town by water.
const abacos = [at('abaco-beach-resort', 26.5462, -77.0464, { region: 'abacos' }), at('hope-town-harbour', 26.5409, -76.9592, { region: 'abacos' })];

const FOUR = ['car', 'walk', 'bus', 'bike'];

describe('how are you getting around: Drive, Walk, Bus, Bike everywhere (owner, 2026-12-24)', () => {
  it('Boat and Fly are switched off', () => {
    expect(SHOW_BOAT_AND_FLY).toBe(false);
  });
  it('a short trip (Brickell): exactly the four, in order, Walk suggested', () => {
    const { modes, suggested } = travelModesFor({ origin: { lat: 25.763, lng: -80.192 }, stops: brickell });
    expect(modes).toEqual(FOUR);
    expect(modes.map((id) => travelMode(id).label)).toEqual(['Drive', 'Walk', 'Bus', 'Bike']);
    expect(suggested).toBe('walk');
  });
  it('a long trip (Miami to Key West): still the four, Walk and Bike included, no Fly; Drive suggested', () => {
    const { modes, suggested } = travelModesFor({ origin: { lat: 25.7617, lng: -80.1918 }, stops: keyWest });
    expect(modes).toEqual(FOUR);
    expect(suggested).toBe('car');
  });
  it('an island trip (the Abacos): still the four, Bus included, no Boat; Drive suggested', () => {
    const { modes, suggested } = travelModesFor({ origin: { lat: 26.5462, lng: -77.0464 }, stops: abacos });
    expect(modes).toEqual(FOUR);
    expect(suggested).toBe('car');
  });
  it('with the switch on, Boat and Fly come back after the four', () => {
    expect(travelModesFor({ origin: { lat: 26.5462, lng: -77.0464 }, stops: abacos }, true)).toEqual({ modes: [...FOUR, 'boat'], suggested: 'boat' });
    expect(travelModesFor({ origin: { lat: 25.7617, lng: -80.1918 }, stops: keyWest }, true).modes).toEqual([...FOUR, 'plane']);
  });
  it('a remembered Boat or Fly falls back to the suggestion among the four', () => {
    localStorage.setItem('lh-travel-mode', JSON.stringify({ mode: 'boat', t: Date.now() }));
    expect(recentTravelMode()).toBeNull();
    localStorage.setItem('lh-travel-mode', JSON.stringify({ mode: 'plane', t: Date.now() }));
    expect(recentTravelMode()).toBeNull();
    rememberTravelMode('walk');
    expect(recentTravelMode()).toBe('walk');
    rememberTravelMode('boat');
    expect(recentTravelMode()).toBe('walk');
    localStorage.clear();
    const choice = travelModesFor({ origin: { lat: 25.763, lng: -80.192 }, stops: brickell });
    expect(effectiveMode('boat', choice)).toBe('walk');
    expect(effectiveMode('plane', travelModesFor({ origin: { lat: 25.7617, lng: -80.1918 }, stops: keyWest }))).toBe('car');
  });
  it('Walk gives a walking leg label and walking Google and Apple Maps links', () => {
    expect(legLabel(legMinutes(1000, 'walk'), 'walk')).toBe('15 min walk');
    expect(googleMapsLink('Brickell City Centre', 25.7672, -80.1931, travelMode('walk').google)).toContain('travelmode=walking');
    expect(appleMapsLink('Brickell City Centre', 25.7672, -80.1931, 'walk')).toContain('dirflg=w');
  });
  it('a pick that no longer fits falls back to the suggestion', () => {
    const choice = { modes: ['walk', 'car'], suggested: 'walk' };
    expect(effectiveMode('car', choice)).toBe('car');
    expect(effectiveMode('boat', choice)).toBe('walk');
    expect(effectiveMode(null, choice)).toBe('walk');
  });
  it('each mode has its own pace', () => {
    const km5 = 5000;
    expect(legMinutes(km5, 'walk')).toBeGreaterThan(legMinutes(km5, 'bike'));
    expect(legMinutes(km5, 'bike')).toBeGreaterThan(legMinutes(km5, 'car'));
    expect(legMinutes(250000, 'plane')).toBeLessThan(legMinutes(250000, 'car'));
    expect(legLabel(12, 'boat')).toBe('12 min by boat');
    expect(legLabel(75, 'car')).toBe('1 h 15 min drive');
  });
});
