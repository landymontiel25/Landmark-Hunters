// @vitest-environment jsdom
// Owner, 2026-12-06: the Itinerary tab builds trips with one + in its header.
// "Plan a trip with Mapr" and "Create New Trip" are gone. Owner, 2026-12-07:
// the + runs all five steps (city, categories, landmarks, the plan, then the
// check-in). Starting the built trip saves it and ends the coach, then the
// check-in step offers the real check-in, "Open directions" (the Map with
// directions) and "Not there yet". The coach rings the + (arrows and the
// label "You can build") on 'plus' only. Owner, 2026-12-07: the + opens on
// "Where are you going?" under a lead line, and its X ends the coach too.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect, useState } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  fav: { favorites: [], ready: true, signedIn: true, add: async () => {}, remove: async () => {}, setNote: async () => {} },
  user: { uid: 'me' },
  geo: { coords: null },
  checkIn: null,
  friends: { myUsername: 'me' },
  photos: { myPhotos: {} },
  ratings: { ratings: {} },
  units: { units: 'imperial' },
  toast: { show: () => 0, dismiss: () => {} },
  groupsFail: false,
  loc: null,
  builderProps: null,
  builderMounts: 0,
  navigate: null,
  save: null,
}));
h.checkIn = { user: h.user, firebaseEnabled: true, claimedMap: {}, checkingIn: false, checkIn: () => {} };
h.save = vi.fn(() => 'miami');
const auth = { user: h.user, loading: false };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/FavoritesContext', () => ({ useFavorites: () => h.fav }));
vi.mock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => h.toast }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => h.geo }));
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => h.checkIn }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => h.friends }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => h.photos }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => h.ratings }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => h.units, formatDistance: () => '' }));
vi.mock('../lib/groupTrips', () => ({
  listMyGroupTrips: async () => {
    if (h.groupsFail) throw new Error('offline');
    return [];
  },
  listMyGroupInvites: async () => [],
  acceptGroupInvite: vi.fn(),
  declineGroupInvite: vi.fn(),
  createGroupTrip: vi.fn(),
  MAX_GROUP_MEMBERS: 25,
}));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: Stub, CircleMarker: Stub, useMap: () => ({}) };
});
// The real planner's maps (the plan and the check-in's first stop, below).
vi.mock('../components/planBuilder/PlanMap', () => ({ default: () => <div className="plan-map" /> }));
vi.mock('../components/OnboardingFirstStopMap', () => ({ default: () => <div className="first-stop-map" /> }));
vi.mock('../lib/planBuilder', async (orig) => ({ ...(await orig()), saveTripToItinerary: (...a) => h.save(...a) }));
// A stand-in with its own step, like the real one: a remount starts it over.
function FakeBuilder(props) {
  const [step, setStep] = useState('plan');
  useEffect(() => {
    h.builderMounts += 1;
  }, []);
  useEffect(() => {
    h.builderProps = props;
  });
  return (
    <div data-testid="plan-builder" data-step={step}>
      Plan builder ({props.mode})
      <button
        type="button"
        onClick={() => {
          props.onStart(h.trip);
          if (props.withCheckin) setStep('checkin');
        }}
      >
        Fake Start Your Visit
      </button>
    </div>
  );
}
vi.mock('../components/planBuilder/PlanBuilder', () => ({ default: (props) => <FakeBuilder {...props} /> }));

import { startItineraryCoach, coachOpenedItinerary, getCoachStage } from '../lib/itineraryCoach';

const BUILT = (h.trip = {
  cityId: 'miami',
  regionId: 'miami',
  cityLabel: 'Miami',
  name: 'Miami day',
  stops: [
    { id: 'a', regionId: 'miami', name: 'Stop A', lat: 25.7, lng: -80.2, image: '', typicalMinutes: 30 },
    { id: 'b', regionId: 'miami', name: 'Stop B', lat: 25.71, lng: -80.21, image: '', typicalMinutes: 20 },
    { id: 'c', regionId: 'miami', name: 'Stop C', lat: 25.72, lng: -80.22, image: '', typicalMinutes: 45 },
  ],
  schedule: [],
  totalMinutes: 95,
});

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.querySelectorAll('.itin-builder').forEach((n) => n.remove());
  localStorage.clear();
  h.groupsFail = false;
  h.builderProps = null;
  h.builderMounts = 0;
  h.loc = null;
  h.save.mockReset();
  h.save.mockImplementation(() => 'miami');
  document.body.classList.remove('itin-building');
});

function Probe() {
  const loc = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    h.loc = loc;
    h.navigate = navigate;
  }, [loc, navigate]);
  return null;
}

// overview: seed one itinerary so the tab opens on its trip list.
async function render({ overview = false, at = '/itinerary' } = {}) {
  if (overview) localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ itineraryNames: { miami: 'Miami weekend' } }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[at]}>
        <TripProvider>
          <Probe />
          <Itinerary />
        </TripProvider>
      </MemoryRouter>
    )
  );
  return container;
}
const plus = () => document.querySelector('button[aria-label="Build a trip"]');
const LEAD = 'This is where you can continue to make your own trip/itineraries.';
const texts = (el) => [...el.querySelectorAll('button')].map((b) => b.textContent);
async function openBuilder() {
  await act(async () => plus().click());
  // The builder is lazy-loaded.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('Itinerary +: build a trip', () => {
  it('empty state: a + labelled "Build a trip", no old buttons, copy points at the +', async () => {
    const el = await render();
    expect(plus()).not.toBeNull();
    expect(texts(el).some((t) => /Plan a trip with Mapr|Create New Trip/.test(t))).toBe(false);
    expect(el.textContent).toContain('Tap + to build a trip.');
    expect(el.textContent).not.toContain('Create a trip to start one');
  });

  it('overview: the + sits in the title row; the old buttons are gone', async () => {
    const el = await render({ overview: true });
    expect(el.textContent).toContain('Miami weekend');
    const row = el.querySelector('.itin-head');
    expect(row.querySelector('.screen-title').textContent).toBe('Itinerary');
    expect(row.contains(plus())).toBe(true);
    expect(texts(el).some((t) => /Plan a trip with Mapr|Create New Trip/.test(t))).toBe(false);
  });

  it('error state: the + replaces Create New Trip', async () => {
    h.groupsFail = true;
    const el = await render();
    expect(plus()).not.toBeNull();
    expect(texts(el).some((t) => /Create New Trip/.test(t))).toBe(false);
  });

  it('+ opens the five-step planner full-screen in itinerary mode, and onClose closes it', async () => {
    await render();
    expect(document.querySelector('[data-testid="plan-builder"]')).toBeNull();
    await openBuilder();
    const overlay = document.querySelector('.itin-builder');
    expect(overlay).not.toBeNull();
    expect(overlay.querySelector('[data-testid="plan-builder"]')).not.toBeNull();
    expect(h.builderProps.mode).toBe('itinerary');
    // Step 5, the check-in: the real one, with no review ask (onboarding only).
    expect(h.builderProps.withCheckin).toBe(true);
    expect(h.builderProps.checkinProps).toMatchObject({ mode: 'real', uid: 'me' });
    expect(h.builderProps.checkinProps.showReviewAsk).toBeFalsy();
    expect(h.builderProps.checkinProps.first).toBeFalsy();
    await act(async () => h.builderProps.onClose());
    expect(document.querySelector('.itin-builder')).toBeNull();
  });

  it('+ opens on "Where are you going?" with the lead line above it', async () => {
    await render();
    await openBuilder();
    // No city handed in, so the planner starts on its first step.
    expect(h.builderProps.initialCityId).toBeUndefined();
    expect(h.builderProps.lead).toBe(LEAD);
    // The real planner, given exactly what the Itinerary passed.
    const { default: RealPlanBuilder } = await vi.importActual('../components/planBuilder/PlanBuilder');
    const box = document.createElement('div');
    document.body.appendChild(box);
    const r = createRoot(box);
    await act(async () => r.render(<RealPlanBuilder {...h.builderProps} />));
    expect(box.querySelector('.pb-title').textContent).toBe('Where are you going?');
    expect(box.textContent).toContain(LEAD);
    expect(box.textContent.indexOf(LEAD)).toBeLessThan(box.textContent.indexOf('Where are you going?'));
    act(() => r.unmount());
    box.remove();
  });

  it('Start Your Visit saves the trip and ends the coach, and the planner stays open on the check-in', async () => {
    startItineraryCoach('me');
    await render({ overview: true });
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));

    expect(h.save).toHaveBeenCalledTimes(1);
    const [actions, saved] = h.save.mock.calls[0];
    expect(typeof actions.setRegionSelection).toBe('function');
    expect(saved).toBe(BUILT);
    expect(getCoachStage('me')).toBe('done');
    expect(document.querySelector('.itin-builder')).not.toBeNull();
    expect(h.loc.pathname).toBe('/itinerary');
  });

  it('"Open directions" on the check-in closes the planner and opens the Map with directions', async () => {
    await render({ overview: true });
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));
    await act(async () => h.builderProps.checkinProps.onOpenDirections(BUILT));
    expect(document.querySelector('.itin-builder')).toBeNull();

    expect(h.loc.pathname).toBe('/');
    const { directionsTo, directionsQueue, startNav } = h.loc.state;
    expect(startNav).toBe(true);
    expect(directionsTo).toMatchObject({ name: 'Stop A', lat: 25.7, lng: -80.2, n: 1 });
    expect(typeof directionsTo.mode).toBe('string');
    expect(directionsQueue.map((s) => [s.name, s.n])).toEqual([
      ['Stop B', 2],
      ['Stop C', 3],
    ]);
  });

  it('"Not there yet" closes the planner and stays on the Itinerary', async () => {
    await render({ overview: true });
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));
    await act(async () => h.builderProps.checkinProps.onSkip('Not there yet'));
    expect(document.querySelector('.itin-builder')).toBeNull();
    expect(h.loc.pathname).toBe('/itinerary');
  });

  it('after the win, "Done" closes the planner; "Compete on the Leaderboard" opens the leaderboard', async () => {
    await render({ overview: true });
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));
    const win = { place: { id: 'a', name: 'Stop A' }, points: 100 };
    await act(async () => h.builderProps.checkinProps.onDone({ win, why: 'Done', leaderboard: false }));
    expect(document.querySelector('.itin-builder')).toBeNull();
    expect(h.loc.pathname).toBe('/itinerary');

    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));
    await act(async () => h.builderProps.checkinProps.onDone({ win, why: 'Compete on the Leaderboard', leaderboard: true }));
    expect(document.querySelector('.itin-builder')).toBeNull();
    expect(h.loc.pathname).toBe('/leaderboard');
  });
});

describe('Itinerary +: the X (owner, 2026-12-08)', () => {
  // The real planner, given exactly what the Itinerary passed.
  async function realPlanner() {
    const { default: RealPlanBuilder } = await vi.importActual('../components/planBuilder/PlanBuilder');
    const box = document.createElement('div');
    document.body.appendChild(box);
    const r = createRoot(box);
    await act(async () => r.render(<RealPlanBuilder {...h.builderProps} />));
    const q = (sel) => box.querySelector(sel);
    const qa = (sel) => [...box.querySelectorAll(sel)];
    const tap = (node) => act(async () => node.click());
    const xTopRight = () => {
      const x = q('.pb-top').lastElementChild;
      expect(x.matches('button.pb-close[aria-label="Close"]')).toBe(true);
      expect(qa('.pb-close')).toHaveLength(1);
      return x;
    };
    const done = () => {
      act(() => r.unmount());
      box.remove();
    };
    return { q, qa, tap, xTopRight, done };
  }

  it('shows on all five steps; on the check-in it closes to the Itinerary, the trip kept and the coach done', async () => {
    startItineraryCoach('me');
    coachOpenedItinerary('me');
    const el = await render({ overview: true });
    await openBuilder();
    const p = await realPlanner();
    p.xTopRight();
    await p.tap(p.qa('.pb-city').find((b) => b.textContent.includes('Miami')));
    p.xTopRight();
    await p.tap(p.q('.pb-cat'));
    await p.tap(p.q('.pb-next'));
    p.xTopRight();
    await p.tap(p.q('[role="checkbox"]'));
    await p.tap(p.q('.pb-next'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(p.q('.pb-title').textContent).toBe('Miami trip');
    p.xTopRight();
    await p.tap(p.qa('button').find((b) => b.textContent === 'Start Your Visit'));
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(p.q('.pb-checkin')).not.toBeNull();
    expect(p.q('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('5');
    // The Itinerary's check-in sits under the builder's bar: one X only.
    expect(p.q('.oof-top')).toBeNull();
    await p.tap(p.xTopRight());
    expect(document.querySelector('.itin-builder')).toBeNull();
    expect(h.loc.pathname).toBe('/itinerary');
    expect(h.save).toHaveBeenCalledTimes(1);
    expect(getCoachStage('me')).toBe('done');
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    p.done();
  });

  it('before Start Your Visit: closes to the Itinerary with no trip saved or listed', async () => {
    startItineraryCoach('me');
    coachOpenedItinerary('me');
    const el = await render();
    expect(el.textContent).toContain('Tap + to build a trip.');
    await openBuilder();
    const p = await realPlanner();
    await p.tap(p.qa('.pb-city').find((b) => b.textContent.includes('Miami')));
    await p.tap(p.q('.pb-cat'));
    await p.tap(p.q('.pb-next'));
    await p.tap(p.xTopRight());
    expect(document.querySelector('.itin-builder')).toBeNull();
    expect(h.loc.pathname).toBe('/itinerary');
    expect(h.save).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Tap + to build a trip.');
    // No Miami trip listed (quiz hub and Guides city dropdown name Miami, owner 2026-12-25).
    const listed = el.cloneNode(true);
    listed.querySelectorAll('.quiz-hub, .guides-home').forEach((n) => n.remove());
    expect(listed.textContent).not.toContain('Miami');
    expect(getCoachStage('me')).toBe('done');
    p.done();
  });
});

describe('Itinerary +: the planner survives the first save', () => {
  // Saving a first trip flips the tab from its empty (or error) state to the
  // overview. The planner must stay mounted through that, on the check-in.
  for (const [name, setup] of [
    ['the empty state', () => {}],
    ['the error state', () => (h.groupsFail = true)],
  ]) {
    it(`from ${name}: Start Your Visit saves, the tab shows the trip, and step 5 stays up`, async () => {
      setup();
      h.save.mockImplementation((actions) => {
        actions.renameItinerary('miami', 'Miami trip');
        return 'miami';
      });
      const el = await render();
      expect(el.textContent).not.toContain('Miami trip');
      await openBuilder();
      expect(h.builderMounts).toBe(1);
      const start = [...document.querySelectorAll('.itin-builder button')].find((b) => b.textContent === 'Fake Start Your Visit');
      await act(async () => start.click());

      expect(h.save).toHaveBeenCalledTimes(1);
      // The tab moved on to the overview with the new trip...
      expect(el.textContent).toContain('Miami trip');
      expect(el.textContent).not.toContain('No itineraries yet');
      // ...and the planner is the same one, on its check-in step.
      expect(h.builderMounts).toBe(1);
      expect(document.querySelector('.itin-builder [data-testid="plan-builder"]').getAttribute('data-step')).toBe('checkin');
    });
  }

  it('body.itin-building is on only while the planner is open', async () => {
    await render();
    expect(document.body.classList.contains('itin-building')).toBe(false);
    await openBuilder();
    expect(document.body.classList.contains('itin-building')).toBe(true);
    await act(async () => h.builderProps.onClose());
    expect(document.body.classList.contains('itin-building')).toBe(false);
    await openBuilder();
    act(() => root.unmount());
    root = null;
    expect(document.body.classList.contains('itin-building')).toBe(false);
  });

  it('a route change while it is open (the photo Retake) closes the planner', async () => {
    await render({ overview: true });
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));
    expect(document.querySelector('.itin-builder')).not.toBeNull();
    await act(async () => h.navigate('/itinerary', { state: { retake: true } }));
    expect(document.querySelector('.itin-builder')).toBeNull();
  });
});

// Item 10: the app icon's "Plan a trip" shortcut opens landmarkhunters://plan,
// which lands on /itinerary?plan=1.
describe('Itinerary: ?plan=1 opens the planner', () => {
  const settle = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

  it('opens the planner on arrival, in itinerary mode', async () => {
    await render({ at: '/itinerary?plan=1' });
    await settle();
    expect(document.querySelector('.itin-builder [data-testid="plan-builder"]')).not.toBeNull();
    expect(h.builderProps.mode).toBe('itinerary');
    await act(async () => h.builderProps.onClose());
    expect(document.querySelector('.itin-builder')).toBeNull();
  });

  it('opens it from the Favorites sub-tab too', async () => {
    await render();
    await act(async () => h.navigate('/itinerary', { state: { section: 'favorites' } }));
    expect(document.body.textContent).toContain('Places you loved');
    await act(async () => h.navigate('/itinerary?plan=1'));
    await settle();
    expect(document.querySelector('.itin-builder [data-testid="plan-builder"]')).not.toBeNull();
  });

  it('opens it when the app is already on the Itinerary', async () => {
    await render();
    await settle();
    expect(document.querySelector('.itin-builder')).toBeNull();
    await act(async () => h.navigate('/itinerary?plan=1'));
    await settle();
    expect(document.querySelector('.itin-builder [data-testid="plan-builder"]')).not.toBeNull();
  });

  it('a plain /itinerary leaves it closed', async () => {
    await render();
    await settle();
    expect(document.querySelector('.itin-builder')).toBeNull();
  });
});

describe('Itinerary coach on the +', () => {
  it("opening the tab moves the coach from 'tab' to 'plus'", async () => {
    startItineraryCoach('me');
    await render();
    expect(getCoachStage('me')).toBe('plus');
  });

  it("on 'plus': a gold ring, three arrows and the label \"You can build\", all decorative", async () => {
    startItineraryCoach('me');
    coachOpenedItinerary('me');
    const el = await render({ overview: true });
    const ring = el.querySelector('.itin-coach-ring');
    expect(ring).not.toBeNull();
    expect(plus().contains(ring)).toBe(true);
    const hint = el.querySelector('.itin-coach-hint');
    expect(hint.getAttribute('aria-hidden')).toBe('true');
    expect(hint.querySelectorAll('.itin-coach-arrow')).toHaveLength(3);
    expect(hint.textContent).toBe('You can build');
    expect(hint.textContent).not.toMatch(/—|!/);
    // Only the visible label changed: the + still says what it does.
    expect(plus().getAttribute('aria-label')).toBe('Build a trip');
  });

  it("nothing shows when the coach is 'off' or 'done', and it never comes back after a build", async () => {
    let el = await render();
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.querySelector('.itin-coach-hint')).toBeNull();
    act(() => root.unmount());
    root = null;
    container.remove();

    startItineraryCoach('me');
    el = await render({ overview: true });
    expect(el.querySelector('.itin-coach-ring')).not.toBeNull();
    await openBuilder();
    await act(async () => h.builderProps.onStart(BUILT));
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.querySelector('.itin-coach-hint')).toBeNull();
    startItineraryCoach('me');
    expect(getCoachStage('me')).toBe('done');
  });

  it('X closes the planner and ends the coach for good, through re-renders and a remount', async () => {
    startItineraryCoach('me');
    coachOpenedItinerary('me');
    let el = await render({ overview: true });
    expect(el.querySelector('.itin-coach-ring')).not.toBeNull();
    expect(el.textContent).toContain('You can build');
    await openBuilder();
    await act(async () => h.builderProps.onClose());
    expect(document.querySelector('.itin-builder')).toBeNull();
    expect(h.save).not.toHaveBeenCalled();
    expect(getCoachStage('me')).toBe('done');
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.querySelector('.itin-coach-hint')).toBeNull();
    expect(el.textContent).not.toContain('You can build');

    // Re-render: open and close the planner again.
    await openBuilder();
    await act(async () => h.builderProps.onClose());
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.textContent).not.toContain('You can build');

    // Remount, and onboarding trying to start it again.
    act(() => root.unmount());
    root = null;
    container.remove();
    startItineraryCoach('me');
    el = await render({ overview: true });
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.querySelector('.itin-coach-hint')).toBeNull();
    expect(el.textContent).not.toContain('You can build');
    expect(getCoachStage('me')).toBe('done');
  });
});
