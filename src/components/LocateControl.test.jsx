// @vitest-environment jsdom
// The map's locate-me button with no fix yet (pre-launch sweep, 2026-12-31):
// never a disabled "Locating…", a tap asks for location again.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const fly = vi.hoisted(() => vi.fn());
vi.mock('react-leaflet', () => ({ useMap: () => ({}) }));
vi.mock('../lib/mapMotion', () => ({ flyMap: (...a) => fly(...a) }));
const { default: LocateControl } = await import('./LocateControl.jsx');

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  fly.mockClear();
});
async function render(props) {
  host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => (root = createRoot(host)).render(<LocateControl radiusMiles={1} zoomFor={() => 15} {...props} />));
  return host.querySelector('button');
}

describe('LocateControl', () => {
  it('still waiting on the first fix: tappable, says so, and a tap asks again', async () => {
    const onRetry = vi.fn();
    const b = await render({ coords: null, locationOff: false, onRetry });
    expect(b.disabled).toBe(false);
    expect(b.getAttribute('aria-label')).toBe('Locating… Tap to try again');
    await act(async () => b.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('location off: tappable and asks again', async () => {
    const onRetry = vi.fn();
    const b = await render({ coords: null, locationOff: true, onRetry });
    expect(b.getAttribute('aria-label')).toBe('Location is off. Tap to try again');
    await act(async () => b.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('with a fix: centers on you', async () => {
    const onRetry = vi.fn();
    const b = await render({ coords: { lat: 25.7, lng: -80.2 }, locationOff: false, onRetry });
    await act(async () => b.click());
    expect(fly).toHaveBeenCalledWith({}, [25.7, -80.2], 15);
    expect(onRetry).not.toHaveBeenCalled();
  });
});
