// @vitest-environment jsdom
//
// A place's page, top to bottom (owner, 2026-12-31): photos, rating and
// count, distance, points and check-in eligibility, credit, save, share,
// directions (labeled as the Apple Maps / Google Maps handoff), report and
// Ask Mapr, then everything else. Opening it also puts it at the top of
// Recently viewed for this account.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { getRecentlyViewed } from '../lib/recentlyViewed';

function ReportProbe() {
  const { state } = useLocation();
  return <p data-probe="report">{state?.reportTitle}</p>;
}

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
    edits: { applyEdit: (l) => ({ ...l, source: 'osm', osmUrl: 'https://www.openstreetmap.org/node/1' }), reload: noop },
    ratings: { ratings: {}, myReviews: { 'south-beach': { ratingTier: 'highly-recommend' } }, reload: asyncNoop },
    photos: { reload: asyncNoop },
    friends: { myUsername: 'me', friendUids: [] },
    trip: { isSavedForLater: () => false, saveForLater: noop, unsaveForLater: noop, toggleLandmark: noop, removeLandmark: noop, getRegionSelection: () => [], updateTrip: noop, setMapFocus: noop, setMapFocusPoint: noop },
    toast: { show: () => 0, dismiss: noop },
    geo: { coords: { lat: 25.79, lng: -80.13, accuracy: 10 } },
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
          <Route path="/report-bug" element={<ReportProbe />} />
        </Routes>
      </MemoryRouter>
    );
  });
  // Let the review/comment reads settle.
  await act(async () => {});
  return container;
}



const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const byText = (c, re) => [...c.querySelectorAll('button')].find((b) => re.test(b.textContent));

describe('landmark page order', () => {
  beforeEach(() => localStorage.clear());

  it('runs photos, rating, distance, points and eligibility, credit, save, share, directions, report, Ask Mapr', async () => {
    claimed = {};
    const c = await mountPage('/landmarks/miami/south-beach');
    const parts = {
      photos: c.querySelector('.postcard-gallery, .postcard, img'),
      rating: c.querySelector('[data-section="rating"]'),
      distance: c.querySelector('[data-glance="distance"]'),
      points: c.querySelector('[data-glance="points"]'),
      credit: c.querySelector('.osm-credit'),
      save: c.querySelector('.place-actions button[aria-label^="Save"]'),
      share: c.querySelector('.place-actions button[aria-label^="Share the hunt card"]'),
      directions: c.querySelector('.place-actions-directions'),
      report: byText(c, /^Report a problem with this place$/),
      ask: byText(c, /Ask Mapr about/),
      summary: c.querySelector('.card.section'),
    };
    for (const [name, el] of Object.entries(parts)) expect(el, name).toBeTruthy();
    const order = Object.values(parts);
    for (let i = 0; i < order.length - 1; i++) expect(before(order[i], order[i + 1]), `${Object.keys(parts)[i]} before ${Object.keys(parts)[i + 1]}`).toBe(true);
  });

  it('says what the lines say, in words', async () => {
    claimed = {};
    const c = await mountPage('/landmarks/miami/south-beach');
    expect(c.querySelector('[data-glance="distance"]').textContent).toMatch(/ away$/);
    expect(c.querySelector('[data-glance="points"]').textContent).toMatch(/^100 points for your first verified check-in here, then 20, then 10\./);
    expect(c.querySelector('.place-actions-directions').textContent).toContain('Directions in Apple Maps or Google Maps');
    // Save moved out of the top bar into the labeled row; Share stays there too.
    expect(c.querySelector('.detail-topbar-right button[aria-label^="Save"]')).toBeNull();
    expect(c.querySelector('.detail-topbar-right button[title="Share"]')).toBeTruthy();
  });

  it('Report a problem opens Report a Bug with the place filled in', async () => {
    claimed = {};
    const c = await mountPage('/landmarks/miami/south-beach');
    const name = c.querySelector('h1.screen-title').textContent.trim();
    await act(async () => byText(c, /^Report a problem with this place$/).click());
    expect(c.querySelector('[data-probe="report"]').textContent).toBe(`Problem with ${name}`);
  });

  it('goes to the top of Recently viewed for this account', async () => {
    claimed = {};
    const c = await mountPage('/landmarks/miami/south-beach');
    const name = c.querySelector('h1.screen-title').textContent.trim();
    expect(getRecentlyViewed('me')[0]).toMatchObject({ regionId: 'miami', id: 'south-beach', name });
    expect(getRecentlyViewed(null)).toEqual([]);
  });
});
