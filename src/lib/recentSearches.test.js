// @vitest-environment jsdom
// Item 7: search fields remember recent searches per field and per account.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MAX_RECENT, addRecent, clearRecent, getRecent, recentKey, removeRecent } from './recentSearches';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('recentSearches', () => {
  it('keeps the most recent first', () => {
    addRecent('map', 'u1', 'Vizcaya');
    addRecent('map', 'u1', 'Rocky steps');
    addRecent('map', 'u1', 'Wynwood');
    expect(getRecent('map', 'u1')).toEqual(['Wynwood', 'Rocky steps', 'Vizcaya']);
  });

  it('caps the list at 8, dropping the oldest', () => {
    for (let i = 1; i <= 10; i++) addRecent('map', 'u1', `term ${i}`);
    const list = getRecent('map', 'u1');
    expect(MAX_RECENT).toBe(8);
    expect(list).toHaveLength(8);
    expect(list[0]).toBe('term 10');
    expect(list.at(-1)).toBe('term 3');
  });

  it('de-dupes case-insensitively and moves the repeat to the top with its newest spelling', () => {
    addRecent('map', 'u1', 'vizcaya');
    addRecent('map', 'u1', 'Wynwood');
    addRecent('map', 'u1', '  VIZCAYA  ');
    expect(getRecent('map', 'u1')).toEqual(['VIZCAYA', 'Wynwood']);
  });

  it('ignores empty and blank terms', () => {
    addRecent('map', 'u1', '');
    addRecent('map', 'u1', '   ');
    addRecent('map', 'u1', null);
    expect(getRecent('map', 'u1')).toEqual([]);
    expect(localStorage.getItem(recentKey('map', 'u1'))).toBeNull();
  });

  it('keeps one list per field and per account; signed out has its own', () => {
    addRecent('map', 'u1', 'Vizcaya');
    addRecent('map', 'u2', 'Wynwood');
    addRecent('landmarks', 'u1', 'pizza');
    addRecent('map', null, 'guest term');
    expect(getRecent('map', 'u1')).toEqual(['Vizcaya']);
    expect(getRecent('map', 'u2')).toEqual(['Wynwood']);
    expect(getRecent('landmarks', 'u1')).toEqual(['pizza']);
    expect(getRecent('map', undefined)).toEqual(['guest term']);
    expect(recentKey('map', null)).toBe(recentKey('map', 'anon'));
    expect(recentKey('map', 'u1')).not.toBe(recentKey('map', 'u2'));
  });

  it('removes one (any case) and clears all', () => {
    addRecent('map', 'u1', 'Vizcaya');
    addRecent('map', 'u1', 'Wynwood');
    expect(removeRecent('map', 'u1', 'vizcaya')).toEqual(['Wynwood']);
    expect(getRecent('map', 'u1')).toEqual(['Wynwood']);
    addRecent('map', 'u2', 'Other account');
    expect(clearRecent('map', 'u1')).toEqual([]);
    expect(getRecent('map', 'u1')).toEqual([]);
    expect(localStorage.getItem(recentKey('map', 'u1'))).toBeNull();
    expect(getRecent('map', 'u2')).toEqual(['Other account']);
  });

  it('treats a corrupt stored value as empty', () => {
    localStorage.setItem(recentKey('map', 'u1'), '{not json');
    expect(getRecent('map', 'u1')).toEqual([]);
    localStorage.setItem(recentKey('map', 'u1'), JSON.stringify({ a: 1 }));
    expect(getRecent('map', 'u1')).toEqual([]);
    localStorage.setItem(recentKey('map', 'u1'), JSON.stringify(['ok', 3, null, '']));
    expect(getRecent('map', 'u1')).toEqual(['ok']);
  });

  it('never throws when storage throws', () => {
    const boom = () => {
      throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(boom);
    expect(getRecent('map', 'u1')).toEqual([]);
    expect(addRecent('map', 'u1', 'Vizcaya')).toEqual(['Vizcaya']);
    expect(removeRecent('map', 'u1', 'Vizcaya')).toEqual([]);
    expect(clearRecent('map', 'u1')).toEqual([]);
  });
});
