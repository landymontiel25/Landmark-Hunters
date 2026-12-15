// @vitest-environment jsdom
// iPhone Spotlight (item 19): key screens, the current city's public
// landmarks and, signed in, your own itineraries and favorites; nothing on
// the web; unchanged domains aren't indexed again; sign-out drops your own.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const native = vi.hoisted(() => ({ on: true, calls: [] }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.on },
  registerPlugin: () => ({
    index: vi.fn(async (args) => native.calls.push(['index', args])),
    removeDomain: vi.fn(async (args) => native.calls.push(['removeDomain', args])),
    removeAll: vi.fn(async () => native.calls.push(['removeAll'])),
  }),
}));

import {
  buildSpotlightItems,
  syncSpotlight,
  clearOwnSpotlight,
  clearAllSpotlight,
  landmarkItems,
  LANDMARK_CAP,
  SCREENS,
} from './spotlight';
import { parseAppLink } from './deepLinks';

const region = {
  id: 'miami',
  name: 'Miami',
  landmarks: [
    { id: 'vizcaya', name: 'Vizcaya', facts: ['A villa on Biscayne Bay.'], topic: 'museum' },
    { id: 'osm-w1', name: 'Bayfront Park' },
  ],
};
const itineraries = [{ regionId: 'miami', name: 'Spring weekend', city: 'Miami', stops: 3 }];
const favorites = [{ region: 'philly', id: 'liberty-bell', name: 'Liberty Bell' }];

const indexed = (domain) =>
  native.calls.filter(([op, a]) => op === 'index' && a.items[0]?.kind === domain).flatMap(([, a]) => a.items);

beforeEach(() => {
  native.on = true;
  native.calls = [];
  localStorage.clear();
});

describe('buildSpotlightItems', () => {
  it('builds screens, landmarks, itineraries and favorites with links that open the right screen', () => {
    const out = buildSpotlightItems({ signedIn: true, region, itineraries, favorites });
    expect(out.screen.map((i) => i.title)).toEqual(SCREENS.map((s) => s.title));
    const routes = Object.fromEntries(out.screen.map((i) => [i.title, parseAppLink(i.url)]));
    expect(routes).toEqual({
      Map: '/',
      Landmarks: '/landmarks',
      Mapr: '/mapr',
      Itinerary: '/itinerary',
      Profile: '/profile',
      Settings: '/settings',
      Help: '/mapr',
    });

    expect(out.landmark[0]).toEqual({
      id: 'landmark|landmarkhunters://l/miami/vizcaya',
      kind: 'landmark',
      url: 'landmarkhunters://l/miami/vizcaya',
      title: 'Vizcaya',
      subtitle: 'A villa on Biscayne Bay.',
      keywords: ['Miami', 'museum'],
    });
    expect(parseAppLink(out.landmark[1].url)).toBe('/landmarks/miami/osm-w1');

    expect(out.itinerary).toEqual([
      expect.objectContaining({ kind: 'itinerary', title: 'Spring weekend', subtitle: 'Miami · 3 stops' }),
    ]);
    expect(out.itinerary[0].url).toBe('landmarkhunters://itinerary?city=miami');
    expect(parseAppLink(out.itinerary[0].url)).toBe('/itinerary?city=miami');

    expect(out.favorite[0]).toEqual(
      expect.objectContaining({ id: 'favorite|landmarkhunters://l/philly/liberty-bell', title: 'Liberty Bell' })
    );
    // Every id is unique, even a favorite that is also a public landmark.
    const all = Object.values(out).flat();
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
  });

  it('signed out indexes only screens and public landmarks', () => {
    const out = buildSpotlightItems({ signedIn: false, region, itineraries, favorites });
    expect(out.screen.length).toBe(SCREENS.length);
    expect(out.landmark.length).toBe(2);
    expect(out.itinerary).toEqual([]);
    expect(out.favorite).toEqual([]);
  });

  it('caps the city at LANDMARK_CAP in catalog order', () => {
    const big = { id: 'nyc', name: 'New York', landmarks: Array.from({ length: 500 }, (_, i) => ({ id: `p${i}`, name: `P${i}` })) };
    const items = landmarkItems(big);
    expect(items.length).toBe(LANDMARK_CAP);
    expect(items[0].title).toBe('P0');
    expect(items.at(-1).title).toBe(`P${LANDMARK_CAP - 1}`);
  });

  it("only takes the fields it's given: no other users' data rides along", () => {
    const out = buildSpotlightItems({
      signedIn: true,
      region,
      itineraries: [{ ...itineraries[0], friends: ['uid-x'], ownerEmail: 'x@example.com' }],
      favorites: [{ ...favorites[0], note: 'private note', uid: 'someone' }],
    });
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/uid-x|x@example\.com|private note|someone/);
  });
});

describe('syncSpotlight', () => {
  it('does nothing on the web', async () => {
    native.on = false;
    expect(await syncSpotlight({ signedIn: true, region, itineraries, favorites })).toEqual([]);
    await clearOwnSpotlight();
    await clearAllSpotlight();
    expect(native.calls).toEqual([]);
  });

  it('indexes each domain, then skips the ones that did not change', async () => {
    const input = { signedIn: true, region, itineraries, favorites };
    expect(await syncSpotlight(input)).toEqual(['screen', 'landmark', 'itinerary', 'favorite']);
    expect(indexed('landmark').map((i) => i.title)).toEqual(['Vizcaya', 'Bayfront Park']);

    native.calls = [];
    expect(await syncSpotlight(input)).toEqual([]);
    expect(native.calls).toEqual([]);

    // A new region re-indexes only the landmark domain.
    const other = { id: 'philly', name: 'Philadelphia', landmarks: [{ id: 'liberty-bell', name: 'Liberty Bell' }] };
    expect(await syncSpotlight({ ...input, region: other })).toEqual(['landmark']);
    expect(native.calls[0]).toEqual(['removeDomain', { domain: 'landmark' }]);
    expect(indexed('landmark').map((i) => i.title)).toEqual(['Liberty Bell']);
  });

  it('signing out removes the own domains and keeps the public ones', async () => {
    await syncSpotlight({ signedIn: true, region, itineraries, favorites });
    native.calls = [];
    expect(await syncSpotlight({ signedIn: false, region, itineraries, favorites })).toEqual(['itinerary', 'favorite']);
    expect(native.calls).toEqual([
      ['removeDomain', { domain: 'itinerary' }],
      ['removeDomain', { domain: 'favorite' }],
    ]);
  });

  it('clearOwnSpotlight drops itineraries and favorites; the next signed-in sync indexes them again', async () => {
    await syncSpotlight({ signedIn: true, region, itineraries, favorites });
    native.calls = [];
    await clearOwnSpotlight();
    expect(native.calls).toEqual([
      ['removeDomain', { domain: 'itinerary' }],
      ['removeDomain', { domain: 'favorite' }],
    ]);
    native.calls = [];
    expect(await syncSpotlight({ signedIn: true, region, itineraries, favorites })).toEqual(['itinerary', 'favorite']);
  });

  it('clearAllSpotlight removes everything (account deletion)', async () => {
    await syncSpotlight({ signedIn: true, region, itineraries, favorites });
    native.calls = [];
    await clearAllSpotlight();
    expect(native.calls).toEqual([['removeAll']]);
    native.calls = [];
    expect(await syncSpotlight({ signedIn: false, region })).toEqual(['screen', 'landmark']);
  });
});
