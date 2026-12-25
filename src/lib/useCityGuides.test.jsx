// @vitest-environment jsdom
// useCityGuides merges the static guides with the live ones published from
// the Test tab's PDF DROPPER (owner, 2026-12-25), from one shared listener on
// status == 'live'; retired guides drop out; the Itinerary's Guides home
// shows a newly published guide under its city, a new city included.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ listeners: [], queries: [], unsubs: 0 }));
vi.mock('./firebase', () => ({ db: {}, auth: null, storage: null }));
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
  });
});

describe('GuidesHome', () => {
  it('a newly published guide shows under its city, which appears in Guides for the first time', async () => {
    await render(<GuidesHome />);
    expect(container.textContent).not.toContain('Miami guides');
    await emit({ g_1: MIAMI });
    const section = container.querySelector('[aria-label="Miami guides"]');
    expect(section).toBeTruthy();
    expect(section.querySelector('button').getAttribute('aria-label')).toBe('Download the Miami Miami City Guide, PDF');
    expect(section.textContent).toContain('Download Miami City Guide');
    expect(container.querySelector('[aria-label="Park City guides"]')).toBeTruthy();
  });
});
