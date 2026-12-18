// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act, useState } from 'react';

// placeId -> resolver for that suggestion's Place Details lookup.
const details = {};
// A test can make the address search fail.
const places = vi.hoisted(() => ({ fail: false }));
vi.mock('../lib/places', () => ({
  searchPlaces: async () => {
    if (places.fail) throw new Error('offline');
    return [
    { placeId: 'a', primary: 'Hotel A', secondary: '1 A St' },
    { placeId: 'b', primary: 'Hotel B', secondary: '2 B St' },
    ];
  },
  getPlaceDetails: (placeId) => new Promise((resolve) => (details[placeId] = resolve)),
  makeSessionToken: () => 'tok',
}));
vi.mock('../data/regions', () => ({ ALL_LANDMARKS: [], getRegion: () => null }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => ({}) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({}) }));
vi.mock('../lib/geo', () => ({ nearestRegionId: () => null }));

import LocationAutocomplete from './LocationAutocomplete';

let container;
let root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  places.fail = false;
});

describe('LocationAutocomplete', () => {
  it('required, invalid and describedBy reach the input as aria; none set, none there', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<LocationAutocomplete id="start" value="" onChange={() => {}} onSelect={() => {}} required invalid describedBy="why" />));
    const input = container.querySelector('input');
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('why');
    await act(async () => root.render(<LocationAutocomplete id="start" value="" onChange={() => {}} onSelect={() => {}} />));
    expect(input.hasAttribute('aria-required')).toBe(false);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(input.hasAttribute('aria-describedby')).toBe(false);
  });

  it('keeps the last tapped suggestion when an earlier lookup finishes later', async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    function Box() {
      const [v, setV] = useState('hotel');
      return <LocationAutocomplete id="start" value={v} onChange={setV} onSelect={onSelect} />;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<Box />));
    await act(async () => container.querySelector('input').focus());
    await act(async () => vi.advanceTimersByTime(300));
    const item = (name) => [...container.querySelectorAll('.autocomplete-item')].find((b) => b.textContent.includes(name));

    await act(async () => item('Hotel A').click());
    await act(async () => item('Hotel B').click());
    await act(async () => details.b({ primary: 'Hotel B', lat: 2, lng: 2 }));
    await act(async () => details.a({ primary: 'Hotel A', lat: 1, lng: 1 }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].primary).toBe('Hotel B');
  });

  it('a tapped row keeps focus in the box and says it was tapped', async () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    function Box() {
      const [v, setV] = useState('hotel');
      return <LocationAutocomplete id="start" value={v} onChange={setV} onSelect={onSelect} />;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<Box />));
    await act(async () => container.querySelector('input').focus());
    await act(async () => vi.advanceTimersByTime(300));
    const row = [...container.querySelectorAll('.autocomplete-item')].find((b) => b.textContent.includes('Hotel B'));

    // On a phone, the press would otherwise blur the box and pick the top row.
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    row.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);

    await act(async () => row.click());
    await act(async () => details.b({ primary: 'Hotel B', lat: 2, lng: 2 }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toMatchObject({ primary: 'Hotel B', how: 'tap' });
  });

  // Tester, 2026-12-16: after typing and clearing the plan's start field,
  // the failed search's error box stayed open over the buttons below it.
  it('clearing the field takes a failed search\'s error (and its Try again) away', async () => {
    vi.useFakeTimers();
    places.fail = true;
    let set;
    function Box() {
      const [v, setV] = useState('');
      set = setV;
      return <LocationAutocomplete id="start" value={v} onChange={setV} onSelect={() => {}} />;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<Box />));
    await act(async () => container.querySelector('input').focus());
    await act(async () => set('Bayside'));
    await act(async () => vi.advanceTimersByTime(300));
    expect(container.querySelector('.autocomplete-error[role="alert"]')).not.toBeNull();
    await act(async () => set(''));
    expect(container.querySelector('.autocomplete-error')).toBeNull();
    expect(container.querySelector('.autocomplete-list')).toBeNull();
  });
});
