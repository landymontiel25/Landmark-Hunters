// @vitest-environment jsdom
// useCityGuides merges the static guides with the live ones published from
// the Test tab's PDF DROPPER (owner, 2026-12-25), from one shared listener on
// status == 'live'; retired guides drop out; the Itinerary's Guides home
// shows a newly published guide under its city, a new city included.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ listeners: [], queries: [], unsubs: 0, download: vi.fn() }));
vi.mock('./firebase', () => ({ db: {}, auth: null, storage: null }));
vi.mock('./guideDownload', async (orig) => ({ ...(await orig()), downloadGuide: (...a) => h.download(...a) }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  where: (...w) => ({ w }),
  query: (c, ...rest) => {
    h.queries.push([c.name, ...rest.map((r) => r.w)]);
    return c;
  },
  onSnapshot: (_q, next) => {
    h.listeners.push(next);
    return () => h.unsubs++;
  },
}));

const { useCityGuides } = await import('./useCityGuides.js');
const { resetLiveGuidesForTests } = await import('./liveCityGuides.js');
const { mergeCityGuides } = await import('../data/cityGuides.js');
const { default: GuidesHome } = await import('../components/GuidesHome.jsx');

const snap = (docs) => ({ forEach: (fn) => Object.entries(docs).forEach(([id, d]) => fn({ id, data: () => d })) });
const emit = (docs) => act(async () => h.listeners.forEach((fn) => fn(snap(docs))));
const MIAMI = { cityId: 'miami', title: 'Miami City Guide', type: 'city', url: 'https://firebasestorage.googleapis.com/v0/b/b/o/guides%2Fmiami%2Fg_1.pdf?alt=media', fileName: 'Miami-City-Guide.pdf', status: 'live' };

let container;
let root;
beforeEach(() => {
  h.listeners = [];
  h.queries = [];
  h.unsubs = 0;
  resetLiveGuidesForTests();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
});
async function render(el) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => (root = createRoot(container)).render(el));
}

describe('useCityGuides', () => {
  it('static plus live, one shared listener filtered on live; retired guides are hidden', async () => {
    const got = { current: null };
    function A() {
      const v = useCityGuides();
      useEffect(() => {
        got.current = v;
      });
      return null;
    }
    function B() {
      useCityGuides();
      return null;
    }
    await render(
      <>
        <A />
        <B />
      </>
    );
    expect(h.listeners).toHaveLength(1);
    expect(h.queries).toEqual([['city_guides', ['status', '==', 'live']]]);
    expect(got.current.all.map((g) => g.regionId)).toEqual(['park-city']);
    await emit({ g_1: MIAMI, g_2: { ...MIAMI, title: 'Old Miami', url: 'https://x/old.pdf', status: 'retired' } });
    expect(got.current.all.map((g) => g.regionId)).toEqual(['park-city', 'miami']);
    expect(got.current.guidesFor('miami')).toEqual([{ title: 'Miami City Guide', url: MIAMI.url, guideId: 'g_1', fileName: 'Miami-City-Guide.pdf', type: 'city' }]);
    expect(got.current.cityName('miami')).toBe('Miami');
    expect(got.current.guidesFor('park-city')).toHaveLength(2);
    await emit({});
    expect(got.current.all.map((g) => g.regionId)).toEqual(['park-city']);
    act(() => root.unmount());
    root = null;
    expect(h.unsubs).toBe(1);
  });

  it('merge: the same URL once, a published guide replaces a static one with its title, unknown cities left out', () => {
    const nameOf = (id) => ({ miami: 'Miami', 'park-city': 'Park City' })[id] || '';
    const pcSki = mergeCityGuides([], { nameOf })[0].items[1];
    const merged = mergeCityGuides(
      [
        { guideId: 'g_a', cityId: 'park-city', title: 'city   guide', url: 'https://x/pc.pdf' },
        { guideId: 'g_b', cityId: 'park-city', title: 'Ski Guide copy', url: pcSki.url },
        { guideId: 'g_c', cityId: 'atlantis', title: 'Lost', url: 'https://x/l.pdf' },
      ],
      { nameOf }
    );
    expect(merged.map((g) => g.regionId)).toEqual(['park-city']);
    expect(merged[0].items.map((i) => i.title)).toEqual(['Ski Guide', 'city   guide']);
    const withGlobal = mergeCityGuides([{ guideId: 'g_w', cityId: 'global-world', title: 'World Guide', url: 'https://x/w.pdf' }], { nameOf });
    expect(withGlobal.map((g) => [g.regionId, g.name])).toEqual([
      ['park-city', 'Park City'],
      ['global-world', 'Global/World'],
    ]);
  });
});

describe('GuidesHome', () => {
  it('a newly published guide shows under its city, chosen from the Cities dropdown', async () => {
    await render(<GuidesHome />);
    expect(container.textContent).not.toContain('Miami guides');
    await emit({ g_1: MIAMI });
    // Cities opens on the first city with guides (Park City); Miami is now
    // in the dropdown, and picking it shows its guide below.
    expect(container.querySelector('[aria-label="Park City guides"]')).toBeTruthy();
    const select = container.querySelector('select');
    await act(async () => {
      select.value = 'miami';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const section = container.querySelector('[aria-label="Miami guides"]');
    expect(section).toBeTruthy();
    expect(section.querySelector('button').getAttribute('aria-label')).toBe('Download the Miami Miami City Guide, PDF');
    expect(section.textContent).toContain('Miami City Guide');
  });

  it('a guide published to Global/World lands on the Global/World tab, not under a city', async () => {
    await render(<GuidesHome />);
    await emit({ g_9: { ...MIAMI, cityId: 'global-world', title: 'World Guide', url: 'https://x/world.pdf' } });
    expect(container.textContent).not.toContain('World Guide');
    const globalTab = [...container.querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Global/World');
    await act(async () => globalTab.click());
    const section = container.querySelector('[aria-label="Global/World guides"]');
    expect(section).toBeTruthy();
    expect(section.textContent).toContain('World Guide');
  });

  it('"Most Photographed" shows as "Most Photographed Landmarks": the card, its picture credits and the download name', async () => {
    await render(<GuidesHome />);
    const doc = { cityId: 'global-world', title: 'Most Photographed', type: 'other', url: 'https://x/mp.pdf', fileName: 'Most-Photographed.pdf', status: 'live' };
    await emit({ g_e5f8172561bd0ed67d3d4139: doc });
    const globalTab = [...container.querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Global/World');
    await act(async () => globalTab.click());
    const section = container.querySelector('[aria-label="Global/World guides"]');
    const btn = section.querySelector('button.city-guide-btn');
    expect(btn.querySelector('.city-guide-text').textContent).toBe('Most Photographed Landmarks');
    expect(btn.getAttribute('aria-label')).toBe('Download the Global/World Most Photographed Landmarks, PDF');
    expect(section.textContent).not.toMatch(/Most Photographed(?! Landmarks)/);
    expect(section.querySelector('img.city-guide-photo').getAttribute('src')).toBe('/guides/covers/most-photographed-collage.webp');
    expect([...section.querySelectorAll('.city-guide-credit')].map((c) => c.textContent)).toEqual([
      'Photo: Times Square, by Suicasmo, CC BY-SA 4.0',
      'Photo: Eiffel Tower, by Tristan Nitot, CC BY-SA 3.0',
      'Photo: Big Ben, by Ввласенко, CC BY-SA 4.0',
      'Cropped and combined, shared under CC BY-SA 4.0',
    ]);
    const note = [...section.querySelectorAll('.city-guide-credit')].at(-1).querySelector('a');
    expect(note.textContent).toBe('CC BY-SA 4.0');
    expect(note.getAttribute('href')).toBe('https://creativecommons.org/licenses/by-sa/4.0/');
    expect(note.closest('button')).toBeNull();
    await act(async () => btn.click());
    expect(h.download).toHaveBeenCalledWith(expect.objectContaining({ title: 'Most Photographed Landmarks', fileName: 'Most-Photographed-Landmarks.pdf', url: 'https://x/mp.pdf' }));
  });

  it("Park City's Winter Edition shows beside the City Guide with a different Park City picture", async () => {
    await render(<GuidesHome />);
    const winter = { cityId: 'park-city', title: 'Park City, Utah: Winter Edition', type: 'city', url: 'https://x/pcw.pdf', fileName: 'Park-City-Utah-Winter-Edition.pdf', status: 'live' };
    await emit({ g_a37fd43d3b2fb43a6862bef8: winter });
    const section = container.querySelector('[aria-label="Park City guides"]');
    const cards = [...section.querySelectorAll('.city-guide')].map((c) => [c.querySelector('.city-guide-text').textContent, c.querySelector('img').getAttribute('src')]);
    expect(cards).toEqual([
      ['City Guide', '/guides/covers/park-city-main-street.webp'],
      ['Ski Guide', '/guides/covers/park-city-eagle-race-arena.webp'],
      ['Park City, Utah: Winter Edition', '/guides/covers/park-city-main-street-snow.webp'],
    ]);
  });
});
