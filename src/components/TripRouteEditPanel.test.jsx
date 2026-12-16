// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useState } from 'react';
import TripRouteEditPanel from './TripRouteEditPanel';
import { orderedStops } from '../lib/orderedStops';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let el;
afterEach(() => el?.remove());
const stops = [
  { id: 'a', name: 'Marina' },
  { id: 'b', name: 'Beach' },
  { id: 'c', name: 'Pool' },
];
async function mount(props) {
  el = document.createElement('div');
  document.body.appendChild(el);
  await act(async () => createRoot(el).render(<TripRouteEditPanel name="Abacos" stops={stops} onReorder={() => {}} onSelectAll={() => {}} onSave={() => {}} onCancel={() => {}} {...props} />));
}
const button = (t) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === t);

describe('TripRouteEditPanel', () => {
  it('lists the stops on the route in order, each with a drag handle', async () => {
    await mount({ ids: ['c', 'a'] });
    const rows = [...el.querySelectorAll('.trip-route-edit-list li')].map((li) => li.textContent);
    expect(rows[0]).toContain('1. Pool');
    expect(rows[1]).toContain('2. Marina');
    expect(el.querySelectorAll('.drag-handle')).toHaveLength(2);
    expect(el.textContent).toContain('2 of 3 stops');
  });
  it('Select all puts the missing stops back; it is off when all are in', async () => {
    const onSelectAll = vi.fn();
    await mount({ ids: ['a'], onSelectAll });
    await act(async () => button('Select all').click());
    expect(onSelectAll).toHaveBeenCalled();
    el.remove();
    await mount({ ids: ['a', 'b', 'c'] });
    expect(button('Select all').disabled).toBe(true);
  });
  it('Save ends edit mode, and needs at least one stop', async () => {
    const onSave = vi.fn();
    await mount({ ids: ['a'], onSave });
    await act(async () => button('Save').click());
    expect(onSave).toHaveBeenCalled();
    el.remove();
    await mount({ ids: [] });
    expect(button('Save').disabled).toBe(true);
  });
});

describe('TripRouteEditPanel Cancel', () => {
  it('leaves without saving', async () => {
    const onCancel = vi.fn();
    const onSave = vi.fn();
    await mount({ ids: ['a'], onCancel, onSave });
    await act(async () => button('Cancel').click());
    expect(onCancel).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });
});

// Owner, 2026-12-15: an itinerary's start you entered is a fixed row 1; the
// stops count on from 2 and are the only rows that move. The numbers come
// from the Map's numbered list (orderedStops), passed in as `numbered`.
describe('TripRouteEditPanel with the itinerary\'s start', () => {
  const start = { name: 'Waldorf Astoria Park City', lat: 40.6869, lng: -111.5478 };
  // Points near the start, so it counts (orderedStops' 80 km check).
  const near = { a: { lat: 40.677, lng: -111.527 }, b: { lat: 40.646, lng: -111.498 }, c: { lat: 40.645, lng: -111.497 } };
  const numberedFor = (ids) => orderedStops(start, ids.map((id) => ({ ...stops.find((s) => s.id === id), ...near[id] })));
  const rows = () => [...el.querySelectorAll('.trip-route-edit-list li')].map((li) => li.querySelector('span').textContent);

  // The Map's side: it keeps the ids and numbers them, as MapExplore does.
  function Host({ initial, onReorder }) {
    const [ids, setIds] = useState(initial);
    return (
      <TripRouteEditPanel
        name="Park City"
        stops={stops}
        ids={ids}
        numbered={numberedFor(ids)}
        onReorder={(next) => {
          onReorder(next);
          setIds(next);
        }}
        onSelectAll={() => {}}
        onSave={() => {}}
        onCancel={() => {}}
      />
    );
  }

  it('shows the start as row 1 with no grip, and numbers the stops from 2', async () => {
    await mount({ ids: ['c', 'a'], numbered: numberedFor(['c', 'a']) });
    expect(rows()).toEqual(['1. Waldorf Astoria Park City', '2. Pool', '3. Marina']);
    expect(el.querySelector('.trip-route-edit-start .drag-handle')).toBeNull();
    expect(el.querySelectorAll('.drag-handle')).toHaveLength(2);
  });

  it('reordering the stops keeps the start at 1, and the new order never includes it', async () => {
    const onReorder = vi.fn();
    el = document.createElement('div');
    document.body.appendChild(el);
    await act(async () => createRoot(el).render(<Host initial={['a', 'b', 'c']} onReorder={onReorder} />));
    // The first stop can't move above the start.
    await act(async () => el.querySelectorAll('.drag-handle')[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
    expect(onReorder).not.toHaveBeenCalled();
    await act(async () => el.querySelectorAll('.drag-handle')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
    expect(onReorder).toHaveBeenLastCalledWith(['b', 'a', 'c']);
    expect(rows()).toEqual(['1. Waldorf Astoria Park City', '2. Beach', '3. Marina', '4. Pool']);
  });

  it('with no start, the stops are 1 on, as before', async () => {
    await mount({ ids: ['a', 'b'] });
    expect(el.querySelector('.trip-route-edit-start')).toBeNull();
    expect(rows()).toEqual(['1. Marina', '2. Beach']);
  });
});
