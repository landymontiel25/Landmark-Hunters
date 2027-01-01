// @vitest-environment jsdom
// A shared itinerary (/shared/:shareId, item 8): it renders the stops from
// the shared_itineraries doc, and "Add to my trips" saves them to this
// device's itinerary for that city through the trip actions.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  docs: {},
  reads: [],
  toast: { show: vi.fn() },
  trip: null,
  user: null,
  reportContent: vi.fn(async () => ({ ok: true })),
  logMyReport: vi.fn(),
}));

vi.mock('../lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, col, id) => ({ path: `${col}/${id}`, id }),
  collection: () => ({}),
  addDoc: vi.fn(),
  serverTimestamp: () => 'ts',
  getDoc: vi.fn(async (ref) => {
    h.reads.push(ref.path);
    const data = h.docs[ref.path];
    return { id: ref.id, exists: () => !!data, data: () => data };
  }),
}));
vi.mock('../lib/TripContext', () => ({ useTrip: () => h.trip }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('../components/ConfirmSheet', () => ({ useConfirm: () => ({ confirm: async () => true, node: null }) }));
vi.mock('../lib/safetyApi', () => ({ reportContent: (...a) => h.reportContent(...a) }));
vi.mock('../lib/myReports', () => ({ logMyReport: (...a) => h.logMyReport(...a) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../components/LandmarkThumb', () => ({ default: ({ landmark }) => <img alt={landmark.name} /> }));
const hapticSuccess = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ success: () => hapticSuccess() }));
// jsdom has no Web Animations API: a spy stands in and records what pulsed.
const pulsed = vi.hoisted(() => []);
Element.prototype.animate = function animate() {
  pulsed.push(this);
  return { cancel() {} };
};

import SharedItinerary from './SharedItinerary';

let container;
let root;
beforeEach(() => {
  h.docs = {};
  h.reads = [];
  h.toast.show.mockClear();
  h.user = null;
  h.reportContent.mockClear();
  h.logMyReport.mockClear();
  h.trip = {
    trip: { byRegion: { miami: ['wynwood-walls'] }, placesByRegion: {}, startsByRegion: {} },
    updateTrip: vi.fn(),
    setRegionSelection: vi.fn(),
    renameItinerary: vi.fn(),
  };
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

async function render(path) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/shared/:shareId" element={<SharedItinerary />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    );
  });
  await act(async () => {});
}

const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

describe('SharedItinerary', () => {
  it('renders the shared trip from its doc: title, city, numbered stops linking to each place', async () => {
    h.docs['shared_itineraries/s1'] = {
      ownerUid: 'ana',
      title: 'Beach day',
      regionId: 'miami',
      stopIds: ['south-beach', 'wynwood-walls'],
      stopNames: ['South Beach', 'Wynwood Walls'],
      start: { name: 'Hotel Lido', lat: 25.79, lng: -80.13 },
    };
    await render('/shared/s1');
    expect(h.reads).toEqual(['shared_itineraries/s1']);
    expect(container.querySelector('h1').textContent).toBe('Beach day');
    expect(container.textContent).toContain('Miami · 2 stops');
    const links = [...container.querySelectorAll('a.shi-stop-link')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/landmarks/miami/south-beach', '/landmarks/miami/wynwood-walls']);
    // Names come from the catalog where it has the place.
    expect(links[0].textContent).toContain('South Beach and Lummus Park');
    expect(container.textContent).toContain('Hotel Lido');
    expect(button('Add to my trips')).toBeTruthy();
  });

  it('"Add to my trips" saves the stops to that city through the trip actions', async () => {
    h.docs['shared_itineraries/s2'] = {
      ownerUid: 'ana',
      title: 'Art walk',
      regionId: 'miami',
      stopIds: ['wynwood-walls', 'miami-beach-art-deco-historic-district'],
      stopNames: ['Wynwood Walls', 'Art Deco District'],
      start: null,
    };
    hapticSuccess.mockClear();
    pulsed.length = 0;
    await render('/shared/s2');
    expect(pulsed).toHaveLength(0);
    await act(async () => button('Add to my trips').click());
    // One success buzz, and the button that now reads "Open my trip" pulses once.
    expect(hapticSuccess).toHaveBeenCalledOnce();
    expect(pulsed).toEqual([button('Open my trip')]);
    // The city already had Wynwood Walls: it keeps its list, the new stop goes on the end.
    expect(h.trip.setRegionSelection).toHaveBeenCalledWith('miami', ['wynwood-walls', 'miami-beach-art-deco-historic-district']);
    expect(h.trip.renameItinerary).not.toHaveBeenCalled();
    expect(h.trip.updateTrip).toHaveBeenCalledWith({ startsByRegion: { miami: null } });
    expect(JSON.parse(localStorage.getItem('lh.draft.v1.itinerary.openRegion')).v).toBe('miami');
    expect(h.toast.show).toHaveBeenCalledWith('Added to your Miami trip.', { tone: 'success' });
    await act(async () => button('Open my trip').click());
    expect(container.querySelector('[data-testid="where"]').textContent).toBe('/itinerary');
  });

  it('names a new city itinerary after the shared trip and keeps its start', async () => {
    h.trip.trip = { byRegion: {}, placesByRegion: {}, startsByRegion: {} };
    h.docs['shared_itineraries/s3'] = {
      ownerUid: 'ana',
      title: 'Beach day',
      regionId: 'miami',
      stopIds: ['south-beach'],
      stopNames: ['South Beach'],
      start: { name: 'Hotel Lido', lat: 25.79, lng: -80.13 },
    };
    await render('/shared/s3');
    await act(async () => button('Add to my trips').click());
    expect(h.trip.setRegionSelection).toHaveBeenCalledWith('miami', ['south-beach']);
    expect(h.trip.renameItinerary).toHaveBeenCalledWith('miami', 'Beach day');
    expect(h.trip.updateTrip).toHaveBeenCalledWith({ startsByRegion: { miami: { name: 'Hotel Lido', lat: 25.79, lng: -80.13 } } });
  });

  it('a signed-in visitor can report it to the moderation queue; signed out, or its owner, sees no Report', async () => {
    h.docs['shared_itineraries/s4'] = { ownerUid: 'ana', title: 'Beach day', regionId: 'miami', stopIds: ['south-beach'], stopNames: ['South Beach'], start: null };
    await render('/shared/s4');
    expect(button('Report this trip')).toBeUndefined();
    act(() => root.unmount());
    container.remove();
    h.user = { uid: 'ana', isAnonymous: false };
    await render('/shared/s4');
    expect(button('Report this trip')).toBeUndefined();
    act(() => root.unmount());
    container.remove();
    h.user = { uid: 'bo', isAnonymous: false };
    await render('/shared/s4');
    await act(async () => button('Report this trip').click());
    expect(h.reportContent).toHaveBeenCalledWith({ kind: 'itinerary', targetId: 's4', reason: 'offensive' });
    expect(h.logMyReport).toHaveBeenCalledWith('bo', { kind: 'itinerary', targetId: 's4', label: 'Beach day' });
    expect(container.textContent).toContain('Reported ✓');
  });

  it('a link with no doc says the trip is not available', async () => {
    hapticSuccess.mockClear();
    pulsed.length = 0;
    await render('/shared/gone');
    expect(container.textContent).toContain("This trip isn't available");
    expect(button('Add to my trips')).toBeUndefined();
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(pulsed).toHaveLength(0);
  });
});
