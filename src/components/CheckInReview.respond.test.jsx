// @vitest-environment jsdom
// Principle 9 (respond in under 400 ms) for check-in Post: the button
// answers the tap at once and says what it's waiting on after 400 ms, but
// points are server-verified, so nothing reads as checked in (and no points
// show) until the server says so.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const server = { commit: async () => ({}) };
const checkInState = {
  justCheckedIn: { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] },
  checkInOptions: { ratingOnly: false, requireComment: false, initialTier: 'highly-recommend' },
  celebration: null,
  claimedMap: {},
  presenceResult: null,
  // Through `server`, so a test can swap it without a re-render.
  commitCheckIn: (...a) => server.commit(...a),
  clearJustCheckedIn: () => {},
};
const authState = { user: { uid: 'me', emailVerified: true } };
const ratingsState = { myReviews: {}, reload: async () => {} };
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => checkInState }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ratingsState }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => ({ reload: async () => {} }) }));
vi.mock('../lib/reviews', () => ({ submitReview: vi.fn(async () => ({})), ratingDraftKey: () => null }));
vi.mock('../lib/leaderboard', () => ({ attachCheckinPhoto: vi.fn() }));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: vi.fn() }));
vi.mock('../lib/photoBonus', async (orig) => ({ ...(await orig()), claimPhotoBonusAndTell: vi.fn(async () => null) }));
vi.mock('../lib/landmarkBonus', () => ({ claimLandmarkBonusAndTell: vi.fn() }));
vi.mock('./CheckInBlast', () => ({ default: ({ points }) => <div>BLAST +{points}</div> }));
vi.mock('./tips/TipComposer', () => ({ default: () => null }));
vi.mock('../lib/tipCheckin', () => ({ hasMyTip: async () => false }));
vi.mock('../lib/haptics', () => ({ success: () => {} }));

import CheckInReview from './CheckInReview';
import { postingStages } from '../lib/postingStages';

let root;
let container;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.useRealTimers();
  checkInState.celebration = null;
});

const mount = async () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<CheckInReview />));
};
// The button beside Cancel (ErrorNotice's Try again is a button too).
const postBtn = () => [...container.querySelectorAll('button')].find((b) => b.nextElementSibling?.textContent === 'Cancel');
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};
const noCheckedIn = () => {
  expect(container.textContent).not.toContain('Checked in!');
  expect(container.textContent).not.toMatch(/\+\d+ pts/);
  expect(container.textContent).not.toContain('BLAST');
};

describe('Check-in Post responds at once, but only the server says it counted', () => {
  it('shows Posting… in the same frame, staged words after 400 ms, and nothing as checked in until the server answers', async () => {
    vi.useFakeTimers();
    const first = deferred();
    server.commit = () => first.promise;
    await mount();
    expect(postBtn().textContent).toBe('Post');
    await act(async () => postBtn().click());
    // Same commit as the tap: busy, disabled and in words.
    expect(postBtn().textContent).toBe('Posting…');
    expect(postBtn().disabled).toBe(true);
    expect(postBtn().getAttribute('aria-busy')).toBe('true');
    noCheckedIn();
    await act(async () => vi.advanceTimersByTime(399));
    expect(postBtn().textContent).toBe('Posting…');
    await act(async () => vi.advanceTimersByTime(1));
    expect(postBtn().textContent).toBe("Checking you're here…");
    noCheckedIn();
    await act(async () => vi.advanceTimersByTime(2600));
    expect(postBtn().textContent).toBe('Almost there…');
    await act(async () => vi.advanceTimersByTime(5000));
    expect(postBtn().textContent).toBe('Still checking, hang tight…');
    noCheckedIn();
    // The server pays: only now do the points show.
    checkInState.celebration = { points: 100, rank: null, message: null };
    await act(async () => first.resolve({ claimed: true, checkinId: 'me_lm1' }));
    expect(container.textContent).toContain('BLAST +100');
  });

  it('a refused check-in never reads as checked in: the error and Try again stay, the words reset', async () => {
    vi.useFakeTimers();
    const first = deferred();
    server.commit = () => first.promise;
    await mount();
    await act(async () => postBtn().click());
    await act(async () => vi.advanceTimersByTime(500));
    expect(postBtn().textContent).toBe("Checking you're here…");
    await act(async () => first.reject(Object.assign(new Error('nope'), { userMessage: "You're too far away to check in here." })));
    noCheckedIn();
    expect(container.textContent).toContain("You're too far away to check in here.");
    expect(container.textContent).toContain('Try again');
    expect(postBtn().textContent).toBe('Post');
    expect(postBtn().disabled).toBe(false);
    // A second try starts its words over from Posting….
    const again = deferred();
    server.commit = () => again.promise;
    await act(async () => postBtn().click());
    expect(postBtn().textContent).toBe('Posting…');
    await act(async () => again.reject(new Error('still no')));
  });

  it('stages say what the wait is, and none claims the check-in counted', () => {
    expect(postingStages()).toEqual([
      [0, 'Posting…'],
      [400, "Checking you're here…"],
      [3000, 'Almost there…'],
      [8000, 'Still checking, hang tight…'],
    ]);
    expect(postingStages({ ratingOnly: true }).map(([, t]) => t)).toEqual(['Posting…', 'Saving your rating…', 'Almost there…']);
    expect(postingStages({ offline: true }).map(([, t]) => t)).toEqual(['Posting…', 'Saving on your phone…']);
    for (const opts of [{}, { ratingOnly: true }, { offline: true }]) {
      for (const [at, text] of postingStages(opts)) {
        expect(at === 0 || at >= 400).toBe(true);
        expect(text).not.toMatch(/checked in|pts|points/i);
      }
    }
  });
});
