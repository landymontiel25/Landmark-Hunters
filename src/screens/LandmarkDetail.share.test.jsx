// @vitest-environment jsdom
//
// The Share icon on a landmark's page (item 4): it shares the place's name
// and its landmarkhunters.com/l/<city>/<id> link through lib/share.js (the
// phone's share sheet, else the link copied).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const submitReview = vi.fn();
const reviewsAnswer = vi.hoisted(() => ({ list: [], mine: null }));
const deleteMyReview = vi.fn();
let claimed = {};

vi.mock('../lib/useCheckIn', () => ({
  useCheckIn: () => ({ user: stable.user, firebaseEnabled: true, claimedMap: claimed, checkingIn: null, checkIn: stable.checkIn.checkIn }),
}));
// What the page's Share icon hands to lib/share.js.
const shareLink = vi.hoisted(() => vi.fn(async () => ({ method: 'web' })));
vi.mock('../lib/share', () => ({ shareLink }));
vi.mock('../lib/AdminModeContext', () => ({ useAdminMode: () => stable.admin }));
// South Beach has a mission since 2026-11-29; this file tests the rating section.
vi.mock('../components/MissionPanel', () => ({ default: () => null }));
// Stable references: the page keys effects off these, so a fresh function on
// every render would loop forever.
const stable = vi.hoisted(() => {
  const noop = () => {};
  const asyncNoop = () => Promise.resolve(undefined);
  return {
    edits: { applyEdit: (l) => l, reload: noop },
    ratings: { ratings: {}, myReviews: { 'south-beach': { ratingTier: 'highly-recommend' } }, reload: asyncNoop },
    photos: { reload: asyncNoop },
    friends: { myUsername: 'me', friendUids: [] },
    trip: { isSavedForLater: () => false, saveForLater: noop, unsaveForLater: noop, toggleLandmark: noop, removeLandmark: noop, getRegionSelection: () => [], updateTrip: noop, setMapFocus: noop, setMapFocusPoint: noop },
    toast: { show: () => 0, dismiss: noop },
    geo: { coords: null },
    admin: { adminMode: false },
    checkIn: { checkIn: noop },
    user: { uid: 'me', email: 'me@x.com' },
  };
});
vi.mock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => stable.edits }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => stable.geo }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => stable.ratings }));
// Google's lookup for the page (detail=1): what the Ratings section and the
// rating under the title show. Google has no rating unless a test says so.
const outsideLoad = vi.hoisted(() => ({ answer: { google: null, googleNoRating: true }, opts: [] }));
vi.mock('../lib/landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 },
  loadLandmarkRatings: (l, opts) => {
    outsideLoad.opts.push(opts);
    return Promise.resolve(outsideLoad.answer);
  },
}));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => stable.photos }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => stable.friends }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => stable.trip }));
vi.mock('../lib/ToastContext', () => ({
  useToast: () => stable.toast,
  // Runs apply + commit like the real one, minus the toast.
  runOptimistic: async ({ apply, commit, rollback }) => {
    apply();
    try {
      await commit();
    } catch {
      rollback();
    }
  },
}));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: vi.fn().mockResolvedValue(new File(['x'], 'p.jpg', { type: 'image/jpeg' })) }));
vi.mock('../lib/blocks', () => ({ blockUser: vi.fn(), listBlockedUsers: vi.fn().mockResolvedValue([]) }));
vi.mock('../lib/leaderboard', () => ({
  getMyCheckin: vi.fn().mockResolvedValue(null),
  getVisitCount: vi.fn().mockResolvedValue(0),
  addCheckinPhoto: vi.fn(),
  removeCheckinPhoto: vi.fn(),
  updateCheckinTimestamp: vi.fn(),
  MAX_CHECKIN_PHOTOS: 9,
}));
vi.mock('../lib/reviews', () => ({
  submitReview: (...a) => submitReview(...a),
  deleteMyReview: (...a) => deleteMyReview(...a),
  getMyReview: () => Promise.resolve(reviewsAnswer.mine),
  getLandmarkReviews: () => Promise.resolve(reviewsAnswer.list),
  reportReview: vi.fn(),
  ratingDraftKey: () => null,
  MAX_REVIEW_PHOTOS: 3,
}));

vi.setConfig({ testTimeout: 60000 });
let container;
beforeEach(() => {
  submitReview.mockReset();
  deleteMyReview.mockReset();
  window.confirm = vi.fn(() => true);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  if (container) document.body.removeChild(container);
  container = null;
});

async function mountPage(path = '/landmarks/miami/south-beach') {
  const { default: LandmarkDetail } = await import('./LandmarkDetail.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/landmarks/:region/:id" element={<LandmarkDetail />} />
        </Routes>
      </MemoryRouter>
    );
  });
  // Let the review/comment reads settle.
  await act(async () => {});
  return container;
}


describe('landmark page Share', () => {
  it('shares the place with its /l/ link', async () => {
    claimed = {};
    const c = await mountPage('/landmarks/miami/south-beach');
    const btn = c.querySelector('.detail-topbar-right button[title="Share"]');
    expect(btn).toBeTruthy();
    await act(async () => btn.click());
    expect(shareLink).toHaveBeenCalledTimes(1);
    const arg = shareLink.mock.calls[0][0];
    expect(arg.url).toBe('https://landmarkhunters.com/l/miami/south-beach');
    expect(arg.title).toBe(btn.getAttribute('aria-label').replace(/^Share /, ''));
    expect(arg.text).toContain(arg.title);
    expect(arg.toast).toBe(stable.toast);
  });
});
