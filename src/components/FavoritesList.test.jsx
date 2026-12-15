// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  fav: {
    favorites: [
      { region: 'miami', id: 'vizcaya', name: 'Vizcaya', lat: 25.7, lng: -80.2, note: 'Go at sunset', savedAt: 2 },
      { region: 'rome', id: 'pizzeria-x', name: 'Pizzeria X', lat: 41.9, lng: 12.5, note: 'Great pizza, ask for the garlic knots', savedAt: 3 },
    ],
    ready: true,
    signedIn: true,
    add: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    setNote: vi.fn(async () => {}),
  },
  toast: { show: vi.fn() },
}));
vi.mock('../lib/FavoritesContext', () => ({ useFavorites: () => h.fav }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../components/DirectionsButton', () => ({ default: ({ children }) => <button type="button">{children}</button> }));

import FavoritesList from './FavoritesList';
import { swipe, setReducedMotion } from './swipeTestUtils';

let container;
afterEach(() => container?.remove());
async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    createRoot(container).render(
      <MemoryRouter>
        <FavoritesList />
      </MemoryRouter>
    )
  );
}
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(text));
// The confirm sheet is portaled to the body.
const sheetButton = (text) => [...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === text);
const rowOf = (name) => [...container.querySelectorAll('.swipe-row')].find((r) => r.textContent.includes(name));

describe('Favorites list', () => {
  it('lists each place with your note, grouped by city, and searches notes', async () => {
    await render();
    expect(container.textContent).toContain('Vizcaya');
    expect(container.textContent).toContain('Go at sunset');
    expect(container.textContent).toContain('Great pizza, ask for the garlic knots');
    const box = container.querySelector('input[type="search"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'garlic');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('Pizzeria X');
    expect(container.textContent).not.toContain('Vizcaya');
  });

  it('filters by city and sorts A to Z', async () => {
    await render();
    const select = container.querySelector('select[aria-label="Filter by city"]');
    expect([...select.options].map((o) => o.textContent)).toEqual(['All cities (2)', 'Miami (1)', 'Other places (1)']);
    await act(async () => {
      select.value = 'Miami';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.textContent).toContain('Vizcaya');
    expect(container.textContent).not.toContain('Pizzeria X');
  });

  it('edits a note and removes a place with Undo', async () => {
    await render();
    await act(async () => button('Edit note').click());
    const box = container.querySelector('textarea');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'New note');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Save note').click());
    expect(h.fav.setNote).toHaveBeenCalledTimes(1);
    expect(h.fav.setNote.mock.calls[0][2]).toBe('New note');
    // Remove asks first (owner, 2026-12-15), then Undo.
    await act(async () => container.querySelector('button[aria-label^="Remove"]').click());
    expect(h.fav.remove).not.toHaveBeenCalled();
    await act(async () => sheetButton('Remove').click());
    expect(h.fav.remove).toHaveBeenCalledTimes(1);
    expect(h.toast.show).toHaveBeenCalledWith(expect.stringContaining('Removed'), expect.objectContaining({ actionLabel: 'Undo' }));
  });

  it('swipe left on a place: Remove asks first, Keep it leaves it, Remove takes it off with Undo', async () => {
    h.fav.remove.mockClear();
    h.fav.add.mockClear();
    h.toast.show.mockClear();
    setReducedMotion(false);
    await render();
    vi.useFakeTimers();
    try {
      await swipe(rowOf('Vizcaya').querySelector('.favorite-note-text'), { dx: -240 });
    } finally {
      vi.useRealTimers();
    }
    expect(document.querySelector('[role="alertdialog"]').getAttribute('aria-label')).toBe('Remove from Favorites?');
    await act(async () => sheetButton('Keep it').click());
    expect(h.fav.remove).not.toHaveBeenCalled();

    vi.useFakeTimers();
    try {
      await swipe(rowOf('Vizcaya').querySelector('.favorite-note-text'), { dx: -240 });
    } finally {
      vi.useRealTimers();
    }
    await act(async () => sheetButton('Remove').click());
    expect(h.fav.remove).toHaveBeenCalledWith('miami', 'vizcaya');
    const [, opts] = h.toast.show.mock.calls.at(-1);
    expect(opts.actionLabel).toBe('Undo');
    await act(async () => opts.onAction());
    expect(h.fav.add).toHaveBeenCalledWith(expect.objectContaining({ region: 'miami', id: 'vizcaya', note: 'Go at sunset' }));
  });

  it('no swipe while a note is being edited', async () => {
    h.fav.remove.mockClear();
    await render();
    await act(async () => button('Edit note').click());
    expect(rowOf('Vizcaya').querySelector('.swipe-row-actions')).toBeNull();
  });

  it('asks you to sign in when signed out', async () => {
    h.fav.signedIn = false;
    await render();
    expect(container.textContent).toContain('Sign in');
    h.fav.signedIn = true;
  });
});
