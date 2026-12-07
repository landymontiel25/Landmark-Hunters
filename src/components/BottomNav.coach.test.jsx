// @vitest-environment jsdom
// The Itinerary coach's first step (owner, 2026-12-06): a pulsing gold ring
// around the Itinerary tab, only while the coach is on 'tab'. Decorative:
// hidden from screen readers and never in the way of a tap.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const auth = { user: { uid: 'me', email: 'me@example.com' } };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/useFeedGate', () => ({ useFeedCity: () => null }));

import BottomNav from './BottomNav';
import { startItineraryCoach, coachOpenedItinerary, coachBuiltTrip } from '../lib/itineraryCoach';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
});

function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter>
        <BottomNav />
      </MemoryRouter>
    )
  );
  return container;
}
const ring = (el) => el.querySelector('.itin-coach-tab-ring');

describe('BottomNav Itinerary coach pulse', () => {
  it('marks the Itinerary tab with data-tab="itinerary"', () => {
    const el = render();
    const tab = el.querySelector('[data-tab="itinerary"]');
    expect(tab).not.toBeNull();
    expect(tab.textContent).toContain('Itinerary');
  });

  it('shows no ring while the coach is off', () => {
    expect(ring(render())).toBeNull();
  });

  it("rings the Itinerary tab only on 'tab', live, and is decorative", () => {
    const el = render();
    act(() => startItineraryCoach('me'));
    const r = ring(el);
    expect(r).not.toBeNull();
    expect(el.querySelector('[data-tab="itinerary"]').contains(r)).toBe(true);
    expect(r.getAttribute('aria-hidden')).toBe('true');
    // Only one ring, on the Itinerary tab.
    expect(el.querySelectorAll('.itin-coach-tab-ring')).toHaveLength(1);

    act(() => coachOpenedItinerary('me'));
    expect(ring(el)).toBeNull();
  });

  it("never rings once the coach is 'done'", () => {
    coachBuiltTrip('me');
    const el = render();
    act(() => startItineraryCoach('me'));
    expect(ring(el)).toBeNull();
  });

  it('pointer-events none on the ring (CSS)', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/styles/new-ui-live.css', 'utf8');
    expect(css).toMatch(/\.itin-coach-tab-ring \{[^}]*pointer-events: none;/);
  });
});
