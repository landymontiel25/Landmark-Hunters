// @vitest-environment jsdom
// The Landmarks tab after the 2026-11-06 change: Landmarks | Neighborhoods
// subtabs, landmark cards two to a row with every field and button they had,
// and For Me moved to the Test tab (LandmarkSelection forMeLab).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on, and one turns it off (flag.quizzesOn = false).
const flag = vi.hoisted(() => ({ quizzesOn: true }));
vi.mock('../lib/featureFlags', async (orig) => {
  const real = await orig();
  return {
    ...real,
    get QUIZZES_ON() {
      return flag.quizzesOn;
    },
  };
});

let el;
let root;
// Unmounted after each test, so a list's timers (the photo scope wait) can't
// re-render it into the next test's pageCalls.
afterEach(() => {
  act(() => root?.unmount());
  vi.useRealTimers();
  root = null;
  el?.remove();
  vi.doUnmock('../components/ratings/RatingsCardLine');
  vi.doUnmock('../components/ratings/GoogleAttribution');
  vi.doUnmock('../lib/landmarkQuizApi.js');
  vi.resetModules();
  flag.quizzesOn = true;
});

const checkIn = vi.fn();
const toggleLandmark = vi.fn();

// What the list asked usePageRatings for, newest last: { current, next, enabled, opts }.
const pageCalls = [];

async function renderIt({ props = {}, ratings = {}, realCardLine = false, signedOut = false, authLoading = false, pageAnswer = null, topReady = true, claimedMap = {}, checkingIn = null } = {}) {
  const user = signedOut ? null : { uid: 'me', email: 'me@x.com' };
  // A test that renders more than once unmounts the list before, or its
  // timers would re-render it into this one's pageCalls.
  act(() => root?.unmount());
  el?.remove();
  pageCalls.length = 0;
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({
      isSavedForLater: () => false,
      trip: { activeRegion: 'villanova', customInterests: [], customInterestMatches: {}, customInterestEmoji: {}, savedInterests: [], byRegion: {} },
      toggleLandmark,
      getRegionSelection: () => [],
      regionsWithItineraries: () => [],
      clearRegion: vi.fn(),
      clearAll: vi.fn(),
      updateTrip: vi.fn(),
      setMapFocus: vi.fn(),
      setCustomInterestMatches: vi.fn(),
      setCustomInterestEmoji: vi.fn(),
    }),
  }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, refresh: vi.fn(), refreshing: false }) }));
  // Layout only: the GPS gate is tested in checkinRules.test.js.
  vi.doMock('../lib/checkinRules', async (orig) => ({ ...(await orig()), checkinBlockReason: () => null }));
  vi.doMock('../lib/useCheckIn', () => ({
    useCheckIn: () => ({ user, firebaseEnabled: true, claimedMap, checkingIn, checkIn }),
  }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user, firebaseEnabled: true, loading: authLoading }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings, myReviews: {}, reload: () => Promise.resolve() }) }));
  vi.doMock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => ({ myPhotos: {} }) }));
  vi.doMock('../lib/LandmarkEditsContext', () => ({ useLandmarkEdits: () => ({ applyEdit: (l) => l }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile: null }) }));
  // Network-backed pieces: Google's ratings and the save sheet.
  vi.doMock('../lib/useTopRatings', () => ({ TOP_RANK_MAX: 50, useTopRatings: () => ({ ready: topReady, google: {}, live: {} }) }));
  // pageAnswer(l): what Google's lookup answered for a place on the page.
  vi.doMock('../lib/usePageRatings', () => ({
    usePageRatings: (current, next, enabled, opts) => {
      pageCalls.push({ current, next, enabled, opts });
      if (!enabled || !pageAnswer) return {};
      return Object.fromEntries(current.filter((l) => l?.id && l.regionId).map((l) => [l.id, pageAnswer(l)]));
    },
    ratingKey: (l) => l.id,
  }));
  vi.doMock('../lib/maprRank/modelStore.js', () => ({ loadMaprModels: () => new Promise(() => {}) }));
  if (realCardLine) {
    vi.doMock('../components/ratings/GoogleAttribution', () => ({ default: () => <span translate="no">Google Maps</span> }));
  } else {
    vi.doMock('../components/ratings/RatingsCardLine', () => ({ default: () => <span className="tag google-line">Google</span> }));
  }
  vi.doMock('../components/SaveLandmarkButton', () => ({ default: () => <button type="button" className="share-icon-btn" aria-label="Save" /> }));
  vi.doMock('../lib/customLandmarks', () => ({ getCustomLandmarks: () => Promise.resolve([]) }));
  vi.doMock('../lib/landmarkQuizApi.js', () => ({ fetchLandmarkQuizBest: () => Promise.resolve(null), submitLandmarkQuiz: vi.fn() }));
  const { default: LandmarkSelection } = await import('./LandmarkSelection.jsx');
  el = document.createElement('div');
  document.body.appendChild(el);
  await act(async () =>
    (root = createRoot(el)).render(
      <MemoryRouter>
        <LandmarkSelection {...props} />
      </MemoryRouter>
    )
  );
  return el;
}

const buttons = (text) => [...el.querySelectorAll('button')].filter((b) => b.textContent.includes(text));

describe('Landmarks tab', () => {
  it('opens on the Landmarks subtab, and Neighborhoods swaps in the new screen', async () => {
    await renderIt();
    const tabs = [...el.querySelectorAll('.lm-subtab')];
    expect(tabs.map((t) => t.textContent)).toEqual(['Landmarks', 'Neighborhoods']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(el.querySelectorAll('.landmark-row').length).toBe(25);
    await act(async () => tabs[1].click());
    expect(el.querySelector('.nb-title').textContent).toBe('Explore Neighborhoods');
    expect(el.querySelector('.landmark-row')).toBeNull();
    await act(async () => el.querySelectorAll('.lm-subtab')[0].click());
    expect(el.querySelectorAll('.landmark-row').length).toBe(25);
  }, 60000);

  it('has no For Me sort any more', async () => {
    await renderIt();
    expect(el.querySelector('.lm-sort-tabs').textContent).not.toContain('For Me');
    expect(el.querySelector('.lm-sort-tabs').textContent).toContain('Popular Landmarks');
    expect(el.querySelector('.lm-sort-tabs').textContent).toContain('Near Me');
  }, 60000);

  it('the Popular button names the category picked (owner, 2026-11-08)', async () => {
    await renderIt();
    const popular = () => el.querySelector('.lm-sort-tabs .tab-btn').textContent;
    const cat = (id) => el.querySelector(`.lm-category-tabs [data-cat="${id}"]`);
    expect(popular()).toContain('Popular Landmarks');
    await act(async () => cat('local-life').click());
    expect(popular()).toContain('Popular Nightlife');
    await act(async () => cat('local-life').click());
    await act(async () => cat('food').click());
    expect(popular()).toContain('Popular Restaurants');
    await act(async () => cat('history-culture').click());
    expect(popular()).toContain('Popular Places');
    await act(async () => cat('food').click());
    await act(async () => cat('history-culture').click());
    expect(popular()).toContain('Popular Landmarks');
  }, 60000);

  it('opens on Popular; tapping it again turns it off, and a category tap picks it back (owner, 2026-11-10)', async () => {
    await renderIt();
    expect(el.querySelector('.lm-sort-tabs .tab-btn.active').textContent).toContain('Popular Landmarks');
    await act(async () => el.querySelector('.lm-sort-tabs .tab-btn').click());
    expect(el.querySelector('.lm-sort-tabs .tab-btn.active')).toBeNull();
    await act(async () => el.querySelector('.lm-category-tabs [data-cat="food"]').click());
    expect(el.querySelector('.lm-sort-tabs .tab-btn.active').textContent).toContain('Popular Restaurants');
  }, 60000);

  it('rows keep the place photo, every field and button, with a "..." menu (owner, 2026-11-09)', async () => {
    await renderIt();
    const card = el.querySelector('.nb-grid .landmark-row.lm-card');
    expect(card).toBeTruthy();
    const photo = card.querySelector('.lm-card-photo');
    expect(photo.compareDocumentPosition(card.querySelector('h4')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(photo.querySelector('.check-circle[role="checkbox"]')).toBeTruthy();
    // The photo (or the category tile) is the row's image, not a small circle.
    expect(photo.querySelector('.landmark-thumb, .landmark-thumb-fallback, img')).toBeTruthy();
    expect(photo.querySelector('.lm-card-icon')).toBeNull();
    // Save and Share sit behind the "..." on the right of the row.
    expect(card.querySelector('[aria-label="Save"]')).toBeNull();
    await act(async () => card.querySelector('.lm-card-more').click());
    expect(card.querySelector('.lm-card-menu [aria-label="Save"]')).toBeTruthy();
    expect(card.querySelector('.quick-rate-btn')).toBeTruthy();
    expect(card.querySelector('.google-line')).toBeTruthy();
    expect(card.querySelector('.lr-category-icons')).toBeTruthy();
    const actions = [...card.querySelectorAll('.lr-actions button')].map((b) => b.textContent);
    expect(actions[0]).toBe('Info');
    expect(actions.some((t) => t.includes('Directions'))).toBe(true);
    expect(actions.some((t) => t.includes('Check In'))).toBe(true);
  }, 60000);

  it('a tap on the row opens the place; the circle adds it (New UI, owner 2026-11-14)', async () => {
    toggleLandmark.mockClear();
    await renderIt();
    const card = el.querySelector('.landmark-row');
    expect(card.querySelector('.lr-actions')).toBeNull();
    // A plain div, so it's marked for the iOS app's light tap (haptics.js).
    expect(card.querySelector('.lr-main').hasAttribute('data-haptic')).toBe(true);
    await act(async () => card.querySelector('.lr-main').click());
    expect(toggleLandmark).not.toHaveBeenCalled();
    expect(el.querySelector('.screen-title').textContent).toBe('Landmarks');
  }, 60000);

  it('a photo-less tile opens the place too; only the gold circle adds it (owner, 2026-11-14)', async () => {
    toggleLandmark.mockClear();
    await renderIt();
    const tile = [...el.querySelectorAll('.lm-card-photo > div:first-child')][0];
    if (tile) {
      await act(async () => tile.click());
      expect(toggleLandmark).not.toHaveBeenCalled();
    }
    await act(async () => el.querySelector('.landmark-row .lm-card-check').click());
    expect(toggleLandmark).toHaveBeenCalledTimes(1);
  }, 60000);

  it('Check In still checks in the landmark on that card', async () => {
    checkIn.mockClear();
    await renderIt();
    const card = el.querySelector('.landmark-row');
    const name = card.querySelector('h4').textContent;
    // New UI (owner, 2026-11-14): the row's actions sit behind its "...".
    await act(async () => card.querySelector('.lm-card-more').click());
    const btn = [...card.querySelectorAll('.lr-actions button')].find((b) => b.textContent.includes('Check In'));
    expect(btn.disabled).toBe(false);
    await act(async () => btn.click());
    expect(checkIn).toHaveBeenCalledTimes(1);
    expect(name).toContain(checkIn.mock.calls[0][0].name);
  }, 60000);

  it('the rate button and the itinerary circle still work from a card', async () => {
    toggleLandmark.mockClear();
    await renderIt();
    const card = el.querySelector('.landmark-row');
    await act(async () => card.querySelector('.check-circle').click());
    expect(toggleLandmark).toHaveBeenCalledTimes(1);
    await act(async () => card.querySelector('.quick-rate-btn').click());
    expect(document.body.querySelector('.modal-card')).toBeTruthy();
  }, 60000);

  // Owner, 2026-12-08 (replaces 2026-11-08's "Google only"): every card shows
  // Google's rating, the Landmark Hunters average with its count beside it,
  // and a placeholder while Google's is on its way. Since 2026-12-14 a card
  // shows nothing for Google when it has none or the lookup failed.
  const lines = () => [...el.querySelectorAll('.landmark-row')].map((r) => r.querySelector('.ratings-inline'));
  const shown = (line) => [...line.querySelectorAll('[data-source]')].map((n) => n.dataset.source);

  it('every card shows Google\'s rating when it has one, and the Landmark Hunters average', async () => {
    const { ALL_LANDMARKS } = await import('../data/regions');
    const ratings = Object.fromEntries(ALL_LANDMARKS.filter((_, i) => i % 2 === 0).map((l) => [l.id, { avg: 4.2, count: 3 }]));
    const google = (l) => (l.name.length % 3 === 0 ? { google: { rating: 4.6, count: 120, url: 'https://maps.google.com/?cid=1' }, googleNoRating: false } : { google: null, googleNoRating: true });
    await renderIt({ ratings, realCardLine: true, pageAnswer: google });
    const all = lines();
    expect(all).toHaveLength(25);
    all.forEach((line) => {
      expect(line).toBeTruthy();
      expect(shown(line)).not.toContain('pending');
      expect(line.textContent).not.toContain('No Google reviews yet');
    });
    const flat = all.flatMap(shown);
    expect(flat).toContain('landmarkHunters');
    expect(flat).toContain('google');
    expect(el.textContent).toContain('4.2 · 3 Landmark Hunters ratings');
    // No badge on the photo.
    expect(el.querySelector('.lm-card-badge')).toBeNull();
    // Rate stays an action next to the rating, not the only rating UI.
    const card = el.querySelector('.landmark-row');
    expect(card.querySelector('.lr-rate-row .quick-rate-btn')).toBeTruthy();
    expect(card.querySelector('.lr-rate-row .ratings-inline')).toBeTruthy();
  }, 60000);

  it('a card shows nothing for Google when it has none or the lookup failed (owner, 2026-12-14), and a pending lookup shows a placeholder', async () => {
    await renderIt({ realCardLine: true, pageAnswer: () => ({ google: null, googleNoRating: true }) });
    lines().forEach((line) => expect(line.textContent).toBe(''));
    el.remove();
    vi.resetModules();
    await renderIt({ realCardLine: true, pageAnswer: () => ({ google: null, googleNoRating: false, failed: true }) });
    lines().forEach((line) => {
      expect(line.textContent).toBe('');
      expect(shown(line)).toEqual([]);
    });
    el.remove();
    vi.resetModules();
    await renderIt({ realCardLine: true });
    lines().forEach((line) => expect(shown(line)).toEqual(['pending']));
  }, 60000);

  it('signed out: no Google lookup, and every card shows "Sign in to see Google reviews" and the community average', async () => {
    const { ALL_LANDMARKS } = await import('../data/regions');
    const ratings = Object.fromEntries(ALL_LANDMARKS.map((l) => [l.id, { avg: 5, count: 1 }]));
    await renderIt({ ratings, realCardLine: true, signedOut: true });
    expect(pageCalls.every((c) => c.enabled === false)).toBe(true);
    lines().forEach((line) => expect(line.textContent).toBe('Sign in to see Google reviews⭐ 5.0 · 1 Landmark Hunters rating'));
  }, 60000);

  it('while a saved sign-in is still restoring, cards show the placeholder, not "Sign in to see Google reviews"', async () => {
    await renderIt({ realCardLine: true, signedOut: true, authLoading: true });
    expect(lines().length).toBeGreaterThan(0);
    lines().forEach((line) => {
      expect(shown(line)).toEqual(['pending']);
      expect(line.textContent).not.toContain('Sign in to see Google reviews');
    });
  }, 60000);

  // Owner, 2026-12-08: ratings already there when the tab opens. Page N and
  // N+1 ask at once, without waiting for Popular's order.
  it("asks for page 1 and page 2's ratings at once, before Popular's order is in, and page 3's on Next", async () => {
    await renderIt({ topReady: false });
    const titles = () => [...el.querySelectorAll('.landmark-row h4')].map((h) => h.textContent);
    const first = pageCalls.at(-1);
    expect(first.enabled).toBe(true);
    expect(first.opts?.delayMs ?? 0).toBe(0);
    expect(first.current).toHaveLength(25);
    expect(first.next).toHaveLength(25);
    titles().forEach((title, i) => expect(title.endsWith(first.current[i].name)).toBe(true));
    const next = [...el.querySelectorAll('button')].find((b) => /^Next/.test(b.textContent.trim()));
    await act(async () => next.click());
    const moved = pageCalls.at(-1);
    expect(moved.enabled).toBe(true);
    expect(moved.current).toEqual(first.next);
    expect(moved.next).toHaveLength(25);
    expect(moved.next.some((l) => first.current.includes(l) || first.next.includes(l))).toBe(false);
  }, 60000);

  it('search results get the same rating line, and Google is looked up for the results on screen only', async () => {
    await renderIt({ realCardLine: true, pageAnswer: () => ({ google: null, googleNoRating: true }) });
    const input = el.querySelector('input[name="landmark-search"]');
    const first = el.querySelector('.landmark-row h4').textContent.replace(/^\P{L}+/u, '').split(' ')[0];
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, first);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const last = pageCalls.at(-1);
    expect(last.enabled).toBe(true);
    expect(last.next).toEqual([]);
    // Typing waits, so only the results you stop on are looked up.
    expect(last.opts.delayMs).toBe(500);
    expect(lines().length).toBeGreaterThan(0);
    lines().forEach((line) => expect(line.textContent).toBe(''));
  }, 60000);

  it('For Me on the Test tab: the same list, For Me locked on, no subtabs', async () => {
    await renderIt({ props: { forMeLab: true } });
    expect(el.querySelector('.lm-subtabs')).toBeNull();
    expect(el.querySelector('.screen-title').textContent).toContain('For Me');
    const sorts = [...el.querySelectorAll('.lm-sort-tabs .tab-btn')].map((b) => b.textContent);
    expect(sorts[0]).toContain('For Me');
    expect(sorts.join(' ')).not.toContain('Popular Landmarks');
    expect(el.querySelector('.lm-sort-tabs .tab-btn.active').textContent).toContain('For Me');
    expect(el.querySelectorAll('.landmark-row').length).toBe(25);
    await act(async () => el.querySelector('.lm-card-more').click());
    expect(buttons('Check In').length).toBeGreaterThan(0);
  }, 60000);

  // 2026-12-08: a photo on every tile the moment the list opens, with
  // Google lookups capped at the page you're on and the two after it
  // (2026-12-15; three before).
  it('hands the shown page and the next two to the photo lookup in order, re-targeted on paging, and loads the first screen at once', async () => {
    const prefetch = vi.fn();
    vi.doMock('../lib/placePhoto', async (orig) => ({ ...(await orig()), prefetchPlacePhotos: prefetch }));
    // The list's timers (the 1.5 s photo scope wait and the rest) only run
    // when this test says, not whenever a slow run (CI's coverage job) gets
    // to them, so each list the lookup gets is the one this test made.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    try {
      await renderIt();
      const list = prefetch.mock.calls.at(-1)[0];
      // Stored or street photos of this page and the next are decoded now.
      expect(prefetch.mock.calls.at(-1)[1]).toMatchObject({ preload: 50 });
      // Three pages, not the whole list.
      expect(list).toHaveLength(75);
      expect(list.every((l) => l.id && l.name)).toBe(true);
      const titles = () => [...el.querySelectorAll('.landmark-row h4')].map((h) => h.textContent);
      const shown = titles();
      expect(shown).toHaveLength(25);
      shown.forEach((title, i) => expect(title.endsWith(list[i].name)).toBe(true));
      // Page 2: the window moves with it (pages 2 to 4).
      const next = [...el.querySelectorAll('button')].find((b) => /^Next/.test(b.textContent.trim()));
      await act(async () => next.click());
      const moved = prefetch.mock.calls.at(-1)[0];
      expect(moved).toHaveLength(75);
      expect(moved.slice(0, 50)).toEqual(list.slice(25));
      titles().forEach((title, i) => expect(title.endsWith(moved[i].name)).toBe(true));
      await act(async () => [...el.querySelectorAll('button')].find((b) => /Previous/.test(b.textContent)).click());
      expect(prefetch.mock.calls.at(-1)[0]).toEqual(list);
      // The first six cards load their photos now, at high priority; the rest lazily.
      const imgs = [...el.querySelectorAll('.landmark-row')].map((r) => r.querySelector('.lm-card-photo img'));
      imgs.forEach((img, i) => {
        if (!img) return;
        expect(img.getAttribute('loading')).toBe(i < 6 ? 'eager' : 'lazy');
        expect(img.getAttribute('fetchpriority')).toBe(i < 6 ? 'high' : null);
      });
      expect(imgs.slice(0, 6).filter(Boolean).length).toBeGreaterThan(0);
    } finally {
      vi.doUnmock('../lib/placePhoto');
    }
  }, 60000);

  // 2026-12-08: the "All cities" list shown before GPS picks your city spent
  // Google lookups on other cities. Lookups wait for the city (or 1.5 s with
  // none); stored and street photos preload at once.
  describe('Google photo lookups wait for the city', () => {
    const run = async (mapView) => {
      const prefetch = vi.fn();
      vi.doMock('../lib/placePhoto', async (orig) => ({ ...(await orig()), prefetchPlacePhotos: prefetch }));
      vi.doMock('../lib/nearestCity', async (orig) => ({ ...(await orig()), getMapView: () => mapView }));
      await renderIt();
      return prefetch;
    };
    afterEach(() => {
      vi.doUnmock('../lib/placePhoto');
      vi.doUnmock('../lib/nearestCity');
    });

    it('with no city yet, preloads at once and looks up only after the scope settles', async () => {
      // The 1.5 s wait runs on fake timers: it can't fire early on a slow
      // run, and it has surely fired once the test moves time past it.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
      const prefetch = await run(null);
      expect(prefetch.mock.calls.length).toBeGreaterThan(0);
      prefetch.mock.calls.forEach(([, opts]) => {
        expect(opts.preload).toBe(50);
        expect(opts.lookup).toBe(false);
      });
      // Just short of the wait: still no lookups.
      await act(async () => vi.advanceTimersByTime(1400));
      expect(prefetch.mock.calls.at(-1)[1].lookup).toBe(false);
      await act(async () => vi.advanceTimersByTime(200));
      const [list, opts] = prefetch.mock.calls.at(-1);
      expect(typeof opts.lookup).toBe('function');
      // All cities, settled: every place shown may be looked up.
      expect(list.every((l) => opts.lookup(l))).toBe(true);
    }, 60000);

    it('with a city, looks up at once, only places in that city', async () => {
      const { ALL_LANDMARKS } = await import('../data/regions');
      const miami = ALL_LANDMARKS.find((l) => l.regionId === 'miami');
      const prefetch = await run({ lat: miami.lat, lng: miami.lng, zoom: 12 });
      const [list, opts] = prefetch.mock.calls[0];
      expect(typeof opts.lookup).toBe('function');
      expect(list.length).toBeGreaterThan(0);
      expect(list.every((l) => l.regionId === 'miami' && opts.lookup(l))).toBe(true);
      expect(opts.lookup(ALL_LANDMARKS.find((l) => l.regionId === 'villanova'))).toBe(false);
    }, 60000);
  });
  // Owner, 2026-12-24: Check in left of Rate, Take quiz right under it, both
  // gold, both stopping their click; no question-mark quiz icon anywhere.
  describe('Check in and Take quiz on the card', () => {
    const search = async (text) => {
      const input = el.querySelector('input[name="landmark-search"]');
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => new Promise((r) => setTimeout(r, 600)));
    };
    const cardNamed = (name) => [...el.querySelectorAll('.landmark-row')].find((r) => r.querySelector('h4').textContent.endsWith(name));
    const precedes = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // The old TriviaIcon's speech-bubble path.
    const OLD_ICON = 'M12 3.5c4.7 0 8.5 3.2 8.5 7.3';

    it('a quiz landmark: Check in before Rate, Take quiz right after Check in', async () => {
      await renderIt();
      await search('Wynwood Walls');
      const card = cardNamed('Wynwood Walls');
      expect(card).toBeTruthy();
      const row = card.querySelector('.lr-rate-row');
      const col = row.querySelector('.lr-gold-col');
      const [checkin, quiz] = col.children;
      expect(checkin.textContent).toBe('Check in');
      expect(checkin.classList.contains('checkin-btn')).toBe(true);
      expect(checkin.classList.contains('checkin-again')).toBe(false);
      expect(card.querySelector('.lm-checked-in')).toBeNull();
      expect(quiz.textContent).toBe('Take quiz');
      expect(quiz.getAttribute('aria-label')).toBe('Take quiz for Wynwood Walls');
      expect(quiz.getAttribute('aria-haspopup')).toBe('dialog');
      expect(checkin.nextElementSibling).toBe(quiz);
      expect(precedes(checkin, row.querySelector('.quick-rate-btn'))).toBe(true);
      expect(precedes(quiz, row.querySelector('.quick-rate-btn'))).toBe(true);
      expect(row.firstElementChild).toBe(col);
      expect(card.innerHTML).not.toContain(OLD_ICON);
      expect(card.querySelector('.lm-card-trivia')).toBeNull();
    }, 60000);

    it('while QUIZZES_ON is off a quiz landmark shows Check in alone, and no city quiz button (owner, 2026-12-29)', async () => {
      flag.quizzesOn = false;
      await renderIt();
      await search('Wynwood Walls');
      const card = cardNamed('Wynwood Walls');
      expect([...card.querySelectorAll('.lr-rate-row .lr-gold-col > *')].map((b) => b.textContent)).toEqual(['Check in']);
      expect(el.querySelector('.take-quiz-btn')).toBeNull();
      expect(el.querySelector('.places-quiz-btn')).toBeNull();
      expect(el.textContent).not.toMatch(/Take quiz|knowledge/);
    }, 60000);

    it('a landmark with no quiz: Check in, and no Take quiz', async () => {
      const { hasTriviaQuiz } = await import('../data/landmarkQuiz/index.js');
      await renderIt();
      const card = [...el.querySelectorAll('.landmark-row')].find((r) => !r.querySelector('.take-quiz-btn'));
      expect(card).toBeTruthy();
      const name = card.querySelector('h4').textContent;
      const col = card.querySelector('.lr-rate-row .lr-gold-col');
      expect([...col.children].map((b) => b.textContent)).toEqual(['Check in']);
      expect(precedes(col, card.querySelector('.lr-rate-row .quick-rate-btn'))).toBe(true);
      const { ALL_LANDMARKS } = await import('../data/regions');
      const l = ALL_LANDMARKS.find((x) => name.endsWith(x.name));
      expect(hasTriviaQuiz(l.id)).toBe(false);
    }, 60000);

    it("pressing Check in calls the row's check-in with that landmark and doesn't open the page or the trip", async () => {
      checkIn.mockClear();
      toggleLandmark.mockClear();
      await renderIt();
      const card = el.querySelector('.landmark-row');
      const name = card.querySelector('h4').textContent;
      const btn = card.querySelector('.lr-gold-col .checkin-btn');
      expect(btn.disabled).toBe(false);
      await act(async () => btn.click());
      expect(checkIn).toHaveBeenCalledTimes(1);
      expect(name.endsWith(checkIn.mock.calls[0][0].name)).toBe(true);
      expect(toggleLandmark).not.toHaveBeenCalled();
      // Still on the list: the place's page didn't open.
      expect(el.querySelector('.screen-title').textContent).toBe('Landmarks');
      expect(el.querySelectorAll('.landmark-row').length).toBeGreaterThan(0);
    }, 60000);

    it('signed out, Check in says so and stays off', async () => {
      checkIn.mockClear();
      await renderIt({ signedOut: true });
      const btn = el.querySelector('.landmark-row .lr-gold-col .checkin-btn');
      expect(btn.textContent).toBe('Sign in to Check In');
      expect(btn.disabled).toBe(true);
    }, 60000);

    // The first card's landmark, found by its name.
    const firstCardLandmark = async () => {
      const { ALL_LANDMARKS } = await import('../data/regions');
      const name = el.querySelector('.landmark-row h4').textContent;
      return ALL_LANDMARKS.filter((x) => name.endsWith(x.name)).sort((a, b) => b.name.length - a.name.length)[0];
    };

    it('while that place is checking in, Check in says "Checking in…" and stays off', async () => {
      await renderIt();
      const l = await firstCardLandmark();
      vi.resetModules();
      await renderIt({ checkingIn: l.id });
      const card = el.querySelector('.landmark-row');
      expect(card.querySelector('h4').textContent.endsWith(l.name)).toBe(true);
      const btn = card.querySelector('.lr-gold-col .checkin-btn');
      expect(btn.textContent).toContain('Checking in…');
      expect(btn.disabled).toBe(true);
      expect(btn.getAttribute('aria-busy')).toBe('true');
      // Only that card: the next one still reads Check in.
      expect(el.querySelectorAll('.landmark-row')[1].querySelector('.lr-gold-col .checkin-btn').textContent).toBe('Check in');
    }, 60000);

    it('already checked in there: "Check in again", still tappable, Rate still right of it', async () => {
      checkIn.mockClear();
      await renderIt();
      const l = await firstCardLandmark();
      vi.resetModules();
      await renderIt({ claimedMap: { [l.id]: true } });
      const card = el.querySelector('.landmark-row');
      const btn = card.querySelector('.lr-gold-col .checkin-btn');
      expect(btn.textContent).toBe('Check in again');
      expect(btn.disabled).toBe(false);
      // Solid done green (owner, 2027-01-01): the .checkin-again look.
      expect(btn.classList.contains('checkin-again')).toBe(true);
      // "Checked in" is a real pill by where it is, read aloud; the card
      // keeps its look (only the "visited" hook, no green of its own).
      const pill = card.querySelector('.lr-meta .lm-checked-in');
      expect(pill.textContent).toBe('Checked in');
      expect(pill.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
      expect(el.querySelectorAll('.landmark-row')[1].querySelector('.lm-checked-in')).toBeNull();
      const rest = card.querySelector('.lr-rate-row .lr-rate-rest');
      expect(btn.closest('.lr-gold-col').nextElementSibling).toBe(rest);
      expect(rest.firstElementChild.classList.contains('quick-rate-btn')).toBe(true);
      await act(async () => btn.click());
      expect(checkIn).toHaveBeenCalledWith(expect.objectContaining({ id: l.id }));
    }, 60000);

    it('pressing Take quiz opens the quiz dialog, not the page', async () => {
      toggleLandmark.mockClear();
      await renderIt();
      await search('Wynwood Walls');
      const quiz = cardNamed('Wynwood Walls').querySelector('.take-quiz-btn');
      await act(async () => quiz.click());
      expect(document.querySelector('[role="dialog"][aria-label="Wynwood Walls trivia"]')).toBeTruthy();
      expect(toggleLandmark).not.toHaveBeenCalled();
      expect(el.querySelector('.screen-title').textContent).toBe('Landmarks');
    }, 60000);

    it('no element renders the old question-mark trivia icon', async () => {
      await renderIt();
      expect(document.body.innerHTML).not.toContain(OLD_ICON);
      await search('Wynwood Walls');
      expect(document.body.innerHTML).not.toContain(OLD_ICON);
      expect(document.querySelector('[title="Trivia"]')).toBeNull();
      expect(document.querySelector('[aria-label^="Play trivia for"]')).toBeNull();
    }, 60000);

    it("no component in the app draws a question-mark quiz icon (TriviaIcon's or city trivia's)", () => {
      const sources = import.meta.glob(['../**/*.jsx', '!../**/*.test.jsx'], { query: '?raw', import: 'default', eager: true });
      expect(Object.keys(sources).length).toBeGreaterThan(50);
      for (const [file, src] of Object.entries(sources)) {
        expect(src, file).not.toContain(OLD_ICON);
        expect(src, file).not.toContain('M9.6 9.4a2.5 2.5 0 0 1 4.8.9');
        expect(src, file).not.toMatch(/\bTriviaIcon\b|\u2753|\u2754/);
      }
    });
  });
});
