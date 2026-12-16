// @vitest-environment jsdom
// The trip's check-in step (2026-12-07) as the Itinerary +'s fifth step:
// not the first check-in's words, a real check-in, "Checked In!" with the
// points and ranks, then "Done" or "Compete on the Leaderboard" (no review
// ask: only onboarding has it), and "Open directions" handing the trip to
// the host. Onboarding's own use is covered by Onboarding.test.jsx and
// OfficialOnboardingLab.test.jsx.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, cloneElement, useSyncExternalStore } from 'react';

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
let lastEl;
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
  lastEl = <TripCheckinStep trip={TRIP} mode="real" uid="me" {...cb} {...props} />;
  await act(async () => root.render(lastEl));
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

// GPS drift near the first stop (owner, 2026-12-16). Measured in the Test
// tab: a fix every second, 15 to 40 m apart, accuracy coming and going.
// Before, the check-in block mounted and unmounted with every crossing of
// the radius and Mapr's line flipped with it.
describe('TripCheckinStep: GPS drift near the place (onboarding)', () => {
  // Out at sea, so no catalog place is near: only the trip's stop counts.
  const SEA = { ...TRIP, stops: [{ ...TRIP.stops[0], lat: 25.7, lng: -79.9 }, { ...TRIP.stops[1], lat: 25.72, lng: -79.9 }] };
  const north = (m) => m / 111320;
  const fix = (meters, accuracy) => ({ lat: SEA.stops[0].lat + north(meters), lng: SEA.stops[0].lng, accuracy });
  // A new element each time, so the step renders again with the new fix.
  const rerender = () => act(async () => root.render(cloneElement(lastEl)));
  const checkinButton = () => container.querySelector('button.checkin-btn');

  it('drifting across the radius with accuracy coming and going: the block mounts once, Check In never moves, Mapr changes at most once', async () => {
    const { radiusFor, maxAccuracyFor } = await import('../../lib/checkinRules');
    const radius = radiusFor(SEA.stops[0]);
    const max = maxAccuracyFor(SEA.stops[0]);
    // In, out a little, rough, fine, across the line 20 times: all drift,
    // inside the 20 m / 25 m margin.
    const drift = Array.from({ length: 20 }, (_, i) => fix(i % 2 ? radius + 4 + (i % 5) * 3 : radius - 10 + (i % 3) * 3, i % 3 === 1 ? max + 10 + (i % 4) * 3 : max - 10));
    h.coords = drift[0];
    await render({ trip: SEA, steady: true, first: true, showReviewAsk: true, onClose: vi.fn() });

    let mounts = 0;
    const mo = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n.nodeType === 1 && (n.matches('button.checkin-btn') || n.querySelector?.('button.checkin-btn'))) mounts += 1;
    });
    mo.observe(container, { childList: true, subtree: true });
    const btn = checkinButton();
    expect(btn).not.toBeNull();
    const slot = container.querySelector('.oof-checkin');
    const at = () => [...slot.parentElement.children].indexOf(slot);
    const where = at();
    const mapr = new Set([container.querySelector('.nl-mapr').textContent]);

    for (const c of drift.slice(1)) {
      h.coords = c;
      await rerender();
      await act(() => new Promise((r) => setTimeout(r, 5)));
      expect(checkinButton()).toBe(btn);
      expect(btn.isConnected).toBe(true);
      expect(btn.disabled).toBe(false);
      expect(container.querySelector('.oof-checkin')).toBe(slot);
      expect(at()).toBe(where);
      mapr.add(container.querySelector('.nl-mapr').textContent);
    }
    mo.disconnect();
    expect(mounts).toBe(0);
    expect(mapr.size).toBeLessThanOrEqual(2);
  });

  it('a clear move away that lasts 3 s turns Check In off in place, with the reason in plain words; back at the place it works again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const { radiusFor, maxAccuracyFor } = await import('../../lib/checkinRules');
      const away = radiusFor(SEA.stops[0]) + 40;
      h.coords = fix(0, 5);
      await render({ trip: SEA, steady: true, first: true });
      const btn = checkinButton();
      expect(btn.disabled).toBe(false);
      expect(container.querySelector('.oof-checkin-why').textContent).toBe("You're at Stop A. Check in now.");

      // 40 m past the radius, well past the margin, for a moment: still on.
      h.coords = fix(away, 5);
      await rerender();
      await act(async () => vi.advanceTimersByTime(1000));
      expect(checkinButton().disabled).toBe(false);
      // Still away after 3 s: off, in the same place, and it says why.
      await act(async () => vi.advanceTimersByTime(2100));
      expect(checkinButton()).toBe(btn);
      expect(btn.disabled).toBe(true);
      expect(container.querySelector('.oof-checkin-why').textContent).toBe(`You're about ${Math.round(away / 10) * 10} m away. Walk a little closer to check in.`);
      expect(btn.getAttribute('aria-describedby')).toBe('oof-checkin-why');

      // A rough fix says that instead.
      h.coords = fix(10, maxAccuracyFor(SEA.stops[0]) + 60);
      await rerender();
      expect(container.querySelector('.oof-checkin-why').textContent).toBe('Your location is too rough right now. Hold on a moment.');

      // Back at the place: on again at once, the same button.
      h.coords = fix(2, 5);
      await rerender();
      expect(checkinButton()).toBe(btn);
      expect(btn.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('before you have been at the place: the slot keeps its room and says why, with no Check In yet', async () => {
    h.coords = fix(-400, 5);
    await render({ trip: SEA, steady: true, first: true });
    const slot = container.querySelector('.oof-checkin');
    expect(slot).not.toBeNull();
    expect(slot.querySelector('.oof-checkin-hold')).not.toBeNull();
    expect(checkinButton()).toBeNull();
    expect(slot.querySelector('.oof-checkin-why').textContent).toBe("You're about 400 m away. Walk a little closer to check in.");
  });
});

// The Itinerary +'s check-in doesn't pass `steady` (owner, 2026-12-16):
// everything as before.
describe('TripCheckinStep without steady (the Itinerary +)', () => {
  it('no slot or reason line before you are there; at the place, Mapr says "You\'re at" and Check In shows', async () => {
    const { el } = await render();
    expect(el.querySelector('.oof-checkin')).toBeNull();
    expect(el.querySelector('.oof-checkin-why')).toBeNull();
    expect(el.querySelector('.oof-stop-meta-slot')).toBeNull();
    act(() => root.unmount());
    container.remove();

    h.coords = AT_STOP_A;
    const at = await render();
    expect(at.el.querySelector('.nl-mapr').textContent).toContain("You're at Stop A. Check in now.");
    expect(at.el.querySelector('.oof-checkin-place').textContent).toBe('Stop A');
    expect(at.el.querySelector('.oof-checkin-why')).toBeNull();
    expect(at.el.querySelector('.oof-checkin-hold')).toBeNull();
    expect(button('Check In').disabled).toBe(false);

    // Stepped away: the block goes, Mapr goes back, as before.
    h.coords = { lat: 25.7, lng: -79.9, accuracy: 5 };
    await act(async () => root.render(cloneElement(lastEl)));
    expect(at.el.querySelector('.oof-checkin')).toBeNull();
    expect(at.el.querySelector('.nl-mapr').textContent).toContain('Head to Stop A.');
  });
});

// Onboarding: at the place, but Check In is off for its own reason. The
// line says that reason, never "Check in now" (owner, 2026-12-16).
describe('TripCheckinStep steady: the line agrees with the button', () => {
  it('no account: the button is off and the line says why, not "Check in now"', async () => {
    h.coords = { lat: 25.7, lng: -79.9, accuracy: 5 };
    const SEA = { ...TRIP, stops: [{ ...TRIP.stops[0], lat: 25.7, lng: -79.9 }, { ...TRIP.stops[1], lat: 25.72, lng: -79.9 }] };
    await render({ trip: SEA, steady: true, first: true });
    await act(async () => h.store.set({ user: null }));
    const btn = container.querySelector('button.checkin-btn');
    expect(btn.disabled).toBe(true);
    const why = container.querySelector('.oof-checkin-why').textContent;
    expect(why).toBe('Sign in to check in here.');
    expect(why).not.toContain('Check in now');
    expect(btn.getAttribute('aria-describedby')).toBe('oof-checkin-why');

    // With the account back, it says you're there.
    await act(async () => h.store.set({ user: { uid: 'me' } }));
    expect(container.querySelector('.oof-checkin-why').textContent).toBe("You're at Stop A. Check in now.");
    expect(container.querySelector('button.checkin-btn').disabled).toBe(false);
  });
});

