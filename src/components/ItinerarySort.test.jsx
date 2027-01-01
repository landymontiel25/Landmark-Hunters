// @vitest-environment jsdom
// The itinerary's order (owner, 2027-01-01): exactly Optimized route and
// Custom order, in that order; Optimized route is the default, and every
// remembered pick from before but My order reads as it.
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ItinerarySort, { ITINERARY_SORTS, DEFAULT_ITINERARY_SORT, itinerarySortLabel, normalizeItinerarySort } from './ItinerarySort';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let container;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

describe('ItinerarySort', () => {
  it('offers exactly the two orders, in order', () => {
    expect(ITINERARY_SORTS.map((s) => s.label)).toEqual(['Optimized route', 'Custom order']);
    expect(ITINERARY_SORTS.map((s) => s.id)).toEqual(['optimized', 'custom']);
    container = document.createElement('div');
    document.body.appendChild(container);
    act(() => (root = createRoot(container)).render(<ItinerarySort value={normalizeItinerarySort(null)} onChange={() => {}} />));
    const buttons = [...container.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Optimized route', 'Custom order']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('Optimized route is the default', () => {
    expect(DEFAULT_ITINERARY_SORT).toBe('optimized');
    expect(normalizeItinerarySort(null)).toBe('optimized');
    expect(normalizeItinerarySort(undefined)).toBe('optimized');
  });

  it("old picks: 'nearest', 'reviews', 'route' and unknown read as Optimized route; 'custom' stays", () => {
    expect(normalizeItinerarySort('nearest')).toBe('optimized');
    expect(normalizeItinerarySort('reviews')).toBe('optimized');
    expect(normalizeItinerarySort('route')).toBe('optimized');
    expect(normalizeItinerarySort('bogus')).toBe('optimized');
    expect(normalizeItinerarySort('custom')).toBe('custom');
    expect(itinerarySortLabel('nearest')).toBe('Optimized route');
    expect(itinerarySortLabel('custom')).toBe('Custom order');
  });

  it('has no reviews choice any more', () => {
    expect(JSON.stringify(ITINERARY_SORTS)).not.toMatch(/review/i);
  });
});
