// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
// These cover the radius when it's on (it's off for everyone since 2026-11-24).
vi.mock('./maprConstants.js', async (orig) => ({ ...(await orig()), CHECKIN_RADIUS_ON: true }));
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const place = { id: 'lm', name: 'LM', lat: 25.0, lng: -80.0, regionId: 'miami', points: 100 };
const near = { lat: 25.0 + 10 / 111195, lng: -80.0, accuracy: 9 };
const far = { lat: 25.0 + 500 / 111195, lng: -80.0, accuracy: 9 };

const authState = { user: { uid: 'u' }, firebaseEnabled: true };
const friendsState = { myUsername: 'me', myProfile: {} };
let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
  vi.doUnmock('./maprConstants');
});

// Renders the real CheckInProvider, taps Check In then Post with `fix`.
async function post({ rule, fix, ratingOnly = false, onCommitted, verifyResult = { ok: true, verified: true, reason: null } }) {
  const claim = vi.fn(async () => ({ claimed: true, alreadyClaimed: false, payout: 100, visitNumber: 1, checkinId: 'u_lm' }));
  const verify = vi.fn(async () => verifyResult);
  vi.doMock('./verifyPresence', () => ({ verifyCheckinPresence: verify }));
  vi.doMock('./maprConstants', async () => ({ ...(await vi.importActual('./maprConstants')), REQUIRE_GPS_CHECKIN: rule, CHECKIN_RADIUS_ON: true }));
  vi.doMock('./AuthContext', () => ({ useAuth: () => authState }));
  vi.doMock('./FriendsContext', () => ({ useFriends: () => friendsState }));
  vi.doMock('./leaderboard', () => ({
    claimCheckIn: claim,
    getUserCheckedInLandmarkIds: async () => [],
    subscribeLeaderboard: () => () => {},
    shouldPromptLoveReason: () => false,
    POINTS_PER_CHECKIN: 100,
  }));
  const { CheckInProvider } = await import('./CheckInContext.jsx');
  const { useCheckIn } = await import('./useCheckIn');
  let api;
  function Probe() {
    api = useCheckIn();
    return null;
  }
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <CheckInProvider>
        <Probe />
      </CheckInProvider>
    );
  });
  await act(async () => api.checkIn(place, { ratingOnly, ...(onCommitted ? { onCommitted } : {}) }));
  let error = null;
  await act(async () => {
    try {
      await api.commitCheckIn(fix);
    } catch (e) {
      error = e;
    }
  });
  return { claim, error, verify, api: () => api };
}

describe('commitCheckIn location evidence', () => {
  it('rule OFF: saves only "unverified" (no distance or accuracy), even from far away or with no fix', async () => {
    const a = await post({ rule: false, fix: far });
    expect(a.error).toBeNull();
    expect(a.claim.mock.calls[0][0].location).toEqual({ verification: 'unverified' });
    container.remove();
    vi.resetModules();
    const b = await post({ rule: false, fix: null });
    expect(b.error).toBeNull();
    expect(b.claim.mock.calls[0][0].location).toEqual({ verification: 'unverified' });
  });

  it('rule ON: a fix within 30 m goes through, still saved unverified (only the server verifies)', async () => {
    const { claim, error } = await post({ rule: true, fix: near });
    expect(error).toBeNull();
    expect(claim.mock.calls[0][0].location).toEqual({ verification: 'unverified' });
  });

  it('asks the server to verify the new check-in and exposes its answer', async () => {
    const { verify, api } = await post({ rule: false, fix: near });
    expect(verify).toHaveBeenCalledWith('u_lm', { anywhere: false });
    await act(async () => {});
    expect(api().presenceResult).toMatchObject({ checkinId: 'u_lm', landmarkId: 'lm', verified: true });
  });

  it('rule ON: a fix farther than 30 m, or no fix, is refused and nothing is claimed', async () => {
    const a = await post({ rule: true, fix: far });
    expect(a.error?.code).toBe('checkin/too-far');
    expect(a.claim).not.toHaveBeenCalled();
    container.remove();
    vi.resetModules();
    const b = await post({ rule: true, fix: null });
    expect(b.error?.code).toBe('checkin/no-location');
    expect(b.claim).not.toHaveBeenCalled();
  });

  it('a rating-only claim is never refused, is saved untagged, and is never sent to verify', async () => {
    const { claim, error, verify } = await post({ rule: true, fix: far, ratingOnly: true });
    expect(error).toBeNull();
    expect(verify).not.toHaveBeenCalled();
    expect(claim.mock.calls[0][0].ratingOnly).toBe(true);
    expect(claim.mock.calls[0][0].location).toBeNull();
  });

  // Onboarding's first check-in tells its own check-in from any other by
  // this callback (2026-12-06).
  it("hands the opener its own check-in's result, with what the server paid", async () => {
    const onCommitted = vi.fn();
    const { error } = await post({ rule: false, fix: near, onCommitted, verifyResult: { ok: true, verified: true, awarded: 100 } });
    expect(error).toBeNull();
    expect(onCommitted).toHaveBeenCalledTimes(1);
    expect(onCommitted.mock.calls[0][0]).toBe(place);
    expect(onCommitted.mock.calls[0][1]).toMatchObject({ claimed: true, payout: 100 });
  });

  it("says a guest's points are held, and a throwing listener never breaks the check-in", async () => {
    const seen = [];
    const onCommitted = vi.fn((_l, r) => {
      seen.push(r);
      throw new Error('listener bug');
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { error } = await post({ rule: false, fix: near, onCommitted, verifyResult: { ok: true, verified: true, awarded: 0, held: true } });
    spy.mockRestore();
    expect(error).toBeNull();
    expect(seen[0]).toMatchObject({ claimed: true, payout: 0, held: true, heldPoints: 100 });
  });
});
