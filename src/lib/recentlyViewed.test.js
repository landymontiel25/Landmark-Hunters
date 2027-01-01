// @vitest-environment jsdom
// Recently viewed places: on this device, per account, newest first, the
// last 20, clearable.
import { describe, it, expect, beforeEach } from 'vitest';
import {
  MAX_RECENTLY_VIEWED,
  RECENTLY_VIEWED_EVENT,
  addRecentlyViewed,
  clearRecentlyViewed,
  getRecentlyViewed,
  recentlyViewedKey,
  removeRecentlyViewed,
} from './recentlyViewed';

beforeEach(() => localStorage.clear());

const place = (i, regionId = 'miami') => ({ regionId, id: `p${i}`, name: `Place ${i}` });

describe('recentlyViewed', () => {
  it('keeps the newest first, and a place opened again moves to the top once', () => {
    addRecentlyViewed('u1', place(1));
    addRecentlyViewed('u1', place(2));
    addRecentlyViewed('u1', place(1));
    expect(getRecentlyViewed('u1').map((p) => p.id)).toEqual(['p1', 'p2']);
  });

  it('the same id in another city is another place', () => {
    addRecentlyViewed('u1', place(1, 'miami'));
    addRecentlyViewed('u1', place(1, 'philly'));
    expect(getRecentlyViewed('u1').map((p) => `${p.regionId}/${p.id}`)).toEqual(['philly/p1', 'miami/p1']);
  });

  it('holds the last 20, dropping the oldest', () => {
    for (let i = 1; i <= 25; i++) addRecentlyViewed('u1', place(i));
    const list = getRecentlyViewed('u1');
    expect(MAX_RECENTLY_VIEWED).toBe(20);
    expect(list).toHaveLength(20);
    expect(list[0].id).toBe('p25');
    expect(list.at(-1).id).toBe('p6');
  });

  it('is per account: one account never sees another one\'s places', () => {
    addRecentlyViewed('u1', place(1));
    addRecentlyViewed('u2', place(2));
    addRecentlyViewed(null, place(3));
    expect(getRecentlyViewed('u1').map((p) => p.id)).toEqual(['p1']);
    expect(getRecentlyViewed('u2').map((p) => p.id)).toEqual(['p2']);
    expect(getRecentlyViewed(undefined).map((p) => p.id)).toEqual(['p3']);
    expect(recentlyViewedKey(null)).toBe('lh.recentlyViewed.v1.anon');
  });

  it('accepts a place with region instead of regionId, and skips one without a city, id or name', () => {
    addRecentlyViewed('u1', { region: 'miami', id: 'vizcaya', name: 'Vizcaya' });
    addRecentlyViewed('u1', { id: 'x', name: 'No city' });
    addRecentlyViewed('u1', { regionId: 'miami', name: 'No id' });
    addRecentlyViewed('u1', { regionId: 'miami', id: 'y' });
    expect(getRecentlyViewed('u1').map((p) => p.id)).toEqual(['vizcaya']);
  });

  it('removes one, and Clear removes them all and the stored copy', () => {
    addRecentlyViewed('u1', place(1));
    addRecentlyViewed('u1', place(2));
    removeRecentlyViewed('u1', place(1));
    expect(getRecentlyViewed('u1').map((p) => p.id)).toEqual(['p2']);
    clearRecentlyViewed('u1');
    expect(getRecentlyViewed('u1')).toEqual([]);
    expect(localStorage.getItem(recentlyViewedKey('u1'))).toBeNull();
  });

  it('tells a screen already showing the list when it changes', () => {
    const seen = [];
    const on = (e) => seen.push(e.detail.uid);
    window.addEventListener(RECENTLY_VIEWED_EVENT, on);
    addRecentlyViewed('u1', place(1));
    clearRecentlyViewed(null);
    window.removeEventListener(RECENTLY_VIEWED_EVENT, on);
    expect(seen).toEqual(['u1', 'anon']);
  });

  it('a broken stored copy reads as empty', () => {
    localStorage.setItem(recentlyViewedKey('u1'), '{not json');
    expect(getRecentlyViewed('u1')).toEqual([]);
    localStorage.setItem(recentlyViewedKey('u1'), JSON.stringify([{ id: 1 }, place(1)]));
    expect(getRecentlyViewed('u1').map((p) => p.id)).toEqual(['p1']);
  });
});
