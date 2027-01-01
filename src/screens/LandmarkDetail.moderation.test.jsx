// @vitest-environment jsdom
//
// Report and block on the landmark page (docs/moderation.md): comments from
// anyone on the other side of a block, either way, are left out; a report
// on a comment, a rating's photos or the place's shared picture goes to the
// owner's moderation queue (api/safety.js).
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
vi.mock('../lib/blocks', () => ({ blockUser: vi.fn(), listBlockedUsers: vi.fn().mockResolvedValue([{ blockedUid: 'dee' }]) }));
const safety = vi.hoisted(() => ({ reportContent: vi.fn(async () => ({ ok: true })), hidden: new Set(['ben']) }));
vi.mock('../lib/safetyApi', () => ({
  loadHiddenPeople: async () => safety.hidden,
  reportContent: (...a) => safety.reportContent(...a),
  hiddenPeopleNow: () => safety.hidden,
  withoutHidden: (items, uidOf, set) => items.filter((x) => !set.has(uidOf(x))),
}));
const logMyReport = vi.hoisted(() => vi.fn());
vi.mock('../lib/myReports', () => ({ logMyReport: (...a) => logMyReport(...a) }));
const community = vi.hoisted(() => ({ photo: null }));
vi.mock('../lib/communityPhotos', async (orig) => ({ ...(await orig()), getCommunityPhoto: async () => community.photo }));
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
  reportReview: vi.fn(async () => {}),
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



const names = (c) => [...c.querySelectorAll('.review-item .review-head strong')].map((n) => n.textContent);
const itemFor = (c, name) => [...c.querySelectorAll('.review-item')].find((i) => i.querySelector('.review-head strong')?.textContent === name);
const btn = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const confirmSheet = async () => act(async () => [...document.querySelectorAll('.save-sheet-actions button')].pop().click());

describe('landmark page report and block', () => {
  beforeEach(() => {
    claimed = {};
    reviewsAnswer.mine = null;
    safety.reportContent.mockClear();
    logMyReport.mockClear();
    community.photo = null;
    reviewsAnswer.list = [
      { id: 'ana_south-beach', userId: 'ana', userName: 'Ana', ratingTier: 'worth-trying', comment: 'Nice', photoURLs: ['https://x/p.jpg'] },
      { id: 'ben_south-beach', userId: 'ben', userName: 'Ben', ratingTier: 'highly-recommend', comment: 'From someone who blocked me' },
      { id: 'dee_south-beach', userId: 'dee', userName: 'Dee', ratingTier: 'worth-trying', comment: 'From someone I blocked' },
    ];
  });

  it('leaves out comments from both sides of a block', async () => {
    const c = await mountPage();
    expect(names(c)).toEqual(['Ana']);
  });

  it("reports a comment: the reportedBy write, then the owner's queue", async () => {
    const c = await mountPage();
    await act(async () => btn(itemFor(c, 'Ana'), 'Report').click());
    await confirmSheet();
    expect(safety.reportContent).toHaveBeenCalledWith({ kind: 'review', targetId: 'ana_south-beach', reason: 'offensive' });
  });

  it("reports a rating's photos to the queue", async () => {
    const c = await mountPage();
    await act(async () => btn(itemFor(c, 'Ana'), 'Report photo').click());
    await confirmSheet();
    expect(safety.reportContent).toHaveBeenCalledWith({ kind: 'photo', targetId: 'ana_south-beach', reason: 'offensive' });
    expect(logMyReport).toHaveBeenCalledWith('me', expect.objectContaining({ kind: 'photo', targetId: 'ana_south-beach' }));
    expect(itemFor(c, 'Ana').textContent).toContain('Photo reported ✓');
  });

  it("reports the place's shared picture when it is someone else's", async () => {
    community.photo = { url: 'https://x/c.jpg', photoUid: 'fay' };
    // A place with no picture of its own, so a shared one can be its picture.
    const c = await mountPage('/landmarks/miami/rubell-museum');
    await act(async () => btn(c, "Report this place's photo").click());
    await confirmSheet();
    expect(safety.reportContent).toHaveBeenCalledWith({ kind: 'place-photo', targetId: 'miami__rubell-museum', reason: 'offensive' });
  });

  it('offers no photo report on your own shared picture', async () => {
    community.photo = { url: 'https://x/c.jpg', photoUid: 'me' };
    const c = await mountPage('/landmarks/miami/rubell-museum');
    expect(btn(c, "Report this place's photo")).toBeUndefined();
  });
});
