// @vitest-environment jsdom
// The optimistic favorites overlay (principle 9): a save or remove shows at
// once for every consumer, dims as pending, settles when the server has it,
// and rolls back to what the server has when it's refused.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  emit: null,
  writes: [],
}));
vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
vi.mock('./favorites', () => {
  // Each write waits for the test to resolve or reject it.
  const pendingWrite = (kind, args) =>
    new Promise((resolve, reject) => {
      h.writes.push({ kind, args, resolve, reject });
    });
  return {
    favoriteId: (r, i) => (r && i ? `${r}__${i}` : null),
    addFavorite: vi.fn((uid, place) => pendingWrite('add', place)),
    removeFavorite: vi.fn((uid, region, id) => pendingWrite('remove', { region, id })),
    setFavoriteNote: vi.fn(async () => {}),
    subscribeFavorites: (_uid, onRows) => {
      h.emit = onRows;
      onRows([]);
      return () => {};
    },
  };
});

import { FavoritesProvider, useFavorites } from './FavoritesContext';
import { overlayFavorites } from './favoritesOverlay';
import { addFavorite, removeFavorite } from './favorites';

const PLACE = { region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: '' };
const ROW = { ...PLACE, savedAt: 5 };

let ctx;
function Probe() {
  ctx = useFavorites();
  return null;
}
let root;
let container;
beforeEach(async () => {
  h.writes = [];
  addFavorite.mockClear();
  removeFavorite.mockClear();
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () =>
    root.render(
      <FavoritesProvider>
        <Probe />
      </FavoritesProvider>
    )
  );
});
afterEach(() => {
  act(() => root.unmount());
});

const state = () => ({
  on: ctx.isFavorite('miami', 'vizcaya'),
  pending: ctx.isPending('miami', 'vizcaya'),
  inList: ctx.favorites.some((f) => f.id === 'vizcaya'),
  got: !!ctx.getFavorite('miami', 'vizcaya'),
});
// Fires a write from the context and keeps its promise (settled or not).
const fire = (fn) => {
  let p;
  act(() => {
    p = fn();
    p.catch(() => {});
  });
  return p;
};

describe('FavoritesContext optimistic overlay', () => {
  it('flips at once, everywhere, as pending; settles when the server has it', async () => {
    expect(state()).toEqual({ on: false, pending: false, inList: false, got: false });
    const p = fire(() => ctx.add(PLACE));
    expect(addFavorite).toHaveBeenCalledOnce();
    // Before any server answer: saved for every consumer, marked pending.
    expect(state()).toEqual({ on: true, pending: true, inList: true, got: true });
    // The live list shows it (Firestore's local echo or the server's).
    await act(async () => h.emit([ROW]));
    expect(state()).toEqual({ on: true, pending: true, inList: true, got: true });
    // The write lands: final, no longer pending.
    await act(async () => h.writes[0].resolve());
    await p;
    expect(state()).toEqual({ on: true, pending: false, inList: true, got: true });
    expect(ctx.favorites).toEqual([ROW]);
  });

  it('a write that lands before the list shows it stays settled (no flicker) until the next update', async () => {
    fire(() => ctx.add(PLACE));
    await act(async () => h.writes[0].resolve());
    // Still shown, not pending, though the live list hasn't caught up.
    expect(state()).toEqual({ on: true, pending: false, inList: true, got: true });
    await act(async () => h.emit([ROW]));
    expect(state()).toEqual({ on: true, pending: false, inList: true, got: true });
    // From here on the live list alone decides (another device removed it).
    await act(async () => h.emit([]));
    expect(state().on).toBe(false);
  });

  it('a refused save rolls back to what the server has and rejects for the toast', async () => {
    const p = fire(() => ctx.add(PLACE));
    expect(state().on).toBe(true);
    await act(async () => h.writes[0].reject(new Error('permission-denied')));
    await expect(p).rejects.toThrow('permission-denied');
    // Never left looking saved.
    expect(state()).toEqual({ on: false, pending: false, inList: false, got: false });
  });

  it('a refused remove puts the favorite back, note and all', async () => {
    await act(async () => h.emit([{ ...ROW, note: 'garlic knots' }]));
    const p = fire(() => ctx.remove('miami', 'vizcaya'));
    expect(state()).toEqual({ on: false, pending: true, inList: false, got: false });
    await act(async () => h.writes[0].reject(new Error('offline')));
    await expect(p).rejects.toThrow('offline');
    expect(state()).toEqual({ on: true, pending: false, inList: true, got: true });
    expect(ctx.getFavorite('miami', 'vizcaya').note).toBe('garlic knots');
  });

  it('retry re-issues the same write', async () => {
    const p = fire(() => ctx.add({ ...PLACE, note: 'garlic knots' }));
    await act(async () => h.writes[0].reject(new Error('offline')));
    await expect(p).rejects.toThrow();
    // What the toast's Try again does: the same add again.
    const again = fire(() => ctx.add({ ...PLACE, note: 'garlic knots' }));
    expect(addFavorite).toHaveBeenCalledTimes(2);
    expect(addFavorite.mock.calls[1]).toEqual(addFavorite.mock.calls[0]);
    expect(state().on).toBe(true);
    await act(async () => h.writes[1].resolve());
    await act(async () => h.emit([{ ...ROW, note: 'garlic knots' }]));
    await again;
    expect(state()).toEqual({ on: true, pending: false, inList: true, got: true });
  });

  it('quick taps: only the newest tap decides; an older failure or success never undoes it', async () => {
    // Save, then remove before the save has landed.
    const a = fire(() => ctx.add(PLACE));
    const b = fire(() => ctx.remove('miami', 'vizcaya'));
    expect(state()).toEqual({ on: false, pending: true, inList: false, got: false });
    // The older save fails: superseded, so no rollback and no error.
    await act(async () => h.writes[0].reject(new Error('offline')));
    await expect(a).resolves.toBeUndefined();
    expect(state()).toEqual({ on: false, pending: true, inList: false, got: false });
    // Save again; the remove landing in between changes nothing on screen.
    const c = fire(() => ctx.add(PLACE));
    await act(async () => h.writes[1].resolve());
    await b;
    expect(state()).toEqual({ on: true, pending: true, inList: true, got: true });
    // The newest one is refused: back to what the server has (not saved).
    await act(async () => h.writes[2].reject(new Error('nope')));
    await expect(c).rejects.toThrow('nope');
    expect(state()).toEqual({ on: false, pending: false, inList: false, got: false });
  });

  it('keeps the list newest first with pending saves on top and pending removes gone', () => {
    const rows = [
      { region: 'r', id: 'a', savedAt: 3 },
      { region: 'r', id: 'b', savedAt: 2 },
    ];
    const pending = new Map([
      ['r__b', { on: false }],
      ['r__c', { on: true, place: { region: 'r', id: 'c', savedAt: 9 } }],
      ['r__a', { on: true, place: { region: 'r', id: 'a', savedAt: 10 } }],
    ]);
    expect(overlayFavorites(rows, pending).map((f) => f.id)).toEqual(['c', 'a']);
    expect(overlayFavorites(rows, new Map())).toBe(rows);
  });
});
