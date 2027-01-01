// @vitest-environment jsdom
//
// Your check-in photo shows on the landmark page as soon as the check-in
// popup (CheckInReview) finishes uploading it, at a place with no photo of
// its own and Google's photo blocked (Saddleback Express, Park City). Before,
// the page read the check-in doc when the check-in was committed, before the
// photo went up, and never again: it kept showing "No photo yet".
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const LM = 'saddleback-express-canyons';
const PHOTO = 'https://firebasestorage.googleapis.com/v0/b/x/o/checkin_photos%2Fsaddleback-express-canyons%2Fme_1.jpg?alt=media';

// What the server holds: the check-in doc, before and after the upload.
const server = vi.hoisted(() => ({ photoURLs: [] }));

const stable = vi.hoisted(() => {
  const noop = () => {};
  const asyncNoop = () => Promise.resolve(undefined);
  const user = { uid: 'me', email: 'me@x.com' };
  return {
    user,
    auth: { user, firebaseEnabled: true },
    claimed: { 'saddleback-express-canyons': true },
    edits: { applyEdit: (l) => l, reload: noop },
    ratings: { ratings: {}, myReviews: {}, reload: asyncNoop },
    friends: { myUsername: 'me', friendUids: [] },
    trip: { isSavedForLater: () => false, saveForLater: noop, unsaveForLater: noop, toggleLandmark: noop, removeLandmark: noop, getRegionSelection: () => [], updateTrip: noop, setMapFocus: noop, setMapFocusPoint: noop },
    toast: { show: () => 0, dismiss: noop },
    geo: { coords: null },
    admin: { adminMode: false },
    checkIn: noop,
  };
});

vi.mock('../lib/useCheckIn', () => ({
  useCheckIn: () => ({ user: stable.user, firebaseEnabled: true, claimedMap: stable.claimed, checkinTick: 1, checkingIn: null, checkIn: stable.checkIn }),
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => stable.auth }));
vi.mock('../lib/AdminModeContext', () => ({ useAdminMode: () => stable.admin }));
vi.mock('../components/MissionPanel', () => ({ default: () => null }));
vi.mock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => stable.edits }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => stable.geo }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => stable.ratings }));
vi.mock('../lib/landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 },
  loadLandmarkRatings: () => Promise.resolve({ google: null, googleNoRating: true }),
}));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => stable.friends }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => stable.trip }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => stable.toast, runOptimistic: async ({ apply, commit }) => { apply(); await commit(); } }));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: vi.fn() }));
vi.mock('../lib/blocks', () => ({ blockUser: vi.fn(), listBlockedUsers: vi.fn().mockResolvedValue([]) }));
// Google has no photo to give (this place is on the denylist anyway).
vi.mock('../lib/placePhoto', async (orig) => ({ ...(await orig()), loadPlacePhoto: async () => null }));
vi.mock('../lib/leaderboard', () => ({
  getMyCheckin: vi.fn(async () => ({ id: `me_${LM}`, userId: 'me', landmarkId: LM, createdAt: { seconds: 1767225600 }, photoURLs: [...server.photoURLs] })),
  getUserCheckins: vi.fn(async () => [{ id: `me_${LM}`, userId: 'me', landmarkId: LM, photoURLs: [...server.photoURLs] }]),
  getVisitCount: vi.fn().mockResolvedValue(1),
  addCheckinPhoto: vi.fn(),
  removeCheckinPhoto: vi.fn(),
  updateCheckinTimestamp: vi.fn(),
  MAX_CHECKIN_PHOTOS: 9,
}));
vi.mock('../lib/landmarkPhotos', () => ({
  getLandmarkPhotos: vi.fn().mockResolvedValue([]),
  getUserLandmarkPhotos: vi.fn().mockResolvedValue([]),
  addLandmarkPhoto: vi.fn(),
  removeLandmarkPhoto: vi.fn(),
}));
vi.mock('../lib/reviews', () => ({
  submitReview: vi.fn(),
  deleteMyReview: vi.fn(),
  getMyReview: vi.fn().mockResolvedValue(null),
  getUserReviewPhotos: vi.fn().mockResolvedValue({}),
  getLandmarkReviews: vi.fn().mockResolvedValue([]),
  reportReview: vi.fn(),
  ratingDraftKey: () => null,
  MAX_REVIEW_PHOTOS: 3,
}));

Element.prototype.animate = vi.fn(() => ({ cancel() {} }));
vi.setConfig({ testTimeout: 60000 });

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  if (container) document.body.removeChild(container);
  container = null;
  server.photoURLs = [];
});

async function mount() {
  const { default: LandmarkDetail } = await import('./LandmarkDetail.jsx');
  const { MyPhotosProvider, useMyPhotos } = await import('../lib/MyPhotosContext.jsx');
  const handle = {};
  // Stands in for CheckInReview: it calls the same reload() once the
  // check-in photo is up (attachPhotos, then reloadMyPhotos).
  function Probe() {
    handle.reload = useMyPhotos().reload;
    return null;
  }
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MyPhotosProvider>
        <Probe />
        <MemoryRouter initialEntries={[`/landmarks/park-city/${LM}`]}>
          <Routes>
            <Route path="/landmarks/:region/:id" element={<LandmarkDetail />} />
          </Routes>
        </MemoryRouter>
      </MyPhotosProvider>
    );
  });
  await act(async () => {});
  return handle;
}

const heroImgs = () => [...container.querySelectorAll('.postcard-photo')].map((i) => i.getAttribute('src'));

describe('landmark page: your check-in photo (Saddleback Express)', () => {
  it('shows the check-in photo once the check-in popup finishes uploading it', async () => {
    const handle = await mount();
    expect(container.textContent).toMatch(/Saddleback Express/);
    // Checked in, no photo yet: the page reads the check-in doc first.
    expect(heroImgs()).not.toContain(PHOTO);

    // The popup's upload lands, then it reloads your photos.
    server.photoURLs = [PHOTO];
    await act(async () => {
      await handle.reload();
    });
    await act(async () => {});

    expect(heroImgs()).toContain(PHOTO);
    // The "My Photos" gallery on the page has it too.
    expect([...container.querySelectorAll('img')].some((i) => i.getAttribute('src') === PHOTO && !i.classList.contains('postcard-photo'))).toBe(true);
  });

  it('a check-in photo already saved shows on open', async () => {
    server.photoURLs = [PHOTO];
    await mount();
    expect(heroImgs()).toContain(PHOTO);
  });
});
