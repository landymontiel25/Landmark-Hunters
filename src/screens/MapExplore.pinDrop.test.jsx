// @vitest-environment jsdom
//
// The Map's long press (PinDropHandler): one press drops one pin, however
// the phone reports it. Android may fire its own contextmenu before the
// 500 ms hold timer, or after it: either way only one drop happens.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ map: null }));
vi.mock('react-leaflet', async (orig) => ({ ...(await orig()), useMap: () => h.map }));

function fakeMap() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const handlers = {};
  return {
    el,
    handlers,
    getContainer: () => el,
    on: (name, fn) => (handlers[name] = fn),
    off: (name) => delete handlers[name],
    mouseEventToContainerPoint: (p) => p,
    containerPointToLatLng: () => ({ lat: 40.5, lng: -111.5 }),
  };
}
const touch = (el, type, x = 10, y = 10) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  e.touches = type === 'touchend' ? [] : [{ clientX: x, clientY: y }];
  el.dispatchEvent(e);
};

let root;
let container;
beforeEach(() => {
  vi.useFakeTimers();
  h.map = fakeMap();
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  h.map.el.remove();
  vi.useRealTimers();
});
async function mount(onDrop) {
  const { PinDropHandler } = await import('./MapExplore.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<PinDropHandler onDrop={onDrop} disabled={false} />));
}

describe('long press on the Map', () => {
  it('a hold drops one pin', async () => {
    const onDrop = vi.fn();
    await mount(onDrop);
    touch(h.map.el, 'touchstart');
    act(() => vi.advanceTimersByTime(500));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop).toHaveBeenCalledWith({ lat: 40.5, lng: -111.5 });
  });

  it('Android contextmenu before 500 ms takes the press, and the timer skips it', async () => {
    const onDrop = vi.fn();
    await mount(onDrop);
    touch(h.map.el, 'touchstart');
    act(() => vi.advanceTimersByTime(400));
    act(() => h.map.handlers.contextmenu({ latlng: { lat: 40.6, lng: -111.6 } }));
    act(() => vi.advanceTimersByTime(200));
    expect(onDrop).toHaveBeenCalledTimes(1);
    expect(onDrop).toHaveBeenCalledWith({ lat: 40.6, lng: -111.6 });
  });

  it('contextmenu right after a hold is the same press', async () => {
    const onDrop = vi.fn();
    await mount(onDrop);
    touch(h.map.el, 'touchstart');
    act(() => vi.advanceTimersByTime(500));
    act(() => h.map.handlers.contextmenu({ latlng: { lat: 40.6, lng: -111.6 } }));
    expect(onDrop).toHaveBeenCalledTimes(1);
  });

  it('a drag is not a hold', async () => {
    const onDrop = vi.fn();
    await mount(onDrop);
    touch(h.map.el, 'touchstart', 10, 10);
    touch(h.map.el, 'touchmove', 40, 10);
    act(() => vi.advanceTimersByTime(600));
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('a right-click on a computer drops a pin, and a later one drops again', async () => {
    const onDrop = vi.fn();
    await mount(onDrop);
    act(() => h.map.handlers.contextmenu({ latlng: { lat: 1, lng: 2 } }));
    act(() => vi.advanceTimersByTime(1500));
    act(() => h.map.handlers.contextmenu({ latlng: { lat: 3, lng: 4 } }));
    expect(onDrop.mock.calls).toEqual([[{ lat: 1, lng: 2 }], [{ lat: 3, lng: 4 }]]);
  });

  it('the click right after a contextmenu drop is swallowed, so the new card stays open', async () => {
    const onDrop = vi.fn();
    await mount(onDrop);
    const heard = vi.fn();
    document.body.addEventListener('click', heard);
    act(() => h.map.handlers.contextmenu({ latlng: { lat: 1, lng: 2 } }));
    h.map.el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(heard).not.toHaveBeenCalled();
    // Only that one: a later click is a click.
    h.map.el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(heard).toHaveBeenCalledTimes(1);
    document.body.removeEventListener('click', heard);
  });

  it('a button on the new card still takes its click', async () => {
    await mount(vi.fn());
    const btn = document.createElement('button');
    h.map.el.appendChild(btn);
    const heard = vi.fn();
    btn.addEventListener('click', heard);
    act(() => h.map.handlers.contextmenu({ latlng: { lat: 1, lng: 2 } }));
    btn.click();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
