// @vitest-environment jsdom
// Save and unsave from the bookmark's Favorites tab both say so in the app's
// toast, with Undo (owner, 2026-12-31). Undo is the opposite write, so the
// live list (users/{uid}/favorites) and every screen reading it follow.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  user: { uid: 'me' },
  rows: [],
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

import { TripProvider } from '../lib/TripContext';
import SaveLandmarkButton from './SaveLandmarkButton';
import { FavoritesProvider } from '../lib/FavoritesContext';
import { MemoryRouter } from 'react-router-dom';

let container;
let root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  localStorage.clear();
});

const landmark = { id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2 };
async function mount(props = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <TripProvider>
          <FavoritesProvider>
            <SaveLandmarkButton landmark={landmark} regionId="miami" {...props} />
          </FavoritesProvider>
        </TripProvider>
      </MemoryRouter>
    )
  );
}
const bookmark = () => container.querySelector('button[aria-haspopup="dialog"]');
const tab = (label) => [...document.querySelectorAll('[role="tab"]')].find((b) => b.textContent.includes(label));
const row = (text) => [...document.querySelectorAll('.save-sheet-row')].find((b) => b.textContent.includes(text));

describe('Favorites save and unsave with Undo', () => {
  it('a save says so with Undo, and Undo removes it again', async () => {
    h.rows = [];
    h.toastShow.mockClear();
    h.addFavorite.mockClear();
    h.removeFavorite.mockClear();
    await mount();
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    await act(async () => row('Add to Favorites').click());
    expect(h.addFavorite).toHaveBeenCalledTimes(1);
    const [message, opts] = h.toastShow.mock.calls.at(-1);
    expect(message).toBe('Saved Vizcaya to Favorites.');
    expect(opts.actionLabel).toBe('Undo');
    expect(opts.tone).toBe('info');
    await act(async () => opts.onAction());
    expect(h.removeFavorite).toHaveBeenCalledWith('me', 'miami', 'vizcaya');
  });

  it('an unsave says so with Undo, and Undo saves it back with its note', async () => {
    h.rows = [{ region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: 'Go at opening', savedAt: 1 }];
    h.toastShow.mockClear();
    h.addFavorite.mockClear();
    h.removeFavorite.mockClear();
    await mount();
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    await act(async () => row('In your Favorites').click());
    expect(h.removeFavorite).toHaveBeenCalledWith('me', 'miami', 'vizcaya');
    const [message, opts] = h.toastShow.mock.calls.at(-1);
    expect(message).toBe('Removed Vizcaya from Favorites.');
    expect(opts.actionLabel).toBe('Undo');
    await act(async () => opts.onAction());
    expect(h.addFavorite).toHaveBeenCalledWith('me', { region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: 'Go at opening' });
  });

  it('a save that fails shows no Undo, only Try again', async () => {
    h.rows = [];
    h.toastShow.mockClear();
    h.addFavorite.mockImplementationOnce(async () => {
      throw new Error('denied');
    });
    await mount();
    await act(async () => bookmark().click());
    await act(async () => tab('Favorites').click());
    await act(async () => row('Add to Favorites').click());
    const [message, opts] = h.toastShow.mock.calls.at(-1);
    expect(message).toBe("Couldn't save Vizcaya.");
    expect(opts.actionLabel).toBe('Try again');
  });

  it('withLabel shows Save or Saved beside the bookmark', async () => {
    h.rows = [];
    await mount({ withLabel: true, className: 'btn btn-ghost' });
    expect(bookmark().textContent.trim()).toBe('Save');
    expect(bookmark().getAttribute('aria-label')).toBe('Save Vizcaya');
  });
});
