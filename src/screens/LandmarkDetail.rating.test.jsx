// @vitest-environment jsdom
//
// Rating section of the landmark page:
//  - a place you rated through "Rate a Landmark" (a 0-point claim, not
//    counted as checked in) still shows the rating form, so it can be edited;
//  - an existing rating can be removed from here;
//  - adding a photo after a save re-enables the save button, so a photo that
//    failed to upload can be retried.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const submitReview = vi.fn();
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
  getMyReview: vi.fn().mockResolvedValue({
    ratingTier: 'highly-recommend',
    stars: 5,
    highlights: [],
    lovedOrder: [],
    dislikedOrder: [],
    comment: 'Great',
  }),
  getLandmarkReviews: vi.fn().mockResolvedValue([]),
  reportReview: vi.fn(),
  ratingDraftKey: () => null,
  MAX_REVIEW_PHOTOS: 3,
}));

const hapticSuccess = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ success: () => hapticSuccess() }));

// jsdom has no Web Animations API: a spy stands in and records what pulsed.
const pulsed = [];
Element.prototype.animate = vi.fn(function animate(keyframes) {
  if (keyframes?.some?.((k) => 'scale' in k)) pulsed.push(this);
  return { cancel() {} };
});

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

const btn = (c, re) => [...c.querySelectorAll('button')].find((b) => re.test(b.textContent));
const click = (el) => act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));

describe('landmark page rating section', () => {
  it('lets you edit a rating made through Rate a Landmark (no real check-in)', async () => {
    claimed = {};
    const c = await mountPage();
    expect(c.textContent).not.toMatch(/Check in here first to rate it/);
    expect(c.textContent).toMatch(/Already rated/);
    expect(btn(c, /Update Rating/)).toBeTruthy();
  });

  it('offers rating without a check-in, and says a later check-in will ask again', async () => {
    claimed = {};
    const rv = await import('../lib/reviews');
    const saved = stable.ratings.myReviews;
    const had = await rv.getMyReview();
    stable.ratings.myReviews = {};
    rv.getMyReview.mockResolvedValue(null);
    try {
      const c = await mountPage();
      expect(c.textContent).not.toMatch(/Check in here first/);
      expect(c.textContent).toMatch(/Rate this place/);
      expect(c.textContent).toMatch(/Mapr gets smarter with every rating you give\. Rate for you, and your next picks improve\./);
      expect(c.textContent).not.toMatch(/rate it without checking in/);
      expect(btn(c, /Submit Rating/)).toBeTruthy();
    } finally {
      stable.ratings.myReviews = saved;
      rv.getMyReview.mockResolvedValue(had);
    }
  });

  it('removes your rating from the page', async () => {
    claimed = { 'south-beach': true };
    deleteMyReview.mockResolvedValue(undefined);
    const c = await mountPage();
    await click(btn(c, /Remove my rating/));
    expect(window.confirm).toHaveBeenCalled();
    expect(deleteMyReview).toHaveBeenCalledWith('me', 'south-beach');
    expect(c.textContent).not.toMatch(/Already rated/);
  });

  it('does not delete when the confirmation is declined', async () => {
    claimed = { 'south-beach': true };
    window.confirm = vi.fn(() => false);
    const c = await mountPage();
    await click(btn(c, /Remove my rating/));
    expect(deleteMyReview).not.toHaveBeenCalled();
  });

  it('re-enables saving after a save when a new photo is added', async () => {
    claimed = { 'south-beach': true };
    submitReview.mockResolvedValue({ photoURLs: [], photoFailed: true });
    const c = await mountPage();
    await click(btn(c, /Update Rating/));
    expect(btn(c, /Rating updated/).disabled).toBe(true);
    await click(btn(c, /Add photo \(0\/3\)/));
    const save = btn(c, /Update Rating/);
    expect(save).toBeTruthy();
    expect(save.disabled).toBe(false);
  });

  it('gives one success buzz when the rating saves, none when it fails', async () => {
    claimed = { 'south-beach': true };
    hapticSuccess.mockClear();
    pulsed.length = 0;
    submitReview.mockResolvedValue({ photoURLs: [] });
    const c = await mountPage();
    expect(pulsed).toHaveLength(0);
    await click(btn(c, /Update Rating/));
    expect(btn(c, /Rating updated/)).toBeTruthy();
    expect(hapticSuccess).toHaveBeenCalledOnce();
    // The button that now reads "Rating updated!" pulses once.
    expect(pulsed).toEqual([btn(c, /Rating updated/)]);

    hapticSuccess.mockClear();
    pulsed.length = 0;
    submitReview.mockRejectedValue(Object.assign(new Error('nope'), { userMessage: 'Try again.' }));
    document.body.removeChild(container);
    const c2 = await mountPage();
    await click(btn(c2, /Update Rating/));
    expect(submitReview).toHaveBeenCalledTimes(2);
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(pulsed).toHaveLength(0);
    container = c2;
  });

  it('keeps the photo cap when re-reading your review fails after a save', async () => {
    claimed = { 'south-beach': true };
    const rv = await import('../lib/reviews');
    const full = {
      ratingTier: 'highly-recommend',
      stars: 5,
      highlights: [],
      lovedOrder: [],
      dislikedOrder: [],
      comment: 'Great',
      photoURLs: ['a', 'b', 'c'],
    };
    let offline = false;
    rv.getMyReview.mockImplementation(() => (offline ? Promise.reject(new Error('offline')) : Promise.resolve(full)));
    submitReview.mockResolvedValue({ photoURLs: ['a', 'b', 'c'] });
    const c = await mountPage();
    expect(btn(c, /Add photo \(\d+\/3\)/)).toBeFalsy();
    offline = true;
    await click(btn(c, /Update Rating/));
    await act(async () => {});
    expect(btn(c, /Add photo \(\d+\/3\)/)).toBeFalsy();
  });

  it('finds, deletes and adds photos to records saved under a pre-rename San Francisco id', async () => {
    claimed = { 'washington-square-park-sf': true };
    const rv = await import('../lib/reviews');
    const lb = await import('../lib/leaderboard');
    const legacy = { ratingTier: 'highly-recommend', stars: 5, highlights: [], lovedOrder: [], dislikedOrder: [], comment: 'Old' };
    rv.getMyReview.mockImplementation((_uid, lid) => Promise.resolve(lid === 'washington-square-park' ? legacy : null));
    lb.getMyCheckin.mockImplementation((_uid, lid) =>
      Promise.resolve(lid === 'washington-square-park' ? { id: 'me_washington-square-park', createdAt: { seconds: 1 } } : null)
    );
    lb.addCheckinPhoto.mockResolvedValue('https://x/p.jpg');
    deleteMyReview.mockResolvedValue(undefined);
    try {
      const c = await mountPage('/landmarks/san-francisco/washington-square-park-sf');
      expect(c.textContent).toMatch(/Already rated/);
      await click(btn(c, /Take or add photo \(0\/9\)/));
      await act(async () => {});
      expect(lb.addCheckinPhoto).toHaveBeenCalledWith('me', 'washington-square-park', expect.anything());
      await click(btn(c, /Remove my rating/));
      expect(deleteMyReview).toHaveBeenCalledWith('me', 'washington-square-park');
    } finally {
      lb.getMyCheckin.mockResolvedValue(null);
    }
  });

  it('opens a renamed landmark from a link that still has its old id', async () => {
    claimed = {};
    const c = await mountPage('/landmarks/san-francisco/the-battery');
    expect(c.textContent).not.toMatch(/couldn't find that landmark/);
    expect(c.querySelector('h1')?.textContent).toMatch(/Battery/);
  });
});

// Owner, 2026-12-08: the Ratings section loads and stays, with the same
// rating under the title.
describe('landmark page Ratings section', () => {
  const section = (c) => [...c.querySelectorAll('.ratings-section')].find((n) => n.querySelector('h3')?.textContent === 'Ratings');

  it('shows nothing, no section and no line under the title, when neither Google nor Landmark Hunters has one (owner, 2026-12-14)', async () => {
    outsideLoad.answer = { google: null, googleNoRating: true };
    const c = await mountPage();
    await act(async () => {});
    expect(section(c)).toBeFalsy();
    expect(c.querySelector('.header-google-rating')).toBeNull();
    expect(c.textContent).not.toContain('No Google reviews yet');
  });

  it('shows the Landmark Hunters average with its count, under the title and in the section', async () => {
    outsideLoad.answer = { google: null, googleNoRating: false, failed: true };
    const saved = stable.ratings.ratings;
    stable.ratings.ratings = { 'south-beach': { avg: 4.5, count: 8 } };
    try {
      const c = await mountPage();
      await act(async () => {});
      expect(section(c).querySelector('[data-source="landmarkHunters"]').textContent).toContain('(8 ratings)');
      expect(section(c).textContent).not.toMatch(/couldn.t load|could not load|failed to load/i);
      expect(c.querySelector('.header-lh-rating').textContent).toContain('4.5 · 8 Landmark Hunters ratings');
      expect(c.querySelector('.header-lh-rating[role="img"]').getAttribute('aria-label')).toBe('Rated 4.5 out of 5 by 8 Landmark Hunters');
    } finally {
      stable.ratings.ratings = saved;
    }
  });

  it('shows Google\'s row with its credit when Google has a rating', async () => {
    outsideLoad.answer = { google: { rating: 4.4, count: 321, url: 'https://maps.google.com/?cid=9', snippets: [] }, googleNoRating: false };
    const c = await mountPage();
    await act(async () => {});
    expect(section(c).querySelector('[data-source="google"]').textContent).toContain('4.4');
    expect(section(c).querySelector('.ratings-empty')).toBeNull();
    expect(c.querySelector('.header-google-rating[data-source="google"]').textContent).toContain('(321 reviews)');
  });

  it("the page's own lookup goes ahead of any list's (RATING_PRIORITY.page)", async () => {
    outsideLoad.opts.length = 0;
    await mountPage();
    await act(async () => {});
    const page = outsideLoad.opts.filter((o) => o?.detail);
    expect(page.length).toBeGreaterThan(0);
    page.forEach((o) => expect(o.priority).toBe(0));
  });

  it('signed out: "Sign in to see Google reviews" under the title and in the section, never "No Google reviews yet"', async () => {
    outsideLoad.answer = { google: null, googleNoRating: false, signedOut: true };
    const c = await mountPage();
    await act(async () => {});
    expect(section(c).querySelector('.ratings-google-empty').textContent).toBe('Sign in to see Google reviews');
    expect(c.querySelector('.header-google-rating.ratings-none').textContent).toBe('Sign in to see Google reviews');
    expect(c.textContent).not.toContain('No Google reviews yet');
  });

  it('a failed Google lookup with no community rating shows nothing, never an error line (owner, 2026-12-14)', async () => {
    outsideLoad.answer = { google: null, googleNoRating: false, failed: true };
    const c = await mountPage();
    await act(async () => {});
    expect(section(c)).toBeFalsy();
    expect(c.querySelector('.header-google-rating')).toBeNull();
    expect(c.textContent).not.toMatch(/couldn.t load|could not load|failed to load/i);
  });
});
