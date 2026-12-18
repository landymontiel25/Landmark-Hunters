// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The plan with its real map (PlanMap, FullScreenMap): going full screen and
// back keeps everything on the plan (owner, 2026-12-16). Leaflet doesn't
// draw in jsdom; each MapContainer mount is counted.
const mounts = vi.hoisted(() => ({ n: 0 }));
const map = vi.hoisted(() => ({
  on() {},
  off() {},
  invalidateSize() {},
  setView() {},
  fitBounds() {},
  flyTo() {},
  getCenter: () => ({ lat: 25.77, lng: -80.19 }),
  getZoom: () => 13,
  getSize: () => ({ x: 390, y: 489 }),
  getContainer: () => ({ closest: () => null }),
}));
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
    Polyline: () => null,
    Marker: ({ title }) => <span className="pin">{title}</span>,
    useMap: () => map,
  };
});
vi.mock('../../lib/smartSearch', () => ({ useSmartCitySearch: () => ({ cities: [], loading: false }) }));
vi.mock('../LandmarkThumb', () => ({ default: ({ landmark }) => <span className="thumb">{landmark?.name}</span> }));
vi.mock('../../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, loading: false }) }));
const auto = vi.hoisted(() => ({ last: null }));
vi.mock('../LocationAutocomplete', () => ({
  default: (props) => {
    auto.last = props;
    return <input id={props.id} name={props.name} value={props.value} onChange={(e) => props.onChange(e.target.value)} />;
  },
}));
vi.mock('../../lib/landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 },
  loadLandmarkRatings: () => Promise.resolve({ google: null, googleNoRating: true }),
}));
vi.mock('../../lib/haptics', () => ({ success: () => {} }));

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

const $ = (sel) => container.querySelector(sel);
const $$ = (sel) => [...container.querySelectorAll(sel)];
const click = (node) => act(async () => node.click());
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

describe('PlanBuilder: the map full screen', () => {
  it('going full screen and back keeps the picks, the starting point and the one map', async () => {
    const { default: PlanBuilder } = await import('./PlanBuilder.jsx');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onStart = vi.fn();
    await act(async () => root.render(<PlanBuilder mode="onboarding" onStart={onStart} />));
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    await click($('.pb-cat'));
    await click($('.pb-next'));
    const boxes = $$('[role="checkbox"]');
    await click(boxes[0]);
    await click(boxes[1]);
    await click($('.pb-next'));
    // The lazy map arrives.
    for (let i = 0; i < 50 && !document.querySelector('.map-fs-enter'); i += 1) await settle();
    const first = $$('.pb-stop-name')[0].textContent;
    await act(async () => auto.last.onSelect({ primary: 'My hotel', lat: 25.79, lng: -80.13, how: 'tap' }));
    const stops = $$('.pb-stop-name').map((n) => n.textContent);
    expect(stops[0]).toBe('My hotel');
    expect(stops).toContain(first);

    await click(document.querySelector('.map-fs-enter'));
    expect(document.querySelector('.map-fs.is-full')).not.toBeNull();
    // The plan underneath is untouched.
    expect($('#pb-start').value).toBe('My hotel');
    expect($$('.pb-stop-name').map((n) => n.textContent)).toEqual(stops);

    await click(document.querySelector('.map-fs-exit'));
    expect(document.querySelector('.map-fs.is-full')).toBeNull();
    expect($('.pb-map .map-fs .leaflet-container')).not.toBeNull();
    expect(mounts.n).toBe(1);
    expect($('#pb-start').value).toBe('My hotel');
    expect($$('.pb-stop-name').map((n) => n.textContent)).toEqual(stops);
    // And Start Your Visit hands over the same trip, start and all.
    await click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Start Your Visit'));
    const trip = onStart.mock.calls[0][0];
    expect(trip.start).toMatchObject({ name: 'My hotel', lat: 25.79, lng: -80.13 });
    expect(trip.stops).toHaveLength(2);
  });
});
