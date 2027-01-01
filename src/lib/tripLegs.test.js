import { describe, it, expect } from 'vitest';
import * as tripLegs from './tripLegs';
import { ROUTE_LINE_BLUE, laterLegs, stopPinState } from './tripLegs';

describe('trip legs', () => {
  it('has no per-number colors: every leg is the one route blue', () => {
    expect(tripLegs.legColor).toBeUndefined();
    expect(tripLegs.LEG_COLORS).toBeUndefined();
    const legs = laterLegs({ lat: 1, lng: 1 }, [{ lat: 2, lng: 2 }, { lat: 3, lng: 3 }, { lat: 4, lng: 4 }], 1);
    expect(new Set(legs.map((l) => l.color))).toEqual(new Set([ROUTE_LINE_BLUE]));
  });

  it('a stop pin is blue to do, green once checked in', () => {
    expect(stopPinState(false)).toBe('stop-num-todo');
    expect(stopPinState(undefined)).toBe('stop-num-todo');
    expect(stopPinState(true)).toBe('stop-num-done');
  });

  it('draws a line from the current stop to each later stop in order', () => {
    const a = { lat: 1, lng: 1 };
    const b = { lat: 2, lng: 2, n: 2 };
    const c = { lat: 3, lng: 3, n: 3 };
    const legs = laterLegs(a, [b, c], 1);
    expect(legs.map((l) => l.n)).toEqual([2, 3]);
    expect(legs[0].positions).toEqual([[1, 1], [2, 2]]);
    expect(legs[1].positions).toEqual([[2, 2], [3, 3]]);
  });
});
