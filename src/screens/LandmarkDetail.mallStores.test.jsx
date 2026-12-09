// @vitest-environment jsdom
//
// A mall's page shows the stores inside it (data/mallStores.js), each with
// its tags, a filter for long lists and the directory it came from. Other
// places show no Stores section. Opened from the map's "{n} stores" line,
// the page scrolls to the list. Read-only: nothing here writes to Firestore.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const submitReview = vi.fn();
const deleteMyReview = vi.fn();
let claimed = {};

vi.mock('../lib/useCheckIn', () => ({
  useCheckIn: () => ({ user: stable.user, firebaseEnabled: true, claimedMap: claimed, checkingIn: null, checkIn: stable.checkIn.checkIn }),
}));
vi.mock('../lib/AdminModeContext', () => ({ useAdminMode: () => stable.admin }));
// Stable references: the page keys effects off these, so a fresh function on
// every render would loop forever.
const stable = vi.hoisted(() => {
  const noop = () => {};
  const asyncNoop = () => Promise.resolve(undefined);
  return {
    edits: { applyEdit: (l) => l, reload: noop },
    ratings: { ratings: {}, myReviews: {}, reload: asyncNoop },
    photos: { reload: asyncNoop },
    friends: { myUsername: 'me', friendUids: [] },
    trip: { isSavedForLater: () => false, saveForLater: noop, unsaveForLater: noop, toggleLandmark: noop, removeLandmark: noop, getRegionSelection: () => [], updateTrip: noop, setMapFocus: noop, setMapFocusPoint: noop },
    toast: { show: () => 0, dismiss: noop },
    geo: { coords: null },
    admin: { adminMode: false },
    checkIn: { checkIn: noop },
    user: { uid: 'me', email: 'me@x.com' },
  };
});
vi.mock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => stable.edits }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => stable.geo }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => stable.ratings }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => stable.photos }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => stable.friends }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => stable.trip }));
vi.mock('../lib/ToastContext', () => ({
  useToast: () => stable.toast,
  // Runs apply + commit like the real one, minus the toast.
  runOptimistic: async ({ apply, commit, rollback }) => {
    apply();
    try {
      await commit();
    } catch {
      rollback();
    }
  },
}));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: vi.fn().mockResolvedValue(new File(['x'], 'p.jpg', { type: 'image/jpeg' })) }));
const packs = vi.hoisted(() => ({ ok: true, place: null }));
vi.mock('../lib/placePacks', async () => {
  const { registerPlaces, getCatalogVersion, subscribeCatalog } = await import('../data/regions');
  const { useSyncExternalStore } = await import('react');
  return {
    isPlacePackId: (id) => String(id).startsWith('osm-'),
    ensurePlacePacks: vi.fn(async () => {
      if (packs.ok) registerPlaces([packs.place]);
      return packs.ok;
    }),
    usePlacePacksVersion: () => useSyncExternalStore(subscribeCatalog, getCatalogVersion, getCatalogVersion),
  };
});
const getCustomLandmark = vi.fn();
vi.mock('../lib/customLandmarks', async (orig) => ({ ...(await orig()), getCustomLandmark: (...a) => getCustomLandmark(...a) }));
vi.mock('../lib/blocks', () => ({ blockUser: vi.fn(), listBlockedUsers: vi.fn().mockResolvedValue([]) }));
vi.mock('../lib/leaderboard', () => ({
  getMyCheckin: vi.fn().mockResolvedValue(null),
  getVisitCount: vi.fn().mockResolvedValue(0),
  addCheckinPhoto: vi.fn(),
  removeCheckinPhoto: vi.fn(),
  updateCheckinTimestamp: vi.fn(),
  MAX_CHECKIN_PHOTOS: 9,
}));
vi.mock('../lib/reviews', () => ({
  submitReview: (...a) => submitReview(...a),
  deleteMyReview: (...a) => deleteMyReview(...a),
  getMyReview: vi.fn().mockResolvedValue(null),
  getLandmarkReviews: vi.fn().mockResolvedValue([]),
  reportReview: vi.fn(),
  ratingDraftKey: () => null,
  MAX_REVIEW_PHOTOS: 3,
}));

vi.setConfig({ testTimeout: 60000 });
let container;
beforeEach(() => {
  submitReview.mockReset();
  deleteMyReview.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
});
// Unmounted after each test so the page's rating lookups are cancelled
// before the file's jsdom goes away.
let roots = [];
afterEach(async () => {
  await act(async () => roots.forEach((r) => r.unmount()));
  roots = [];
  if (container) document.body.removeChild(container);
  container = null;
});

async function mountPage(id, state) {
  const { default: LandmarkDetail } = await import('./LandmarkDetail.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[{ pathname: `/landmarks/miami/${id}`, state }]}>
        <Routes>
          <Route path="/landmarks/:region/:id" element={<LandmarkDetail />} />
        </Routes>
      </MemoryRouter>
    );
  });
  await act(async () => {});
  await act(async () => {});
  return container;
}

async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

import { MALL_STORES } from '../data/mallStores.js';
import { toPlace } from '../../scripts/osm-import/transform.js';

const dadelandData = MALL_STORES.find((m) => m.key === 'miami/osm-w144051823');
// Dadeland Mall as the Miami pack ships it (topic 'mall'), trimmed.
const dadeland = {
  id: 'osm-w144051823',
  name: 'Dadeland Mall',
  region: 'miami',
  lat: 25.690655,
  lng: -80.312495,
  categories: ['local-life'],
  topic: 'mall',
  summary: 'Mall on North Kendall Drive, Miami.',
  facts: ['Owned by Simon Property Group'],
  images: [],
  free: null,
  typicalMinutes: 120,
  source: 'osm',
  osmUrl: 'https://www.openstreetmap.org/way/144051823',
};
const restaurant = toPlace({
  type: 'node',
  id: 424243,
  lat: 25.7652,
  lon: -80.2199,
  tags: { amenity: 'restaurant', name: 'Fixture Kitchen', cuisine: 'cuban', 'addr:street': 'Southwest 8th Street' },
});
const names = (c) => [...c.querySelectorAll('.mall-stores-row .mall-stores-name')].map((n) => n.textContent);

describe('a mall page lists its stores', () => {
  it('shows every store at Dadeland with its tags and the directory link', async () => {
    packs.ok = true;
    packs.place = dadeland;
    const c = await mountPage('osm-w144051823');
    expect(c.textContent).toContain('Stores in Dadeland Mall');
    expect(names(c)).toEqual(dadelandData.stores.map((s) => s.name));
    const zara = [...c.querySelectorAll('.mall-stores-row')].find((r) => r.textContent.includes('Zara'));
    expect(zara.querySelector('.mall-stores-tag').textContent).toBe('clothing');
    expect(c.querySelector('a.mall-stores-source').getAttribute('href')).toBe(dadelandData.source);
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(submitReview).not.toHaveBeenCalled();
  });

  it('filters the stores', async () => {
    packs.ok = true;
    packs.place = dadeland;
    const c = await mountPage('osm-w144051823');
    await type(c.querySelector('.mall-stores-filter'), 'zara');
    expect(names(c)).toEqual(['Zara']);
  });

  it('scrolls to the stores once when opened from the map line', async () => {
    packs.ok = true;
    packs.place = dadeland;
    const c = await mountPage('osm-w144051823', { fromMap: true, focus: 'stores' });
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(Element.prototype.scrollIntoView.mock.contexts[0]).toBe(c.querySelector('#mall-stores'));
    // A landmark edit lands late (a new landmark object) and the page
    // re-renders (here, the catalog grows): no second scroll, and the later
    // re-check finds the list where it should be.
    const applyEdit = stable.edits.applyEdit;
    stable.edits.applyEdit = (l) => (l.id === dadeland.id ? { ...l, summary: 'Mall on North Kendall Drive.' } : l);
    try {
      const { registerPlaces } = await import('../data/regions');
      await act(async () => registerPlaces([{ ...restaurant, id: 'osm-n424299' }]));
      await act(async () => {});
      expect(c.textContent).toContain('Mall on North Kendall Drive.');
      await act(() => new Promise((r) => setTimeout(r, 700)));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);
    } finally {
      stable.edits.applyEdit = applyEdit;
    }
  });

  it('never scrolls to the stores when not opened from the map line', async () => {
    packs.ok = true;
    packs.place = dadeland;
    const c = await mountPage('osm-w144051823', { fromMap: true });
    expect(c.querySelector('#mall-stores')).toBeTruthy();
    await act(() => new Promise((r) => setTimeout(r, 700)));
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('shows no Stores section on a place that is not a mall', async () => {
    packs.ok = true;
    packs.place = restaurant;
    const c = await mountPage('osm-n424243');
    expect(c.textContent).toContain('Fixture Kitchen');
    expect(c.querySelector('#mall-stores')).toBeNull();
    expect(c.textContent).not.toContain('Stores in');
  });
});
