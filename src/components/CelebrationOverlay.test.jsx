// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

// The level-up popup follows the rank by landmarks visited (lib/ranks.js):
// the first level seen is only recorded, a higher one later is celebrated,
// and the old points-level key never counts as a baseline.
const badges = { stats: { totalPoints: 0, checkins: 0 }, landmarksVisited: 0, landmarksLoaded: true, justEarned: [], dismissJustEarned: () => {} };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../lib/BadgesContext', () => ({ useBadges: () => badges }));

const { default: CelebrationOverlay } = await import('./CelebrationOverlay');
const { closeCheckInOverlays } = await import('../lib/closeCheckInOverlays');

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const show = (visited, checkins = visited, loaded = true) => {
  Object.assign(badges, { landmarksVisited: visited, landmarksLoaded: loaded, stats: { totalPoints: 999999, checkins } });
  act(() => root.render(<CelebrationOverlay />));
};

describe('CelebrationOverlay level-up', () => {
  it('records the first rank seen as the baseline, then celebrates a higher one', () => {
    localStorage.setItem('lh-last-level-u1', '3'); // the old points level: ignored
    show(74);
    expect(container.textContent).toBe('');
    expect(localStorage.getItem('lh-last-rank-u1')).toBe('6');
    show(75);
    expect(container.textContent).toContain('Level Up');
    expect(container.textContent).toContain('Level 7 · Voyager');
    expect(container.textContent).toContain('Navigator');
    expect(localStorage.getItem('lh-last-rank-u1')).toBe('7');
  });

  it('a new traveler at 0 gets Explorer celebrated on the first visit', () => {
    show(0);
    expect(localStorage.getItem('lh-last-rank-u1')).toBe('0');
    show(1);
    expect(container.textContent).toContain('Level 1 · Explorer');
  });

  it('never takes a still-loading or failed check-in read as the baseline', () => {
    show(0, 0, false);
    expect(localStorage.getItem('lh-last-rank-u1')).toBeNull();
    show(0, 12); // stats say 12 check-ins, the map says none: not real
    expect(localStorage.getItem('lh-last-rank-u1')).toBeNull();
  });

  it("closes at once when a toast's button goes to another screen (the photo bonus Settings)", () => {
    show(0);
    show(1);
    expect(container.textContent).toContain('Level Up');
    act(() => closeCheckInOverlays());
    expect(container.textContent).toBe('');
  });

  it('the close dismisses every badge waiting, not only the first', () => {
    const dismiss = vi.fn();
    Object.assign(badges, { justEarned: [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }], dismissJustEarned: dismiss });
    try {
      show(0);
      act(() => closeCheckInOverlays());
      expect(dismiss.mock.calls.map((c) => c[0])).toEqual(['b1', 'b2', 'b3']);
    } finally {
      Object.assign(badges, { justEarned: [], dismissJustEarned: () => {} });
    }
  });
});
