import { describe, it, expect } from 'vitest';
import { orderPicker, pageCount, pageNumbers, pageSlice, PICK_PAGE_SIZE } from './pickerOrder';

// A row of places going north from 25.70, 0.01 degrees (about 1.1 km) apart.
// The recommended order is c, a, d, b, e.
const at = (id, name, step) => ({ id, name, regionId: 'miami', lat: 25.7 + step * 0.01, lng: -80.2 });
const A = at('a', 'Alpha', 0);
const B = at('b', 'Bravo', 1);
const C = at('c', 'Charlie', 2);
const D = at('d', 'Delta', 3);
const E = { id: 'e', name: 'Echo', regionId: 'miami' };
const OPTIONS = [C, A, D, B, E];
const ids = (list) => list.map((l) => l.id);

describe('orderPicker', () => {
  it('near: nearest first from the origin; a place with no point comes last', () => {
    expect(ids(orderPicker(OPTIONS, 'near', { origin: { lat: 25.7, lng: -80.2 } }))).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(ids(orderPicker(OPTIONS, 'near', { origin: { lat: 25.73, lng: -80.2 } }))).toEqual(['d', 'c', 'b', 'a', 'e']);
  });

  it('near with no origin keeps the recommended order (the same array)', () => {
    expect(orderPicker(OPTIONS, 'near', { origin: null })).toBe(OPTIONS);
    expect(orderPicker(OPTIONS, 'near', { origin: { lat: NaN, lng: 1 } })).toBe(OPTIONS);
  });

  it('reviews: most Google reviews first, stars break a tie, then the rest A to Z', () => {
    const google = {
      d: { google: { rating: 4.1, count: 900 } },
      b: { google: { rating: 4.8, count: 120 } },
      e: { google: { rating: 4.2, count: 120 } },
      c: { google: null, googleNoRating: true },
    };
    expect(ids(orderPicker(OPTIONS, 'reviews', { google }))).toEqual(['d', 'b', 'e', 'a', 'c']);
  });

  it('reviews with no answers yet keeps the recommended order', () => {
    expect(orderPicker(OPTIONS, 'reviews', { google: null })).toBe(OPTIONS);
  });

  it('never changes the options it was given', () => {
    const copy = [...OPTIONS];
    orderPicker(OPTIONS, 'near', { origin: { lat: 25.7, lng: -80.2 } });
    orderPicker(OPTIONS, 'reviews', { google: { a: { google: { rating: 5, count: 3 } } } });
    expect(OPTIONS).toEqual(copy);
  });
});

describe('pages', () => {
  const list = Array.from({ length: 45 }, (_, i) => i + 1);

  it('20 a page', () => {
    expect(PICK_PAGE_SIZE).toBe(20);
    expect(pageCount(45)).toBe(3);
    expect(pageCount(40)).toBe(2);
    expect(pageCount(0)).toBe(1);
    expect(pageSlice(list, 1)).toEqual(list.slice(0, 20));
    expect(pageSlice(list, 2)).toEqual(list.slice(20, 40));
    expect(pageSlice(list, 3)).toEqual([41, 42, 43, 44, 45]);
  });

  it('a page out of range is clamped', () => {
    expect(pageSlice(list, 9)).toEqual([41, 42, 43, 44, 45]);
    expect(pageSlice(list, 0)).toEqual(list.slice(0, 20));
    expect(pageSlice([], 1)).toEqual([]);
  });

  it('page buttons: first, last and the pages around the current one', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(1, 50)).toEqual([1, 2, 'gap', 50]);
    expect(pageNumbers(5, 50)).toEqual([1, 'gap', 4, 5, 6, 'gap', 50]);
    // One page left out shows as its number.
    expect(pageNumbers(4, 50)).toEqual([1, 2, 3, 4, 5, 'gap', 50]);
    expect(pageNumbers(50, 50)).toEqual([1, 'gap', 49, 50]);
  });
});
