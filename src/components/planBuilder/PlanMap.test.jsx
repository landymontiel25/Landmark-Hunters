// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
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
  useMap: () => ({ invalidateSize() {}, setView() {}, fitBounds() {}, getContainer: () => ({ closest: () => null }), getSize: () => ({ y: 260 }) }),
}));

import PlanMap from './PlanMap';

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
});
