// @vitest-environment jsdom
// The itinerary's sort (owner, 2026-12-24): exactly Nearest to me, By
// reviews, My order, in that order; Nearest to me is the default and a
// remembered 'optimized' pick reads as it.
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
  it('offers exactly the three sorts, in order', () => {
    expect(ITINERARY_SORTS.map((s) => s.label)).toEqual(['Nearest to me', 'By reviews', 'My order']);
    expect(ITINERARY_SORTS.map((s) => s.id)).toEqual(['nearest', 'reviews', 'custom']);
    container = document.createElement('div');
    document.body.appendChild(container);
    act(() => (root = createRoot(container)).render(<ItinerarySort value={normalizeItinerarySort(null)} onChange={() => {}} />));
    const buttons = [...container.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Nearest to me', 'By reviews', 'My order']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  });

  it('Nearest to me is the default', () => {
    expect(DEFAULT_ITINERARY_SORT).toBe('nearest');
    expect(normalizeItinerarySort(null)).toBe('nearest');
    expect(normalizeItinerarySort(undefined)).toBe('nearest');
  });

  it("a remembered 'optimized' (or 'route', or anything unknown) reads as Nearest to me", () => {
    expect(normalizeItinerarySort('optimized')).toBe('nearest');
    expect(normalizeItinerarySort('route')).toBe('nearest');
    expect(normalizeItinerarySort('bogus')).toBe('nearest');
    expect(normalizeItinerarySort('reviews')).toBe('reviews');
    expect(normalizeItinerarySort('custom')).toBe('custom');
    expect(itinerarySortLabel('optimized')).toBe('Nearest to me');
  });

  it('has no route-planning choice any more', () => {
    expect(JSON.stringify(ITINERARY_SORTS)).not.toMatch(/optimized/i);
  });
});
