// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

// Leaflet doesn't draw in jsdom: each Marker records its point and icon.
const markers = [];
const lines = [];
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div>{children}</div>,
  TileLayer: () => null,
  Polyline: ({ positions }) => {
    lines.push(positions);
    return null;
  },
  Marker: ({ position, icon, title }) => {
    markers.push({ position, anchor: icon.options.iconAnchor, title });
    return null;
  },
  useMap: () => map,
}));
// One map for every test: setView and fitBounds record the moves, and `fire`
// plays a map event (a drag, a zoom) to whatever PlanMap listens with.
const map = vi.hoisted(() => {
  const handlers = {};
  return {
    handlers,
    invalidateSize() {},
    setView: null,
    fitBounds: null,
    on(type, fn) {
      (handlers[type] ||= new Set()).add(fn);
    },
    off(type, fn) {
      handlers[type]?.delete(fn);
    },
    fire(type) {
      handlers[type]?.forEach((fn) => fn());
    },
    getContainer: () => ({ closest: () => null }),
    getSize: () => ({ y: 260 }),
  };
});
map.setView = vi.fn();
map.fitBounds = vi.fn();

import PlanMap from './PlanMap';
import { START_ZOOM, autoFitAllowed, shouldZoomToStart } from './planMapView';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('PlanMap', () => {
  it('fans out two stops at one point, keeping their true point and line', () => {
    const at = { lat: 40.66253, lng: -111.50976 };
    const root = createRoot(document.createElement('div'));
    act(() => root.render(
      <PlanMap
        stops={[
          { id: 'five5eeds', name: 'Five5eeds', ...at },
          { id: 'matilda-park-city', name: 'Matilda', ...at },
          { id: 'kaneo', name: 'Kaneo', lat: 40.7, lng: -111.5 },
        ]}
      />
    ));
    const [one, two, three] = markers.slice(-3);
    expect(one.position).toEqual([at.lat, at.lng]);
    expect(two.position).toEqual([at.lat, at.lng]);
    expect(one.anchor).not.toEqual(two.anchor);
    expect(three.anchor).toEqual([15, 15]);
    expect(lines.at(-1)).toEqual([[at.lat, at.lng], [at.lat, at.lng], [40.7, -111.5]]);
    act(() => root.unmount());
  });

  // Owner, 2026-12-14: a start you entered is pin 1 and the line begins
  // there; the landmarks are 2 on. Waldorf Astoria Park City (an approximate
  // point) and real Park City landmarks.
  const WALDORF = { name: 'Waldorf Astoria Park City', lat: 40.6869, lng: -111.5478 };
  const PARK_CITY = [
    { id: 'mcpolin-farm', name: 'McPolin Farm', lat: 40.677228, lng: -111.527224 },
    { id: 'historic-main-street-park-city', name: 'Historic Main Street', lat: 40.645746, lng: -111.497007 },
    { id: 'riverhorse-on-main', name: 'Riverhorse on Main', lat: 40.64474, lng: -111.4962 },
    { id: 'the-hirsch-goldener-hirsch', name: 'The Hirsch, Goldener Hirsch', lat: 40.6225, lng: -111.48889 },
  ];
  const draw = (props) => {
    markers.length = 0;
    lines.length = 0;
    const el = document.createElement('div');
    const root = createRoot(el);
    act(() => root.render(<PlanMap {...props} />));
    act(() => root.unmount());
    return el;
  };

  it('with a start: pin 1 is the start, the landmarks are 2 to 5, and the line begins at the start', () => {
    draw({ stops: PARK_CITY, start: WALDORF });
    expect(markers.map((m) => m.title)).toEqual([
      '1. Waldorf Astoria Park City',
      '2. McPolin Farm',
      '3. Historic Main Street',
      '4. Riverhorse on Main',
      '5. The Hirsch, Goldener Hirsch',
    ]);
    expect(markers[0].position).toEqual([WALDORF.lat, WALDORF.lng]);
    expect(lines.at(-1)[0]).toEqual([WALDORF.lat, WALDORF.lng]);
    expect(lines.at(-1)).toHaveLength(5);
  });

  it('with no start: the landmarks are 1 to 4 and the line begins at the first', () => {
    draw({ stops: PARK_CITY });
    expect(markers.map((m) => m.title)).toEqual([
      '1. McPolin Farm',
      '2. Historic Main Street',
      '3. Riverhorse on Main',
      '4. The Hirsch, Goldener Hirsch',
    ]);
    expect(lines.at(-1)[0]).toEqual([PARK_CITY[0].lat, PARK_CITY[0].lng]);
  });

  it('a start more than 80 km away is not a stop: no pin or line to it, and the landmarks are 1 to 4', () => {
    draw({ stops: PARK_CITY, start: { name: 'Home', lat: 39.9526, lng: -75.1652 } });
    expect(markers.map((m) => m.title)).toEqual([
      '1. McPolin Farm',
      '2. Historic Main Street',
      '3. Riverhorse on Main',
      '4. The Hirsch, Goldener Hirsch',
    ]);
    expect(markers).toHaveLength(4);
    expect(lines.at(-1)[0]).toEqual([PARK_CITY[0].lat, PARK_CITY[0].lng]);
  });

  // Owner, 2026-12-16: picking where you start zooms right into it, and
  // after that the map is yours: nothing yanks it back.
  describe('zooming to the start you picked', () => {
    const HOTEL = { name: 'My hotel', lat: 40.6869, lng: -111.5478 };
    const OTHER = { name: 'Other hotel', lat: 40.65, lng: -111.5 };
    let root;
    const show = (props) => act(() => root.render(<PlanMap stops={PARK_CITY} {...props} />));
    const moves = () => map.setView.mock.calls.length + map.fitBounds.mock.calls.length;
    afterEach(() => act(() => root.unmount()));
    beforeEach(() => {
      root = createRoot(document.createElement('div'));
      // A fresh map each time: our moves end at once (moveend).
      map.setView.mockReset().mockImplementation(() => map.fire('moveend'));
      map.fitBounds.mockReset().mockImplementation(() => map.fire('moveend'));
    });

    it('fits the route once before a start is picked', () => {
      show({});
      expect(map.fitBounds).toHaveBeenCalledTimes(1);
      expect(map.setView).not.toHaveBeenCalled();
    });

    it('picking a start calls setView once, at street zoom 16, on that point', () => {
      show({});
      map.fitBounds.mockClear();
      show({ start: HOTEL, focusStart: HOTEL });
      expect(map.setView).toHaveBeenCalledTimes(1);
      expect(map.setView.mock.calls[0][0]).toEqual([HOTEL.lat, HOTEL.lng]);
      expect(map.setView.mock.calls[0][1]).toBe(16);
      expect(START_ZOOM).toBe(16);
      expect(map.fitBounds).not.toHaveBeenCalled();
    });

    it('a re-render with the same start moves nothing', () => {
      show({ start: HOTEL, focusStart: HOTEL });
      const before = moves();
      show({ start: { ...HOTEL }, focusStart: { ...HOTEL } });
      show({ start: { ...HOTEL }, focusStart: { ...HOTEL } });
      expect(moves()).toBe(before);
    });

    it('a changed route after the start is picked moves nothing', () => {
      show({ start: HOTEL, focusStart: HOTEL });
      const before = moves();
      show({ stops: PARK_CITY.slice().reverse(), start: HOTEL, focusStart: HOTEL });
      show({ stops: PARK_CITY.slice(0, 2), start: HOTEL, focusStart: HOTEL });
      expect(moves()).toBe(before);
    });

    it('after you drag the map, a changed route does not refit it', () => {
      show({});
      const before = moves();
      act(() => map.fire('dragstart'));
      show({ stops: PARK_CITY.slice(0, 2) });
      expect(moves()).toBe(before);
    });

    it('after you zoom the map, a changed route does not refit it', () => {
      show({});
      const before = moves();
      act(() => map.fire('zoomstart'));
      show({ stops: PARK_CITY.slice(0, 2) });
      expect(moves()).toBe(before);
    });

    it("our own fit's zoomstart doesn't count as you: the route still refits until you move", () => {
      map.fitBounds.mockImplementation(() => {
        map.fire('zoomstart');
        map.fire('moveend');
      });
      show({});
      show({ stops: PARK_CITY.slice(0, 2) });
      expect(map.fitBounds).toHaveBeenCalledTimes(2);
    });

    it('picking a different start zooms to the new one, even after you moved the map', () => {
      show({ start: HOTEL, focusStart: HOTEL });
      act(() => map.fire('dragstart'));
      show({ start: OTHER, focusStart: OTHER });
      expect(map.setView).toHaveBeenCalledTimes(2);
      expect(map.setView.mock.calls[1][0]).toEqual([OTHER.lat, OTHER.lng]);
      expect(map.setView.mock.calls[1][1]).toBe(16);
    });

    it('a start from a location fix alone (no focusStart) never zooms to it', () => {
      show({});
      map.fitBounds.mockClear();
      show({ start: HOTEL });
      expect(map.setView).not.toHaveBeenCalled();
    });

    it('with Reduce Motion the zoom is instant', () => {
      const was = window.matchMedia;
      window.matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
      try {
        show({ start: HOTEL, focusStart: HOTEL });
        expect(map.setView.mock.calls[0][2]).toEqual({ animate: false });
      } finally {
        window.matchMedia = was;
      }
    });

    it('decides from the point alone (planMapView.js)', () => {
      expect(shouldZoomToStart(null, HOTEL)).toBe(`${HOTEL.lat},${HOTEL.lng}`);
      expect(shouldZoomToStart(`${HOTEL.lat},${HOTEL.lng}`, { ...HOTEL, name: 'Renamed' })).toBeNull();
      expect(shouldZoomToStart(`${HOTEL.lat},${HOTEL.lng}`, OTHER)).toBe(`${OTHER.lat},${OTHER.lng}`);
      expect(shouldZoomToStart(null, null)).toBeNull();
      expect(shouldZoomToStart(null, { name: 'Pending' })).toBeNull();
      expect(autoFitAllowed({ userMoved: false, startZoomed: false })).toBe(true);
      expect(autoFitAllowed({ userMoved: true, startZoomed: false })).toBe(false);
      expect(autoFitAllowed({ userMoved: false, startZoomed: true })).toBe(false);
    });
  });
});
