// @vitest-environment jsdom
//
// Owner, 2027-01-01: an itinerary's numbers on the Map.
// - A stop's pin is its number only, blue until you've checked in there and
//   green after (no per-number colors).
// - The numbers are 1..N in route order and the line runs in that same
//   order; a stop taken off and put back slots in where it fits instead of
//   trailing at the end (the map read 3, 12, 4, 13).
// - Your blue dot sits above every numbered pin.
// - Edit route organizes two ways (Optimized route, Custom order), and a
//   stop's name in the list flies to its pin with a callout and View
//   landmark; the unsaved edit survives the trip to the landmark and back.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act, useSyncExternalStore } from 'react';
import { MemoryRouter, Routes, Route, useNavigate, useParams } from 'react-router-dom';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  sessionStorage.clear();
  localStorage.clear();
  vi.resetModules();
  vi.clearAllMocks();
});

// McPolin Farm, then Historic Main Street and Riverhorse on Main ~110 m apart.
const stops = [
  { id: 'mcpolin-farm', name: 'McPolin Farm', lat: 40.677228, lng: -111.527224 },
  { id: 'historic-main-street-park-city', name: 'Historic Main Street', lat: 40.6461, lng: -111.498 },
  { id: 'riverhorse-on-main', name: 'Riverhorse on Main', lat: 40.6455, lng: -111.4968 },
];
const HERE = { lat: 40.66, lng: -111.51, accuracy: 10 };

// The landmark page: Back, or other ways onto the Map (the Map tab, a
// Directions button, Show on map).
function LandmarkStub() {
  const navigate = useNavigate();
  const { regionId, id } = useParams();
  return (
    <>
      <button type="button" className="stub-back" data-at={`${regionId}/${id}`} onClick={() => navigate(-1)}>
        Back
      </button>
      <button type="button" className="stub-map-tab" onClick={() => navigate('/')}>
        Map tab
      </button>
      <button type="button" className="stub-directions" onClick={() => navigate('/', { state: { directionsTo: { name: 'McPolin Farm', lat: 40.677228, lng: -111.527224 } } })}>
        Directions
      </button>
      <button type="button" className="stub-itinerary" onClick={() => navigate('/itinerary')}>
        Itinerary tab
      </button>
    </>
  );
}
// Where you are, changeable mid-test (a GPS fix arriving).
const geo = { coords: null };
const geoSubs = new Set();
const setCoords = (c) => {
  geo.coords = c;
  geoSubs.forEach((f) => f());
};

async function render({ claimedMap = {}, coords = HERE, organize, order = stops } = {}) {
  geo.coords = coords;
  const reorderLandmarks = vi.fn();
  const toastShow = vi.fn();
  const routeFor = vi.fn(async () => ({ points: [], steps: [] }));
  const lines = [];
  vi.doMock('react-leaflet', async (orig) => {
    const real = await orig();
    // Every route line drawn, with its points, in draw order.
    const Polyline = (props) => {
      lines.push(props.positions);
      return <real.Polyline {...props} />;
    };
    return { ...real, Polyline };
  });
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show: toastShow, dismiss: () => {} }) }));
  vi.doMock('../lib/routing', async (orig) => ({ ...(await orig()), routeFor }));
  vi.doMock('../lib/GeoContext', () => ({
    useGeo: () => {
      const c = useSyncExternalStore(
        (f) => (geoSubs.add(f), () => geoSubs.delete(f)),
        () => geo.coords
      );
      return { coords: c, error: null, loading: false, lastKnown: null };
    },
  }));
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({
      trip: { byRegion: { 'park-city': order.map((s) => s.id) }, activeRegion: 'park-city' },
      toggleLandmark: vi.fn(),
      removeLandmark: vi.fn(),
      reorderLandmarks,
      getRegionSelection: () => [],
      mapFocus: null,
      mapFocusPoint: null,
      setMapFocusPoint: vi.fn(),
      mapFocusStops: null,
    }),
  }));
  vi.doMock('../lib/useCheckIn', () => ({
    useCheckIn: () => ({ user: null, firebaseEnabled: false, claimedMap, checkingIn: null, checkIn: vi.fn() }),
  }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {}, myReviews: {}, myReviewsLoaded: false }) }));
  vi.doMock('../lib/AdminModeContext', () => ({ useAdminMode: () => ({ adminMode: false }) }));
  vi.doMock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => ({ applyEdit: (l) => l }) }));
  vi.doMock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => ({ myPhotos: {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '1 mi' }));
  vi.doMock('../lib/landmarkOverrides', () => ({ getLandmarkOverrides: async () => ({}), saveLandmarkPosition: vi.fn() }));
  vi.doMock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [], deleteCustomLandmark: vi.fn(), updateCustomLandmark: vi.fn() }));
  vi.doMock('../components/OnboardingBanner', () => ({ default: () => null }));
  const { default: MapExplore } = await import('./MapExplore.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const tripRoute = { name: 'Park City', stops: order, mode: 'car', edit: true, ordered: true, ...(organize ? { organize } : {}), source: { kind: 'solo', regionId: 'park-city' } };
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[{ pathname: '/', state: { tripRoute } }]}>
        <Routes>
          <Route path="/" element={<MapExplore />} />
          <Route path="/landmarks/:regionId/:id" element={<LandmarkStub />} />
          <Route path="/itinerary" element={<LandmarkStub />} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { reorderLandmarks, lines, toastShow, routeFor };
}

const $$ = (sel) => [...container.querySelectorAll(sel)];
const editRows = () => $$('.trip-route-edit-list li').map((li) => li.querySelector('.trip-route-edit-go, span').textContent);
// Each numbered pin: its number and the name in its marker's title.
const pinFor = (name) => $$('.leaflet-marker-icon').find((m) => (m.title || '').includes(name))?.querySelector('.trip-stop-pin');
const numberOn = (name) => pinFor(name)?.textContent;
const tapPin = (name) =>
  act(async () => {
    $$('.leaflet-marker-icon').find((m) => (m.title || '').includes(name)).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const click = (el) => act(async () => el.click());
const button = (text) => $$('button').find((b) => b.textContent.trim() === text);
// The route line as drawn last: each leg's end point, in draw order.
const lineEnds = (lines, n) => lines.slice(-n).map((p) => p[p.length - 1].join(','));
const at = (st) => [st.lat, st.lng].join(',');

describe('itinerary pins on the Map', () => {
  it('blue with the number only until checked in, green after; no per-number colors', async () => {
    await render({ claimedMap: { 'historic-main-street-park-city': true } });
    const todo = pinFor('McPolin Farm');
    const done = pinFor('Historic Main Street');
    expect(todo.textContent).toBe('1');
    expect(todo.className).toContain('stop-num-todo');
    expect(todo.className).not.toContain('stop-num-done');
    expect(done.className).toContain('stop-num-done');
    expect(pinFor('Riverhorse on Main').className).toContain('stop-num-todo');
    // No inline colors on any numbered pin.
    for (const p of $$('.trip-stop-pin')) expect(p.getAttribute('style')).toBeNull();
  }, 30000);

  it('a stop taken off and put back: numbers stay 1..N in route order, and the line follows them', async () => {
    const { lines } = await render();
    expect(editRows()).toEqual(['1. McPolin Farm', '2. Historic Main Street', '3. Riverhorse on Main']);
    await tapPin('Take Historic Main Street off');
    expect(editRows()).toEqual(['1. McPolin Farm', '2. Riverhorse on Main']);
    expect(pinFor('Historic Main Street').className).toContain('trip-stop-pin-off');
    await tapPin('Put Historic Main Street back');
    // Back between its neighbours, not tacked on as 3.
    expect(editRows()).toEqual(['1. McPolin Farm', '2. Historic Main Street', '3. Riverhorse on Main']);
    expect([numberOn('McPolin Farm'), numberOn('Historic Main Street'), numberOn('Riverhorse on Main')]).toEqual(['1', '2', '3']);
    // The legs: you -> 1 -> 2 -> 3, in that order.
    expect(lineEnds(lines, 3)).toEqual([at(stops[0]), at(stops[1]), at(stops[2])]);
  }, 30000);

  it('Select all puts every dropped stop back where it fits', async () => {
    const { lines } = await render();
    await tapPin('Take Historic Main Street off');
    await tapPin('Take McPolin Farm off');
    expect(editRows()).toEqual(['1. Riverhorse on Main']);
    await click(button('Select all'));
    const rows = editRows();
    // 1..N, every stop once.
    expect(rows.map((r) => r.split('.')[0])).toEqual(['1', '2', '3']);
    const names = rows.map((r) => r.replace(/^\d+\. /, ''));
    expect([...names].sort()).toEqual(stops.map((s) => s.name).sort());
    // Historic Main Street lands next to Riverhorse, 110 m away, not across town.
    expect(Math.abs(names.indexOf('Historic Main Street') - names.indexOf('Riverhorse on Main'))).toBe(1);
    // Each pin carries its row's number, and the line runs 1 -> 2 -> 3.
    names.forEach((n, i) => expect(numberOn(n)).toBe(String(i + 1)));
    const byName = Object.fromEntries(stops.map((s) => [s.name, s]));
    expect(lineEnds(lines, 3)).toEqual(names.map((n) => at(byName[n])));
  }, 30000);

  it('your dot is in its own pane above the stop pins, and takes no taps', async () => {
    const { USER_DOT_PANE, USER_DOT_PANE_Z } = await import('../lib/userDot');
    await render();
    const pane = container.querySelector(`.leaflet-${USER_DOT_PANE}-pane`);
    expect(pane).not.toBeNull();
    // Leaflet's marker pane is 600; tooltips 650 and popups 700 stay above.
    expect(Number(pane.style.zIndex)).toBe(USER_DOT_PANE_Z);
    expect(USER_DOT_PANE_Z).toBeGreaterThan(600);
    expect(USER_DOT_PANE_Z).toBeLessThan(650);
    const dot = pane.querySelector('.map-pin-user');
    expect(dot).not.toBeNull();
    expect(dot.closest('.leaflet-marker-icon').className).not.toContain('leaflet-interactive');
    // Every numbered pin is in the marker pane, under it.
    const markerPane = container.querySelector('.leaflet-marker-pane');
    for (const p of $$('.trip-stop-pin')) expect(markerPane.contains(p)).toBe(true);
  }, 30000);
});

describe('Edit route organize and go to a stop', () => {
  it('offers only Optimized route and Custom order; Optimized route reorders from where you are', async () => {
    await render({ organize: 'custom' });
    const seg = container.querySelector('.trip-route-organize');
    expect([...seg.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Optimized route', 'Custom order']);
    // Start with a worse custom order: Riverhorse first.
    await tapPin('Take McPolin Farm off');
    await tapPin('Take Historic Main Street off');
    const { buildNearestNeighborRoute } = await import('../lib/routing');
    await click(button('Select all'));
    await click(button('Optimized route'));
    expect(button('Optimized route').getAttribute('aria-pressed')).toBe('true');
    const best = buildNearestNeighborRoute(HERE, stops).map((s, i) => `${i + 1}. ${s.name}`);
    expect(editRows()).toEqual(best);
  }, 30000);

  it('tapping a name flies to its pin with a callout; View landmark opens it; Back finds the edit unsaved', async () => {
    const { reorderLandmarks } = await render();
    // An unsaved edit first: Historic Main Street moved up to 1.
    await act(async () => $$('.trip-route-edit-list .drag-handle')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
    expect(editRows()).toEqual(['1. Historic Main Street', '2. McPolin Farm', '3. Riverhorse on Main']);
    await click(container.querySelector('button[aria-label="Go to Historic Main Street"]'));
    await act(async () => new Promise((r) => requestAnimationFrame(r)));
    // The panel folded so the map shows.
    expect(container.querySelector('.trip-route-edit').className).toContain('trip-route-edit-folded');
    const callout = container.querySelector('.route-stop-callout');
    expect(callout).not.toBeNull();
    expect(callout.textContent).toContain('1. Historic Main Street');
    const view = [...callout.querySelectorAll('button')].find((b) => b.textContent === 'View landmark');
    expect(view).toBeTruthy();
    await click(view);
    const back = container.querySelector('.stub-back');
    expect(back.dataset.at).toBe('park-city/historic-main-street-park-city');
    expect(reorderLandmarks).not.toHaveBeenCalled();
    await click(back);
    // The editor again, still unsaved, same order, folded on that stop
    // with its callout open again.
    expect(container.querySelector('.trip-route-edit')).not.toBeNull();
    expect(editRows()).toEqual(['1. Historic Main Street', '2. McPolin Farm', '3. Riverhorse on Main']);
    expect(container.querySelector('.trip-route-edit').className).toContain('trip-route-edit-folded');
    expect(container.querySelector('.route-stop-callout')?.textContent).toContain('Historic Main Street');
    expect(button('Custom order').getAttribute('aria-pressed')).toBe('true');
    expect(reorderLandmarks).not.toHaveBeenCalled();
    // Save still writes it.
    await click(button('Save'));
    expect(reorderLandmarks).toHaveBeenCalledWith('park-city', ['historic-main-street-park-city', 'mcpolin-farm', 'riverhorse-on-main']);
  }, 30000);
});

// The parked edit comes back ONLY on Back from the landmark opened from the
// callout; any other way onto the Map opens it fresh (review, 2027-01-01).
describe('Edit route: the parked edit only comes back on Back', () => {
  // Each test parks on its own stop: the same page opened twice within
  // REPEAT_MS is one tap (viewTransition.js), so it wouldn't open again.
  async function parkOn(name = 'Historic Main Street') {
    await act(async () => $$('.trip-route-edit-list .drag-handle')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
    await click(container.querySelector(`button[aria-label="Go to ${name}"]`));
    await act(async () => new Promise((r) => requestAnimationFrame(r)));
    await click([...container.querySelector('.route-stop-callout').querySelectorAll('button')].find((b) => b.textContent === 'View landmark'));
    expect(container.querySelector('.stub-back')).not.toBeNull();
  }

  it('directions to the Map after it: navigation, not the editor, and the edit is gone', async () => {
    await render();
    await parkOn();
    await click(container.querySelector('.stub-directions'));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(container.querySelector('.trip-route-edit')).toBeNull();
    expect(container.querySelector('.stub-back')).toBeNull();
    expect(Object.keys(sessionStorage).filter((k) => k.startsWith('lh-route-edit-draft'))).toEqual([]);
  }, 30000);

  it('the Map tab, or another tab then the Map tab, opens the Map without the old edit', async () => {
    await render();
    await parkOn();
    await click(container.querySelector('.stub-map-tab'));
    expect(container.querySelector('.trip-route-edit')).toBeNull();
    expect(Object.keys(sessionStorage).filter((k) => k.startsWith('lh-route-edit-draft'))).toEqual([]);
    act(() => root.unmount());
    container.remove();
    await render();
    await parkOn('McPolin Farm');
    await click(container.querySelector('.stub-itinerary'));
    await click(container.querySelector('.stub-map-tab'));
    expect(container.querySelector('.trip-route-edit')).toBeNull();
  }, 30000);
});

describe('Edit route order', () => {
  it("opens in exactly the itinerary's order, even on Optimized route, and a GPS fix never reshuffles it", async () => {
    // Not the optimizer's order from here: Riverhorse, McPolin, Historic.
    const given = [stops[2], stops[0], stops[1]];
    await render({ organize: 'optimized', order: given, coords: null });
    const rows = ['1. Riverhorse on Main', '2. McPolin Farm', '3. Historic Main Street'];
    expect(editRows()).toEqual(rows);
    expect(button('Optimized route').getAttribute('aria-pressed')).toBe('true');
    await act(async () => setCoords(HERE));
    expect(editRows()).toEqual(rows);
    await act(async () => setCoords({ lat: 40.70, lng: -111.55, accuracy: 10 }));
    expect(editRows()).toEqual(rows);
    // Only the tap re-plans it.
    await click(button('Custom order'));
    await click(button('Optimized route'));
    expect(editRows()).not.toEqual(rows);
  }, 30000);

  it('picking how it is organized is saved even when the order stays the same', async () => {
    // The optimizer's order from here is the one it already has.
    const { buildNearestNeighborRoute } = await import('../lib/routing');
    const best = buildNearestNeighborRoute(HERE, stops).map((s) => s.id);
    const { reorderLandmarks, toastShow } = await render({ organize: 'custom', order: best.map((id) => stops.find((s) => s.id === id)) });
    await click(button('Optimized route'));
    expect(editRows().map((r) => r.replace(/^\d+\. /, ''))).toEqual(best.map((id) => stops.find((s) => s.id === id).name));
    await click(button('Save'));
    expect(JSON.parse(localStorage.getItem('lh.draft.v1.itin-sort.v2.park-city')).v).toBe('optimized');
    // Nothing to reorder: only the choice is written, and the toast says which.
    expect(reorderLandmarks).not.toHaveBeenCalled();
    expect(toastShow.mock.calls.at(-1)[0]).toBe('Saved: Optimized route');
    // Its Undo says what it put back.
    await act(async () => toastShow.mock.calls.at(-1)[1].onAction());
    expect(toastShow.mock.calls.at(-1)[0]).toBe('Back to Custom order.');
    expect(JSON.parse(localStorage.getItem('lh.draft.v1.itin-sort.v2.park-city')).v).toBe(null);
  }, 30000);

  it('a stop dropped in this edit goes back to its own slot in Custom order', async () => {
    await render();
    await tapPin('Take McPolin Farm off');
    expect(editRows()).toEqual(['1. Historic Main Street', '2. Riverhorse on Main']);
    await tapPin('Put McPolin Farm back');
    // Cheapest from here would be last; it was first, so it's first again.
    expect(editRows()).toEqual(['1. McPolin Farm', '2. Historic Main Street', '3. Riverhorse on Main']);
  }, 30000);
});

// Owner, 2027-01-01: checked-in stops stay on the route with their list
// numbers, green; Start still heads for the first one still to go.
describe('Edit route with checked-in stops', () => {
  it('keeps them numbered and green, and Start goes to the next stop still to go', async () => {
    const { routeFor, lines } = await render({ claimedMap: { 'mcpolin-farm': true } });
    expect(editRows()).toEqual(['1. McPolin Farm', '2. Historic Main Street', '3. Riverhorse on Main']);
    expect(pinFor('McPolin Farm').className).toContain('stop-num-done');
    expect(pinFor('Historic Main Street').className).toContain('stop-num-todo');
    await click(button('Save'));
    // The line, the legs and Google Maps run only through the stops still
    // to go: you -> 2 -> 3, not through McPolin Farm.
    expect(lineEnds(lines, 2)).toEqual([at(stops[1]), at(stops[2])]);
    expect(lines.slice(-2).flat().map((p) => p.join(','))).not.toContain(at(stops[0]));
    const rows = $$('.trip-route-panel:not(.trip-route-edit) .trip-route-steps li');
    expect(rows.map((li) => li.querySelector('span').textContent)).toEqual(['1. McPolin Farm', '2. Historic Main Street', '3. Riverhorse on Main']);
    expect(rows.map((li) => !!li.querySelector('.turn-step-dist'))).toEqual([false, true, true]);
    const google = $$('a').filter((a) => /google\.com\/maps/.test(a.href));
    expect(google.length).toBeGreaterThan(0);
    for (const a of google) {
      expect(decodeURIComponent(a.href)).not.toContain(`${stops[0].lat},${stops[0].lng}`);
      expect(decodeURIComponent(a.href)).toContain(`${stops[2].lat},${stops[2].lng}`);
    }
    await click($$('button').find((b) => b.textContent.trim() === '\u{25B6}\u{FE0F} Start'));
    expect(routeFor).toHaveBeenCalled();
    expect(routeFor.mock.calls[0][1]).toMatchObject({ name: 'Historic Main Street', n: 2 });
  }, 30000);
});

describe('View landmark that does not navigate', () => {
  it('a skipped tap (a repeat within the repeat window) parks nothing and tags nothing', async () => {
    await render();
    await click(container.querySelector('button[aria-label="Go to Historic Main Street"]'));
    await act(async () => new Promise((r) => requestAnimationFrame(r)));
    // The same page was just opened: navigateWithTransition drops this tap.
    const { navigateWithTransition } = await import('../lib/viewTransition');
    navigateWithTransition(() => {}, '/landmarks/park-city/historic-main-street-park-city');
    await click([...container.querySelector('.route-stop-callout').querySelectorAll('button')].find((b) => b.textContent === 'View landmark'));
    // Still on the Map's editor; no draft parked. (Parking and tagging the
    // Map's history entry run together, only when the page really opens.)
    expect(container.querySelector('.stub-back')).toBeNull();
    expect(container.querySelector('.trip-route-edit')).not.toBeNull();
    expect(Object.keys(sessionStorage).filter((k) => k.startsWith('lh-route-edit-draft'))).toEqual([]);
  }, 30000);
});

