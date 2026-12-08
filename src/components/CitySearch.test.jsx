// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const searchPlaces = vi.fn(async () => []);
vi.mock('../lib/places', () => ({ searchPlaces: (...a) => searchPlaces(...a), getPlaceDetails: vi.fn(), makeSessionToken: () => 'session' }));

const { default: CitySearch } = await import('./CitySearch.jsx');

let container;
let onPick;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  container?.remove();
  vi.useRealTimers();
  searchPlaces.mockReset();
  searchPlaces.mockImplementation(async () => []);
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
});

async function render(props = {}) {
  onPick = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(<CitySearch onPick={onPick} {...props} />));
  return container;
}

const input = () => container.querySelector('input');
const names = () => [...container.querySelectorAll('[role="option"] .cs-option-name')].map((n) => n.textContent);
const option = (text) => [...container.querySelectorAll('[role="option"]')].find((o) => o.querySelector('.cs-option-name').textContent === text);
const status = () => container.querySelector('.cs-status').textContent;
const key = (k) => act(async () => input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
async function type(text) {
  await act(async () => input().focus());
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input(), text);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const wait = (ms) => act(async () => vi.advanceTimersByTime(ms));

describe('CitySearch', () => {
  it('is a labeled combobox that opens a listbox of every supported city', async () => {
    await render();
    const el = input();
    expect(el.getAttribute('role')).toBe('combobox');
    expect(el.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector(`label[for="${el.id}"]`).textContent).toBe('Your city');
    const list = container.querySelector(`#${CSS.escape(el.getAttribute('aria-controls'))}`);
    expect(list.getAttribute('role')).toBe('listbox');
    await act(async () => el.focus());
    expect(el.getAttribute('aria-expanded')).toBe('true');
    expect(names()).toEqual(expect.arrayContaining(['Miami', 'Lake Como', 'Villanova / Philly', 'Park City']));
    expect(names()).not.toContain('Villanova University');
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it('filters as you type, then (after 300 ms, from 2 letters) adds Google cities, cities only', async () => {
    searchPlaces.mockImplementation(async () => [
      { placeId: 'a', primary: 'Park Ridge', secondary: 'IL, USA' },
      { placeId: 'b', primary: 'Miami', secondary: 'FL, USA' },
    ]);
    await render();
    await type('deer valley');
    expect(names()).toEqual(['Park City']);
    expect(status()).toBe('Searching cities\u{2026}');
    await wait(299);
    expect(searchPlaces).not.toHaveBeenCalled();
    await wait(1);
    expect(searchPlaces).toHaveBeenCalledWith('deer valley', null, 'session', { citiesOnly: true });
    // Google's Miami is a supported city, so it joins that group.
    expect(names()).toEqual(['Park City', 'Miami', 'Park Ridge']);
    expect(container.querySelectorAll('[role="group"]')).toHaveLength(2);
    expect(status()).toBe('');
  });

  it('one letter never asks Google', async () => {
    await render();
    await type('m');
    await wait(400);
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it('keyboard: down and up move, Enter picks, Escape closes', async () => {
    await render();
    await type('lake como');
    await key('ArrowDown');
    expect(input().getAttribute('aria-activedescendant')).toBe(option('Lake Como').id);
    await key('Enter');
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'lake-como', supported: true }));
    expect(input().value).toBe('Lake Como');
    expect(input().getAttribute('aria-expanded')).toBe('false');
    await key('ArrowDown');
    expect(input().getAttribute('aria-expanded')).toBe('true');
    // Escape closes only the list: it doesn't reach the page.
    const onDocKey = vi.fn();
    document.addEventListener('keydown', onDocKey);
    await key('Escape');
    document.removeEventListener('keydown', onDocKey);
    expect(input().getAttribute('aria-expanded')).toBe('false');
    expect(onDocKey).not.toHaveBeenCalled();
  });

  it('a Google city that isn\'t in the app comes back as a new city', async () => {
    searchPlaces.mockImplementation(async () => [{ placeId: 'p', primary: 'Austin', secondary: 'TX, USA' }]);
    await render();
    await type('austin');
    await wait(300);
    await act(async () => option('Austin').click());
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ supported: false, label: 'Austin', suggestion: { placeId: 'p', primary: 'Austin', secondary: 'TX, USA' } }));
  });

  it('"No cities match." when nothing does; a failed Google search is quiet', async () => {
    searchPlaces.mockImplementation(async () => {
      throw new Error('offline');
    });
    await render();
    await type('zzzzqqqq');
    await wait(300);
    expect(names()).toEqual([]);
    expect(status()).toBe('No cities match.');
  });

  it('offline: the supported cities still work and Google is never asked', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    await render();
    await type('miami');
    await wait(400);
    expect(searchPlaces).not.toHaveBeenCalled();
    expect(names()).toEqual(['Miami']);
    expect(status()).toBe('');
    await act(async () => option('Miami').click());
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'miami', supported: true }));
  });

  it('editing the text after a pick calls onClear once', async () => {
    const onClear = vi.fn();
    await render({ onClear });
    await type('lake como');
    await key('Enter');
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onClear).not.toHaveBeenCalled();
    await type('Lake Com');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(option('Lake Como').getAttribute('aria-selected')).toBe('false');
    await type('Lake Co');
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('shows the host\'s note under the field', async () => {
    await render({ note: 'Hello' });
    expect(container.querySelector('.cs-note').textContent).toBe('Hello');
    expect(container.querySelector('.cs-note').getAttribute('role')).toBe('status');
  });
});
