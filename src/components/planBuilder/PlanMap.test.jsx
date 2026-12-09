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
});
