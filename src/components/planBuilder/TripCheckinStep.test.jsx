// @vitest-environment jsdom
// The trip's check-in step (2026-12-07) as the Itinerary +'s fifth step:
// not the first check-in's words, a real check-in, "Checked In!" with the
// points and ranks, then "Done" or "Compete on the Leaderboard" (no review
// ask: only onboarding has it), and "Open directions" handing the trip to
// the host. Onboarding's own use is covered by Onboarding.test.jsx and
// OfficialOnboardingLab.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useSyncExternalStore } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  coords: null,
  review: null,
  ranks: null,
  store: null,
}));
h.review = vi.fn(async () => ({ shown: true }));
h.ranks = vi.fn(async () => ({ city: 3, global: 41 }));

// A live check-in context a test can change.
h.store = {
  state: null,
  subs: new Set(),
  set(patch) {
    this.state = { ...this.state, ...patch };
    this.subs.forEach((f) => f());
  },
};
function useStore() {
  return useSyncExternalStore(
    (cb) => {
      h.store.subs.add(cb);
      return () => h.store.subs.delete(cb);
    },
    () => h.store.state
  );
}

vi.mock('../../lib/useCheckIn', () => ({ useCheckIn: () => useStore() }));
vi.mock('../../lib/GeoContext', () => ({ useGeo: () => ({ coords: h.coords, loading: false }) }));
vi.mock('../../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'metric' }), formatDistance: (m) => `${Math.round(m)} m` }));
vi.mock('../../lib/appReview', () => ({ requestAppReview: (...a) => h.review(...a) }));
vi.mock('../../lib/onboardingRanks', () => ({ firstWinRanks: (...a) => h.ranks(...a) }));
vi.mock('../../lib/routing', async (orig) => ({ ...(await orig()), routeFor: vi.fn(async () => ({ distanceMeters: 900, durationSeconds: 660, points: [] })) }));
vi.mock('../OnboardingFirstStopMap', () => ({ default: ({ stops }) => <div className="first-stop-map">{stops.length} stops</div> }));

const TRIP = {
  cityId: 'miami',
  regionId: 'miami',
  cityLabel: 'Miami',
  name: 'Miami trip',
  stops: [
    { id: 'stop-a', regionId: 'miami', name: 'Stop A', lat: 25.7617, lng: -80.1918, image: null, typicalMinutes: 45 },
    { id: 'stop-b', regionId: 'miami', name: 'Stop B', lat: 25.79, lng: -80.13, image: null, typicalMinutes: 30 },
  ],
  schedule: [],
  totalMinutes: 75,
};
const AT_STOP_A = { lat: 25.7617, lng: -80.1918, accuracy: 5 };

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  h.coords = null;
  vi.clearAllMocks();
});

async function render(props = {}) {
  const user = { uid: 'me' };
  h.store.state = { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, justCheckedIn: null };
  h.store.state.checkIn = vi.fn((landmark) => h.store.set({ justCheckedIn: landmark }));
  const { default: TripCheckinStep } = await import('./TripCheckinStep.jsx');
  const cb = { onDone: vi.fn(), onSkip: vi.fn(), onOpenDirections: vi.fn(), onWon: vi.fn() };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<TripCheckinStep trip={TRIP} mode="real" uid="me" {...cb} {...props} />));
  await act(async () => {});
  return { el: container, ...cb };
}
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const click = (node) => act(async () => node.click());

// The post screen posts the check-in, then closes.
async function postCheckin() {
  const [landmark, opts] = h.store.state.checkIn.mock.calls.at(-1);
  await act(async () => opts.onCommitted(landmark, { claimed: true, payout: 100 }));
  await act(async () => h.store.set({ justCheckedIn: null }));
}

describe('TripCheckinStep (the Itinerary +)', () => {
  it("not at a stop: the first stop with time, distance and Open directions, the trip's own words", async () => {
    const { el, onOpenDirections, onSkip } = await render();
    expect(el.querySelector('h1').textContent).toBe('Check in');
    expect(el.querySelector('.oof-sub').textContent).toBe('Miami trip');
    expect(el.querySelector('.nl-mapr').textContent).toContain("Head to Stop A. When you're there, check in and I'll add your points.");
    expect(el.textContent).not.toMatch(/first check-in|your first/i);
    expect(el.querySelector('.first-stop-map').textContent).toBe('2 stops');
    expect(el.querySelector('.oof-stop-name').textContent).toBe('Stop A');
    expect(el.textContent).not.toMatch(/no data|can't see your location|unavailable|missing/i);
    expect(button('Check In')).toBeFalsy();

    await click(button('Open directions'));
    expect(onOpenDirections).toHaveBeenCalledWith(TRIP);
    await click(button('Not there yet'));
    expect(onSkip).toHaveBeenCalledWith('Not there yet; Stop A waits in the trip');
  });

  it('a real check-in: "Checked In!", the points, the ranks, then Done (no review ask)', async () => {
    h.coords = AT_STOP_A;
    const { el, onDone, onWon } = await render();
    expect(el.querySelector('.oof-stop-meta').textContent).toMatch(/^11 min .+ · 900 m$/);
    expect(el.textContent).toContain("You're at Stop A. Check in now.");
    await click(button('Check In'));
    expect(h.store.state.checkIn).toHaveBeenCalledWith(expect.objectContaining({ id: 'stop-a' }), { onCommitted: expect.any(Function) });
    await postCheckin();
    expect(el.querySelector('h1').textContent).toBe('Checked In!');
    expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
    expect(onWon).toHaveBeenCalledWith(expect.objectContaining({ points: 100 }));
    await act(async () => {});
    expect(h.ranks).toHaveBeenCalledWith('me', 'miami');
    expect(el.querySelector('.oof-ranks').textContent).toContain('#3');
    expect(el.querySelector('.oof-ranks').textContent).toContain('#41');
    expect(button('Compete on the Leaderboard')).toBeTruthy();

    await click(button('Done'));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ leaderboard: false }));
    expect(h.review).not.toHaveBeenCalled();
    expect(el.textContent).not.toContain('would you leave a review?');
  });

  it('not first, a guest or no account: no sign-up ask, no rank read, the positive fallbacks', async () => {
    for (const props of [{ guest: true }, { uid: null }]) {
      h.coords = AT_STOP_A;
      const { el } = await render(props);
      await click(button('Check In'));
      await postCheckin();
      await act(async () => {});
      expect(el.querySelector('h1').textContent).toBe('Checked In!');
      expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
      expect(el.textContent).not.toMatch(/sign up/i);
      expect(el.querySelector('.oof-ranks-note')).toBeNull();
      expect(el.querySelector('.oof-ranks').textContent).toContain("You're on the board");
      expect(el.querySelector('.oof-ranks').textContent).toContain('Climbing');
      expect(h.ranks).not.toHaveBeenCalled();
      expect(button('Compete on the Leaderboard')).toBeTruthy();
      act(() => root.unmount());
      root = null;
      container.remove();
    }
  });

  it('not first, in the lab (a preview, no account): a pretend check-in, never a rank read or a sign-up ask', async () => {
    const { el } = await render({ mode: 'lab', uid: null, pretendAtPlace: true });
    await click(button('Check in'));
    await act(async () => {});
    expect(el.querySelector('h1').textContent).toBe('Checked In!');
    expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
    expect(el.textContent).not.toMatch(/sign up/i);
    expect(el.querySelector('.oof-ranks').textContent).toContain("You're on the board");
    expect(h.ranks).not.toHaveBeenCalled();
  });

  it('not first, in the lab with an account: still never reads a rank', async () => {
    const { el } = await render({ mode: 'lab', uid: 'me', pretendAtPlace: true });
    await click(button('Check in'));
    await act(async () => {});
    expect(h.ranks).not.toHaveBeenCalled();
    expect(el.querySelector('.oof-ranks').textContent).toContain('Climbing');
  });

  it('first (onboarding) and a guest: the sign-up line stays', async () => {
    h.coords = AT_STOP_A;
    const { el } = await render({ first: true, guest: true, showReviewAsk: true });
    await click(button('Check In'));
    await postCheckin();
    expect(el.querySelector('.oof-ranks-note').textContent).toBe('Sign up next to lock in your 100 points and your spot on the leaderboard.');
    expect(h.ranks).not.toHaveBeenCalled();
  });

  it('"Compete on the Leaderboard" hands back to the host, with no review ask', async () => {
    h.coords = AT_STOP_A;
    const { el, onDone } = await render();
    await click(button('Check In'));
    await postCheckin();
    await click(button('Compete on the Leaderboard'));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ leaderboard: true, win: expect.objectContaining({ points: 100 }) }));
    expect(el.textContent).not.toContain('would you leave a review?');
    expect(h.review).not.toHaveBeenCalled();
  });

  it("without onClose (the Itinerary's, under the builder's own bar) there is no X of its own", async () => {
    h.coords = AT_STOP_A;
    const { el } = await render();
    expect(el.querySelector('.oof-top')).toBeNull();
    expect(el.querySelector('.pb-close')).toBeNull();
  });

  it("with onClose (onboarding): the builder's X tops every phase, go, win, review ask and no trip", async () => {
    h.coords = AT_STOP_A;
    const onClose = vi.fn();
    const { el } = await render({ first: true, showReviewAsk: true, onClose });
    const x = () => {
      const top = el.querySelector('.oof > .oof-top:first-child');
      expect(top).not.toBeNull();
      const close = top.querySelector('button.pb-close');
      expect(close.getAttribute('aria-label')).toBe('Close');
      expect(el.querySelectorAll('.pb-close')).toHaveLength(1);
      return close;
    };
    x();
    await click(button('Check In'));
    await postCheckin();
    expect(el.textContent).toContain('Checked In!');
    x();
    await click(button('Compete on the Leaderboard'));
    await click(x());
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    container.remove();
    const none = await render({ trip: { ...TRIP, stops: [] }, first: true, onClose });
    expect(none.el.querySelector('.oof > .oof-top .pb-close')).not.toBeNull();
  });
});
