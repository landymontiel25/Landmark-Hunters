// @vitest-environment jsdom
// "Guides" in the Test your knowledge format (owner, 2026-12-26): the
// Global/World | Cities switch, city name suggestions as each letter is
// typed, the Cities dropdown with that city's guides below it, and the
// Global/World guides on their own tab. Downloads go through the trip's
// buttons (CityGuides), faked here at downloadGuide.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ all: [], download: vi.fn(async () => {}) }));
vi.mock('../lib/useCityGuides', () => ({
  useCityGuides: () => ({
    all: h.all,
    guidesFor: (id) => h.all.find((g) => g.regionId === String(id))?.items || [],
    cityName: (id) => h.all.find((g) => g.regionId === String(id))?.name || '',
  }),
}));
vi.mock('../lib/guideDownload', async (orig) => ({ ...(await orig()), downloadGuide: (...a) => h.download(...a) }));

const { default: GuidesHome } = await import('./GuidesHome.jsx');
const { guideCitySuggestions } = await import('../lib/guideCitySuggestions.js');

const PARK_CITY = { regionId: 'park-city', name: 'Park City', items: [{ title: 'City Guide', url: '/guides/pc.pdf' }] };
const MIAMI = { regionId: 'miami', name: 'Miami', items: [{ title: 'Miami City Guide', url: 'https://x/miami.pdf' }] };
const GLOBAL = { regionId: 'global-world', name: 'Global/World', items: [{ title: 'World Travel Guide', url: 'https://x/world.pdf' }] };

let container;
let root;
beforeEach(() => {
  h.all = [PARK_CITY, GLOBAL, MIAMI];
  h.download.mockClear();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
});
async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => (root = createRoot(container)).render(<GuidesHome />));
}
const $ = (sel) => container.querySelector(sel);
const tabs = () => [...container.querySelectorAll('[role="tab"]')];
const tab = (label) => tabs().find((t) => t.textContent === label);
const click = (el) => act(async () => el.click());
const suggestionNames = () => [...container.querySelectorAll('.guides-home-suggestion-name')].map((n) => n.textContent);
async function type(text) {
  const input = $('input[type="search"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function chooseCity(value) {
  const select = $('select');
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('GuidesHome format', () => {
  it('opens on Cities with Global/World | Cities tabs, the dropdown on the first city with guides, its guides below', async () => {
    await render();
    expect(tabs().map((t) => t.textContent)).toEqual(['Global/World', 'Cities']);
    expect(tab('Cities').getAttribute('aria-selected')).toBe('true');
    expect(tab('Global/World').getAttribute('aria-selected')).toBe('false');
    expect($('select').value).toBe('park-city');
    expect([...$('select').options].map((o) => o.textContent)).toContain('Miami');
    expect(container.querySelector('[aria-label="Park City guides"]')).toBeTruthy();
    expect(container.textContent).not.toContain('World Travel Guide');
  });

  it('the Global/World tab shows the global guides, and their download still works', async () => {
    await render();
    await click(tab('Global/World'));
    const section = container.querySelector('[aria-label="Global/World guides"]');
    expect(section).toBeTruthy();
    expect(section.textContent).toContain('Download World Travel Guide');
    expect($('select')).toBeNull();
    await click(section.querySelector('button'));
    expect(h.download).toHaveBeenCalledWith(expect.objectContaining({ title: 'World Travel Guide', url: 'https://x/world.pdf' }));
  });

  it('with no global guides yet the Global/World tab says so in one line', async () => {
    h.all = [PARK_CITY];
    await render();
    await click(tab('Global/World'));
    expect(container.textContent).toContain('No Global/World guides yet');
  });

  it('the Cities dropdown chooses the city and its guides show below; a city without guides says so', async () => {
    await render();
    await chooseCity('miami');
    expect(container.querySelector('[aria-label="Miami guides"]')).toBeTruthy();
    expect(container.textContent).toContain('Download Miami City Guide');
    await chooseCity('madrid');
    expect(container.textContent).toContain('No guides for Madrid yet');
    expect(container.querySelector('.city-guides')).toBeNull();
  });

  it('suggests city names as each letter is typed, and tapping one goes to that city', async () => {
    await render();
    await click(tab('Global/World'));
    await type('m');
    expect(suggestionNames()).toContain('Miami');
    await type('mi');
    expect(suggestionNames()[0]).toBe('Miami');
    await type('mia');
    expect(suggestionNames()).toEqual(['Miami']);
    const miami = [...container.querySelectorAll('.guides-home-suggestion')].find((b) => b.textContent.includes('Miami'));
    await click(miami);
    expect(tab('Cities').getAttribute('aria-selected')).toBe('true');
    expect($('select').value).toBe('miami');
    expect(container.querySelector('[aria-label="Miami guides"]')).toBeTruthy();
    expect(suggestionNames()).toEqual([]);
  });

  it('Enter goes to the top suggestion; a search with no city says no guides yet', async () => {
    await render();
    await type('park');
    await act(async () => $('input[type="search"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect($('select').value).toBe('park-city');
    await type('zzzz');
    expect(suggestionNames()).toEqual([]);
    expect(container.textContent).toContain('No guides for zzzz yet');
  });

  it('suggestions match other names a city goes by, starts-with first', () => {
    expect(guideCitySuggestions('coral')[0].name).toBe('Miami');
    expect(guideCitySuggestions('p')[0].name).toMatch(/^P/);
    expect(guideCitySuggestions('')).toEqual([]);
  });
});
