// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

// Stable references, like the real contexts: a new object on every render
// would re-fire CheckInReview's reset effect forever.
const checkInState = {
  justCheckedIn: { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] },
  checkInOptions: { ratingOnly: true, requireComment: false, initialTier: 'highly-recommend' },
  celebration: null,
  commitCheckIn: () => {},
  clearJustCheckedIn: () => {},
};
const authState = { user: { uid: 'me', emailVerified: true } };
const friendsState = { myUsername: 'me' };
const ratingsState = { myReviews: {}, reload: () => {} };
const photosState = { reload: () => {} };
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => checkInState }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => friendsState }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ratingsState }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => photosState }));
vi.mock('../lib/reviews', () => ({ submitReview: vi.fn(), ratingDraftKey: () => null }));
// The server's total after a check-in (item 20): getUserStats, read once the award landed.
const serverStats = vi.hoisted(() => ({ totalPoints: 1350, calls: 0 }));
vi.mock('../lib/leaderboard', () => ({
  attachCheckinPhoto: vi.fn(),
  getUserStats: vi.fn(async () => {
    serverStats.calls += 1;
    return { totalPoints: serverStats.totalPoints };
  }),
}));
const cardMade = vi.hoisted(() => []);
vi.mock('../lib/achievementCard', () => ({
  createAchievementCard: vi.fn(async (data) => {
    cardMade.push(data);
    return new Blob(['png'], { type: 'image/png' });
  }),
}));
const sharedImages = vi.hoisted(() => []);
vi.mock('../lib/shareStories', () => ({ shareImage: vi.fn(async (o) => (sharedImages.push(o), { method: 'native' })), shareToStory: vi.fn(), storiesTargets: async () => [] }));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: vi.fn() }));
vi.mock('../lib/photoBonus', async (orig) => ({ ...(await orig()), claimPhotoBonusAndTell: vi.fn(async () => null) }));
vi.mock('./CheckInBlast', async () => {
  const { useEffect } = await import('react');
  function FakeBlast({ onDone }) {
    useEffect(() => {
      onDone();
    }, [onDone]);
    return null;
  }
  return { default: FakeBlast };
});
vi.mock('./tips/TipComposer', () => ({ default: () => <div>TIP COMPOSER</div> }));
const tipHere = vi.hoisted(() => ({ has: false }));
vi.mock('../lib/tipCheckin', () => ({ hasMyTip: async () => tipHere.has }));
const hapticSuccess = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ success: () => hapticSuccess() }));
import CheckInReview from './CheckInReview';
import { pickPhoto } from '../lib/imageUtils';
import { attachCheckinPhoto } from '../lib/leaderboard';
import { claimPhotoBonusAndTell } from '../lib/photoBonus';
import { closeCheckInOverlays, navigateClear, CLOSE_CHECKIN_OVERLAYS_EVENT } from '../lib/closeCheckInOverlays';

// A toast's button going to another screen (the photo bonus's Settings,
// Retake) closes this sheet (live test, 2027-01-01), but never mid-Post: it
// closes the moment the Post lands.
let root;
const mount = async () => {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => root.render(<CheckInReview />));
  return c;
};
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});
const button = (c, words) => [...c.querySelectorAll('button')].find((b) => b.textContent.includes(words));

beforeEach(() => {
  checkInState.justCheckedIn = { id: 'lmN', name: 'Place N', region: 'r', categories: [] };
  checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
  checkInState.presenceResult = null;
  checkInState.clearJustCheckedIn = vi.fn();
  ratingsState.myReviews = {};
  photosState.reload = async () => {};
  window.location.hash = '';
});

describe('CheckInReview closing for a toast button', () => {
  it('Settings from the toast closes the open sheet', async () => {
    checkInState.commitCheckIn = async () => ({ claimed: true });
    await mount();
    await act(async () => navigateClear('/settings'));
    expect(checkInState.clearJustCheckedIn).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/settings');
  });

  it('waits while Post is still saving, then closes once it lands', async () => {
    let land;
    checkInState.commitCheckIn = () => new Promise((r) => (land = r));
    const c = await mount();
    await act(async () => button(c, 'Confirm check-in').click());
    await act(async () => closeCheckInOverlays());
    expect(checkInState.clearJustCheckedIn).not.toHaveBeenCalled();
    await act(async () => land({ claimed: true }));
    expect(checkInState.clearJustCheckedIn).toHaveBeenCalledTimes(1);
  });

  it('Retake on the photo bonus toast closes the sheet, then opens the place', async () => {
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => {};
    checkInState.justCheckedIn = { id: 'lmR', name: 'Place R', regionId: 'park-city', categories: [] };
    checkInState.commitCheckIn = async () => ({ claimed: true });
    pickPhoto.mockReset();
    pickPhoto.mockResolvedValueOnce(new File(['a'], 'a.jpg', { type: 'image/jpeg' }));
    attachCheckinPhoto.mockReset();
    attachCheckinPhoto.mockResolvedValue('https://photo');
    claimPhotoBonusAndTell.mockClear();
    const c = await mount();
    await act(async () => button(c, 'Add photo').click());
    await act(async () => button(c, 'Confirm check-in').click());
    await act(async () => {});
    expect(claimPhotoBonusAndTell).toHaveBeenCalled();
    const { onRetake } = claimPhotoBonusAndTell.mock.calls.at(-1)[2];
    const hashAtClose = [];
    const spy = () => hashAtClose.push(window.location.hash);
    window.addEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, spy);
    await act(async () => onRetake());
    window.removeEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, spy);
    expect(hashAtClose).toEqual(['']);
    expect(checkInState.clearJustCheckedIn).toHaveBeenCalled();
    expect(window.location.hash).toBe('#/landmarks/park-city/lmR');
  });
});
