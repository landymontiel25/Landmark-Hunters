// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

// Leaflet doesn't draw in jsdom: each Marker records its point and icon.
const markers = [];
const lines = [];
// Each MapContainer mount is counted: full screen must never make a second map.
const mounts = vi.hoisted(() => ({ n: 0 }));
vi.mock('react-leaflet', async () => {
  const { useEffect } = await import('react');
  return {
  MapContainer: ({ children }) => {
    useEffect(() => {
      mounts.n += 1;
    }, []);
    return <div className="leaflet-container">{children}</div>;
  },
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
  };
});
// One map for every test: setView and fitBounds record the moves, and `fire`
// plays a map event (a drag, a zoom) to whatever PlanMap listens with.
const map = vi.hoisted(() => {
  const handlers = {};
  return {
    handlers,
    setView: null,
    fitBounds: null,
    flyTo: null,
    invalidateSize: null,
    center: { lat: 1, lng: 2 },
    zoom: 13,
    getCenter() {
      return this.center;
    },
    getZoom() {
      return this.zoom;
    },
    dragging: { enabled: true, enable() { this.enabled = true; }, disable() { this.enabled = false; } },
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
map.flyTo = vi.fn();
map.invalidateSize = vi.fn();

import PlanMap from './PlanMap';
import { START_ZOOM, STOP_ZOOM, autoFitAllowed, shouldFocusStop, shouldZoomToStart } from './planMapView';
import { routeView, saveScroll, restoreScroll } from '../../lib/fullScreenMap';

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

    it('picking a start re-reads the box first (the keyboard may have just gone), so the zoom never leaves it grey', () => {
      show({});
      const order = [];
      map.invalidateSize.mockImplementation(() => order.push('size'));
      map.setView.mockImplementation(() => {
        order.push('view');
        map.fire('moveend');
      });
      show({ start: HOTEL, focusStart: HOTEL });
      expect(order).toEqual(['size', 'view']);
      map.invalidateSize.mockReset();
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

  // Owner, 2026-12-16: a tap on a stop in the list flies the map there.
  describe('a stop tapped in the list (focusStop)', () => {
    const HOTEL = { name: 'My hotel', lat: 40.6869, lng: -111.5478 };
    let root;
    const show = (props) => act(() => root.render(<PlanMap stops={PARK_CITY} {...props} />));
    beforeEach(() => {
      root = createRoot(document.createElement('div'));
      map.setView.mockReset().mockImplementation(() => map.fire('moveend'));
      map.fitBounds.mockReset().mockImplementation(() => map.fire('moveend'));
      map.flyTo.mockReset().mockImplementation(() => {
        map.fire('zoomstart');
        map.fire('moveend');
      });
    });
    afterEach(() => act(() => root.unmount()));
    const at = (s, seq) => ({ lat: s.lat, lng: s.lng, seq });

    it('flies to the stop at street zoom, in 0.4 s', () => {
      show({});
      show({ focusStop: at(PARK_CITY[2], 1) });
      expect(map.flyTo).toHaveBeenCalledTimes(1);
      expect(map.flyTo.mock.calls[0][0]).toEqual([PARK_CITY[2].lat, PARK_CITY[2].lng]);
      expect(map.flyTo.mock.calls[0][1]).toBe(STOP_ZOOM);
      expect(map.flyTo.mock.calls[0][2]).toEqual({ duration: 0.4 });
    });

    it('a re-render with the same tap moves nothing; a second tap flies again', () => {
      show({ focusStop: at(PARK_CITY[1], 1) });
      show({ focusStop: { ...at(PARK_CITY[1], 1) } });
      expect(map.flyTo).toHaveBeenCalledTimes(1);
      show({ focusStop: at(PARK_CITY[1], 2) });
      expect(map.flyTo).toHaveBeenCalledTimes(2);
    });

    it('counts as yours: a changed route does not refit after it', () => {
      show({});
      show({ focusStop: at(PARK_CITY[0], 1) });
      const fits = map.fitBounds.mock.calls.length;
      show({ stops: PARK_CITY.slice(0, 2), focusStop: at(PARK_CITY[0], 1) });
      expect(map.fitBounds.mock.calls.length).toBe(fits);
    });

    it('a start picked after it still zooms to that start (#1038)', () => {
      show({ focusStop: at(PARK_CITY[0], 1) });
      show({ start: HOTEL, focusStart: HOTEL, focusStop: at(PARK_CITY[0], 1) });
      expect(map.setView).toHaveBeenLastCalledWith([HOTEL.lat, HOTEL.lng], START_ZOOM, { animate: true });
    });

    it('Reduce Motion: it jumps, no flight', () => {
      const was = window.matchMedia;
      window.matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
      try {
        show({ focusStop: at(PARK_CITY[0], 1) });
        expect(map.flyTo.mock.calls[0][2]).toEqual({ animate: false });
      } finally {
        window.matchMedia = was;
      }
    });

    it('decides from the tap count alone (planMapView.js)', () => {
      expect(STOP_ZOOM).toBe(16);
      expect(shouldFocusStop(null, at(PARK_CITY[0], 1))).toBe(1);
      expect(shouldFocusStop(1, at(PARK_CITY[0], 1))).toBeNull();
      expect(shouldFocusStop(1, at(PARK_CITY[0], 2))).toBe(2);
      expect(shouldFocusStop(null, null)).toBeNull();
      expect(shouldFocusStop(null, { lat: 1, lng: 2 })).toBeNull();
    });
  });

  // Owner, 2026-12-16: full screen on every trip map, the same map.
  describe('full screen', () => {
    const HOTEL = { name: 'My hotel', lat: 40.6869, lng: -111.5478 };
    let root;
    let page;
    const show = (props) => act(() => root.render(<PlanMap stops={PARK_CITY} {...props} />));
    const enterBtn = () => document.querySelector('.map-fs-enter');
    const exitBtn = () => document.querySelector('.map-fs-exit');
    beforeEach(() => {
      page = document.createElement('div');
      document.body.appendChild(page);
      root = createRoot(page);
      mounts.n = 0;
      map.center = { lat: 1, lng: 2 };
      map.zoom = 13;
      map.setView.mockReset().mockImplementation(() => map.fire('moveend'));
      map.fitBounds.mockReset().mockImplementation(() => map.fire('moveend'));
      map.invalidateSize.mockReset();
    });
    afterEach(() => {
      act(() => root.unmount());
      page.remove();
    });

    it('opens over the whole screen with the same map, fits every pin and the start, and Exit puts the view back', () => {
      show({ start: HOTEL });
      const slot = page.querySelector('.map-fs-slot.pb-map');
      expect(slot).not.toBeNull();
      expect(slot.querySelector('.map-fs .leaflet-container')).not.toBeNull();
      expect(enterBtn().getAttribute('aria-label')).toBe('Show the map full screen');
      // You moved the map first: that view comes back after.
      map.center = { lat: 40.65, lng: -111.5 };
      map.zoom = 15;
      act(() => enterBtn().click());
      const fs = document.querySelector('.map-fs.is-full');
      expect(fs.parentElement.parentElement).toBe(document.body);
      expect(slot.contains(fs)).toBe(false);
      expect(fs.getAttribute('role')).toBe('dialog');
      expect(fs.getAttribute('aria-modal')).toBe('true');
      expect(document.activeElement).toBe(exitBtn());
      expect(exitBtn().textContent).toBe('Exit full screen');
      expect(map.invalidateSize).toHaveBeenCalled();
      const [bounds, opts] = map.fitBounds.mock.calls.at(-1);
      expect(bounds).toEqual([[HOTEL.lat, HOTEL.lng], ...PARK_CITY.map((p) => [p.lat, p.lng])]);
      expect(opts.maxZoom).toBe(16);
      expect(document.body.style.overflow).toBe('hidden');
      act(() => exitBtn().click());
      expect(document.querySelector('.map-fs.is-full')).toBeNull();
      expect(slot.querySelector('.map-fs .leaflet-container')).not.toBeNull();
      expect(map.setView).toHaveBeenLastCalledWith({ lat: 40.65, lng: -111.5 }, 15, { animate: false });
      expect(document.body.style.overflow).toBe('');
      expect(document.activeElement).toBe(enterBtn());
      // One map the whole time, with its pins.
      expect(mounts.n).toBe(1);
      expect(markers.at(-1).title).toBe('5. The Hirsch, Goldener Hirsch');
    });

    it('is a modal: the page behind is inert and hidden from VoiceOver, Tab stays inside, all put back on exit', () => {
      const other = document.createElement('div');
      other.setAttribute('aria-hidden', 'false');
      const outside = document.createElement('button');
      other.appendChild(outside);
      document.body.appendChild(other);
      try {
        show({});
        act(() => enterBtn().click());
        const fs = document.querySelector('.map-fs.is-full');
        expect(page.hasAttribute('inert')).toBe(true);
        expect(page.getAttribute('aria-hidden')).toBe('true');
        expect(other.getAttribute('aria-hidden')).toBe('true');
        expect(fs.closest('[inert]')).toBeNull();
        expect(fs.closest('[aria-hidden="true"]')).toBeNull();
        // Tab from Exit (the overlay's only control here) comes back to it;
        // from outside, Tab lands inside.
        const tab = (shiftKey = false) => {
          const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
          act(() => document.activeElement.dispatchEvent(e));
          return e;
        };
        exitBtn().focus();
        expect(tab().defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(exitBtn());
        expect(tab(true).defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(exitBtn());
        outside.focus();
        tab();
        expect(fs.contains(document.activeElement)).toBe(true);
        act(() => exitBtn().click());
        expect(page.hasAttribute('inert')).toBe(false);
        expect(page.hasAttribute('aria-hidden')).toBe(false);
        expect(other.getAttribute('aria-hidden')).toBe('false');
        expect(other.hasAttribute('inert')).toBe(false);
        expect(document.activeElement).toBe(enterBtn());
      } finally {
        other.remove();
      }
    });

    // Tester, 2026-12-16: on the real flow Exit left the plan's list at the
    // top (.pb-body 150 -> 0).
    it("Exit puts the step body's scroll back after the map is in its slot again, and the button's focus never scrolls", async () => {
      const scroller = document.createElement('div');
      scroller.className = 'pb-body';
      document.body.appendChild(scroller);
      const inner = createRoot(scroller);
      let top = 0;
      const sets = [];
      Object.defineProperty(scroller, 'scrollTop', {
        configurable: true,
        get: () => top,
        set: (v) => {
          top = v;
          sets.push({ v, slotted: !!scroller.querySelector('.map-fs-slot .map-fs') });
        },
      });
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');
      try {
        act(() => inner.render(<PlanMap stops={PARK_CITY} />));
        top = 150;
        act(() => scroller.querySelector('.map-fs-enter').click());
        // Something resets the list while the map is out (a re-layout).
        top = 0;
        sets.length = 0;
        focus.mockClear();
        act(() => document.querySelector('.map-fs-exit').click());
        await act(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        expect(top).toBe(150);
        expect(sets.length).toBeGreaterThan(1);
        // Every restore ran with the map back in its slot.
        expect(sets.every((x) => x.slotted && x.v === 150)).toBe(true);
        // Focus back on the open button, never scrolling to it.
        expect(document.activeElement).toBe(scroller.querySelector('.map-fs-enter'));
        expect(focus.mock.calls.length).toBeGreaterThan(0);
        for (const call of focus.mock.calls) expect(call[0]).toEqual({ preventScroll: true });
      } finally {
        focus.mockRestore();
        act(() => inner.unmount());
        scroller.remove();
      }
    });

    it('Escape closes it, and only it', () => {
      const outer = vi.fn();
      document.addEventListener('keydown', outer);
      try {
        show({});
        act(() => enterBtn().click());
        act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        expect(document.querySelector('.map-fs.is-full')).toBeNull();
        expect(outer).not.toHaveBeenCalled();
      } finally {
        document.removeEventListener('keydown', outer);
      }
    });

    it("full screen's fit doesn't count as you moving the map: the route still refits after", () => {
      map.fitBounds.mockImplementation(() => {
        map.fire('zoomstart');
        map.fire('moveend');
      });
      show({});
      act(() => enterBtn().click());
      act(() => exitBtn().click());
      const fits = map.fitBounds.mock.calls.length;
      show({ stops: PARK_CITY.slice(0, 2) });
      expect(map.fitBounds.mock.calls.length).toBe(fits + 1);
    });

    it('cooperative (Your First Trip) on a phone: two fingers inline, one in full screen; without it one finger always', () => {
      const was = window.matchMedia;
      window.matchMedia = (q) => ({ matches: q === '(pointer: coarse)' });
      try {
        map.dragging.enabled = true;
        show({ cooperative: true });
        expect(map.dragging.enabled).toBe(false);
        expect(page.querySelector('.map-fs-hint')).not.toBeNull();
        act(() => enterBtn().click());
        expect(map.dragging.enabled).toBe(true);
        act(() => exitBtn().click());
        expect(map.dragging.enabled).toBe(false);
        act(() => root.unmount());
        root = createRoot(page);
        map.dragging.enabled = true;
        show({});
        expect(map.dragging.enabled).toBe(true);
        expect(page.querySelector('.map-fs-hint')).toBeNull();
      } finally {
        window.matchMedia = was;
      }
    });

    it('Reduce Motion: no zoom animation', () => {
      const was = window.matchMedia;
      window.matchMedia = (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' });
      try {
        show({});
        act(() => enterBtn().click());
        expect(map.fitBounds.mock.calls.at(-1)[1].animate).toBe(false);
      } finally {
        window.matchMedia = was;
      }
    });

    it('puts back the scroll of the page and the box around the map', () => {
      const box = document.createElement('div');
      const inner = document.createElement('div');
      box.appendChild(inner);
      document.body.appendChild(box);
      box.scrollTop = 120;
      const saved = saveScroll(inner);
      box.scrollTop = 0;
      restoreScroll(saved);
      expect(box.scrollTop).toBe(120);
      box.remove();
    });

    it('opens on the whole route, or a lone pin at street zoom (fullScreenMap.js)', () => {
      expect(routeView([])).toBeNull();
      expect(routeView([[1, 2]])).toEqual({ center: [1, 2], zoom: 16 });
      expect(routeView([[1, 2], [3, 4]])).toEqual({ bounds: [[1, 2], [3, 4]] });
    });
  });
});
