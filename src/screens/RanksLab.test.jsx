// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import RanksLab from './RanksLab';
import { ALL_BADGES } from '../lib/streaks';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const label = (b) => b.querySelector('.pfx-badge-label').textContent;

describe('Test tab: Ranks', () => {
  it('shows the real rank card and badge grid for 75 landmarks visited by default', () => {
    act(() => root.render(<RanksLab />));
    expect(container.querySelector('input[type="number"]').value).toBe('75');
    const card = container.querySelector('.pfx-level').textContent;
    expect(card).toContain('Level 7 · Voyager');
    expect(card).toContain('25 more to Navigator');
    const tiles = [...container.querySelectorAll('.pfx-badge')];
    expect(tiles).toHaveLength(ALL_BADGES.length);
    const earned = tiles.filter((b) => b.className.includes('is-earned')).map(label);
    expect(earned).toEqual(['Explorer', 'Wanderer', 'Discoverer', 'Adventurer', 'Pathfinder', 'Trailblazer', 'Voyager']);
  });

  it('adds the retired badges, marked Retired, only when they were earned', () => {
    act(() => root.render(<RanksLab />));
    const box = container.querySelector('input[type="checkbox"]');
    act(() => box.click());
    const retired = [...container.querySelectorAll('.pfx-badge')].filter((b) => b.querySelector('.pfx-badge-retired')).map(label);
    expect(retired).toEqual(['First Steps', 'Check-in Explorer', 'Check-in Adventurer', 'Legend', 'Expedition', 'Cartographer']);
  });
});
