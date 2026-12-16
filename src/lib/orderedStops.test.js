import { describe, it, expect } from 'vitest';
import { numberedStart, orderedStops, startOnMap } from './orderedStops';

const A = { id: 'a', name: 'A', lat: 40.677, lng: -111.527, typicalMinutes: 60 };
const B = { id: 'b', name: 'B', lat: 40.646, lng: -111.497, typicalMinutes: 30 };
const START = { name: 'My hotel', lat: 40.687, lng: -111.548 };

describe('orderedStops', () => {
  it('with a start: the start is 1, the stops count on from 2, and the drive to the first stop counts', () => {
    const r = orderedStops(START, [A, B], [12, 9]);
    expect(r.entries.map((e) => [e.kind, e.n])).toEqual([
      ['start', 1],
      ['stop', 2],
      ['stop', 3],
    ]);
    expect(r.entries[0]).toMatchObject({ key: 'start', name: 'My hotel', lat: START.lat, lng: START.lng, legMinutes: null });
    expect(r.entries[1]).toMatchObject({ key: 'a', stop: A, index: 0, legMinutes: 12 });
    expect(r.entries[2]).toMatchObject({ key: 'b', stop: B, index: 1, legMinutes: 9 });
    expect(r.offset).toBe(1);
    expect(r.count).toBe(3);
    // 12 to A, 60 at A, 9 to B, 30 at B.
    expect(r.totalMinutes).toBe(111);
  });

  it('with no start: the stops count from 1 and the first has no leg', () => {
    const r = orderedStops(null, [A, B], [0, 9]);
    expect(r.entries.map((e) => [e.kind, e.n, e.legMinutes])).toEqual([
      ['stop', 1, null],
      ['stop', 2, 9],
    ]);
    expect(r.offset).toBe(0);
    expect(r.count).toBe(2);
    expect(r.totalMinutes).toBe(99);
  });

  it('a start more than 80 km from every stop is not a stop: the stops count from 1, the count and total leave it out', () => {
    // A home address in Philadelphia, filled in from the profile, on a Park
    // City trip: its leg would be a cross-country drive.
    const r = orderedStops({ name: 'Home', lat: 39.9526, lng: -75.1652 }, [A, B], [2500, 9]);
    expect(r.entries.map((e) => [e.kind, e.n, e.legMinutes])).toEqual([
      ['stop', 1, null],
      ['stop', 2, 9],
    ]);
    expect(r.offset).toBe(0);
    expect(r.count).toBe(2);
    expect(r.totalMinutes).toBe(99);
  });

  it('a start with no point (an address not found) is not a stop either', () => {
    const r = orderedStops({ name: 'Somewhere' }, [A], [12]);
    expect(r.entries.map((e) => [e.kind, e.n, e.legMinutes])).toEqual([['stop', 1, null]]);
    expect(r.count).toBe(1);
    expect(r.totalMinutes).toBe(60);
  });

  it('a start still being looked up is already 1, with no point and no leg; the stops count on from 2', () => {
    const r = orderedStops({ name: 'Montage Deer Valley', pending: true }, [A, B], [12, 9]);
    expect(r.entries.map((e) => [e.kind, e.n, e.legMinutes])).toEqual([
      ['start', 1, null],
      ['stop', 2, null],
      ['stop', 3, 9],
    ]);
    expect(r.entries[0]).toEqual({ kind: 'start', key: 'start', n: 1, name: 'Montage Deer Valley', pending: true, legMinutes: null });
    expect(r.offset).toBe(1);
    expect(r.count).toBe(3);
    // No drive from a start with no point yet.
    expect(r.totalMinutes).toBe(99);
    expect(numberedStart({ name: 'x', pending: true }, [A])).toEqual({ name: 'x', pending: true });
    expect(numberedStart({ name: 'x', pending: true }, [])).toBeNull();
    expect(startOnMap({ name: 'x', pending: true }, [A])).toBe(false);
  });

  it('counts 45 min for a stop with no visit length, and takes a visitMinutes override', () => {
    expect(orderedStops(null, [{ id: 'x' }]).totalMinutes).toBe(45);
    expect(orderedStops(null, [A, B], [], { visitMinutes: () => 10 }).totalMinutes).toBe(20);
  });

  it('is empty without stops, even with a start', () => {
    expect(orderedStops(null, [])).toEqual({ entries: [], offset: 0, count: 0, totalMinutes: 0 });
    expect(orderedStops(START, [])).toEqual({ entries: [], offset: 0, count: 0, totalMinutes: 0 });
  });
});

describe('startOnMap', () => {
  it('is on the map within 80 km of a stop, off it farther, and never without a point', () => {
    expect(startOnMap(START, [A, B])).toBe(true);
    // Philadelphia, planning Park City.
    expect(startOnMap({ name: 'Home', lat: 39.9526, lng: -75.1652 }, [A, B])).toBe(false);
    expect(startOnMap({ name: 'Somewhere' }, [A])).toBe(false);
    expect(startOnMap(null, [A])).toBe(false);
    expect(startOnMap(START, [])).toBe(false);
  });

  it('numberedStart: the start when it counts, else null', () => {
    expect(numberedStart(START, [A])).toBe(START);
    expect(numberedStart({ name: 'Home', lat: 39.9526, lng: -75.1652 }, [A])).toBeNull();
    expect(numberedStart(null, [A])).toBeNull();
  });
});
