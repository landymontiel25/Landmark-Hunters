// @vitest-environment jsdom
//
// "Verified visit" on the landmark page: the badge shows only on a review
// whose doc has verifiedVisit === true (written by the server), those reviews
// list first, and unverified ones still show, just without the badge. Your
// own "Your rating" line gets it the same way.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { visitBadge } from '../lib/visitProof';

const submitReview = vi.fn();
const reviewsAnswer = vi.hoisted(() => ({ list: [], mine: null }));
const deleteMyReview = vi.fn();
let claimed = {};

vi.mock('../lib/useCheckIn', () => ({
  useCheckIn: () => ({ user: stable.user, firebaseEnabled: true, claimedMap: claimed, checkingIn: null, checkIn: stable.checkIn.checkIn }),
}));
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


const MINE = { ratingTier: 'highly-recommend', stars: 5, highlights: [], lovedOrder: [], dislikedOrder: [], comment: 'Great' };
const names = (c) => [...c.querySelectorAll('.review-item .review-head strong')].map((n) => n.textContent);
const itemFor = (c, name) => [...c.querySelectorAll('.review-item')].find((i) => i.querySelector('.review-head strong')?.textContent === name);
const yourRatingLine = (c) => [...c.querySelectorAll('.checkin-stats li')].find((li) => /Your rating:/.test(li.textContent));

describe('landmark page verified visit badge', () => {
  beforeEach(() => {
    claimed = {};
    reviewsAnswer.mine = null;
    reviewsAnswer.list = [
      { id: 'r1', userId: 'ana', userName: 'Ana', ratingTier: 'worth-trying', comment: 'Nice' },
      { id: 'r2', userId: 'ben', userName: 'Ben', ratingTier: 'highly-recommend', comment: 'Loved it', verifiedVisit: true },
      { id: 'r3', userId: 'cal', userName: 'Cal', ratingTier: 'probably-skip', comment: 'Meh', verifiedVisit: 'true' },
      { id: 'r4', userId: 'dee', userName: 'Dee', ratingTier: 'worth-trying', comment: 'Fine', verifiedVisit: false },
    ];
  });

  it('shows the badge on the verified review only and lists it first', async () => {
    const c = await mountPage();
    expect(names(c)).toEqual(['Ben', 'Ana', 'Cal', 'Dee']);
    expect(itemFor(c, 'Ben').querySelector('.verified-visit-badge')).toBeTruthy();
    expect(itemFor(c, 'Ben').textContent).toContain(visitBadge());
    for (const n of ['Ana', 'Cal', 'Dee']) {
      // Unverified ratings still show, with their tier and comment.
      expect(itemFor(c, n)).toBeTruthy();
      expect(itemFor(c, n).querySelector('.review-head .tag')).toBeTruthy();
      expect(itemFor(c, n).querySelector('.verified-visit-badge')).toBeNull();
    }
    expect(c.querySelectorAll('.review-item .verified-visit-badge').length).toBe(1);
  });

  it('shows no badge at all when no review is verified', async () => {
    reviewsAnswer.list = reviewsAnswer.list.map((r) => ({ ...r, verifiedVisit: undefined }));
    const c = await mountPage();
    expect(names(c)).toEqual(['Ana', 'Ben', 'Cal', 'Dee']);
    expect(c.querySelector('.verified-visit-badge')).toBeNull();
  });

  it('badges "Your rating" only when your review doc is a verified visit', async () => {
    claimed = { 'south-beach': { points: 10 } };
    reviewsAnswer.list = [];
    reviewsAnswer.mine = { ...MINE, verifiedVisit: true };
    let c = await mountPage();
    expect(yourRatingLine(c)).toBeTruthy();
    expect(yourRatingLine(c).querySelector('.verified-visit-badge')).toBeTruthy();
    document.body.removeChild(container);
    container = null;

    reviewsAnswer.mine = { ...MINE, verifiedVisit: 'true' };
    c = await mountPage();
    expect(yourRatingLine(c)).toBeTruthy();
    expect(yourRatingLine(c).querySelector('.verified-visit-badge')).toBeNull();
    document.body.removeChild(container);
    container = null;

    reviewsAnswer.mine = { ...MINE };
    c = await mountPage();
    expect(yourRatingLine(c).textContent).toMatch(/Your rating:/);
    expect(yourRatingLine(c).querySelector('.verified-visit-badge')).toBeNull();
  });
});
