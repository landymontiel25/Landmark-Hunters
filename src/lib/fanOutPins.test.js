import { describe, it, expect } from 'vitest';
import { fanOutPins, fanOutStops, FAN_RADIUS_PX } from './fanOutPins';
import { PARK_CITY_LANDMARKS } from '../data/landmarks.parkcity';

const dist = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);

describe('fanOutPins', () => {
  it('gives two pins at the same point two different spots around it', () => {
    const out = fanOutPins([
      { id: 'b', lat: 40.66253, lng: -111.50976 },
      { id: 'a', lat: 40.66253, lng: -111.50976 },
    ]);
    expect(out.size).toBe(2);
    expect(out.get('a')).toEqual([-FAN_RADIUS_PX, 0]);
    expect(out.get('b')).toEqual([FAN_RADIUS_PX, 0]);
    expect(dist(out.get('a'), out.get('b'))).toBeGreaterThanOrEqual(30);
  });

  it('leaves a pin alone where it is', () => {
    expect(fanOutPins([{ id: 'a', lat: 40.7, lng: -111.5 }]).size).toBe(0);
    const out = fanOutPins([
      { id: 'a', lat: 40.7, lng: -111.5 },
      { id: 'b', lat: 40.7001, lng: -111.5 }, // about 11 m away
    ]);
    expect(out.size).toBe(0);
  });

  it('groups pins within about 3 m, not just exact matches', () => {
    const out = fanOutPins([
      { id: 'a', lat: 40.7, lng: -111.5 },
      { id: 'b', lat: 40.70002, lng: -111.5 }, // about 2 m away
    ]);
    expect(out.size).toBe(2);
  });

  it('is the same whatever order the pins come in', () => {
    const pts = [
      { id: 'c', lat: 1, lng: 1 },
      { id: 'a', lat: 1, lng: 1 },
      { id: 'b', lat: 1, lng: 1 },
      { id: 'z', lat: 2, lng: 2 },
    ];
    const one = fanOutPins(pts);
    const two = fanOutPins([...pts].reverse());
    expect([...two.entries()].sort()).toEqual([...one.entries()].sort());
    expect(one.has('z')).toBe(false);
    // Three pins on the circle, each clear of the others.
    const spots = ['a', 'b', 'c'].map((id) => one.get(id));
    expect(dist(spots[0], spots[1])).toBeGreaterThanOrEqual(30);
    expect(dist(spots[1], spots[2])).toBeGreaterThanOrEqual(30);
    expect(dist(spots[0], spots[2])).toBeGreaterThanOrEqual(30);
  });

  it('fans out Matilda and Five5eeds, which share one stored point', () => {
    const pins = PARK_CITY_LANDMARKS.map((l) => ({ id: l.id, lat: l.lat, lng: l.lng }));
    const out = fanOutPins(pins);
    expect(out.get('matilda-park-city')).toBeDefined();
    expect(out.get('five5eeds')).toBeDefined();
    expect(out.get('matilda-park-city')).not.toEqual(out.get('five5eeds'));
  });
});

describe('fanOutStops', () => {
  it('gives two stops at one point two numbered pins, 1 on the left', () => {
    const out = fanOutStops([
      { id: 'five5eeds', lat: 40.66253, lng: -111.50976 },
      { id: 'kaneo', lat: 40.7, lng: -111.5 },
      { id: 'matilda-park-city', lat: 40.66253, lng: -111.50976 },
    ]);
    expect(out[0]).toEqual([-FAN_RADIUS_PX, 0]);
    expect(out[1]).toBeNull();
    expect(out[2]).toEqual([FAN_RADIUS_PX, 0]);
  });

  it('keeps visit order past nine stops', () => {
    const stops = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, lat: i < 10 ? i : 50, lng: 0 }));
    const out = fanOutStops(stops);
    // Stops 11 and 12 (indexes 10 and 11) share a point: 11 goes left.
    expect(out[10][0]).toBeLessThan(out[11][0]);
    expect(out.slice(0, 10).every((o) => o === null)).toBe(true);
  });

  it('returns nothing to move for no stops or one', () => {
    expect(fanOutStops([])).toEqual([]);
    expect(fanOutStops([{ lat: 1, lng: 1 }])).toEqual([null]);
  });
});
