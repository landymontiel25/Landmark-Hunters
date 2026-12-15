// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  user: null,
  rows: [],
  listeners: [],
  addFavorite: vi.fn(async () => {}),
  setFavoriteNote: vi.fn(async () => {}),
  removeFavorite: vi.fn(async () => {}),
  toastShow: vi.fn(),
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('../lib/favorites', () => ({
  FAVORITE_NOTE_MAX: 500,
  favoriteId: (r, i) => `${r}__${i}`,
  addFavorite: h.addFavorite,
  setFavoriteNote: h.setFavoriteNote,
  removeFavorite: h.removeFavorite,
  subscribeFavorites: (_uid, cb) => {
    cb(h.rows);
    return () => {};
  },
}));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: h.toastShow }) }));
vi.mock('../lib/groupTrips', () => ({
  listMyGroupTrips: async () => [],
  toggleGroupLandmark: async () => {},
  addGroupPlace: async () => {},
  removeGroupPlace: async () => {},
}));

import { TripProvider, useTrip } from '../lib/TripContext';
import SaveLandmarkButton, { ItinerarySheet } from './SaveLandmarkButton';
import { FavoritesProvider } from '../lib/FavoritesContext';
import { MemoryRouter } from 'react-router-dom';
import { glassSheetKit } from '../lib/glassSheetTestKit';

let container;
let root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  localStorage.clear();
});

let tripRef;
function Probe() {
  tripRef = useTrip().trip;
  return null;
}

describe('SaveLandmarkButton', () => {
  const mount = async (children) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <MemoryRouter>
          <TripProvider>
            <FavoritesProvider>{children}</FavoritesProvider>
            <Probe />
          </TripProvider>
        </MemoryRouter>
      )
    );
  };
  const bookmark = () => container.querySelector('button[aria-haspopup="dialog"]');
  const row = (text) => [...document.querySelectorAll('.save-sheet-row')].find((b) => b.textContent.includes(text));
  const landmark = { id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2 };

  const tab = (label) => [...document.querySelectorAll('[role="tab"]')].find((b) => b.textContent.includes(label));

  it('the bookmark opens a sheet with two tabs: Itinerary and Favorites', async () => {
    h.user = null;
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    await act(async () => bookmark().click());
    expect(tab('Itinerary').getAttribute('aria-selected')).toBe('true');
    expect(tab('Favorites').getAttribute('aria-selected')).toBe('false');
    expect(document.body.textContent).toContain('Add it to an itinerary');
    // Favorites shows its own content and hides the itinerary rows.
    await act(async () => tab('Favorites').click());
    expect(document.body.textContent).toContain('Sign in');
    expect(document.body.textContent).not.toContain('Add it to an itinerary');
    await act(async () => tab('Itinerary').click());
    await act(async () => row('Start a Miami itinerary').click());
    expect(tripRef.byRegion.miami).toEqual(['vizcaya']);
    expect(tripRef.savedForLater).toEqual([]);
    const done = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Done');
    await act(async () => done.click());
    // It slides away first (glass sheet), then closes.
    await vi.waitFor(() => expect(document.body.textContent).not.toContain('Add it to an itinerary'));
  });

  it('icons crossfade between states: bookmark, Favorites tab and row marks', async () => {
    h.user = { uid: 'me' };
    h.rows = [{ region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: '', savedAt: 1 }];
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    // Saved: the filled bookmark shows, hidden from assistive tech; the name
    // still comes from the button's aria-label.
    const swap = bookmark().querySelector('.icon-swap');
    expect(swap.dataset.state).toBe('filled');
    expect(swap.getAttribute('aria-hidden')).toBe('true');
    expect(bookmark().getAttribute('aria-label')).toBe('Saved. Change how Vizcaya is saved');
    await act(async () => bookmark().click());
    // The Favorites tab shows the check; the star sits hidden behind it.
    const favSwap = tab('Favorites').querySelector('.icon-swap');
    expect(favSwap.dataset.state).toBe('on');
    expect(favSwap.querySelector('[data-active="true"]').textContent).toBe('\u{2705}');
    expect(favSwap.querySelector('[data-active="false"]').getAttribute('aria-hidden')).toBe('true');
    // An itinerary row's + crossfades to a check when tapped.
    const start = row('Start a Miami itinerary');
    expect(start.querySelector('.icon-swap').dataset.state).toBe('off');
    await act(async () => start.click());
    expect(tripRef.byRegion.miami).toEqual(['vizcaya']);
    const mark = row('Miami').querySelector('.icon-swap');
    expect(mark.dataset.state).toBe('on');
  });

  it('signed in: Add to Favorites saves the place', async () => {
    h.user = { uid: 'me' };
    h.rows = [];
    h.addFavorite.mockClear();
    h.setFavoriteNote.mockClear();
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    await act(async () => row('Add to Favorites').click());
    expect(h.addFavorite).toHaveBeenCalledWith('me', { region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: '' });
  });

  it("Add to Favorites that didn't save offers Try again, which saves it again", async () => {
    h.user = { uid: 'me' };
    h.rows = [];
    h.addFavorite.mockClear();
    h.addFavorite.mockRejectedValueOnce(new Error('offline'));
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    await act(async () => row('Add to Favorites').click());
    const [message, opts] = h.toastShow.mock.calls.at(-1);
    expect(message).toBe("Couldn't save Vizcaya.");
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(h.addFavorite).toHaveBeenCalledTimes(2);
    expect(h.addFavorite.mock.calls[1]).toEqual(h.addFavorite.mock.calls[0]);
  });

  it('a favorite place fills the bookmark and shows its note, which can be edited', async () => {
    h.user = { uid: 'me' };
    h.rows = [{ region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: 'Go at sunset', savedAt: 1 }];
    h.setFavoriteNote.mockClear();
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    expect(bookmark().className).toContain('is-saved');
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    const box = document.querySelector('textarea');
    expect(box.value).toBe('Go at sunset');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(box, 'Go at sunset, bring cash');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save note').click());
    expect(h.setFavoriteNote).toHaveBeenCalledWith('me', 'miami', 'vizcaya', 'Go at sunset, bring cash');
  });

  // Owner ask 2026-10-24: a place can go on any itinerary you have, with its
  // own city's first.
  it("lists this city's itinerary first, then every other one, and adds across cities as a linked place", async () => {
    localStorage.setItem(
      'landmarkhunters.trip.v1',
      JSON.stringify({ byRegion: { 'san-francisco': ['ferry-building'], miami: ['vizcaya'] }, itineraryNames: { 'san-francisco': 'SF Weekend' } })
    );
    const landmark = { id: 'south-pointe-park', name: 'South Pointe Park and Pier', lat: 25.765, lng: -80.134 };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <TripProvider>
          <ItinerarySheet landmark={landmark} regionId="miami" onClose={() => {}} />
          <Probe />
        </TripProvider>
      )
    );
    const rows = [...document.querySelectorAll('.save-sheet-row')];
    expect(rows.map((b) => b.textContent)).toEqual([expect.stringContaining('Miami'), expect.stringContaining('SF Weekend')]);

    await act(async () => rows[0].click());
    await act(async () => rows[1].click());
    expect(tripRef.byRegion.miami).toEqual(['vizcaya', 'south-pointe-park']);
    expect(tripRef.byRegion['san-francisco']).toEqual(['ferry-building']);
    expect(tripRef.placesByRegion['san-francisco']).toEqual([
      expect.objectContaining({ id: 'lm:miami:south-pointe-park', fromRegion: 'miami', landmarkId: 'south-pointe-park', lat: 25.765 }),
    ]);

    await act(async () => rows[1].click());
    expect(tripRef.placesByRegion['san-francisco']).toBeUndefined();
  });

  // Principle 9: the favorite row answers the tap itself, not the server.
  it('Add to Favorites flips the row and the bookmark at once, dimmed until saved, and rolls back when refused', async () => {
    h.user = { uid: 'me' };
    h.rows = [];
    h.addFavorite.mockClear();
    h.toastShow.mockClear();
    let refuse;
    h.addFavorite.mockImplementationOnce(() => new Promise((_, rej) => (refuse = rej)));
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    await act(async () => row('Add to Favorites').click());
    // Before the server answers: shown saved, pending, still tappable.
    const fav = row('In your Favorites');
    expect(fav.className).toContain('on');
    expect(fav.hasAttribute('data-pending')).toBe(true);
    expect(fav.disabled).toBe(false);
    expect(fav.querySelector('.icon-swap').dataset.state).toBe('on');
    expect(bookmark().className).toContain('is-saved');
    expect(bookmark().hasAttribute('data-pending')).toBe(true);
    // A screen reader hears it's saving, never "Saved" yet.
    expect(bookmark().getAttribute('aria-label')).toBe('Saving Vizcaya to your favorites…');
    expect(fav.textContent).toContain('(saving)');
    // Refused: back to not saved, nothing pending, and the toast offers Try again.
    await act(async () => refuse(new Error('offline')));
    expect(row('Add to Favorites').className).not.toContain(' on');
    expect(row('Add to Favorites').hasAttribute('data-pending')).toBe(false);
    expect(bookmark().className).not.toContain('is-saved');
    expect(bookmark().hasAttribute('data-pending')).toBe(false);
    expect(bookmark().getAttribute('aria-label')).toBe('Save Vizcaya');
    expect(row('Add to Favorites').textContent).not.toContain('(saving)');
    expect(h.toastShow.mock.calls.at(-1)[0]).toBe("Couldn't save Vizcaya.");
    // Try again sends the same save, shown at once again.
    await act(async () => h.toastShow.mock.calls.at(-1)[1].onAction());
    expect(h.addFavorite).toHaveBeenCalledTimes(2);
    expect(h.addFavorite.mock.calls[1]).toEqual(h.addFavorite.mock.calls[0]);
    expect(row('In your Favorites').hasAttribute('data-pending')).toBe(false);
  });

  it('a second tap while saving changes it straight back', async () => {
    h.user = { uid: 'me' };
    h.rows = [];
    h.addFavorite.mockClear();
    h.removeFavorite.mockClear();
    h.addFavorite.mockImplementationOnce(() => new Promise(() => {}));
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    await act(async () => row('Add to Favorites').click());
    await act(async () => row('In your Favorites').click());
    expect(h.removeFavorite).toHaveBeenCalledWith('me', 'miami', 'vizcaya');
    // The remove (the newest tap) landed; the save still hanging can't undo it.
    expect(row('Add to Favorites').hasAttribute('data-pending')).toBe(false);
    expect(bookmark().className).not.toContain('is-saved');
  });
  it('a refused remove keeps a note typed but not yet saved, and says Removing while pending', async () => {
    h.user = { uid: 'me' };
    h.rows = [{ region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: 'Go at sunset', savedAt: 1 }];
    h.toastShow.mockClear();
    let refuse;
    h.removeFavorite.mockImplementationOnce(() => new Promise((_, rej) => (refuse = rej)));
    await mount(<SaveLandmarkButton landmark={landmark} regionId="miami" />);
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    const box = () => document.querySelector('textarea');
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(box(), 'Go at sunset, bring cash');
      box().dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => row('In your Favorites').click());
    expect(bookmark().getAttribute('aria-label')).toBe('Removing Vizcaya from your favorites…');
    await act(async () => refuse(new Error('offline')));
    expect(row('In your Favorites')).toBeTruthy();
    expect(box().value).toBe('Go at sunset, bring cash');
    expect(h.toastShow.mock.calls.at(-1)[0]).toBe("Couldn't remove Vizcaya.");
  });
});

// Principle 4: the save sheet is a glass sheet now. Same rows and Done; a
// swipe down closes it, a short one springs back, a pull up rubber-bands.
describe('SaveLandmarkButton sheet motion', () => {
  const k = glassSheetKit();
  const landmark = { id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2 };
  const mount = async () => {
    k.install();
    h.user = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <MemoryRouter>
          <TripProvider>
            <FavoritesProvider>
              <SaveLandmarkButton landmark={landmark} regionId="miami" />
            </FavoritesProvider>
          </TripProvider>
        </MemoryRouter>
      )
    );
    await act(async () => container.querySelector('button[aria-haspopup="dialog"]').click());
    await k.tick(120);
  };
  afterEach(() => k.uninstall());
  const sheet = () => document.querySelector('[role="dialog"][aria-label="Add it to an itinerary"]');
  const done = () => [...document.querySelectorAll('.save-sheet-actions button')].find((b) => b.textContent === 'Done');

  it('is a glass sheet with the same tabs, rows and Done', async () => {
    await mount();
    expect(sheet().classList.contains('glass-sheet')).toBe(true);
    expect(sheet().classList.contains('save-sheet')).toBe(true);
    expect(k.backdrop().classList.contains('save-sheet-backdrop')).toBe(true);
    expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual([expect.stringContaining('Itinerary'), expect.stringContaining('Favorites')]);
    expect(document.querySelectorAll('.save-sheet-row').length).toBeGreaterThan(0);
    expect(done()).toBeTruthy();
  });

  it('a drag down past half closes it', async () => {
    await mount();
    await k.drag(260, 600);
    await k.tick(120);
    expect(sheet()).toBeNull();
  });

  it('a short drag springs back; a pull up rubber-bands', async () => {
    await mount();
    await k.drag(60, 600);
    await k.tick(120);
    expect(sheet()).toBeTruthy();
    expect(k.card().style.transform).toBe('');
    const y = await k.pullUp(200);
    expect(y).toBeLessThan(0);
    expect(Math.abs(y)).toBeLessThan(200);
    await k.tick(120);
    expect(sheet()).toBeTruthy();
  });

  it('Done slides it away, then closes it', async () => {
    await mount();
    await act(async () => done().click());
    expect(k.backdrop().classList.contains('is-closing')).toBe(true);
    await k.tick(120);
    expect(sheet()).toBeNull();
  });
});
