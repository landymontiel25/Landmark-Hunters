// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { getRegion } from '../data/regions';
import { HOMETOWN_SHOWN_FIELD, hometownSeenKey } from '../lib/hometownTrigger';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const miami = getRegion('miami');
const philly = getRegion('philly');
const insideMiami = { lat: miami.center.lat, lng: miami.center.lng };
const inPhilly = { lat: philly.center.lat, lng: philly.center.lng };

// Mutable per-test state the mocked hooks below read live, same approach as
// src/components/WhereAmI.test.jsx -- a re-render (`draw()`) after mutating
// one of these simulates a context update (a coords fix, a profile sync)
// without needing a real GeoProvider/FriendsProvider/TripProvider/
// CheckInProvider tree.
let authUser = { uid: 'u1' };
// `homeCoords` (undefined by default) stands in for FriendsContext already
// merging the account's private profile doc into myProfile -- see
// src/lib/FriendsContext.jsx -- so the gate reads it the same way it reads
// onboardingCompleted, with no Firestore read of its own.
let profile = { onboardingCompleted: true };
let geo = { coords: null, lastKnown: null };
let trip = { byRegion: {}, itineraryStatus: {}, savedInterests: [] };
let claimedMap = {};
// hasCompletedOnboardingLocally's fallback (see Profile.jsx, useWelcomeBonus.js).
let localOnboardingDone = false;

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile: profile }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => geo }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => ({ trip }) }));
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => ({ claimedMap }) }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: (m) => `${Math.round(m)} m` }));
vi.mock('../lib/onboarding', () => ({ hasCompletedOnboardingLocally: () => localOnboardingDone }));

const markHometownShown = vi.fn(async () => {});
vi.mock('../lib/friends', () => ({ markHometownShown: (...a) => markHometownShown(...a) }));

const { default: HometownTransitionGate } = await import('./HometownTransitionGate.jsx');

let root;
let host;
const draw = () =>
  root.render(
    <MemoryRouter initialEntries={['/']}>
      <HometownTransitionGate />
    </MemoryRouter>
  );
async function settle() {
  // Lets the lazily-imported HometownTransition.jsx chunk (dynamic import)
  // resolve and its effects run. A cold first import (this chunk, plus
  // react-leaflet/Leaflet behind it) can take noticeably longer than a
  // couple of microtask ticks, so this polls instead of a fixed wait.
  await act(async () => {
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 10));
      if (host?.querySelector('.hometown-gate-dialog')?.textContent?.length > 1) break;
    }
  });
}
async function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => draw());
  await settle();
}
const dialog = () => host.querySelector('.hometown-gate-dialog');

describe('HometownTransitionGate', () => {
  beforeEach(() => {
    authUser = { uid: 'u1' };
    profile = { onboardingCompleted: true };
    geo = { coords: null, lastKnown: null };
    trip = { byRegion: {}, itineraryStatus: {}, savedInterests: [] };
    claimedMap = {};
    localOnboardingDone = false;
    markHometownShown.mockClear();
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });
  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
  });

  it('shows once the user leaves the trip area (a coords update, Miami -> Philly, after a Miami check-in), and marks it shown once', async () => {
    geo = { coords: insideMiami, lastKnown: null };
    trip = { byRegion: { miami: ['fake-a', 'fake-b'] }, itineraryStatus: {}, savedInterests: [] };
    claimedMap = { 'fake-a': true };
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();

    // The coords update itself is what a real GeoContext watch would
    // report -- re-rendering with it is effect (c).
    geo = { coords: inPhilly, lastKnown: null };
    await act(async () => draw());
    await settle();

    expect(dialog()).toBeTruthy();
    expect(dialog().textContent).not.toContain('Official Onboarding');
    expect(markHometownShown).toHaveBeenCalledTimes(1);
    expect(markHometownShown).toHaveBeenCalledWith('u1');
    expect(localStorage.getItem(hometownSeenKey('u1'))).toBe('1');

    // One more coords update after it's already shown must not call it again.
    geo = { coords: insideMiami, lastKnown: null };
    await act(async () => draw());
    await settle();
    expect(markHometownShown).toHaveBeenCalledTimes(1);
  });

  it('itinerary finished while still inside the trip city (Miami), with no stored home: NOT shown, and not marked shown -- only once a location update resolves a real home elsewhere (Philly) does it show, naming Philly', async () => {
    geo = { coords: insideMiami, lastKnown: null };
    trip = { byRegion: { miami: ['fake-a', 'fake-b'] }, itineraryStatus: {}, savedInterests: [] };
    claimedMap = { 'fake-a': true, 'fake-b': true };
    profile = { onboardingCompleted: true }; // no homeCoords on file
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();

    // A location update lands in Philly (still a coords change, effect (c)):
    // home now resolves to the city actually being visited, not Miami.
    geo = { coords: inPhilly, lastKnown: null };
    await act(async () => draw());
    await settle();
    expect(dialog()).toBeTruthy();
    expect(dialog().textContent).toContain('Philly');
    expect(dialog().textContent).not.toContain('Miami');
    expect(markHometownShown).toHaveBeenCalledTimes(1);
    expect(markHometownShown).toHaveBeenCalledWith('u1');
  });

  it('Miami itinerary finished, Philly itinerary still in progress, standing in Philly, with no stored home: NOT shown and not marked shown (Philly is excluded from the fallback too, not just Miami, since it has its own non-empty itinerary)', async () => {
    geo = { coords: inPhilly, lastKnown: null };
    trip = {
      byRegion: { miami: ['fake-a', 'fake-b'], philly: ['fake-c', 'fake-d'] },
      itineraryStatus: {},
      savedInterests: [],
    };
    claimedMap = { 'fake-a': true, 'fake-b': true, 'fake-c': true }; // Miami: every stop claimed; Philly: one of two
    profile = { onboardingCompleted: true }; // no homeCoords on file
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();
  });

  it('itinerary finished while still inside Miami, but with a stored home in Philly: shown right away, naming Philly, not Miami', async () => {
    geo = { coords: insideMiami, lastKnown: null };
    trip = { byRegion: { miami: ['fake-a', 'fake-b'] }, itineraryStatus: {}, savedInterests: [] };
    claimedMap = { 'fake-a': true, 'fake-b': true };
    profile = { onboardingCompleted: true, homeCoords: { lat: philly.center.lat, lng: philly.center.lng } };
    await mount();
    expect(dialog()).toBeTruthy();
    expect(dialog().textContent).toContain('Philly');
    expect(dialog().textContent).not.toContain('Miami');
    expect(markHometownShown).toHaveBeenCalledTimes(1);
    expect(markHometownShown).toHaveBeenCalledWith('u1');
  });

  it('only once per account: the profile field, the local dismissal, and the localStorage key each suppress it', async () => {
    // The profile already carries the field (another device showed it, say).
    geo = { coords: inPhilly, lastKnown: null };
    trip = { byRegion: { miami: ['fake-a', 'fake-b'] }, itineraryStatus: {}, savedInterests: [] };
    claimedMap = { 'fake-a': true };
    profile = { onboardingCompleted: true, [HOMETOWN_SHOWN_FIELD]: { seconds: 1, nanoseconds: 0 } };
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();
    act(() => root.unmount());
    host.remove();

    // Shown once and dismissed: a further coords update, or the app coming
    // back to the foreground, must not show it again.
    profile = { onboardingCompleted: true };
    await mount();
    expect(dialog()).toBeTruthy();
    await act(async () => dialog().querySelector('.hometown-gate-close').click());
    expect(dialog()).toBeNull();

    geo = { coords: insideMiami, lastKnown: null };
    await act(async () => draw());
    await settle();
    expect(dialog()).toBeNull();

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(dialog()).toBeNull();
    expect(markHometownShown).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    host.remove();

    // A fresh mount (a brand new app session) that only has the
    // localStorage key set, not the profile field: still never shows.
    markHometownShown.mockClear();
    profile = { onboardingCompleted: true };
    localStorage.setItem(hometownSeenKey('u1'), '1');
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();
  });

  it('re-checks on visibilitychange (the app coming to the foreground)', async () => {
    // Inside the trip area, itinerary not finished yet: no trigger on mount.
    // A stored home (Philly) so that once the itinerary does finish, it has
    // somewhere real to resolve to even while still standing in Miami.
    geo = { coords: insideMiami, lastKnown: null };
    trip = { byRegion: { miami: ['fake-a', 'fake-b'] }, itineraryStatus: {}, savedInterests: [] };
    claimedMap = { 'fake-a': true };
    profile = { onboardingCompleted: true, homeCoords: { lat: philly.center.lat, lng: philly.center.lng } };
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();

    // The last stop gets claimed (the itinerary finishes) and something
    // re-renders the app for an unrelated reason -- coords themselves don't
    // change, so this alone must NOT re-check (only the three named
    // triggers do).
    claimedMap = { 'fake-a': true, 'fake-b': true };
    await act(async () => draw());
    await settle();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();

    // The app is backgrounded and comes back to the foreground: NOW it
    // re-checks, sees the finished itinerary, and shows it -- naming the
    // stored home (Philly), not where they're actually standing (Miami).
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(dialog()).toBeTruthy();
    expect(dialog().textContent).toContain('Philly');
    expect(dialog().textContent).not.toContain('Miami');
    expect(markHometownShown).toHaveBeenCalledTimes(1);
  });

  it('not shown when onboarding is not completed, or nothing has triggered', async () => {
    geo = { coords: inPhilly, lastKnown: null };
    trip = { byRegion: { miami: ['fake-a', 'fake-b'] }, itineraryStatus: {}, savedInterests: [] };
    claimedMap = { 'fake-a': true };
    profile = { onboardingCompleted: false };
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();
    act(() => root.unmount());
    host.remove();

    // Onboarding done, but still inside the trip area with an unfinished
    // itinerary: no trigger fires.
    profile = { onboardingCompleted: true };
    geo = { coords: insideMiami, lastKnown: null };
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();
  });

  it('the onboarding guard also accepts the local-device fallback (hasCompletedOnboardingLocally), same as Profile.jsx and useWelcomeBonus.js', async () => {
    geo = { coords: inPhilly, lastKnown: null };
    trip = { byRegion: { miami: ['fake-a', 'fake-b'] }, itineraryStatus: {}, savedInterests: [] };
    claimedMap = { 'fake-a': true };
    profile = { onboardingCompleted: false };
    localOnboardingDone = false;
    await mount();
    expect(dialog()).toBeNull();
    expect(markHometownShown).not.toHaveBeenCalled();
    act(() => root.unmount());
    host.remove();

    localOnboardingDone = true;
    await mount();
    expect(dialog()).toBeTruthy();
    expect(markHometownShown).toHaveBeenCalledTimes(1);
  });
});
