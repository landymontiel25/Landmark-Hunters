import { describe, it, expect } from 'vitest';
import { RANKS, rankFor, UNRANKED_NAME } from './ranks';

describe('RANKS', () => {
  it('is the official ladder, levels 1-20 by landmarks visited', () => {
    expect(RANKS.map((r) => [r.level, r.name, r.n])).toEqual([
      [1, 'Explorer', 1],
      [2, 'Wanderer', 5],
      [3, 'Discoverer', 10],
      [4, 'Adventurer', 20],
      [5, 'Pathfinder', 35],
      [6, 'Trailblazer', 50],
      [7, 'Voyager', 75],
      [8, 'Navigator', 100],
      [9, 'Nomad', 150],
      [10, 'Globetrotter', 200],
      [11, 'World Traveler', 300],
      [12, 'Expedition Leader', 400],
      [13, 'Global Explorer', 500],
      [14, 'Master Explorer', 750],
      [15, 'Landmark Hunter', 1000],
      [16, 'Elite Landmark Hunter', 1500],
      [17, 'Grandmaster Hunter', 2000],
      [18, 'World Conqueror', 3000],
      [19, 'Living Legend', 5000],
      [20, 'Legendary Landmark Hunter', 10000],
    ]);
  });
});

describe('rankFor', () => {
  const at = (v) => {
    const r = rankFor(v);
    return [r.level, r.name, r.next?.name ?? null, r.toNext, r.progress];
  };

  it('0 visited is level 0, not ranked yet, Explorer next', () => {
    expect(at(0)).toEqual([0, UNRANKED_NAME, 'Explorer', 1, 0]);
    expect(UNRANKED_NAME).toBe('Not ranked yet');
  });

  it('is right at each boundary', () => {
    expect(at(1)).toEqual([1, 'Explorer', 'Wanderer', 4, 0]);
    expect(at(4)).toEqual([1, 'Explorer', 'Wanderer', 1, 0.75]);
    expect(at(5)).toEqual([2, 'Wanderer', 'Discoverer', 5, 0]);
    expect(at(74)).toEqual([6, 'Trailblazer', 'Voyager', 1, 24 / 25]);
    expect(at(99)).toEqual([7, 'Voyager', 'Navigator', 1, 24 / 25]);
    expect(at(100)).toEqual([8, 'Navigator', 'Nomad', 50, 0]);
    expect(at(10000)).toEqual([20, 'Legendary Landmark Hunter', null, 0, 1]);
    expect(at(20000)).toEqual([20, 'Legendary Landmark Hunter', null, 0, 1]);
  });

  it('75 visited is level 7 Voyager, 25 more to Navigator (0 of 25)', () => {
    const r = rankFor(75);
    expect(r.level).toBe(7);
    expect(r.name).toBe('Voyager');
    expect(r.next.name).toBe('Navigator');
    expect(r.next.n).toBe(100);
    expect(r.toNext).toBe(25);
    expect(r.progress).toBe(0);
  });

  it('reads anything that is not a count as 0', () => {
    expect(rankFor(undefined).level).toBe(0);
    expect(rankFor(NaN).level).toBe(0);
    expect(rankFor(-3).level).toBe(0);
    expect(rankFor(5.9).level).toBe(2);
  });
});
