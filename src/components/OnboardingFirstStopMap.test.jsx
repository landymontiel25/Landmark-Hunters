// @vitest-environment jsdom
// Onboarding's first-stop map under GPS drift (owner, 2026-12-16). Measured
// in the Test tab: the map panned on every fix, the pins were redrawn 32
// times and the blue dot 16 times in 10 s. Leaflet doesn't draw in jsdom, so
// react-leaflet is a stand-in that counts what the real one would do: a
// marker made (mounted), its icon set again (Leaflet draws the pin again),
// a line's points set again, and the map framed (setView, fitBounds).
import { describe, it, expect, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect, useRef } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const seen = vi.hoisted(() => ({ made: {}, icons: {}, moves: {}, lines: 0, frames: 0 }));
vi.mock('react-leaflet', () => {
  const map = {
    invalidateSize() {},
    setView() {
      seen.frames += 1;
    },
    fitBounds(points) {
      seen.frames += 1;
      seen.lastFit = points;
    },
    getCenter: () => ({ lat: 40.65, lng: -111.5 }),
    getZoom: () => 14,
    getSize: () => ({ x: 390, y: 240 }),
  };
  function Marker({ title, icon, position, pane }) {
    const last = useRef(null);
    useEffect(() => {
      seen.html = { ...(seen.html || {}), [title]: icon?.options?.html };
      seen.panes = { ...(seen.panes || {}), [title]: pane || 'markerPane' };
    });
    useEffect(() => {
      seen.made[title] = (seen.made[title] || 0) + 1;
    }, [title]);
    useEffect(() => {
      if (last.current && last.current.icon !== icon) seen.icons[title] = (seen.icons[title] || 0) + 1;
      if (last.current && last.current.position !== position) seen.moves[title] = (seen.moves[title] || 0) + 1;
      last.current = { icon, position };
    });
    return null;
  }
  function Polyline({ positions }) {
    const last = useRef(null);
    useEffect(() => {
      if (last.current !== positions) seen.lines += 1;
      last.current = positions;
    });
    return null;
  }
  return {
    MapContainer: ({ children }) => <div>{children}</div>,
    TileLayer: () => null,
    Marker,
    Pane: ({ name, style, children }) => (
      <div className="stub-pane" data-name={name} data-z={style?.zIndex}>
        {children}
      </div>
    ),
    Polyline,
    useMap: () => map,
  };
});

import OnboardingFirstStopMap from './OnboardingFirstStopMap';

const STOPS = [
  { id: 'egyptian', name: 'Egyptian Theatre', lat: 40.6458, lng: -111.4974 },
  { id: 'mcpolin', name: 'McPolin Farm', lat: 40.6772, lng: -111.5272 },
];
// 20 fixes a second apart, 15 to 40 m around a spot near the first stop.
const drift = Array.from({ length: 20 }, (_, i) => {
  const m = (15 + ((i * 7) % 26)) * (i % 2 ? 1 : -1);
  return { lat: 40.6462 + m / 111320, lng: -111.4978 + (i % 3 ? m : -m) / 84000, accuracy: 10 + (i % 4) * 12 };
});
const PATH = [
  [40.6462, -111.4978],
  [40.646, -111.4976],
  [40.6458, -111.4974],
];

describe('OnboardingFirstStopMap', () => {
  it('20 drifting fixes: framed once, the blue dot made once and moved in place, pins and route never redrawn', () => {
    const root = createRoot(document.createElement('div'));
    for (const origin of drift) {
      // The route's points come back as a new array each time, the same line.
      act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={origin} path={PATH.map((p) => [...p])} />));
    }
    expect(seen.frames).toBe(1);
    expect(seen.made['You are here']).toBe(1);
    expect(seen.icons['You are here'] || 0).toBe(0);
    expect(seen.moves['You are here']).toBe(drift.length - 1);
    for (const t of ['1. Egyptian Theatre', '2. McPolin Farm']) {
      expect(seen.made[t]).toBe(1);
      expect(seen.icons[t] || 0).toBe(0);
      expect(seen.moves[t] || 0).toBe(0);
    }
    // Each of the two lines (the white halo and the blue route) set once.
    expect(seen.lines).toBe(2);

    // A new set of stops is framed again, once.
    act(() => root.render(<OnboardingFirstStopMap steady stops={[STOPS[1], STOPS[0]]} origin={drift[0]} path={PATH} />));
    expect(seen.frames).toBe(2);
    act(() => root.unmount());
  });

  it('steady: a first fix after the frame (without you) frames once more to include you, then never again', () => {
    seen.frames = 0;
    const root = createRoot(document.createElement('div'));
    act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={null} path={null} />));
    expect(seen.frames).toBe(1);
    act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={drift[0]} path={null} />));
    expect(seen.frames).toBe(2);
    for (const origin of drift.slice(1)) act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={origin} path={PATH} />));
    // Lost and found again: still no more framing.
    act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={null} path={PATH} />));
    act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={drift[3]} path={PATH} />));
    expect(seen.frames).toBe(2);
    act(() => root.unmount());
  });

  it('without steady (the Itinerary +): framed again when your fix moves, as before', () => {
    seen.frames = 0;
    const root = createRoot(document.createElement('div'));
    for (const origin of drift.slice(0, 5)) act(() => root.render(<OnboardingFirstStopMap stops={STOPS} origin={origin} path={null} />));
    expect(seen.frames).toBe(5);
    act(() => root.unmount());
  });

  // Owner, 2026-12-16: it shows the trip's numbered stops, so it has the
  // trip maps' full screen, the same map with every stop and you in view.
  it('has full screen: every stop and you, the same map, and Exit closes it', () => {
    const page = document.createElement('div');
    document.body.appendChild(page);
    const root = createRoot(page);
    act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={drift[0]} path={null} />));
    const made = { ...seen.made };
    expect(page.querySelector('.map-fs-slot.oof-map .map-fs.oof-map-live')).not.toBeNull();
    act(() => page.querySelector('.map-fs-enter').click());
    expect(document.querySelector('.map-fs.is-full')).not.toBeNull();
    expect(seen.lastFit).toEqual([[drift[0].lat, drift[0].lng], ...STOPS.map((s) => [s.lat, s.lng])]);
    act(() => document.querySelector('.map-fs-exit').click());
    expect(document.querySelector('.map-fs.is-full')).toBeNull();
    expect(seen.made).toEqual(made);
    act(() => root.unmount());
    page.remove();
  });

  // Owner, 2027-01-01: the check-in step's numbers are blue until you've
  // checked in there, green after, like every itinerary pin.
  it('numbered pins are blue to do and green once checked in', () => {
    const el = document.createElement('div');
    const root = createRoot(el);
    act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={null} path={null} claimedMap={{ mcpolin: true }} />));
    expect(seen.html['1. Egyptian Theatre']).toContain('stop-num-todo');
    expect(seen.html['2. McPolin Farm']).toContain('stop-num-done');
    act(() => root.unmount());
  });

  it('your dot is in the top pane, above the numbered pins', async () => {
    const { USER_DOT_PANE, USER_DOT_PANE_Z } = await import('../lib/userDot');
    const el = document.createElement('div');
    const root = createRoot(el);
    act(() => root.render(<OnboardingFirstStopMap steady stops={STOPS} origin={drift[0]} path={null} />));
    expect(seen.panes['You are here']).toBe(USER_DOT_PANE);
    expect(seen.panes['1. Egyptian Theatre']).toBe('markerPane');
    expect(Number(el.querySelector(`.stub-pane[data-name="${USER_DOT_PANE}"]`).dataset.z)).toBe(USER_DOT_PANE_Z);
    act(() => root.unmount());
  });
});
