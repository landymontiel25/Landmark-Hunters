// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect, useSyncExternalStore } from 'react';
import { readFileSync } from 'node:fs';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ONBOARDING_VERSION } from '../lib/onboardingVersion';
import { clearCooldowns } from '../lib/resendCooldown';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  // The phone screen's resend wait is saved per device (lib/resendCooldown.js):
  // each test is a fresh device, so one test's code doesn't hold up the next.
  clearCooldowns();
  // Unmounted, so the flow's body class (onboarding-open) never leaks.
  act(() => root?.unmount());
  root = null;
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

// A live store a test can change, and every component re-renders, like the
// real contexts (a guest linking, a check-in landing).
function liveStore(initial) {
  const store = {
    state: initial,
    subs: new Set(),
    set(patch) {
      this.state = { ...this.state, ...patch };
      this.subs.forEach((f) => f());
    },
    use() {
      return useSyncExternalStore(
        (cb) => {
          store.subs.add(cb);
          return () => store.subs.delete(cb);
        },
        () => store.state
      );
    },
  };
  return store;
}
const authStore = liveStore(null);
const checkinStore = liveStore(null);
const friendsStore = liveStore(null);
// Where you are (GeoContext), live: a test can move the phone.
const geoStore = liveStore(null);
// Mounts of the real planner and its city tiles' photos (withStillCheck).
const mounts = { planner: 0, thumb: 0 };
const firstRun = { active: false, markDone: vi.fn() };
// Firebase phone auth (lib/phoneVerify.js), pretend: any code but 000000 links.
const phoneApi = {
  send: vi.fn(async () => ({ verificationId: 'vid' })),
  confirm: vi.fn(async (_id, code) => {
    if (code === '000000') throw Object.assign(new Error('wrong'), { code: 'auth/invalid-verification-code' });
    return { uid: 'linked' };
  }),
};

const saved = {
  progress: vi.fn(async () => {}),
  end: vi.fn(async () => {}),
  categories: vi.fn(async () => {}),
  places: vi.fn(async () => {}),
  markRead: vi.fn(async () => {}),
  heardFrom: vi.fn(async () => {}),
  homeCity: vi.fn(async () => {}),
  cityRequest: vi.fn(async () => {}),
  coach: vi.fn(),
  review: vi.fn(async () => ({ shown: true })),
  ranks: vi.fn(async () => ({ city: 3, global: 41 })),
};
// The first itinerary bonus's server answer (lib/firstItineraryBonus.js
// claimFirstItineraryBonus). By default 'not-eligible' (an account from
// before launch): a last word, no celebration.
const NOT_ELIGIBLE = { ok: true, awarded: 0, held: false, already: false, reason: 'not-eligible' };
const bonusApi = { claim: vi.fn(async () => NOT_ELIGIBLE) };
// Google's cities for the hometown search, by default none.
const googleCities = vi.fn(async () => []);
const tripActions = { setRegionSelection: vi.fn(), renameItinerary: vi.fn(), toggleSavedInterest: vi.fn() };

// The planner's trip ("Start Your Visit"), two stops in Miami.
const TRIP = {
  cityId: 'miami',
  regionId: 'miami',
  cityLabel: 'Miami',
  name: 'Miami',
  categoryIds: ['food', 'parks-nature'],
  stops: [
    { id: 'stop-a', regionId: 'miami', name: 'Stop A', lat: 25.7617, lng: -80.1918, image: null, typicalMinutes: 45 },
    { id: 'stop-b', regionId: 'miami', name: 'Stop B', lat: 25.7743, lng: -80.1937, image: null, typicalMinutes: 60 },
  ],
  schedule: [
    { id: 'stop-a', start: '2026-12-06T14:00:00.000Z', startLabel: '9:00 AM', minutes: 45, travelMinutesFromPrev: 0 },
    { id: 'stop-b', start: '2026-12-06T15:00:00.000Z', startLabel: '10:00 AM', minutes: 60, travelMinutesFromPrev: 10 },
  ],
  totalMinutes: 120,
};
const AT_STOP_A = { lat: 25.7617, lng: -80.1918, accuracy: 5 };
// A place someone added, and two fixes by it: inside the where-am-i row's
// 30 m Check in line (QUICK_CHECKIN_METERS) and just past it (~39 m).
const BUDARE = { id: 'budare', region: 'custom', name: 'Budare Bistro', lat: 25.7601, lng: -80.2101 };
const AT_BUDARE = { lat: 25.7601, lng: -80.2101, accuracy: 10 };
const PAST_BUDARE = { lat: 25.76045, lng: -80.2101, accuracy: 10 };

// The planner is the real flow's steps 2-5; here a stand-in that reports
// its screens and starts the visit, with an X if it were given onClose
// (onboarding never gives it one: owner, 2026-12-24).
// Opened again with its kept choices (initialState), on the step it was
// left on, like the real one.
const PLAN_IDS = ['city', 'categories', 'pick', 'plan'];
// The trip "Start Your Visit" hands over; a test can plan another one.
const plannerTrip = { current: null };
function FakePlanBuilder({ mode, initialCityId, initialState, onStateChange, onStepChange: reportStep, onStart, onClose, onGoBack }) {
  const onStepChange = (id) => {
    reportStep?.(id);
    onStateChange?.({ step: PLAN_IDS.indexOf(id) });
  };
  useEffect(() => {
    onStepChange(initialState ? PLAN_IDS[initialState.step] : initialCityId ? 'categories' : 'city');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div>
      <p>
        PLANNER mode:{mode} city:{initialCityId || ''}
      </p>
      {['city', 'categories', 'pick', 'plan'].map((id) => (
        <button key={id} type="button" onClick={() => onStepChange(id)}>
          PLAN {id}
        </button>
      ))}
      <button type="button" onClick={() => onStart(plannerTrip.current || TRIP)}>
        Start Your Visit
      </button>
      {onClose && <button type="button" className="pb-close" aria-label="Close" onClick={onClose} />}
      {/* The real builder's Go Back on its city step (its own tests). */}
      {onGoBack && (
        <button type="button" onClick={onGoBack}>
          PLANNER GO BACK
        </button>
      )}
    </div>
  );
}

// The default account already has a verified number (no phone gate).
// phoneVerify: PHONE_VERIFY_AT_SIGNUP (featureFlags.js) on, as before
// 2026-12-11; off by default, like the real switch.
// realPlanner: the real PlanBuilder (its tiles, real photos), counted.
// withWhereAmI: the app's where-am-i row drawn above the page, as App.jsx
// does, with Budare Bistro as a place someone added.
async function renderFlow({ user = { uid: 'u', email: 'a@b.co', emailVerified: true, phoneNumber: '+13055550100' }, isGuest = false, firstRunActive = false, profile = {}, isNew, coords = null, itinerary = {}, realPlanner = false, realPitch = false, withWhereAmI = false, phoneVerify = false, paywallOn = true } = {}) {
  vi.doMock('../lib/featureFlags', async (orig) => ({ ...(await orig()), PHONE_VERIFY_AT_SIGNUP: phoneVerify, PAYWALL_ON: paywallOn }));
  authStore.state = { user, isGuest, loading: false, firebaseEnabled: true, startGuest: vi.fn(async () => null), resendVerification: vi.fn(), refreshUser: async () => {} };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => authStore.use() }));
  firstRun.active = firstRunActive;
  vi.doMock('../lib/firstLaunch', () => ({ isFirstRunActive: () => firstRun.active, markFirstRunDone: firstRun.markDone }));
  // realPitch: the real pitch (its three screens, Go Back, the account link).
  if (realPitch) vi.doUnmock('../components/OnboardingPitch');
  else
    vi.doMock('../components/OnboardingPitch', () => ({
      default: ({ onDone, onHaveAccount, initialScreen = 0 }) => (
        <div>
          <p>PITCH STEP</p>
          <p>PITCH SCREEN {initialScreen + 1}</p>
          <button onClick={onDone}>PITCH NEXT</button>
          {onHaveAccount && <button onClick={onHaveAccount}>I already have an account</button>}
        </div>
      ),
    }));
  if (realPlanner) {
    vi.doMock('../components/planBuilder/PlanBuilder', async () => {
      const real = await vi.importActual('../components/planBuilder/PlanBuilder');
      return {
        default: function CountedPlanBuilder(props) {
          useEffect(() => {
            mounts.planner += 1;
          }, []);
          return <real.default {...props} />;
        },
      };
    });
    vi.doMock('../components/LandmarkThumb', async () => {
      const real = await vi.importActual('../components/LandmarkThumb');
      return {
        ...real,
        default: function CountedThumb(props) {
          useEffect(() => {
            mounts.thumb += 1;
          }, []);
          return <real.default {...props} />;
        },
      };
    });
    vi.doMock('../lib/smartSearch', () => ({ useSmartCitySearch: () => ({ cities: [], loading: false }) }));
  } else {
    vi.doMock('../components/planBuilder/PlanBuilder', () => ({ default: FakePlanBuilder }));
  }
  vi.doMock('../lib/phoneVerify', () => ({
    normalizePhone: (v) => (String(v).replace(/\D/g, '').length === 10 ? `+1${String(v).replace(/\D/g, '')}` : null),
    sendPhoneCode: phoneApi.send,
    confirmPhoneCode: phoneApi.confirm,
    phoneErrorKind: (e) => (e?.code === 'auth/invalid-verification-code' ? 'wrong-code' : 'send-failed'),
    phoneErrorMessage: (k) => (k === 'wrong-code' ? "That code didn't work. Check it and try again." : "We couldn't send the text. Check your connection and try again."),
  }));
  // Sign-up links the guest (same uid, isGuest off); a used email signs into
  // that account instead (a different uid).
  vi.doMock('../components/SignInForm', () => ({
    default: ({ initialMode, onSignedUp, onSwitchedToExisting, onGoBack }) => (
      <div>
        <p>SIGNUP FORM mode:{initialMode}</p>
        {onGoBack && (
          <button className="go-back" onClick={onGoBack}>
            Go Back
          </button>
        )}
        <button
          onClick={() => {
            authStore.set({ user: { ...authStore.state.user, isAnonymous: false, email: 'new@user.co', emailVerified: false }, isGuest: false });
            onSignedUp?.();
          }}
        >
          CREATE ACCOUNT
        </button>
        <button
          onClick={() => {
            authStore.set({ user: { uid: 'existing', email: 'old@user.co', emailVerified: true }, isGuest: false });
            onSwitchedToExisting?.();
          }}
        >
          EMAIL IN USE
        </button>
        <button onClick={() => authStore.set({ user: { uid: 'existing', email: 'old@user.co', emailVerified: true }, isGuest: false })}>SIGNED INTO OTHER</button>
      </div>
    ),
  }));
  // The profile, live: linking a guest makes FriendsContext read it again
  // (profileFresh false, then true).
  friendsStore.state = { myProfile: profile, profileFresh: true, reload: async () => {}, myUsername: 'me' };
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => friendsStore.use() }));
  // itinerary: what the account's Itinerary already holds ({ byRegion, itineraryNames }).
  const tripState = { savedInterests: ['food'], byRegion: {}, placesByRegion: {}, itineraryNames: {}, ...itinerary };
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => ({ trip: tripState, ...tripActions, itineraryName: (r) => tripState.itineraryNames[r] || 'Miami' }),
  }));
  vi.doMock('../lib/onboardingSave', async () => ({
    ...(await vi.importActual('../lib/onboardingSave')),
    saveOnboardingProgress: saved.progress,
    endOnboardingFlow: saved.end,
    saveOnboardingPlaces: saved.places,
    saveOnboardingCategories: saved.categories,
  }));
  vi.doMock('../lib/notifications', () => ({ markNotificationRead: saved.markRead }));
  // The tab tour's live map screen.
  vi.doMock('./tutorialTabScreens', () => ({ TAB_SCREENS: {} }));
  vi.doMock('../lib/useWelcomeBonus', () => ({ useWelcomeBonus: () => ({ saveError: null, retry: () => {} }) }));
  vi.doMock('../lib/firstItineraryBonus', async () => ({
    ...(await vi.importActual('../lib/firstItineraryBonus')),
    claimFirstItineraryBonus: (...a) => bonusApi.claim(...a),
  }));
  vi.doMock('../lib/heardFrom', async () => ({ ...(await vi.importActual('../lib/heardFrom')), saveHeardFrom: saved.heardFrom }));
  vi.doMock('../lib/homeCity', async () => ({ ...(await vi.importActual('../lib/homeCity')), saveHomeCity: saved.homeCity }));
  vi.doMock('../lib/cityRequests', async () => ({ ...(await vi.importActual('../lib/cityRequests')), saveCityRequest: saved.cityRequest }));
  // The hometown search's Google cities (the /api/places-autocomplete proxy).
  vi.doMock('../lib/places', () => ({ searchPlaces: googleCities, getPlaceDetails: vi.fn(), makeSessionToken: () => 'session' }));
  vi.doMock('../lib/itineraryCoach', () => ({ startItineraryCoach: saved.coach }));
  vi.doMock('../lib/appReview', () => ({ requestAppReview: saved.review }));
  vi.doMock('../lib/onboardingRanks', () => ({ firstWinRanks: saved.ranks }));
  vi.doMock('../lib/routing', async () => ({ ...(await vi.importActual('../lib/routing')), routeFor: vi.fn(async () => ({ distanceMeters: 900, durationSeconds: 660, points: [] })) }));
  vi.doMock('../components/OnboardingFirstStopMap', () => ({ default: ({ stops, origin }) => <div className="first-stop-map">{stops.length} stops{origin ? ' and you' : ''}</div> }));
  geoStore.state = { coords, loading: false };
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => geoStore.use() }));
  if (withWhereAmI) {
    vi.doMock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [BUDARE] }));
    vi.doMock('../lib/geocode', () => ({ streetAddress: async () => '1801 SW 3rd Avenue, Miami, Florida' }));
    vi.doMock('../lib/placeLookup', () => ({ reverseGeocodePlace: async () => null }));
  }
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'metric' }), formatDistance: (m) => `${Math.round(m)} m` }));
  // The real check-in: the Check In button opens the post screen
  // (justCheckedIn); posting claims it and pays.
  checkinStore.state = { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkinTick: 0, celebration: null, justCheckedIn: null };
  checkinStore.state.checkIn = vi.fn((landmark) => checkinStore.set({ justCheckedIn: landmark }));
  vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => checkinStore.use() }));

  const { default: Onboarding } = await import('./Onboarding.jsx');
  const WhereAmI = withWhereAmI ? (await import('../components/WhereAmI.jsx')).default : null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const routes = (
    <Routes>
      <Route path="/onboarding" element={<Onboarding isNew={isNew} />} />
      <Route path="/profile" element={<p>profile page</p>} />
      <Route path="/" element={<p>map page</p>} />
    </Routes>
  );
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/onboarding']}>
        {WhereAmI ? (
          <>
            <WhereAmI />
            <main className="app-main">{routes}</main>
          </>
        ) : (
          routes
        )}
      </MemoryRouter>
    );
  });
  return container;
}

const click = (el) => act(async () => el.click());
const PHONE_TITLE = 'Verify your number';
// Types into an input React owns.
async function typeInto(input, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
// "Verify your number": the number, Send code, the code, Verify.
async function verifyPhone(el, code = '123456') {
  await typeInto(el.querySelector('input[type="tel"]'), '305 555 0100');
  await click([...el.querySelectorAll('button')].find((b) => b.textContent === 'Send code'));
  await typeInto(el.querySelector('#pv-code'), code);
  await click([...el.querySelectorAll('button')].find((b) => b.textContent === 'Verify'));
}
// Mapr's line once the hometown is saved (SAY.homeSaved).
const HOME_SAVED = "Got it. I'll remember it, so when you get back from a trip I can help you there too.";
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const lastStep = () => saved.progress.mock.calls.at(-1)?.[1].step;
// The hometown question (SAY.homeOnboarding) and Mapr's replies under the search.
const HOME_ASK = "One last thing. What city do you live in? I'll have a few gems for you to explore when you get back.";
const HOME_SUPPORTED = "Your city's already in Landmark Hunters! Head home and I'll line up places near you that fit your taste perfectly!";
const HOME_REQUESTED = "Your city isn't in Landmark Hunters yet but we're adding new cities all the time. We'll let you know when yours arrives!";
const cityInput = (el) => el.querySelector('input[role="combobox"]');
const cityOption = (el, text) => [...el.querySelectorAll('[role="option"]')].find((o) => o.querySelector('.cs-option-name').textContent === text);
// Opens the hometown search and picks a city from its list.
async function pickCity(el, text) {
  await act(async () => cityInput(el).focus());
  await click(cityOption(el, text));
}
// Types into the hometown search, then waits out the search's 300 ms pause.
async function typeCity(el, text) {
  await act(async () => cityInput(el).focus());
  await act(async () => {
    const input = cityInput(el);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(() => new Promise((r) => setTimeout(r, 350)));
}

// Posts the check-in on the (mocked) post screen: CheckInContext hands its
// result to the opener's onCommitted, as commitCheckIn does. Then closes it.
async function postCheckin(landmarkId, result = { claimed: true, payout: 100 }) {
  const [landmark, opts] = checkinStore.state.checkIn.mock.calls.at(-1);
  expect(landmark.id).toBe(landmarkId);
  await act(async () => {
    opts?.onCommitted?.(landmark, result);
    checkinStore.set({ claimedMap: { ...checkinStore.state.claimedMap, [landmarkId]: true }, checkinTick: checkinStore.state.checkinTick + 1, celebration: { points: result.payout } });
  });
  await act(async () => checkinStore.set({ justCheckedIn: null, celebration: null }));
}

// Through the pitch and the planner to the first check-in.
async function toCheckin(el) {
  await click(button(el, 'PITCH NEXT'));
  await click(button(el, 'PLAN categories'));
  await click(button(el, 'PLAN pick'));
  await click(button(el, 'PLAN plan'));
  await click(button(el, 'Start Your Visit'));
}

describe('Onboarding: the planner-first flow (real)', () => {
  it('runs the 10 steps in order for a guest, and 9 (no sign-up) for an account', async () => {
    const { OO_STEPS, flowSteps } = await import('./officialOnboardingSteps');
    expect(OO_STEPS.map((s) => s.id)).toEqual(['intro', 'city', 'categories', 'reflect', 'route', 'checkin', 'commit', 'signup', 'home', 'heard', 'proTrial', 'proPush', 'proPaywall']);
    expect(OO_STEPS.find((s) => s.id === 'reflect').label).toBe('Pick landmarks');
    expect(OO_STEPS.find((s) => s.id === 'route').label).toBe('Your First Trip');
    expect(flowSteps({ withSignup: true })).toHaveLength(10);
    expect(flowSteps({ withSignup: false })).toEqual(['intro', 'city', 'categories', 'reflect', 'route', 'checkin', 'commit', 'home', 'heard']);
    // Mapr Pro's screens: all three; without the reminder ask; without a trial left, just the plans.
    expect(flowSteps({ withSignup: false, withProOffer: true }).slice(-3)).toEqual(['proTrial', 'proPush', 'proPaywall']);
    expect(flowSteps({ withSignup: false, withProOffer: true, withProPush: false }).slice(-3)).toEqual(['heard', 'proTrial', 'proPaywall']);
    expect(flowSteps({ withSignup: false, withProOffer: true, withProTrial: false }).slice(-2)).toEqual(['heard', 'proPaywall']);
    expect(flowSteps({ withSignup: false, withProTrial: false })).not.toContain('proPaywall');
  });

  // The logo over every step (owner, 2026-12-11): the owner's wordmark
  // file (2026-12-16), the step's first row, with the step's room less
  // that row.
  it('shows the Landmark Hunters logo at the top of the pitch, the planner and the steps after it', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    const logo = () => el.querySelectorAll('.oo-fit-box > .oo-logo');
    expect(logo()).toHaveLength(1);
    expect(logo()[0].querySelector('img').getAttribute('src')).toBe('/brand/landmark-hunters-logo.png');
    // Not read out by VoiceOver on every step.
    expect(logo()[0].getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('.oo-fit-box > .oo-step-logo')).not.toBeNull();
    await click(button(el, 'PITCH NEXT'));
    expect(logo()).toHaveLength(1);
    await click(button(el, 'PLAN categories'));
    await click(button(el, 'PLAN pick'));
    await click(button(el, 'PLAN plan'));
    expect(logo()).toHaveLength(1);
    await click(button(el, 'Start Your Visit'));
    expect(el.textContent).toContain('Your first check-in');
    expect(logo()).toHaveLength(1);
    const css = readFileSync('src/screens/OfficialOnboardingFlow.css', 'utf8');
    expect(css).toMatch(/body\.onboarding-open \.oo-step-logo,\s*\.oof-full \.oo-step-logo \{\s*--oo-avail-h: calc\(100dvh - var\(--oo-pad-top\) - var\(--oo-pad-bottom\) - var\(--oo-logo-h\)\);/);
  });

  // The owner's own file, nothing else (owner, 2026-12-16): the image
  // already says the name, so no text beside it. Its dark twin sits
  // beside it and the theme shows one (the CSS test below).
  it("shows the owner's logo file as the onboarding logo, with its dark twin and no text beside it", async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    const logo = el.querySelector('.oo-fit-box > .oo-logo');
    const imgs = logo.querySelectorAll('img');
    expect(imgs).toHaveLength(2);
    expect(imgs[0].getAttribute('src')).toBe('/brand/landmark-hunters-logo.png');
    expect(imgs[0].classList.contains('oo-logo-mark-light')).toBe(true);
    expect(imgs[0].getAttribute('alt')).toBe('Landmark Hunters');
    expect(imgs[1].getAttribute('src')).toBe('/brand/landmark-hunters-logo-dark.png');
    expect(imgs[1].classList.contains('oo-logo-mark-dark')).toBe(true);
    // The name is said once; the twin is decoration.
    expect(imgs[1].getAttribute('alt')).toBe('');
    for (const img of imgs) {
      expect(img.classList.contains('oo-logo-mark')).toBe(true);
      // The file's own 272x90, so the box is reserved before it loads.
      expect(img.getAttribute('width')).toBe('272');
      expect(img.getAttribute('height')).toBe('90');
    }
    expect(logo.textContent).toBe('');
    expect(logo.querySelector('.oo-logo-word')).toBeNull();
    expect(el.querySelector('img[src="/logo.png"].oo-logo-mark')).toBeNull();
  });

  // owner 2026-12-18: logo 20% bigger. 45 tall (was 37.5, and 30 before
  // 2026-12-16; the 272x90 file has no larger original, so a 1.5x
  // scale-up at 3x) on a 54.6 plate (4.8 by 9 padding, 15 corner) in a
  // 65.6 row (the plate and 11 below); the step's room is the screen less
  // that row. The plate is the page colour: white in light mode, black in
  // dark, where the dark twin shows instead (html[data-theme], so it switches live). One
  // CSS file for the real flow and the Test tab's lab, so this covers both.
  it('keeps the onboarding logo 45 tall in a 65.6 row, on a white plate in light mode and a black one in dark', () => {
    const css = readFileSync('src/screens/OfficialOnboardingFlow.css', 'utf8');
    const rule = (sel) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.[\]'=]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';
    expect(rule('.oo-fit')).toMatch(/--oo-logo-h: 65\.6px;/);
    expect(rule('.oo-logo')).toMatch(/height: var\(--oo-logo-h\);/);
    expect(rule('.oo-logo')).toMatch(/padding: 0 16px 11px;/);
    expect(rule('.oo-logo-mark')).toMatch(/height: 45px;/);
    expect(rule('.oo-logo-mark')).toMatch(/width: auto;/);
    expect(rule('.oo-logo-mark')).toMatch(/aspect-ratio: 272 \/ 90;/);
    expect(rule('.oo-logo-plate')).toMatch(/padding: 4\.8px 9px;/);
    expect(rule('.oo-logo-plate')).toMatch(/border-radius: 15px;/);
    expect(rule('.oo-logo-plate')).toMatch(/overflow: hidden;/);
    // --nl-bg is #ffffff under html[data-theme='light'] and #000000 under
    // html[data-theme='dark'] (styles/new-ui-live.css); white if unset.
    expect(rule('.oo-logo-plate')).toMatch(/background: var\(--nl-bg, #ffffff\);/);
    const live = readFileSync('src/styles/new-ui-live.css', 'utf8');
    expect(live).toMatch(/html\[data-theme\] \{\s*--nl-bg: #000000;/);
    expect(live).toMatch(/html\[data-theme='light'\] \{\s*--nl-bg: #ffffff;/);
    expect(css).not.toMatch(/\[data-theme[^\]]*\][^{]*\.oo-logo-plate[^{]*\{/);
    // The light file in light mode, its dark twin in dark mode.
    expect(rule('.oo-logo-mark-dark')).toMatch(/^\s*display: none;\s*$/);
    expect(rule("html[data-theme='dark'] .oo-logo-mark-light")).toMatch(/^\s*display: none;\s*$/);
    expect(rule("html[data-theme='dark'] .oo-logo-mark-dark")).toMatch(/^\s*display: block;\s*$/);
    // Never filtered, and nowhere sized past 45: the one sizing rule, and
    // the light and dark rules only switch display.
    expect(css).not.toMatch(/\.oo-logo[^{]*\{[^}]*filter/);
    const markRules = css.match(/[^{}]*\.oo-logo-mark[^{]*\{[^}]*\}/g);
    expect(markRules).toHaveLength(4);
    for (const r of markRules.filter((r) => !/(?:^|\n)\.oo-logo-mark \{/.test(r))) {
      expect(r.replace(/^[^{]*\{/, '')).toMatch(/^\s*display: (?:none|block);\s*\}$/);
    }
  });

  it('uses the trip planner for steps 2 to 5, saving each screen as the matching step', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    expect(el.textContent).toContain('PITCH STEP');
    // A signed-in account has no "I already have an account" link.
    expect(button(el, 'I already have an account')).toBeFalsy();
    await click(button(el, 'PITCH NEXT'));
    expect(el.textContent).toContain('PLANNER mode:onboarding');
    expect(lastStep()).toBe('city');
    await click(button(el, 'PLAN categories'));
    expect(lastStep()).toBe('categories');
    await click(button(el, 'PLAN pick'));
    expect(lastStep()).toBe('reflect');
    await click(button(el, 'PLAN plan'));
    expect(lastStep()).toBe('route');
    for (const call of saved.progress.mock.calls) expect(call[0]).toBe('u');
  });

  it('"Start Your Visit" saves the trip as the itinerary and the categories as interests and taste; the planned landmarks are not saved as places', async () => {
    const profile = { onboardingSource: 'signup' };
    const el = await renderFlow({ profile, isNew: true });
    await toCheckin(el);
    expect(tripActions.setRegionSelection).toHaveBeenCalledWith('miami', ['stop-a', 'stop-b']);
    // The trip's name is the city's, which is never stored (lib/tripNames.js).
    expect(tripActions.renameItinerary).toHaveBeenCalledWith('miami', '');
    // Adds only: food was already saved, so only parks-nature is toggled.
    expect(tripActions.toggleSavedInterest.mock.calls).toEqual([['parks-nature']]);
    expect(saved.categories).toHaveBeenCalledWith('u', profile, ['food', 'parks-nature']);
    // Only planned, not visited: Mapr reads onboarding places as known visits.
    expect(saved.places).not.toHaveBeenCalled();
    // The trip rides along in the saved progress, so a restart resumes on it.
    expect(saved.progress.mock.calls.some(([, p]) => p.step === 'checkin' && p.trip?.name === 'Miami')).toBe(true);
    expect(el.textContent).toContain('Your first check-in');
  });

  it('"Start Your Visit" pulses the check-in title once per start', async () => {
    // jsdom has no Web Animations API: a spy stands in and records what
    // the success pulse (scale keyframes) touched.
    const pulsed = [];
    const had = Element.prototype.animate;
    Element.prototype.animate = function animate(keyframes) {
      if (keyframes?.some?.((k) => 'scale' in k)) pulsed.push(this);
      return { cancel() {}, finished: Promise.resolve() };
    };
    try {
      const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
      await click(button(el, 'PITCH NEXT'));
      await click(button(el, 'PLAN plan'));
      expect(pulsed).toHaveLength(0);
      await click(button(el, 'Start Your Visit'));
      expect(pulsed).toHaveLength(1);
      expect(pulsed[0].tagName).toBe('H1');
      expect(pulsed[0].textContent).toContain('Your first check-in');
      // Back to the plan and Start Your Visit again saves it again: one
      // more pulse, never two.
      await click([...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back'));
      expect(lastStep()).toBe('route');
      expect(pulsed).toHaveLength(1);
      await click(button(el, 'Start Your Visit'));
      expect(pulsed).toHaveLength(2);
    } finally {
      Element.prototype.animate = had;
    }
  });

  it('the first check-in shows the first stop on a map with time, distance and directions; "Not there yet" moves on', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: { lat: 25.75, lng: -80.05, accuracy: 10 } });
    await toCheckin(el);
    expect(el.querySelector('.first-stop-map').textContent).toBe('2 stops and you');
    expect(el.querySelector('.oof-stop-name').textContent).toBe('Stop A');
    // The road route's time and distance.
    await act(async () => {});
    expect(el.querySelector('.oof-stop-meta').textContent).toMatch(/^11 min .+ · 900 m$/);
    expect(el.querySelector('.oof-directions').getAttribute('href')).toContain('25.7617,-80.1918');
    // Not at a place: no Check In button, and Mapr says where to go.
    expect(el.textContent).toContain("Head to Stop A. When you're there, check in and you'll earn your first 100 points!");
    expect(button(el, 'Check In')).toBeFalsy();
    await click(button(el, 'Not there yet'));
    expect(el.textContent).toContain('We built your Miami day around you.');
  });

  it('without location, shows the map and the stops, and never says anything is missing', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: null });
    await toCheckin(el);
    expect(el.querySelector('.first-stop-map').textContent).toBe('2 stops');
    expect(el.querySelector('.oof-stop-meta')).toBeNull();
    expect(el.textContent).not.toMatch(/no data|can't see your location|unavailable|missing/i);
    expect(button(el, 'Not there yet')).toBeTruthy();
  });

  it('a real check-in at a trip stop: "Checked In!", +100 Points, city and global rank, then the review ask (Apple\'s prompt only)', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: AT_STOP_A });
    await toCheckin(el);
    expect(el.textContent).toContain("You're at Stop A. Check in now.");
    await click(button(el, 'Check In'));
    expect(checkinStore.state.checkIn).toHaveBeenCalledWith(expect.objectContaining({ id: 'stop-a' }), { onCommitted: expect.any(Function) });
    // Still on the post screen: no win yet.
    expect(el.textContent).not.toContain('Checked In!');
    await postCheckin('stop-a');
    expect(el.textContent).toContain('Checked In!');
    expect(el.querySelector('.oof-win-place').textContent).toBe('Stop A');
    expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
    await act(async () => {});
    expect(saved.ranks).toHaveBeenCalledWith('u', 'miami');
    expect(el.querySelector('.oof-ranks').textContent).toContain('#3');
    expect(el.querySelector('.oof-ranks').textContent).toContain('#41');
    expect(el.textContent).not.toMatch(/no data/i);
    await click(button(el, 'Compete on the Leaderboard'));
    const mapr = el.querySelector('.nl-mapr').textContent;
    expect(mapr).toContain('would you leave a review?');
    expect(el.textContent).not.toMatch(/five[- ]stars?|5[- ]stars?/i);
    expect(button(el, 'Not now')).toBeTruthy();
    await click(button(el, 'Leave a review'));
    expect(saved.review).toHaveBeenCalledOnce();
    expect(el.textContent).toContain('We built your Miami day around you.');
  });

  it('"Not now" on the review ask continues without asking Apple', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: AT_STOP_A });
    await toCheckin(el);
    await click(button(el, 'Check In'));
    await postCheckin('stop-a');
    await click(button(el, 'Compete on the Leaderboard'));
    await click(button(el, 'Not now'));
    expect(saved.review).not.toHaveBeenCalled();
    expect(el.textContent).toContain('We built your Miami day around you.');
  });

  it('only its own check-in wins: another check-in landing (counter and claimed map change) never shows "Checked In!"', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: AT_STOP_A });
    await toCheckin(el);
    // Elsewhere in the app (an offline check-in syncing, say).
    await act(async () => checkinStore.set({ claimedMap: { 'stop-a': true, other: true }, checkinTick: 5, celebration: { points: 100 } }));
    await act(async () => checkinStore.set({ celebration: null }));
    expect(el.textContent).not.toContain('Checked In!');
    // Opened here, but Post never registered it (cancelled): still no win.
    await click(button(el, 'Check In'));
    await act(async () => checkinStore.set({ justCheckedIn: null }));
    expect(el.textContent).not.toContain('Checked In!');
    // A result for a different place doesn't count either.
    const [, opts] = checkinStore.state.checkIn.mock.calls.at(-1);
    await act(async () => opts.onCommitted({ id: 'other' }, { claimed: true, payout: 100 }));
    expect(el.textContent).not.toContain('Checked In!');
    // Its own result does.
    await click(button(el, 'Check In'));
    await postCheckin('stop-a');
    expect(el.textContent).toContain('Checked In!');
  });

  it('waits for the post screen to close before showing the win', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: AT_STOP_A });
    await toCheckin(el);
    await click(button(el, 'Check In'));
    const [landmark, opts] = checkinStore.state.checkIn.mock.calls.at(-1);
    await act(async () => opts.onCommitted(landmark, { claimed: true, payout: 20 }));
    expect(el.textContent).not.toContain('Checked In!');
    await act(async () => checkinStore.set({ justCheckedIn: null }));
    expect(el.textContent).toContain('Checked In!');
    // The points shown are the points paid (a repeat visit pays 20).
    expect(el.querySelector('.oof-points').textContent).toBe('+20 Points');
  });

  it('with no trip stop in range, checks in at any place you are at, as before', async () => {
    const { ALL_LANDMARKS } = await import('../data/regions');
    const place = ALL_LANDMARKS.find((l) => Number.isFinite(l.lat) && !l.checkInRadiusMeters);
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: { lat: place.lat, lng: place.lng, accuracy: 5 } });
    await toCheckin(el);
    expect(el.querySelector('.oof-checkin-place').textContent).toBe(place.name);
    await click(button(el, 'Check In'));
    await postCheckin(place.id);
    expect(el.querySelector('.oof-win-place').textContent).toBe(place.name);
  });

  it('the summary: "We built your day", the trip named "Miami", its stops and times', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    expect(el.querySelector('.oof-title').textContent).toBe('Miami');
    expect(el.textContent).toContain("We built your Miami day around you. It's in your Itinerary, stop by stop.");
    expect(el.textContent).not.toMatch(/\bI built\b|Your Mapr Pick/);
    expect([...el.querySelectorAll('.oof-cards .oof-stop-name')].map((n) => n.textContent)).toEqual(['Stop A', 'Stop B']);
    expect(el.querySelector('.oof-cards .oof-stop-meta').textContent).toContain('9:00 AM');
    expect(lastStep()).toBe('commit');
  });

  // Owner, 2026-12-16: Your First Trip (route) and the summary (commit)
  // scroll instead of being zoomed to fit. jsdom has no layout, so this
  // checks the switch: their fit box is marked off (data-fit-off) and stays
  // at zoom 1; every other step keeps the fit net.
  it('Your First Trip and the summary are never fit-zoomed; the other steps keep the fit', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    // Imported after renderFlow, so it's the module the flow uses.
    const { NO_FIT_STEPS, fitsToScreen } = await import('./OfficialOnboardingFlow.jsx');
    expect(NO_FIT_STEPS).toEqual(['route', 'commit']);
    for (const id of ['intro', 'city', 'categories', 'reflect', 'checkin', 'signup', 'home', 'heard']) expect(fitsToScreen(id), id).toBe(true);
    const box = () => el.querySelector('.oo-fit-box');
    expect(box().hasAttribute('data-fit-off')).toBe(false);
    await click(button(el, 'PITCH NEXT'));
    await click(button(el, 'PLAN categories'));
    await click(button(el, 'PLAN pick'));
    expect(box().hasAttribute('data-fit-off')).toBe(false);
    await click(button(el, 'PLAN plan'));
    expect(lastStep()).toBe('route');
    expect(box().hasAttribute('data-fit-off')).toBe(true);
    expect(box().dataset.fitZoom).toBe('1');
    expect(box().style.zoom).toBe('');
    await click(button(el, 'Start Your Visit'));
    expect(box().hasAttribute('data-fit-off')).toBe(false);
    await click(button(el, 'Not there yet'));
    expect(lastStep()).toBe('commit');
    expect(box().hasAttribute('data-fit-off')).toBe(true);
    expect(box().dataset.fitZoom).toBe('1');
  });

  // Owner, 2026-12-16: the summary's stops as cards, like the Itinerary's.
  it('the summary: a card per stop with its number, photo, time and length; a start you entered is card 1, "Starting point", on a pin tile', async () => {
    plannerTrip.current = { ...TRIP, start: { name: 'My hotel', lat: 25.77, lng: -80.19, startLabel: '8:45 AM' } };
    try {
      const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
      await toCheckin(el);
      await click(button(el, 'Not there yet'));
      const cards = [...el.querySelectorAll('.oof-cards > li.oof-card')];
      expect(cards).toHaveLength(3);
      expect(cards.map((c) => c.querySelector('.oof-card-num').textContent)).toEqual(['1', '2', '3']);
      // The start: labeled, a pin, no photo.
      expect(cards[0].classList.contains('oof-card-start')).toBe(true);
      expect(cards[0].querySelector('.oof-card-label').textContent).toBe('Starting point');
      expect(cards[0].querySelector('.oof-stop-name').textContent).toBe('My hotel');
      expect(cards[0].querySelector('.oof-stop-meta').textContent).toBe('8:45 AM');
      expect(cards[0].querySelector('.oof-card-pin svg')).not.toBeNull();
      expect(cards[0].querySelector('.landmark-thumb')).toBeNull();
      // Each landmark: its photo (LandmarkThumb, a tinted tile while there's
      // none) beside its number, the name, then the time and length.
      for (const [i, name, time] of [[1, 'Stop A', '9:00 AM · 45 min'], [2, 'Stop B', '10:00 AM · 1 h']]) {
        const card = cards[i];
        expect(card.querySelector('.oof-card-photo .landmark-thumb')).not.toBeNull();
        expect(card.querySelector('.oof-stop-name').textContent).toBe(name);
        expect(card.querySelector('.oof-stop-meta').textContent).toBe(time);
      }
    } finally {
      plannerTrip.current = null;
    }
  });

  it('a city that already has an itinerary gets the stops added to it, and the summary says so by its name', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, itinerary: { byRegion: { miami: ['old-stop'] }, itineraryNames: { miami: 'Spring Break' } } });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    expect(el.querySelector('.oof-title').textContent).toBe('Spring Break');
    expect(el.textContent).toContain('We built your Miami day around you. I added its stops to your Spring Break itinerary.');
    expect(el.textContent).not.toContain("It's in your Itinerary, stop by stop.");
  });

  it('an account skips sign-up; hometown, then "How did you hear", then the map with the Itinerary coach', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup', onboardingNoticeVersion: ONBOARDING_VERSION }, isNew: true });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    await click(button(el, 'Next'));
    expect(el.textContent).not.toContain('SIGNUP FORM');
    expect(el.textContent).toContain(HOME_ASK);
    // Nothing saved yet, so Mapr doesn't promise to remember it.
    expect(el.textContent).not.toMatch(/remember/i);
    expect(button(el, 'Finish').disabled).toBe(true);
    await pickCity(el, 'Lake Como');
    expect(el.textContent).toContain(HOME_SUPPORTED);
    expect(saved.homeCity).not.toHaveBeenCalled();
    await click(button(el, 'Finish'));
    // Saved to the private doc, then Mapr says it'll remember it.
    expect(saved.homeCity).toHaveBeenCalledWith('u', 'lake-como');
    expect(el.textContent).toContain(HOME_SAVED);
    expect(el.textContent).not.toContain('How did you hear about Landmark Hunters?');
    await click(button(el, 'Next'));
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    expect(el.textContent).not.toMatch(/remember/i);
    expect(saved.end).not.toHaveBeenCalled();
    await click(button(el, 'Instagram'));
    expect(saved.heardFrom).toHaveBeenCalledWith('u', 'instagram');
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: true });
    expect(saved.coach).toHaveBeenCalledWith('u');
    // Every notice sent so far, the old version's too.
    expect(saved.markRead.mock.calls).toEqual([['onboarding-v1-u'], ['onboarding-v2-u']]);
    expect(firstRun.markDone).not.toHaveBeenCalled();
    expect(el.textContent).toContain('map page');
  });

  it("hometown: Mapr never says it'll remember it before the save lands, and a double tap saves once", async () => {
    let resolve;
    saved.homeCity.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    await pickCity(el, 'Miami');
    await click(button(el, 'Finish'));
    expect(button(el, 'Finish').disabled).toBe(true);
    await click(button(el, 'Finish'));
    expect(saved.homeCity).toHaveBeenCalledTimes(1);
    expect(saved.homeCity).toHaveBeenCalledWith('u', 'miami');
    expect(el.textContent).not.toMatch(/remember/i);
    expect(el.textContent).not.toContain('How did you hear about Landmark Hunters?');
    await act(async () => resolve());
    expect(el.textContent).toContain(HOME_SAVED);
    await click(button(el, 'Next'));
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
  });

  // Offline, Firestore's write only settles once the server answers, which
  // can be never: after 5 s the flow moves on without the promise, and a
  // late success never brings the line back.
  it('hometown: a save still pending after 5 s moves on without "I\'ll remember it", even if it lands later', async () => {
    let resolve;
    saved.homeCity.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await pickCity(el, 'Miami');
      await click(button(el, 'Finish'));
      expect(saved.homeCity).toHaveBeenCalledWith('u', 'miami');
      await act(async () => vi.advanceTimersByTime(4900));
      expect(el.textContent).not.toContain('How did you hear about Landmark Hunters?');
      expect(el.textContent).not.toMatch(/remember/i);
      await act(async () => vi.advanceTimersByTime(100));
      expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
      expect(el.textContent).not.toMatch(/remember/i);
      // The write lands once back online: still no promise, still on "heard".
      await act(async () => resolve());
      expect(el.textContent).not.toMatch(/remember/i);
      expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    } finally {
      vi.useRealTimers();
    }
  });

  // While it waits, Finish says why it's off (owner, 2026-12-16).
  it('hometown: while the save runs, Finish is off and says it is saving', async () => {
    let resolve;
    saved.homeCity.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    expect(el.querySelector('#oo-home-why').textContent).toBe('Pick your city to finish.');
    await pickCity(el, 'Miami');
    expect(button(el, 'Finish').disabled).toBe(false);
    await click(button(el, 'Finish'));
    expect(button(el, 'Finish').disabled).toBe(true);
    expect(el.querySelector('#oo-home-why').textContent).toBe('Saving your city…');
    await act(async () => resolve());
  });

  // No connection at all (owner, 2026-12-16): no 5 s wait with nothing
  // said. The write is queued (Firestore sends it once back online), the
  // step says so, and Next goes on.
  it('hometown with no connection: says it will save when back online, queues the save, and Next goes on', async () => {
    saved.homeCity.mockImplementationOnce(() => new Promise(() => {}));
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
      await pickCity(el, 'Miami');
      await click(button(el, 'Finish'));
      expect(saved.homeCity).toHaveBeenCalledWith('u', 'miami');
      expect(el.textContent).toContain("No connection. We'll save this once you're back online. Keep the app open until then.");
      expect(el.textContent).not.toMatch(/remember/i);
      await click(button(el, 'Next'));
      expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    } finally {
      online.mockRestore();
    }
  });

  it("hometown: a failed save never shows \"I'll remember it\" and still moves on", async () => {
    saved.homeCity.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    await pickCity(el, 'Miami');
    await click(button(el, 'Finish'));
    expect(saved.homeCity).toHaveBeenCalledWith('u', 'miami');
    expect(el.textContent).not.toMatch(/remember/i);
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    await click(button(el, 'Skip'));
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: false });
  });

  // One searchable list (owner, 2026-12-07): no chips, no "Somewhere else".
  it('hometown: one city search (a combobox), no chips and no "Somewhere else"', async () => {
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    const input = cityInput(el);
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector(`label[for="${input.id}"]`).textContent).toBe('Your city');
    expect(el.querySelectorAll('input[role="combobox"]')).toHaveLength(1);
    expect(el.querySelector('select')).toBeNull();
    expect(el.querySelector('[role="radiogroup"], [role="radio"], .oo-option')).toBeNull();
    expect(el.textContent).not.toContain('Somewhere else');
    expect(button(el, 'Miami')).toBeFalsy();
    await act(async () => input.focus());
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector(`#${CSS.escape(input.getAttribute('aria-controls'))}`).getAttribute('role')).toBe('listbox');
    expect(cityOption(el, 'Lake Como')).toBeTruthy();
  });

  it('hometown: a city in the app shows Mapr\'s "already in Landmark Hunters" reply and saves it as the hometown', async () => {
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    expect(el.textContent).not.toContain(HOME_SUPPORTED);
    await typeCity(el, 'lake como');
    expect(cityOption(el, 'Miami')).toBeFalsy();
    await click(cityOption(el, 'Lake Como'));
    expect(el.textContent).toContain(HOME_SUPPORTED);
    expect(el.textContent).not.toContain(HOME_REQUESTED);
    await click(button(el, 'Finish'));
    expect(saved.homeCity).toHaveBeenCalledWith('u', 'lake-como');
    expect(saved.cityRequest).not.toHaveBeenCalled();
    expect(el.textContent).toContain(HOME_SAVED);
  });

  it("hometown: a city that isn't in the app shows the \"we'll let you know\" reply and saves a city request, never the hometown", async () => {
    googleCities.mockImplementation(async () => [{ placeId: 'p-austin', primary: 'Austin', secondary: 'TX, USA' }]);
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    await typeCity(el, 'Austin');
    expect(googleCities).toHaveBeenCalledWith('Austin', null, 'session', { citiesOnly: true });
    await click(cityOption(el, 'Austin'));
    expect(el.textContent).toContain(HOME_REQUESTED);
    expect(el.textContent).not.toContain(HOME_SUPPORTED);
    await click(button(el, 'Finish'));
    expect(saved.cityRequest).toHaveBeenCalledWith('u', { cityKey: 'austin-us', cityLabel: 'Austin, TX, USA', country: 'USA' });
    expect(saved.homeCity).not.toHaveBeenCalled();
    // On to "How did you hear", with no "I'll remember it".
    expect(el.textContent).not.toMatch(/remember/i);
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    googleCities.mockReset();
    googleCities.mockImplementation(async () => []);
  });

  it('hometown: editing the text after a pick drops the pick and its reply, and Finish waits for a new pick', async () => {
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    await pickCity(el, 'Lake Como');
    expect(el.textContent).toContain(HOME_SUPPORTED);
    expect(button(el, 'Finish').disabled).toBe(false);
    await typeCity(el, 'Lake Co');
    expect(el.textContent).not.toContain(HOME_SUPPORTED);
    expect(button(el, 'Finish').disabled).toBe(true);
    await click(button(el, 'Finish'));
    expect(saved.homeCity).not.toHaveBeenCalled();
    await click(cityOption(el, 'Lake Como'));
    expect(el.textContent).toContain(HOME_SUPPORTED);
    await click(button(el, 'Finish'));
    expect(saved.homeCity).toHaveBeenCalledTimes(1);
    expect(saved.homeCity).toHaveBeenCalledWith('u', 'lake-como');
  });

  it('hometown: a failed city request still moves on', async () => {
    googleCities.mockImplementation(async () => [{ placeId: 'p-austin', primary: 'Austin', secondary: 'TX, USA' }]);
    saved.cityRequest.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    await typeCity(el, 'Austin');
    await click(cityOption(el, 'Austin'));
    await click(button(el, 'Finish'));
    expect(saved.cityRequest).toHaveBeenCalledTimes(1);
    expect(saved.homeCity).not.toHaveBeenCalled();
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    googleCities.mockReset();
    googleCities.mockImplementation(async () => []);
  });

  it('hometown: a new city with no Latin letters gets its reply and a city request with a hashed key', async () => {
    googleCities.mockImplementation(async () => [{ placeId: 'p-tokyo', primary: '\u{6771}\u{4EAC}', secondary: 'Japan' }]);
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    await typeCity(el, '\u{6771}\u{4EAC}');
    await click(cityOption(el, '\u{6771}\u{4EAC}'));
    expect(el.textContent).toContain(HOME_REQUESTED);
    await click(button(el, 'Finish'));
    expect(saved.cityRequest).toHaveBeenCalledWith('u', { cityKey: expect.stringMatching(/^city-[a-z0-9]{7}-jp$/), cityLabel: '\u{6771}\u{4EAC}, Japan', country: 'Japan' });
    expect(saved.homeCity).not.toHaveBeenCalled();
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    googleCities.mockReset();
    googleCities.mockImplementation(async () => []);
  });

  it('"How did you hear": Skip saves nothing and still finishes; Other saves the typed answer', async () => {
    let el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } }, isNew: false });
    await click(button(el, 'Skip'));
    expect(saved.heardFrom).not.toHaveBeenCalled();
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: false });
    // Never sent this version's notice: nothing to mark read.
    expect(saved.markRead).not.toHaveBeenCalled();
    expect(el.textContent).toContain('map page');
    container.remove();
    vi.resetModules();
    el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } }, isNew: false });
    await click(button(el, 'Other'));
    const input = el.querySelector('.heard-from-other-input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'A ski instructor');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button(el, 'Save'));
    expect(saved.heardFrom).toHaveBeenCalledWith('u', 'other', 'A ski instructor');
  });

  it('a failed "How did you hear" save never holds up the finish', async () => {
    saved.heardFrom.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } }, isNew: false });
    await click(button(el, 'Hotel'));
    expect(el.textContent).toContain('map page');
  });

  it('an account coming back for the updated version starts at the pitch', async () => {
    const el = await renderFlow({ profile: { username: 'old-timer', onboardingCompleted: true, onboardingVersion: 1 } });
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain('Verify your email');
  });
});

describe('Onboarding: resuming and finishing', () => {
  it('has nothing to do once this version is finished, and goes back to Profile', async () => {
    const el = await renderFlow({ profile: { onboardingVersion: ONBOARDING_VERSION } });
    expect(el.textContent).toContain('profile page');
  });

  it('resumes at the saved step, with the saved trip', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'commit', trip: TRIP } }, isNew: true });
    expect(el.querySelector('.oof-title').textContent).toBe('Miami');
  });

  it('a saved check-in step without a trip starts the planner again', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'checkin' } }, isNew: true });
    expect(el.textContent).toContain('PLANNER mode:onboarding');
  });

  it("ignores progress saved by the old version's flow", async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup', onboardingProgress: { version: 1, step: 'rate' } }, isNew: true });
    expect(el.textContent).toContain('PITCH STEP');
  });

  it('resumeStep falls back to the first step for an unknown one', async () => {
    const { resumeStep, flowSteps } = await import('./officialOnboardingSteps');
    const steps = flowSteps({ withSignup: false });
    expect(resumeStep(null, steps)).toBe('intro');
    expect(resumeStep({ step: 'cards' }, steps)).toBe('intro');
    // A guest who linked, then restarted mid-tour: on to hometown.
    expect(resumeStep({ step: 'signup' }, steps)).toBe('home');
    expect(resumeStep({ step: 'home' }, steps)).toBe('home');
    expect(resumeStep({ step: 'commit' }, steps)).toBe('city');
    expect(resumeStep({ step: 'commit', trip: TRIP }, steps)).toBe('commit');
  });
});

// No way out before "Start Your Visit" (owner, 2026-12-24: onboarding has
// no X). The real pitch and the real planner, every screen: no X, no Skip,
// no "Not now", Escape does nothing, and Go Back still goes to the screen
// before. The pitch's "I already have an account" stays (it's how a
// returning user signs in). From the check-in on, the X is still there and
// still the end (owner, 2026-12-08).
describe('Onboarding: no X or exit before Start Your Visit (owner, 2026-12-24)', () => {
  const EXIT = /close|quit|exit|skip|not now/i;
  const nameOf = (n) => (n.getAttribute('aria-label') || n.textContent || '').trim();
  const x = (el) => el.querySelector('button.pb-close[aria-label="Close"]');
  const goBack = (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back');
  const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
  const PLANNER_MOCKS = ['../components/planBuilder/PlanMap', '../lib/landmarkRatings', '../components/LocationAutocomplete', '../components/LandmarkThumb', '../lib/smartSearch'];
  const startField = { last: null };
  const giveStart = () => act(async () => startField.last?.onSelect({ primary: 'Home', lat: 39.9526, lng: -75.1652, how: 'tap' }));
  afterEach(() => {
    for (const m of PLANNER_MOCKS) vi.doUnmock(m);
    mounts.planner = 0;
    mounts.thumb = 0;
  });
  // The real pitch and the real planner, with the planner's map, Google
  // lines and address field stood in.
  async function renderReal(opts) {
    vi.doMock('../components/planBuilder/PlanMap', () => ({ default: ({ stops }) => <div className="plan-map">{stops.length} pins</div> }));
    vi.doMock('../lib/landmarkRatings', () => ({ LOOKUP_DELAY_MS: 0, RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 }, loadLandmarkRatings: async () => ({ google: null, googleNoRating: true }) }));
    vi.doMock('../components/LocationAutocomplete', () => ({
      default: (p) => {
        startField.last = p;
        return <input id={p.id} name={p.name} value={p.value} onChange={(e) => p.onChange(e.target.value)} />;
      },
    }));
    const el = await renderFlow({ ...opts, realPlanner: true, realPitch: true });
    await settle();
    return el;
  }
  const GUEST = { user: { uid: 'g', isAnonymous: true, email: null, emailVerified: false }, isGuest: true, firstRunActive: true, profile: { onboardingSource: 'signup' } };
  const ACCOUNT = { profile: { onboardingSource: 'signup' }, isNew: true };

  // Nothing on this screen leaves onboarding: no button or link named like
  // a way out, no X, and Escape leaves the step as it was.
  async function expectNoExit(el, where) {
    const exits = [...el.querySelectorAll('button, a, [role="button"]')].filter((n) => EXIT.test(nameOf(n)));
    expect(exits.map(nameOf), where).toEqual([]);
    expect(el.querySelector('[aria-label="Close"]'), where).toBeNull();
    expect(x(el), where).toBeNull();
    const step = lastStep();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    expect(lastStep(), `${where}: Escape`).toBe(step);
    expect(saved.end, where).not.toHaveBeenCalled();
    expect(el.textContent, where).not.toContain('map page');
    expect(el.textContent, where).not.toContain('profile page');
  }
  const say = (el) => el.querySelector('.mapr-bubble')?.textContent;
  const pitchNext = (el) => el.querySelector('.onb-pitch button.btn-primary');
  const pressed = (el) => [...el.querySelectorAll('.pb-cat[aria-pressed="true"]')];
  const checked = (el) => [...el.querySelectorAll('.pb-pick-check[aria-checked="true"]')];
  const title = (el) => el.querySelector('.pb-title')?.textContent;
  // One step forward on the planner, keeping what's already picked.
  async function plannerForward(el, id) {
    if (id === 'city') await click([...el.querySelectorAll('.pb-city')].find((b) => b.textContent.includes('Miami')));
    else if (id === 'categories') {
      if (!pressed(el).length) await click(el.querySelector('.pb-cat'));
      await click(el.querySelector('.pb-next'));
    } else if (id === 'reflect') {
      if (!checked(el).length) for (const b of [...el.querySelectorAll('.pb-pick-check')].slice(0, 2)) await click(b);
      await click(el.querySelector('.pb-next'));
    }
    await settle();
  }

  it('a guest: every pitch screen and planner screen has no way out, and Go Back still goes to the screen before', async () => {
    const { PITCH_SCREENS } = await import('../components/onboardingPitchScreens');
    const el = await renderReal(GUEST);
    // The pitch's three screens.
    for (let i = 0; i < PITCH_SCREENS.length; i += 1) {
      expect(say(el)).toBe(PITCH_SCREENS[i].say);
      await expectNoExit(el, `pitch screen ${i + 1}`);
      if (i === 0) {
        // Kept on purpose: the only way a returning user signs in.
        expect(button(el, 'I already have an account')).toBeTruthy();
        expect(goBack(el)).toBeUndefined();
      } else {
        expect(button(el, 'I already have an account')).toBeFalsy();
        await click(goBack(el));
        expect(say(el), `Go Back from pitch screen ${i + 1}`).toBe(PITCH_SCREENS[i - 1].say);
        await click(pitchNext(el));
        expect(say(el)).toBe(PITCH_SCREENS[i].say);
      }
      await click(pitchNext(el));
      await settle();
    }
    // The planner's four screens.
    const plan = [
      ['city', 'Where are you going?'],
      ['categories', 'What do you want to explore in Miami?'],
      ['reflect', null],
      ['route', 'Your First Trip'],
    ];
    for (let i = 0; i < plan.length; i += 1) {
      const [id, heading] = plan[i];
      expect(lastStep(), `on ${id}`).toBe(id);
      if (heading) expect(title(el)).toBe(heading);
      await expectNoExit(el, id);
      expect(goBack(el), `Go Back on ${id}`).toBeTruthy();
      await click(goBack(el));
      await settle();
      if (i === 0) {
        // Back to the pitch's last screen, then on again.
        expect(lastStep()).toBe('intro');
        expect(say(el)).toBe(PITCH_SCREENS[PITCH_SCREENS.length - 1].say);
        await click(pitchNext(el));
        await settle();
      } else {
        expect(lastStep(), `Go Back from ${id}`).toBe(plan[i - 1][0]);
        await plannerForward(el, plan[i - 1][0]);
      }
      expect(lastStep(), `forward again to ${id}`).toBe(id);
      if (i < plan.length - 1) await plannerForward(el, id);
    }
    // "Start Your Visit": from the check-in on, the X is back (kept).
    await giveStart();
    await click(button(el, 'Start Your Visit'));
    await settle();
    expect(lastStep()).toBe('checkin');
    expect(el.querySelector('.oof > .oof-top button.pb-close[aria-label="Close"]')).not.toBeNull();
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('an account: no way out on the pitch or the planner either, and no account link', async () => {
    const el = await renderReal(ACCOUNT);
    for (let i = 0; i < 3; i += 1) {
      await expectNoExit(el, `pitch screen ${i + 1}`);
      expect(button(el, 'I already have an account')).toBeFalsy();
      await click(pitchNext(el));
      await settle();
    }
    for (const id of ['city', 'categories', 'reflect']) {
      expect(lastStep()).toBe(id);
      await expectNoExit(el, id);
      await plannerForward(el, id);
    }
    expect(lastStep()).toBe('route');
    await expectNoExit(el, 'route');
  });

  it('the planner is never handed an onClose', async () => {
    const el = await renderFlow(ACCOUNT);
    await click(button(el, 'PITCH NEXT'));
    for (const b of [null, 'PLAN categories', 'PLAN pick', 'PLAN plan']) {
      if (b) await click(button(el, b));
      expect(el.textContent).toContain('PLANNER mode:onboarding');
      // The stand-in draws an X whenever it's given onClose.
      expect(x(el)).toBeNull();
    }
  });

  it('"Verify your number" before the pitch has no way out either', async () => {
    const el = await renderFlow({ user: { uid: 'u', email: 'new@user.co', emailVerified: false, isAnonymous: false, phoneNumber: null }, profile: { onboardingSource: 'signup' }, isNew: true, phoneVerify: true });
    expect(el.textContent).toContain(PHONE_TITLE);
    const exits = [...el.querySelectorAll('button, a, [role="button"]')].filter((n) => EXIT.test(nameOf(n)));
    expect(exits.map(nameOf)).toEqual([]);
    expect(el.querySelector('[aria-label="Close"]')).toBeNull();
  });

  // Kept (owner, 2026-12-08): the check-in's X ends onboarding onto the map.
  const expectQuitToMap = (el, uid = 'u') => {
    expect(saved.end).toHaveBeenCalledTimes(1);
    expect(saved.end).toHaveBeenCalledWith(uid, { complete: true, isNew: true });
    expect(saved.coach).toHaveBeenCalledWith(uid);
    expect(el.textContent).toContain('map page');
    expect(x(el)).toBeNull();
    expect(document.body.classList.contains('onboarding-open')).toBe(false);
  };

  it('on the check-in: the X ends onboarding onto the map; the trip already started stays saved', async () => {
    const el = await renderFlow(ACCOUNT);
    await toCheckin(el);
    expect(tripActions.setRegionSelection).toHaveBeenCalledTimes(1);
    expect(el.querySelector('.oof > .oof-top button.pb-close')).toBe(x(el));
    await click(x(el));
    expectQuitToMap(el);
    expect(tripActions.setRegionSelection).toHaveBeenCalledTimes(1);
  });

  // The iPhone's status bar (statusBarHold.js, its own tests): held hidden
  // while the flow shows, let go when onboarding ends and the map opens.
  it("hides the iPhone's status bar while the flow shows and brings it back when it ends", async () => {
    const events = [];
    vi.doMock('../lib/statusBarHold', async () => {
      const { useEffect: useEff } = await import('react');
      return {
        useHideStatusBar: (active = true) =>
          useEff(() => {
            if (!active) return undefined;
            events.push('hide');
            return () => events.push('show');
          }, [active]),
      };
    });
    const el = await renderFlow(ACCOUNT);
    expect(events).toEqual(['hide']);
    await toCheckin(el);
    expect(events).toEqual(['hide']);
    await click(x(el));
    expectQuitToMap(el);
    expect(events).toEqual(['hide', 'show']);
    vi.doUnmock('../lib/statusBarHold');
  });

  it('a guest quitting from the check-in ends the first run too', async () => {
    const el = await renderFlow(GUEST);
    await toCheckin(el);
    await click(x(el));
    expectQuitToMap(el, 'g');
    expect(firstRun.markDone).toHaveBeenCalled();
  });
});

// Mapr Pro's screens (owner, 2026-12-09): after "How did you hear", right
// before the map, once, for a signed-in account without Pro.
describe('Onboarding: Mapr Pro screens', () => {
  const ANNUAL = 'com.landmarkhunters.app.pro.annual';
  const MONTHLY = 'com.landmarkhunters.app.pro.monthly';
  const PASS = 'com.landmarkhunters.app.trippass';
  // The App Store's answer (prices are the store's, never typed in).
  const sub = (displayPrice, unit, trialEligible) => ({ displayPrice, type: 'autoRenewable', trialEligible, price: null, currencyCode: null, period: { unit, value: 1 }, trialPeriod: trialEligible ? { unit: 'week', value: 1 } : null });
  const storeProducts = (trialEligible) => ({
    ok: true,
    products: { [MONTHLY]: sub('$7.00', 'month', trialEligible), [ANNUAL]: sub('$42.00', 'year', trialEligible), [PASS]: { displayPrice: '$3.33', type: 'consumable', trialEligible: false } },
  });
  const OFFER = { show: true, withTrial: true, products: storeProducts(true) };
  const pro = {
    offer: vi.fn(async () => OFFER),
    markSeen: vi.fn(async () => {}),
    pushState: vi.fn(async () => 'prompt'),
    askPush: vi.fn(async () => true),
    pushOn: vi.fn(async () => {}),
    loadProducts: vi.fn(async () => ({ ok: true, products: {} })),
    purchase: vi.fn(async () => ({ status: 'purchased' })),
  };
  const TRIAL = 'Try Mapr Pro free for 7 days';
  const PUSH = "Don't lose your free trial";
  const PAYWALL = 'Unlock Mapr Pro';
  const atHeard = { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } };
  // These mocks stay out of every other test.
  afterEach(() => {
    for (const m of ['../lib/monetizationOnboarding', '../lib/pushNotifications', '../lib/friends', '../lib/purchases', '../lib/proStatus', '../lib/firebase', 'firebase/firestore']) vi.doUnmock(m);
  });
  // The background check's promises.
  const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));

  async function renderPro(opts = {}) {
    vi.doMock('../lib/monetizationOnboarding', () => ({
      monetizationOnboardingOffer: pro.offer,
      markMonetizationOnboardingSeen: pro.markSeen,
      hasSeenMonetizationOnboarding: vi.fn(async () => false),
    }));
    vi.doMock('../lib/pushNotifications', async (orig) => ({ ...(await orig()), pushPermissionState: pro.pushState, requestPushPermission: pro.askPush }));
    vi.doMock('../lib/friends', async (orig) => ({ ...(await orig()), setPushNotificationsEnabled: pro.pushOn }));
    vi.doMock('../lib/purchases', async (orig) => ({ ...(await orig()), loadProducts: pro.loadProducts, purchase: pro.purchase }));
    const el = await renderFlow({ profile: atHeard, isNew: true, ...opts });
    await settle();
    return el;
  }
  const expectOnMap = (el) => {
    expect(saved.end).toHaveBeenCalledTimes(1);
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: true });
    expect(el.textContent).toContain('map page');
    expect(el.querySelector('.mz')).toBeNull();
  };

  it('after "How did you hear": the trial, the reminder ask, the plans, then the map; seen once', async () => {
    const el = await renderPro();
    expect(pro.offer).toHaveBeenCalledWith('u');
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain(TRIAL);
    expect(lastStep()).toBe('proTrial');
    expect(saved.end).not.toHaveBeenCalled();
    expect(pro.markSeen).toHaveBeenCalledTimes(1);
    expect(pro.markSeen).toHaveBeenCalledWith('u');
    await click(button(el, 'Start my free trial'));
    expect(el.textContent).toContain(PUSH);
    expect(lastStep()).toBe('proPush');
    await click(button(el, 'Enable notifications'));
    expect(pro.askPush).toHaveBeenCalledTimes(1);
    expect(pro.pushOn).toHaveBeenCalledWith('u', true);
    expect(el.textContent).toContain(PAYWALL);
    expect(lastStep()).toBe('proPaywall');
    expect(saved.end).not.toHaveBeenCalled();
    await click(el.querySelector('.mz-pay .oof-primary'));
    expect(pro.purchase).toHaveBeenCalledTimes(1);
    expect(pro.purchase.mock.calls[0][1]).toEqual({ uid: 'u', tripId: null, tripEndsAt: null });
    expectOnMap(el);
    expect(saved.coach).toHaveBeenCalledWith('u');
    expect(pro.markSeen).toHaveBeenCalledTimes(1);
  });

  // Part of the Go Back guard (the walk below covers the steps before):
  // each Mapr Pro screen goes back to the step before, nothing bought or
  // asked for on the way.
  it('Go Back on every Mapr Pro screen: the step before, left of the gold action', async () => {
    const { flowSteps } = await import('./officialOnboardingSteps');
    const steps = flowSteps({ withSignup: false, withProOffer: true });
    const el = await renderPro();
    const goBack = () => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back');
    const gold = { proTrial: 'Start my free trial', proPush: 'Enable notifications', proPaywall: 'Try free and subscribe' };
    await click(button(el, 'Skip'));
    for (const id of ['proTrial', 'proPush', 'proPaywall']) {
      expect(lastStep()).toBe(id);
      expect([...goBack().parentElement.children].map((b) => b.textContent)).toEqual(['Go Back', gold[id]]);
      await click(goBack());
      expect(lastStep()).toBe(steps[steps.indexOf(id) - 1]);
      if (id === 'proTrial') await click(button(el, 'Skip'));
      else await click(button(el, gold[steps[steps.indexOf(id) - 1]]));
      expect(lastStep()).toBe(id);
      if (id !== 'proPaywall') await click(button(el, gold[id]));
    }
    expect(pro.purchase).not.toHaveBeenCalled();
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('the X on the plans lands in the app: onboarding ends onto the map, nothing bought', async () => {
    const el = await renderPro();
    await click(button(el, 'Skip'));
    await click(button(el, 'Start my free trial'));
    await click(button(el, 'Enable notifications'));
    expect(lastStep()).toBe('proPaywall');
    await click(el.querySelector('button[aria-label="Close"]'));
    expect(pro.purchase).not.toHaveBeenCalled();
    expectOnMap(el);
  });

  it("a Trip Pass is bought for the trip just planned: its stable id and its last stop's end", async () => {
    const trip = {
      cityId: 'miami',
      regionId: 'miami',
      cityLabel: 'Miami',
      name: 'Miami',
      categoryIds: [],
      stops: [{ id: 'a', regionId: 'miami', name: 'A' }],
      schedule: [{ id: 'a', start: '2026-12-10T14:00:00.000Z', startLabel: '2:00 PM', minutes: 45 }],
      totalMinutes: 45,
    };
    const el = await renderPro({ profile: { ...atHeard, onboardingProgress: { ...atHeard.onboardingProgress, trip } } });
    await click(button(el, 'Skip'));
    await click(button(el, 'Start my free trial'));
    await click(button(el, 'Enable notifications'));
    await click(el.querySelector('.mz-plan[data-plan="tripPass"]'));
    await click(el.querySelector('.mz-pay .oof-primary'));
    expect(pro.purchase).toHaveBeenCalledWith('com.landmarkhunters.app.trippass', {
      uid: 'u',
      tripId: `trip:miami:${Date.parse('2026-12-10T14:00:00.000Z')}`,
      tripEndsAt: Date.parse('2026-12-10T14:45:00.000Z'),
    });
  });

  it("a refused reminder ask says we can't remind them, then moves on, and turns nothing on", async () => {
    pro.askPush.mockImplementationOnce(async () => false);
    const el = await renderPro();
    await click(button(el, 'Skip'));
    await click(button(el, 'Start my free trial'));
    await click(button(el, 'Enable notifications'));
    expect(el.textContent).toContain("Notifications are off, so we can't remind you. Add a calendar reminder for 2 days before your trial ends.");
    await click(button(el, 'Continue'));
    expect(pro.pushOn).not.toHaveBeenCalled();
    expect(el.textContent).toContain(PAYWALL);
  });

  it('notifications turned down before: no reminder ask, and the trial screen promises no reminder', async () => {
    pro.pushState.mockImplementationOnce(async () => 'denied');
    const el = await renderPro();
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain(TRIAL);
    expect(el.textContent).toContain("Notifications are off, so we can't remind you.");
    expect(el.textContent).not.toContain("We'll remind you");
    await click(button(el, 'Start my free trial'));
    expect(el.textContent).not.toContain(PUSH);
    expect(el.textContent).toContain(PAYWALL);
    expect(pro.askPush).not.toHaveBeenCalled();
  });

  for (const [screen, before, how] of [
    ['trial', [], 'Not now'],
    ['trial', [], 'X'],
    ['reminder ask', ['Start my free trial'], 'Not now'],
    ['reminder ask', ['Start my free trial'], 'X'],
    ['plans', ['Start my free trial', 'Enable notifications'], 'X'],
  ]) {
    it(`${how} on the ${screen} ends onboarding at once, onto the map`, async () => {
      const el = await renderPro();
      await click(button(el, 'Skip'));
      for (const b of before) await click(button(el, b));
      const target = how === 'X' ? el.querySelector('.mz .oof-top button.pb-close[aria-label="Close"]') : button(el, 'Not now');
      expect(target).toBeTruthy();
      await click(target);
      expectOnMap(el);
      expect(pro.purchase).not.toHaveBeenCalled();
      expect(pro.markSeen).toHaveBeenCalledTimes(1);
    });
  }

  it('not shown when the account has seen them or has Pro: "How did you hear" goes straight to the map', async () => {
    pro.offer.mockImplementation(async () => ({ show: false, withTrial: false, products: null }));
    try {
      const el = await renderPro();
      await click(button(el, 'Instagram'));
      expect(el.textContent).not.toContain(TRIAL);
      expectOnMap(el);
      expect(pro.markSeen).not.toHaveBeenCalled();
      expect(pro.pushState).not.toHaveBeenCalled();
    } finally {
      pro.offer.mockImplementation(async () => OFFER);
    }
  });

  it('a failing check never blocks: no Mapr Pro screens, on to the map', async () => {
    pro.offer.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    const el = await renderPro();
    await click(button(el, 'Skip'));
    expectOnMap(el);
  });

  it('skips the reminder ask when notifications are already allowed', async () => {
    pro.pushState.mockImplementationOnce(async () => 'granted');
    const el = await renderPro();
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain(TRIAL);
    await click(button(el, 'Start my free trial'));
    expect(el.textContent).not.toContain(PUSH);
    expect(el.textContent).toContain(PAYWALL);
    expect(pro.askPush).not.toHaveBeenCalled();
  });

  it("the store can't load its products: only the plans, saying subscriptions aren't available, nothing to buy", async () => {
    pro.offer.mockImplementationOnce(async () => ({ show: true, withTrial: false, products: null }));
    // The store is still down when the paywall loads again.
    pro.loadProducts.mockImplementationOnce(async () => ({ ok: false, products: {} }));
    const el = await renderPro();
    await click(button(el, 'Skip'));
    await settle();
    expect(el.textContent).not.toContain(TRIAL);
    // A failed load isn't handed on: the paywall loads again on its own.
    expect(pro.loadProducts).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain(PAYWALL);
    expect(el.textContent).toContain("Subscriptions aren't available right now.");
    expect(el.querySelector('.mz-pay .oof-primary').disabled).toBe(true);
    expect(el.textContent).not.toMatch(/days free|Try free/);
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('a guest is never asked until it links; a run saved on a Mapr Pro screen that is no longer offered just ends', async () => {
    let el = await renderPro({ user: { uid: 'g', isAnonymous: true, email: null, emailVerified: false }, isGuest: true, firstRunActive: true, profile: { onboardingSource: 'signup' } });
    expect(pro.offer).not.toHaveBeenCalled();
    expect(el.textContent).toContain('PITCH STEP');
    act(() => root.unmount());
    root = null;
    container.remove();
    vi.resetModules();
    pro.offer.mockImplementation(async () => ({ show: false, withTrial: false, products: null }));
    try {
      el = await renderPro({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'proPaywall' } } });
      expectOnMap(el);
      expect(el.textContent).not.toContain('PITCH STEP');
    } finally {
      pro.offer.mockImplementation(async () => OFFER);
    }
  });

  // The real show check (lib/monetizationOnboarding.js) against a pretend
  // App Store: an account that hasn't seen it, without Pro.
  async function renderStore({ native = true, products, paywallOn = true } = {}) {
    const writes = [];
    vi.doMock('../lib/firebase', async (orig) => ({ ...(await orig()), db: {} }));
    vi.doMock('firebase/firestore', async (orig) => ({
      ...(await orig()),
      doc: (_db, ...path) => path.join('/'),
      getDoc: async () => ({ exists: () => false, data: () => null }),
      setDoc: async (path, data) => {
        writes.push({ path, data });
      },
      serverTimestamp: () => 'SERVER_TIME',
    }));
    vi.doMock('../lib/proStatus', () => ({ userHasPro: async () => false }));
    vi.doMock('../lib/pushNotifications', async (orig) => ({ ...(await orig()), pushPermissionState: pro.pushState, requestPushPermission: pro.askPush }));
    vi.doMock('../lib/friends', async (orig) => ({ ...(await orig()), setPushNotificationsEnabled: pro.pushOn }));
    vi.doMock('../lib/purchases', async (orig) => ({ ...(await orig()), storeAvailable: () => native, loadProducts: pro.loadProducts, purchase: pro.purchase }));
    if (products) pro.loadProducts.mockImplementationOnce(async () => products);
    const el = await renderFlow({ profile: atHeard, isNew: true, paywallOn });
    await settle();
    return { el, seenWrites: () => writes.filter((w) => w.path === 'users/u/private/main') };
  }

  it('not in the iPhone app: no Mapr Pro screens, and not marked seen', async () => {
    const { el, seenWrites } = await renderStore({ native: false });
    expect(pro.loadProducts).not.toHaveBeenCalled();
    await click(button(el, 'Skip'));
    expect(el.textContent).not.toContain(TRIAL);
    expect(el.textContent).not.toContain(PAYWALL);
    expectOnMap(el);
    expect(seenWrites()).toEqual([]);
  });

  it('no free trial left: straight to the plans, with Subscribe and no trial words', async () => {
    const { el, seenWrites } = await renderStore({ products: storeProducts(false) });
    expect(pro.loadProducts).toHaveBeenCalledTimes(1);
    await click(button(el, 'Skip'));
    expect(el.textContent).not.toContain(TRIAL);
    expect(el.textContent).not.toContain(PUSH);
    expect(el.textContent).toContain(PAYWALL);
    expect(lastStep()).toBe('proPaywall');
    expect(el.querySelector('.mz-pay .oof-primary').textContent).toBe('Subscribe');
    expect(el.querySelector('.mz-plan-trial')).toBeNull();
    expect(pro.pushState).not.toHaveBeenCalled();
    expect(pro.loadProducts).toHaveBeenCalledTimes(1);
    expect(seenWrites()).toHaveLength(1);
  });

  it("products that don't load: only the plans, with no trial words", async () => {
    const { el } = await renderStore({ products: { ok: false, products: {}, error: 'x' } });
    // Still down when the paywall loads again.
    pro.loadProducts.mockImplementationOnce(async () => ({ ok: false, products: {}, error: 'x' }));
    await click(button(el, 'Skip'));
    expect(el.textContent).not.toContain(TRIAL);
    expect(el.textContent).not.toContain(PUSH);
    expect(el.textContent).toContain(PAYWALL);
    await settle();
    expect(el.textContent).toContain("Subscriptions aren't available right now.");
    // The paywall loads again instead of taking the failed answer.
    expect(pro.loadProducts).toHaveBeenCalledTimes(2);
  });

  it('the paywall switched off (PAYWALL_ON false): no Mapr Pro screens, straight to the map', async () => {
    const { el, seenWrites } = await renderStore({ products: storeProducts(true), paywallOn: false });
    expect(pro.loadProducts).not.toHaveBeenCalled();
    await click(button(el, 'Skip'));
    expect(el.textContent).not.toContain(TRIAL);
    expect(el.textContent).not.toContain(PAYWALL);
    expectOnMap(el);
    expect(seenWrites()).toEqual([]);
  });
});

describe('Onboarding: new email account', () => {
  it('goes straight into the flow unverified, with no verify step anywhere, and finishes to the map', async () => {
    // Its number is verified already (the phone gate is its own test).
    const user = { uid: 'u', email: 'test+1@example.com', emailVerified: false, phoneNumber: '+13055550100' };
    const el = await renderFlow({ user, profile: { onboardingSource: 'signup' }, isNew: true });
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain('Verify your email');
    expect(document.body.classList.contains('onboarding-open')).toBe(true);
    await toCheckin(el);
    expect(el.textContent).not.toContain('Verify your email');
    await click(button(el, 'Not there yet'));
    await click(button(el, 'Next'));
    expect(el.textContent).toContain(HOME_ASK);
    expect(el.textContent).not.toMatch(/verify|inbox/i);
    await pickCity(el, 'Miami');
    await click(button(el, 'Finish'));
    expect(el.textContent).not.toMatch(/verify|inbox/i);
    await click(button(el, 'Next'));
    expect(el.textContent).not.toMatch(/verify|inbox/i);
    await click(button(el, 'Instagram'));
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: true });
    expect(el.textContent).toContain('map page');
    expect(el.textContent).not.toContain('Verify your email');
    expect(authStore.state.user.emailVerified).toBe(false);
  });
});

describe('Onboarding: the phone gate (switch on)', () => {
  const noPhone = { uid: 'u', email: 'new@user.co', emailVerified: false, isAnonymous: false, phoneNumber: null };

  it('a new account with no number sees "Verify your number", not the pitch, until the code is confirmed', async () => {
    const el = await renderFlow({ user: noPhone, profile: { onboardingSource: 'signup' }, isNew: true, phoneVerify: true });
    expect(el.textContent).toContain(PHONE_TITLE);
    expect(el.textContent).not.toContain('PITCH STEP');
    expect(button(el, 'Skip')).toBeFalsy();
    await typeInto(el.querySelector('input[type="tel"]'), '305 555 0100');
    await click(button(el, 'Send code'));
    expect(el.textContent).not.toContain('PITCH STEP');
    await typeInto(el.querySelector('#pv-code'), '123456');
    await click(button(el, 'Verify'));
    expect(phoneApi.confirm).toHaveBeenCalledWith('vid', '123456');
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain(PHONE_TITLE);
  });

  it('an account with a number goes straight in', async () => {
    const el = await renderFlow({ user: { ...noPhone, phoneNumber: '+13055550100' }, profile: { onboardingSource: 'signup' }, isNew: true, phoneVerify: true });
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain(PHONE_TITLE);
  });

  it('an account from before (an onboarding update) is never asked', async () => {
    const el = await renderFlow({ user: noPhone, profile: { onboardingSource: 'signup', onboardingVersion: 1 }, phoneVerify: true });
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain(PHONE_TITLE);
  });

  it('a guest is never asked before it links', async () => {
    const el = await renderFlow({ user: { uid: 'g', isAnonymous: true, email: null, emailVerified: false }, isGuest: true, firstRunActive: true, profile: { onboardingSource: 'signup' }, phoneVerify: true });
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain(PHONE_TITLE);
  });
});

// PHONE_VERIFY_AT_SIGNUP off (owner, 2026-12-11): any email and password
// signs up and goes through onboarding to the map with no number and no code.
describe('Onboarding: the phone gate (switch off)', () => {
  const noPhone = { uid: 'u', email: 'fake+1@example.com', emailVerified: false, isAnonymous: false, phoneNumber: null };
  const noPhoneStep = (el) => {
    expect(el.textContent).not.toContain(PHONE_TITLE);
    expect(el.querySelector('input[type="tel"]')).toBeNull();
    expect(el.querySelector('#pv-code')).toBeNull();
  };

  it('a fresh email + password account with no number goes from the pitch to the map with no phone or code step', async () => {
    const el = await renderFlow({ user: noPhone, profile: { onboardingSource: 'signup' }, isNew: true });
    expect(el.textContent).toContain('PITCH STEP');
    noPhoneStep(el);
    await toCheckin(el);
    noPhoneStep(el);
    await click(button(el, 'Not there yet'));
    await click(button(el, 'Next'));
    expect(el.textContent).toContain(HOME_ASK);
    noPhoneStep(el);
    await pickCity(el, 'Miami');
    await click(button(el, 'Finish'));
    await click(button(el, 'Next'));
    noPhoneStep(el);
    await click(button(el, 'Instagram'));
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: true });
    expect(el.textContent).toContain('map page');
    expect(phoneApi.send).not.toHaveBeenCalled();
    expect(phoneApi.confirm).not.toHaveBeenCalled();
  });

  it('a guest who signs up goes straight from the form to the tour, no phone screen', async () => {
    const el = await renderFlow({ user: { uid: 'g', isAnonymous: true, email: null, emailVerified: false }, isGuest: true, firstRunActive: true, profile: { onboardingSource: 'signup' } });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    await click(button(el, 'Next'));
    await click(button(el, 'CREATE ACCOUNT'));
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain('Tab 1 of 5: Map');
    noPhoneStep(el);
    expect(phoneApi.send).not.toHaveBeenCalled();
  });

  it.each([
    ['the sign-up tour', { step: 'signup', signupPhase: 'tabs' }, 'Tab 1 of 5: Map'],
    ['hometown', { step: 'home' }, 'What city do you live in?'],
  ])('an account that was sitting on the phone screen resumes at %s, never asked again', async (_what, at, expected) => {
    const el = await renderFlow({
      user: { uid: 'g', email: 'new@user.co', emailVerified: false, isAnonymous: false, phoneNumber: null },
      profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, startedAsGuest: true, ...at } },
    });
    for (let i = 0; i < 50 && !el.textContent.includes(expected); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain(expected);
    noPhoneStep(el);
  });
});

describe('Onboarding: guest (iPhone app first run)', () => {
  const guest = { uid: 'g', isAnonymous: true, email: null, emailVerified: false };
  const profile = { onboardingSource: 'signup' };
  const renderGuest = (opts = {}) => renderFlow({ user: guest, isGuest: true, firstRunActive: true, profile, ...opts });

  it('waits for the guest account instead of bouncing to Profile', async () => {
    const el = await renderFlow({ user: null, firstRunActive: true });
    expect(el.textContent).not.toContain('profile page');
    expect(el.querySelector('.skeleton-list')).toBeTruthy();
  });

  it('if the guest account never starts: Retry, or "I already have an account" to the sign-in form', async () => {
    vi.useFakeTimers();
    try {
      const el = await renderFlow({ user: null, firstRunActive: true });
      await act(async () => vi.advanceTimersByTime(10000));
      expect(el.textContent).toContain("Couldn't start. Try again, or sign in if you already have an account.");
      await click(button(el, 'Try again'));
      expect(authStore.state.startGuest).toHaveBeenCalled();
      await click(button(el, 'I already have an account'));
      expect(firstRun.markDone).toHaveBeenCalled();
      expect(el.textContent).toContain('profile page');
    } finally {
      vi.useRealTimers();
    }
  });

  it('outside the first run, no one signed in still goes to Profile', async () => {
    const el = await renderFlow({ user: null, firstRunActive: false });
    expect(el.textContent).toContain('profile page');
  });

  it('opens on the pitch with no email gate; "I already have an account" ends the first run', async () => {
    const el = await renderGuest();
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain('Verify your email');
    await click(button(el, 'I already have an account'));
    expect(firstRun.markDone).toHaveBeenCalled();
    expect(el.textContent).toContain('profile page');
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('a guest check-in says to sign up next to lock in the points and the spot, never "no data"', async () => {
    const el = await renderGuest({ coords: AT_STOP_A });
    await toCheckin(el);
    await click(button(el, 'Check In'));
    await postCheckin('stop-a', { claimed: true, payout: 0, held: true, heldPoints: 100 });
    expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
    expect(el.textContent).toContain('Sign up next to lock in your 100 points and your spot on the leaderboard.');
    expect(saved.ranks).not.toHaveBeenCalled();
    expect(el.textContent).not.toMatch(/no data/i);
  });

  it('signs up right after the summary (Mapr, every time, the tab tour, the photo; only true lines), then hometown and "How did you hear", then the map', async () => {
    const el = await renderGuest({ phoneVerify: true });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    await click(button(el, 'Next'));
    expect(el.textContent).toContain('SIGNUP FORM mode:signup');
    // No check-in this run: no points to save, so it doesn't promise any.
    expect(el.textContent).toContain('Save your day. It takes 20 seconds.');
    expect(el.textContent).not.toMatch(/Save your \d+ points/);
    expect(el.textContent).toContain("Every time you're at a place, tap it on the map and choose an option: check in, rate, or save. Every time. That's how I learn what you like.");
    expect([...el.querySelectorAll('strong.oo-every')].map((b) => b.textContent)).toEqual(['Every time', 'Every time']);
    // No back-home notification exists: no promise of one.
    expect(el.querySelector('.oo-rider')).toBeNull();
    expect(el.textContent).not.toMatch(/back[- ]home/i);
    expect(el.textContent).not.toContain('—');
    expect(saved.end).not.toHaveBeenCalled();
    expect(lastStep()).toBe('signup');
    await click(button(el, 'CREATE ACCOUNT'));
    // The new account verifies its number before the tour, with no skip.
    expect(el.textContent).toContain(PHONE_TITLE);
    expect(el.textContent).not.toContain('Tab 1 of 5');
    expect(button(el, 'Skip')).toBeFalsy();
    await verifyPhone(el);
    expect(el.textContent).not.toContain(PHONE_TITLE);
    // The tour of every tab, with no verify-email line: none is sent.
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain('Tab 1 of 5: Map');
    expect(el.textContent).not.toMatch(/verify|inbox/i);
    expect(lastStep()).toBe('signup');
    for (let i = 0; i < 4; i += 1) await click(button(el, 'Next tab'));
    // Under 100 points: the Profile line says how to earn them.
    expect(el.textContent).toContain('Your points, streaks and check-ins live here. Check in to earn your first 100 points.');
    expect(el.textContent).not.toContain("You're at");
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain('Start your journey now!');
    expect(el.querySelector('.oo-hook-photo img').getAttribute('src')).toBe('/onboarding/onboarding-see-you-tomorrow.jpg');
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain('What city do you live in?');
    // Signed up with email, unverified: no inbox line, never a wait.
    expect(el.textContent).not.toMatch(/verify|inbox/i);
    await pickCity(el, 'Miami');
    await click(button(el, 'Finish'));
    // Saved on the linked account (same uid), then the promise to remember it.
    expect(saved.homeCity).toHaveBeenCalledWith('g', 'miami');
    expect(el.textContent).toContain(HOME_SAVED);
    await click(button(el, 'Next'));
    expect(el.textContent).not.toMatch(/verify|inbox/i);
    await click(button(el, 'Skip'));
    expect(firstRun.markDone).toHaveBeenCalled();
    // Same uid: the end is recorded on the (now linked) account.
    expect(saved.end).toHaveBeenCalledWith('g', { complete: true, isNew: true });
    expect(saved.coach).toHaveBeenCalledWith('g');
    expect(el.textContent).toContain('map page');
  });

  it('a guest who checked in sees the points it holds named at sign-up and on the tour', async () => {
    const el = await renderGuest({ coords: AT_STOP_A, phoneVerify: true });
    await toCheckin(el);
    await click(button(el, 'Check In'));
    await postCheckin('stop-a', { claimed: true, payout: 0, held: true, heldPoints: 100 });
    await click(button(el, 'Compete on the Leaderboard'));
    await click(button(el, 'Not now'));
    await click(button(el, 'Next'));
    expect(el.textContent).toContain('Save your 100 points + your day. It takes 20 seconds.');
    expect(saved.progress.mock.calls.some(([, p]) => p.winPoints === 100)).toBe(true);
    await click(button(el, 'CREATE ACCOUNT'));
    await verifyPhone(el);
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    for (let i = 0; i < 4; i += 1) await click(button(el, 'Next tab'));
    // 100 points or more: the Profile line names them.
    expect(el.textContent).toContain("Your points, streaks and check-ins live here. You're at 100 already.");
    expect(el.textContent).not.toContain('Check in to earn your first');
  });

  // Linking makes FriendsContext read the profile again: the flow must not
  // unmount (it would lose the guest run and land on the pitch).
  it.each([
    ['Google', { emailVerified: true, email: 'g@gmail.com' }],
    ['email', { emailVerified: false, email: 'new@user.co' }],
  ])('after linking with %s, a profile reload keeps the tour; no pitch, no email gate', async (_how, linked) => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup', startedAsGuest: true } } });
    expect(el.textContent).toContain('SIGNUP FORM');
    await act(async () => {
      authStore.set({ user: { ...authStore.state.user, isAnonymous: false, ...linked }, isGuest: false });
      friendsStore.set({ profileFresh: false });
    });
    await act(async () => friendsStore.set({ profileFresh: true }));
    expect(el.textContent).not.toContain('PITCH STEP');
    expect(el.textContent).not.toContain('Verify your email');
    expect(el.textContent).not.toContain('SIGNUP FORM');
  });

  it('a linked guest who signs up and the profile reloads mid-way stays on the tour', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup', startedAsGuest: true } }, phoneVerify: true });
    await click(button(el, 'CREATE ACCOUNT'));
    await act(async () => friendsStore.set({ profileFresh: false }));
    await act(async () => friendsStore.set({ profileFresh: true }));
    // The phone gate stays up through the reload, then the tour.
    expect(el.textContent).toContain(PHONE_TITLE);
    await verifyPhone(el);
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain('Tab 1 of 5: Map');
    expect(el.textContent).not.toContain('Verify your email');
  });

  it.each([
    ['tour', 'tabs', 'Tab 1 of 5: Map'],
    ['photo', 'hook', 'Start your journey now!'],
  ])('a restart after linking resumes at the saved sign-up %s, with no email gate', async (_what, phase, expected) => {
    const el = await renderFlow({
      user: { uid: 'g', email: 'new@user.co', emailVerified: false, phoneNumber: '+13055550100' },
      isGuest: false,
      profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup', startedAsGuest: true, signupPhase: phase } },
    });
    for (let i = 0; i < 50 && !el.textContent.includes(expected); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain(expected);
    expect(el.textContent).not.toContain('Verify your email');
    expect(el.textContent).not.toContain('PITCH STEP');
    expect(el.textContent).not.toContain('SIGNUP FORM');
  });

  it('a restart after linking with Google resumes at hometown', async () => {
    const el = await renderFlow({
      user: { uid: 'g', email: 'g@gmail.com', emailVerified: true, phoneNumber: '+13055550100' },
      profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'home', startedAsGuest: true } },
    });
    expect(el.textContent).toContain('What city do you live in?');
  });

  it.each([
    ['the sign-up tour', { step: 'signup', signupPhase: 'tabs' }, 'Tab 1 of 5: Map'],
    ['hometown', { step: 'home' }, 'What city do you live in?'],
  ])('a restart after linking with no verified number shows the phone screen again before %s', async (_what, at, expected) => {
    const el = await renderFlow({
      user: { uid: 'g', email: 'new@user.co', emailVerified: false, isAnonymous: false, phoneNumber: null },
      profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, startedAsGuest: true, ...at } },
      phoneVerify: true,
    });
    expect(el.textContent).toContain(PHONE_TITLE);
    expect(el.textContent).not.toContain(expected);
    expect(el.textContent).not.toContain('PITCH STEP');
    // "Verify your number" is a full-screen sheet of its own: no logo row.
    expect(el.querySelector('.oo-logo')).toBeNull();
    await verifyPhone(el);
    for (let i = 0; i < 50 && !el.textContent.includes(expected); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain(expected);
    expect(el.textContent).not.toContain(PHONE_TITLE);
    expect(el.querySelector('.oo-logo')).not.toBeNull();
  });

  it('a wrong code at the phone screen shows the error; the next code goes on to the tour', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup', startedAsGuest: true } }, phoneVerify: true });
    // Still a guest: the form first, no phone screen yet.
    expect(el.textContent).toContain('SIGNUP FORM');
    expect(el.textContent).not.toContain(PHONE_TITLE);
    await click(button(el, 'CREATE ACCOUNT'));
    await verifyPhone(el, '000000');
    expect(el.textContent).toContain("That code didn't work. Check it and try again.");
    expect(el.textContent).toContain(PHONE_TITLE);
    await typeInto(el.querySelector('#pv-code'), '123456');
    await click([...el.querySelectorAll('button')].find((b) => b.textContent === 'Verify'));
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain('Tab 1 of 5: Map');
    expect(phoneApi.confirm).toHaveBeenCalledTimes(2);
  });

  it('a guest run saves startedAsGuest with its progress', async () => {
    const el = await renderGuest();
    await click(button(el, 'PITCH NEXT'));
    expect(saved.progress.mock.calls.at(-1)[1]).toMatchObject({ startedAsGuest: true, step: 'city' });
  });

  it('a guest never gets past sign-up before linking, even when resumed later in the flow', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } } });
    expect(el.textContent).toContain('SIGNUP FORM');
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('a used email signs into that account: a clear notice, and nothing is written to it', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup' } } });
    await click(button(el, 'EMAIL IN USE'));
    expect(el.textContent).toContain("You're signed in to your existing account");
    expect(el.textContent).toContain("wasn't added to it");
    expect(saved.end).not.toHaveBeenCalled();
    expect(firstRun.markDone).toHaveBeenCalled();
    await click(button(el, 'Explore the map'));
    expect(el.textContent).toContain('map page');
  });

  it('shows the same notice when the switch lands before the form reports it', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup' } } });
    await click(button(el, 'SIGNED INTO OTHER'));
    expect(el.textContent).toContain("You're signed in to your existing account");
    expect(el.textContent).not.toContain('profile page');
  });
});

describe('Onboarding: layout', () => {
  const chromeHidden = () => document.body.classList.contains('onboarding-open');

  it('hides the header, where-am-i row, tab bar and the announcement and streak banners while the flow shows, and brings them back on finish', async () => {
    const css = readFileSync('src/styles/new-ui-live.css', 'utf8');
    expect(css).toMatch(
      /body\.onboarding-open \.app-header,\s*body\.onboarding-open \.bottom-nav,\s*body\.onboarding-open \.where-am-i-row,\s*body\.onboarding-open \.announcement-banner,\s*body\.onboarding-open \.streak-warning-banner \{\s*display: none !important;/
    );
    // The offline banner stays (the fit-to-screen net counts it).
    expect(css).not.toMatch(/body\.onboarding-open \.offline-banner/);
    expect(chromeHidden()).toBe(false);
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } }, isNew: false });
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    expect(chromeHidden()).toBe(true);
    await click(button(el, 'Instagram'));
    expect(el.textContent).toContain('map page');
    expect(chromeHidden()).toBe(false);
  });

  it('brings them back when the flow unmounts any other way', async () => {
    const el = await renderFlow();
    expect(el.textContent).toContain('PITCH STEP');
    expect(chromeHidden()).toBe(true);
    act(() => root.unmount());
    root = null;
    expect(chromeHidden()).toBe(false);
  });

  it('hides them for a new unverified email account (no gate), and keeps them when there is nothing to do', async () => {
    const el = await renderFlow({ user: { uid: 'u', email: 'test+1@example.com', emailVerified: false, phoneNumber: '+13055550100' }, profile: { onboardingSource: 'signup' }, isNew: true });
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain('Verify your email');
    expect(chromeHidden()).toBe(true);
    act(() => root.unmount());
    root = null;
    container.remove();
    vi.resetModules();
    const el2 = await renderFlow({ profile: { onboardingVersion: ONBOARDING_VERSION } });
    expect(el2.textContent).toContain('profile page');
    expect(chromeHidden()).toBe(false);
  });

  it('the steps built from shared pieces get the 16 pt gutter, scoped to the flow', async () => {
    const css = readFileSync('src/screens/OfficialOnboardingFlow.css', 'utf8');
    const rule = css.match(/\.oof-gutter \{[^}]*\}/)[0];
    expect(rule).toMatch(/padding-left: 16px/);
    expect(rule).toMatch(/padding-right: 16px/);
    // The pitch and sign-up (a guest's run).
    for (const step of ['intro', 'signup']) {
      const el = await renderFlow({
        user: { uid: 'g', isAnonymous: true, email: null, emailVerified: false },
        isGuest: true,
        firstRunActive: true,
        profile: { onboardingSource: 'signup', ...(step === 'signup' ? { onboardingProgress: { version: ONBOARDING_VERSION, step } } : {}) },
      });
      expect(el.querySelector(step === 'intro' ? '.oof-gutter' : '.oof-gutter .oo-every'), step).toBeTruthy();
      container.remove();
      vi.resetModules();
    }
    const el = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'home' } }, isNew: false });
    expect(el.querySelector('.oof-gutter [role="combobox"]')).toBeTruthy();
    container.remove();
    vi.resetModules();
    const el2 = await renderFlow({ profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } }, isNew: false });
    expect(el2.querySelector('.oof-gutter .heard-from')).toBeTruthy();
  });
});

// The city picker flickered on a phone (2026-12-10): the where-am-i row
// sat in the page above the step, and its Check in pill came and went as
// GPS drifted across 30 m from a place, moving the step 36px and making the
// fit-to-screen net re-zoom it. Now the row isn't rendered while the flow
// shows (whereAmIHold.js). jsdom has no layout, so "still" is checked by
// what would move it: nothing inserted above the step, its zoom unchanged.
describe('Onboarding: the city picker sits still', () => {
  const CITY_LABELS = ['Miami', 'Villanova / Philly', 'Milan / Monza', 'Lake Como', 'Abacos', 'Park City'];
  const SUBLINE = "Tell me where you're headed and I'll help you plan it.";
  const whereamiH = () => document.documentElement.style.getPropertyValue('--whereami-h');
  const settle = () => act(async () => {});
  // A GPS fix landing (GeoContext), then the lookups it starts.
  const moveTo = async (coords) => {
    await act(async () => geoStore.set({ coords }));
    await settle();
  };
  const drift = async (times = 6) => {
    for (let i = 0; i < times; i += 1) await moveTo(i % 2 ? PAST_BUDARE : AT_BUDARE);
  };
  // Through the intro onto the planner's first screen.
  async function toCityStep() {
    const el = await renderFlow({ withWhereAmI: true, realPlanner: true, coords: AT_BUDARE });
    await settle();
    await click(button(el, 'PITCH NEXT'));
    await settle();
    return el;
  }

  afterEach(() => {
    mounts.planner = 0;
    mounts.thumb = 0;
    document.documentElement.style.removeProperty('--whereami-h');
  });

  it('shows the where-am-i row and its Check in pill elsewhere, as always', async () => {
    const el = await renderFlow({ withWhereAmI: true, coords: AT_BUDARE, profile: { onboardingVersion: ONBOARDING_VERSION } });
    await settle();
    expect(el.textContent).toContain('profile page');
    expect(el.querySelector('.where-am-i-row')).not.toBeNull();
    expect(el.querySelector('.where-am-i-checkin').textContent).toContain('Check in');
    expect(whereamiH()).not.toBe('');
    // Past 30 m the pill goes, back inside it returns: the row changes
    // height, which is what moved the step when it sat above it.
    await moveTo(PAST_BUDARE);
    expect(el.querySelector('.where-am-i-row')).not.toBeNull();
    expect(el.querySelector('.where-am-i-checkin')).toBeNull();
    await moveTo(AT_BUDARE);
    expect(el.querySelector('.where-am-i-checkin')).not.toBeNull();
  });

  it('never renders the row or its Check in pill while the flow shows, and brings it back on finish', async () => {
    const el = await renderFlow({ withWhereAmI: true, coords: AT_BUDARE, profile: { onboardingProgress: { version: ONBOARDING_VERSION, step: 'heard' } }, isNew: false });
    await settle();
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    expect(el.querySelector('.where-am-i-row')).toBeNull();
    expect(el.querySelector('.where-am-i-checkin')).toBeNull();
    expect(whereamiH()).toBe('');
    await click(button(el, 'Instagram'));
    await settle();
    expect(el.textContent).toContain('map page');
    expect(el.querySelector('.where-am-i-checkin')).not.toBeNull();
    expect(whereamiH()).not.toBe('');
  });

  it('is Step 1 after the intro: the question, Mapr, the search, the six cities in order and "Pick another city"', async () => {
    const { CITIES } = await import('./officialOnboardingSteps');
    const el = await toCityStep();
    expect(lastStep()).toBe('city');
    expect(el.querySelector('.pb-title').textContent).toBe('Where are you going?');
    expect(el.querySelector('.nl-mapr').textContent).toContain(SUBLINE);
    expect(el.querySelector('input[name="region-search"]').getAttribute('placeholder')).toBe('Search for another city');
    const names = [...el.querySelectorAll('.pb-city .pb-city-name')].map((n) => n.textContent);
    expect(names).toEqual([...CITY_LABELS, 'Pick another city']);
    expect(CITIES.map((c) => c.label)).toEqual(CITY_LABELS);
    expect(el.querySelector('.pb-city-other').tagName).toBe('BUTTON');
  });

  it('GPS drifting across 30 m of a place changes nothing above the step, and never its zoom', async () => {
    const el = await toCityStep();
    const main = el.querySelector('main');
    const box = el.querySelector('.oo-fit-box');
    expect(el.firstElementChild).toBe(main);
    expect(el.querySelector('.where-am-i-row')).toBeNull();
    const zoom = [box.style.zoom, box.dataset.fitZoom];
    const above = [];
    const fit = [];
    const watchAbove = new MutationObserver((r) => above.push(...r));
    watchAbove.observe(el, { childList: true });
    watchAbove.observe(main, { childList: true });
    const watchFit = new MutationObserver((r) => fit.push(...r));
    watchFit.observe(box, { attributes: true, attributeFilter: ['style', 'data-fit-zoom'] });
    await drift();
    // Re-renders from the contexts around the flow change nothing either.
    await act(async () => authStore.set({}));
    await act(async () => friendsStore.set({}));
    watchAbove.disconnect();
    watchFit.disconnect();
    expect(above).toHaveLength(0);
    expect(fit).toHaveLength(0);
    expect(el.firstElementChild).toBe(main);
    expect([box.style.zoom, box.dataset.fitZoom]).toEqual(zoom);
    expect(el.querySelector('.where-am-i-row')).toBeNull();
    expect(whereamiH()).toBe('');
    expect(el.querySelector('.pb-title').textContent).toBe('Where are you going?');
  });

  it('draws the tiles once: each photo set once, never removed, no remount, no shimmer back after load', async () => {
    const el = await toCityStep();
    const tiles = [...el.querySelectorAll('.pb-city')];
    const imgs = [...el.querySelectorAll('.pb-cities img')];
    expect(imgs.length).toBeGreaterThan(0);
    const srcs = imgs.map((i) => i.getAttribute('src'));
    expect(mounts.planner).toBe(1);
    expect(mounts.thumb).toBe(CITY_LABELS.length);
    const records = [];
    const mo = new MutationObserver((r) => records.push(...r));
    mo.observe(el.querySelector('.pb-cities'), { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    // Every photo loads, then GPS drifts and the page re-renders.
    for (const img of imgs) await act(async () => img.dispatchEvent(new Event('load')));
    const loading = () => el.querySelectorAll('.pb-cities .img-loading, .pb-cities .is-pending, .pb-cities .photo-tile');
    expect(loading()).toHaveLength(0);
    await drift();
    await act(async () => authStore.set({}));
    for (const img of imgs) await act(async () => img.dispatchEvent(new Event('load')));
    mo.disconnect();
    const removedImgs = records.flatMap((r) => [...r.removedNodes]).filter((n) => n.nodeName === 'IMG' || n.querySelector?.('img'));
    const addedImgs = records.flatMap((r) => [...r.addedNodes]).filter((n) => n.nodeName === 'IMG' || n.querySelector?.('img'));
    expect(removedImgs).toHaveLength(0);
    expect(addedImgs).toHaveLength(0);
    expect(records.filter((r) => r.type === 'attributes')).toHaveLength(0);
    expect([...el.querySelectorAll('.pb-cities img')]).toEqual(imgs);
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(srcs);
    expect(imgs.every((i) => i.isConnected)).toBe(true);
    expect([...el.querySelectorAll('.pb-city')]).toEqual(tiles);
    expect(mounts.planner).toBe(1);
    expect(mounts.thumb).toBe(CITY_LABELS.length);
    expect(loading()).toHaveLength(0);
  });

  it('a tap on a city tile picks it and goes straight to the categories', async () => {
    const el = await toCityStep();
    const miami = [...el.querySelectorAll('.pb-city')].find((b) => b.textContent.includes('Miami'));
    await click(miami);
    expect(el.querySelector('.pb-title').textContent).toBe('What do you want to explore in Miami?');
    expect(lastStep()).toBe('categories');
    expect(mounts.planner).toBe(1);
  });
});

describe('Onboarding: copy rules', () => {
  const FILES = [
    'src/screens/Onboarding.jsx',
    'src/screens/OfficialOnboardingFlow.jsx',
    'src/screens/officialOnboardingSteps.js',
    'src/screens/OfficialOnboardingLab.jsx',
    'src/components/OnboardingFirstStopMap.jsx',
  ];

  it('no em dashes and no "Always" location anywhere in the onboarding source', () => {
    for (const f of FILES) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toContain('—');
      expect(src, f).not.toMatch(/\bAlways\b/);
      expect(src, f).not.toMatch(/LocationAlwaysStep|Change to Always Allow/);
      expect(src, f).not.toMatch(/five[- ]stars?|5[- ]stars?/i);
      expect(src, f).not.toContain('Your Mapr Pick');
    }
  });

  it("Mapr's lines use contractions and never say it has no data", async () => {
    const { SAY } = await import('./officialOnboardingSteps');
    const lines = Object.values(SAY)
      .flatMap((v) => (typeof v === 'function' ? [v('Miami')] : v))
      .join(' ');
    expect(lines).not.toMatch(/\b(I will|you are|it is|do not|does not|can not|cannot|I am|we will|that is)\b/i);
    expect(lines).not.toMatch(/no data|don't have (the )?data|missing/i);
    expect(lines).not.toMatch(/\bI built\b/);
  });

  it('the old traveler questions and reflection are gone', async () => {
    const steps = await import('./officialOnboardingSteps');
    for (const name of ['TRAVELER_QUESTIONS', 'MAPR_DEFAULTS', 'maprPrefs', 'maprFollowUp', 'shapeLines', 'planDay', 'reflectLine', 'summaryLines']) {
      expect(steps[name], name).toBeUndefined();
    }
    expect(steps.SAY.notes).toBeUndefined();
    expect(steps.SAY.primer).toBeUndefined();
  });
});

describe('Onboarding: Go Back (owner, 2026-12-11)', () => {
  const goBack = (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back');
  const guest = { uid: 'g', isAnonymous: true, email: null, emailVerified: false };

  it('none on the first screen; from the planner\'s city screen it returns to the pitch on its last screen', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    expect(el.textContent).toContain('PITCH SCREEN 1');
    expect(goBack(el)).toBeUndefined();
    expect(button(el, 'PLANNER GO BACK')).toBeUndefined();
    await click(button(el, 'PITCH NEXT'));
    expect(lastStep()).toBe('city');
    await click(button(el, 'PLANNER GO BACK'));
    expect(lastStep()).toBe('intro');
    // Back on the map scene ("Let's build my day"), not the first screen.
    expect(el.textContent).toContain('PITCH SCREEN 3');
    // Forward again opens the planner as before.
    await click(button(el, 'PITCH NEXT'));
    expect(lastStep()).toBe('city');
  });

  it('the check-in goes back to the plan (its win, review ask too); the summary goes back to it, a win kept', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, coords: AT_STOP_A });
    await toCheckin(el);
    expect(el.textContent).toContain('Your first check-in');
    // Left of "Not there yet".
    expect([...goBack(el).parentElement.children].map((b) => b.textContent)).toEqual(['Go Back', 'Not there yet']);
    await click(goBack(el));
    expect(lastStep()).toBe('route');
    await click(button(el, 'Start Your Visit'));
    expect(lastStep()).toBe('checkin');
    await click(button(el, 'Check In'));
    await postCheckin('stop-a');
    expect([...goBack(el).parentElement.children].map((b) => b.textContent)).toEqual(['Go Back', 'Compete on the Leaderboard']);
    await click(button(el, 'Compete on the Leaderboard'));
    // The review ask goes back to "Checked In!", the win kept.
    await click(goBack(el));
    expect(el.textContent).toContain('Checked In!');
    expect(lastStep()).toBe('checkin');
    await click(button(el, 'Compete on the Leaderboard'));
    await click(button(el, 'Not now'));
    expect(el.textContent).toContain('We built your Miami day around you.');
    // Left of Next, in one row.
    const row = goBack(el).parentElement;
    expect(row.classList.contains('go-back-row')).toBe(true);
    expect([...row.children].map((b) => b.textContent)).toEqual(['Go Back', 'Next']);
    await click(goBack(el));
    expect(lastStep()).toBe('checkin');
    // The win as it was: no second check-in asked for, nothing saved again.
    expect(el.textContent).toContain('Checked In!');
    expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
    expect(checkinStore.state.checkIn).toHaveBeenCalledTimes(1);
    // Saved twice: the first "Start Your Visit" and the one after Go Back.
    expect(tripActions.setRegionSelection).toHaveBeenCalledTimes(2);
    await click(button(el, 'Compete on the Leaderboard'));
    await click(button(el, 'Not now'));
    expect(lastStep()).toBe('commit');
    // Back to the plan after the win, and "Start Your Visit" again: the
    // win stands, no second check-in asked for.
    await click(goBack(el));
    await click(goBack(el));
    expect(lastStep()).toBe('route');
    await click(button(el, 'Start Your Visit'));
    expect(el.textContent).toContain('Checked In!');
    expect(checkinStore.state.checkIn).toHaveBeenCalledTimes(1);
  });

  it('restarted on the summary after a win: Go Back shows the saved win, never a second check-in; without a win, the check-in', async () => {
    const atSummary = (extra) => ({ onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'commit', trip: TRIP, ...extra } });
    const restart = async (extra) => {
      if (root) {
        act(() => root.unmount());
        root = null;
        container.remove();
        vi.resetModules();
      }
      return renderFlow({ profile: atSummary(extra), isNew: true, coords: AT_STOP_A });
    };
    // A run that checked in: the progress keeps the win itself.
    const el = await restart({});
    await click(goBack(el));
    await click(button(el, 'Check In'));
    await postCheckin('stop-a');
    const kept = saved.progress.mock.calls.at(-1)[1];
    expect(kept).toMatchObject({ step: 'checkin', winPoints: 100, win: { place: { id: 'stop-a', name: 'Stop A', regionId: 'miami' }, points: 100 } });
    // Restarted on the summary with it: "Checked In!" with the place and
    // the points, no Check In button.
    let again = await restart({ winPoints: 100, win: kept.win });
    expect(again.textContent).toContain('We built your Miami day around you.');
    await click(goBack(again));
    expect(lastStep()).toBe('checkin');
    expect(again.textContent).toContain('Checked In!');
    expect(again.querySelector('.oof-win-place').textContent).toBe('Stop A');
    expect(again.querySelector('.oof-points').textContent).toBe('+100 Points');
    expect(button(again, 'Check In')).toBeFalsy();
    // A run saved before the win itself was kept: its points, still no
    // second check-in.
    again = await restart({ winPoints: 100 });
    await click(goBack(again));
    expect(again.textContent).toContain('Checked In!');
    expect(again.querySelector('.oof-points').textContent).toBe('+100 Points');
    expect(button(again, 'Check In')).toBeFalsy();
    // No win: the check-in itself.
    again = await restart({ winPoints: 0 });
    await click(goBack(again));
    expect(lastStep()).toBe('checkin');
    expect(again.textContent).toContain('Your first check-in');
  });

  it('resumed on the check-in after a win with only its points saved: "Checked In!", no check-in that could pay 0 over it', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'checkin', trip: TRIP, winPoints: 100 } }, isNew: true, coords: AT_STOP_A });
    // Only the points were saved (an older run): the Check In shows on
    // "Checked In!" already, so nothing new is asked for.
    expect(el.textContent).toContain('Checked In!');
    expect(button(el, 'Check In')).toBeFalsy();
    expect(saved.progress.mock.calls.some((c) => c[1].winPoints === 0)).toBe(false);
  });

  // "Start Your Visit" again after Go Back (2026-12-14): only what this run
  // added comes off, after a restart too (the progress keeps it).
  describe('re-planning after Go Back from the check-in', () => {
    const stop = (id, regionId = 'miami') => ({ ...TRIP.stops[0], id, regionId, name: id });
    const tripWith = (stops, cityLabel = 'Miami') => ({ ...TRIP, regionId: stops[0].regionId, cityId: stops[0].regionId, cityLabel, name: cityLabel, stops, schedule: stops.map((x) => ({ ...TRIP.schedule[0], id: x.id })) });
    // The Itinerary, live: the flow's writes land in it.
    const liveItinerary = (byRegion = {}, itineraryNames = {}) => {
      tripActions.setRegionSelection.mockImplementation((r, ids) => {
        if (ids.length) byRegion[r] = ids;
        else delete byRegion[r];
      });
      tripActions.renameItinerary.mockImplementation((r, name) => {
        if (name) itineraryNames[r] = name;
        else delete itineraryNames[r];
      });
      return { byRegion, itineraryNames };
    };
    // The last itinerary record saved (merged into the progress).
    const savedItinerary = () => saved.progress.mock.calls.filter((c) => c[1].itinerary).at(-1)?.[1].itinerary;
    afterEach(() => {
      plannerTrip.current = null;
      tripActions.setRegionSelection.mockReset();
      tripActions.renameItinerary.mockReset();
    });

    it('after a restart: the dropped stop comes off, a stop the Itinerary had stays, and the summary still names the itinerary it joined', async () => {
      const itinerary = liveItinerary({ miami: ['old', 'stop-a', 'stop-b'] }, { miami: 'My Miami' });
      const progress = { version: ONBOARDING_VERSION, step: 'checkin', trip: { ...TRIP, addedTo: 'My Miami' }, itinerary: { added: [{ regionId: 'miami', ids: ['stop-a', 'stop-b'] }], named: [] } };
      const el = await renderFlow({ profile: { onboardingSource: 'signup', onboardingProgress: progress }, isNew: true, itinerary: { ...itinerary } });
      // The planner starts again on the trip's city (its choices live in
      // memory only), and "Start Your Visit" hands over the new plan.
      await click(goBack(el));
      expect(el.textContent).toContain('PLANNER mode:onboarding city:miami');
      plannerTrip.current = tripWith([stop('stop-a'), stop('stop-c')]);
      await click(button(el, 'Start Your Visit'));
      expect(itinerary.byRegion.miami).toEqual(['old', 'stop-a', 'stop-c']);
      expect(tripActions.renameItinerary).not.toHaveBeenCalled();
      expect(savedItinerary()).toEqual({ added: [{ regionId: 'miami', ids: ['stop-a', 'stop-c'] }], named: [] });
      await click(button(el, 'Not there yet'));
      expect(el.textContent).toContain('I added its stops to your My Miami itinerary.');
    });

    it("another city: the first city's stops and the name this run gave it go, the new city gets its own", async () => {
      const itinerary = liveItinerary();
      const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true, itinerary: { ...itinerary } });
      await toCheckin(el);
      expect(itinerary.byRegion.miami).toEqual(['stop-a', 'stop-b']);
      expect(itinerary.itineraryNames.miami).toBeUndefined();
      await click(goBack(el));
      plannerTrip.current = tripWith([stop('p1', 'philly')], 'Villanova / Philly');
      await click(button(el, 'Start Your Visit'));
      expect(itinerary.byRegion).toEqual({ philly: ['p1'] });
      expect(itinerary.itineraryNames).toEqual({});
      expect(savedItinerary()).toEqual({ added: [{ regionId: 'philly', ids: ['p1'] }], named: ['philly'] });
      await click(button(el, 'Not there yet'));
      expect(el.textContent).not.toContain('I added its stops');
    });
  });

  it('"Not there yet", then Go Back from the summary: the check-in again', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    await click(goBack(el));
    expect(lastStep()).toBe('checkin');
    expect(el.textContent).toContain('Your first check-in');
    expect(button(el, 'Not there yet')).toBeTruthy();
  });

  it('hometown and "How did you hear": each goes back one screen, the saved hometown kept', async () => {
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    await click(button(el, 'Next'));
    expect(el.textContent).toContain(HOME_ASK);
    // An account has no sign-up: back to the summary.
    await click(goBack(el));
    expect(lastStep()).toBe('commit');
    expect(el.textContent).toContain('We built your Miami day around you.');
    await click(button(el, 'Next'));
    await pickCity(el, 'Lake Como');
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain(HOME_SAVED);
    // "I'll remember it" goes back to the question, the pick kept.
    expect([...goBack(el).parentElement.children].map((b) => b.textContent)).toEqual(['Go Back', 'Next \u{2192}']);
    await click(goBack(el));
    expect(el.textContent).toContain(HOME_ASK);
    expect(cityInput(el).value).toBe('Lake Como');
    expect(button(el, 'Finish').disabled).toBe(false);
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain(HOME_SAVED);
    await click(button(el, 'Next'));
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    const row = goBack(el).parentElement;
    expect([...row.children].map((b) => b.textContent)).toEqual(['Go Back', 'Skip']);
    await click(goBack(el));
    expect(lastStep()).toBe('home');
    expect(el.textContent).toContain(HOME_SAVED);
    expect(saved.homeCity).toHaveBeenCalledTimes(2);
    expect(saved.homeCity).toHaveBeenLastCalledWith('u', 'lake-como');
    expect(saved.heardFrom).not.toHaveBeenCalled();
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('a guest: the form goes back to the summary, as do the phone check and the tour\'s first tab; the photo goes back to the last tab; hometown back to the photo', async () => {
    const el = await renderFlow({ user: guest, isGuest: true, firstRunActive: true, profile: { onboardingSource: 'signup' }, phoneVerify: true });
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    await click(button(el, 'Next'));
    expect(el.textContent).toContain('SIGNUP FORM mode:signup');
    await click(goBack(el));
    expect(lastStep()).toBe('commit');
    await click(button(el, 'Next'));
    await click(button(el, 'CREATE ACCOUNT'));
    expect(el.textContent).toContain(PHONE_TITLE);
    // The phone check: the step before sign-up, and forward again it's
    // asked again (still no skip).
    expect([...goBack(el).parentElement.children].map((b) => b.textContent)).toEqual(['Go Back', 'Send code']);
    await click(goBack(el));
    expect(lastStep()).toBe('commit');
    expect(el.textContent).toContain('We built your Miami day around you.');
    await click(button(el, 'Next'));
    expect(el.textContent).toContain(PHONE_TITLE);
    await verifyPhone(el);
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    // The tour's first tab: the account is made, so the step before
    // sign-up; forward again, the tour from its first tab.
    expect([...goBack(el).parentElement.children].map((b) => b.textContent.replace(' \u{2192}', ''))).toEqual(['Go Back', 'Next tab']);
    await click(goBack(el));
    expect(lastStep()).toBe('commit');
    await click(button(el, 'Next'));
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain('Tab 1 of 5');
    expect(el.textContent).not.toContain('SIGNUP FORM');
    // On later tabs Go Back is the tab before.
    await click(button(el, 'Next tab'));
    await click(goBack(el));
    expect(el.textContent).toContain('Tab 1 of 5');
    for (let i = 0; i < 4; i += 1) await click(button(el, 'Next tab'));
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain('Start your journey now!');
    await click(goBack(el));
    expect(el.textContent).toContain('Tab 5 of 5: Profile');
    expect(saved.progress.mock.calls.at(-1)[1]).toMatchObject({ step: 'signup', signupPhase: 'tabs' });
    await click(button(el, 'Finish'));
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain('What city do you live in?');
    await click(goBack(el));
    expect(lastStep()).toBe('signup');
    expect(el.textContent).toContain('Start your journey now!');
    expect(el.textContent).not.toContain('SIGNUP FORM');
    expect(saved.end).not.toHaveBeenCalled();
  });
});

// The guard (owner, 2026-12-14): every onboarding step but the first has a
// Go Back that lands on the step before, and going back and forward keeps
// what was picked. Walked over flowSteps' own list, with the real planner,
// so a step added later without Go Back fails here.
describe('Onboarding: Go Back on every step (guard)', () => {
  // Steps where Go Back can't exist, each with its reason. Keep it empty.
  const NO_GO_BACK = [];
  const goBack = (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back');
  const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
  const until = async (ok) => {
    for (let i = 0; i < 100 && !ok(); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
  };
  const PLANNER_MOCKS = ['../components/planBuilder/PlanMap', '../lib/landmarkRatings', '../components/LocationAutocomplete', '../components/LandmarkThumb', '../lib/smartSearch'];
  // The start field's last props: Start Your Visit waits for a starting
  // point (owner, 2026-12-16). A home in Philadelphia: an answer, but not a
  // stop of the Miami trip, so the plan's stops stay the picks.
  const startField = { last: null };
  const giveStart = () => act(async () => startField.last?.onSelect({ primary: 'Home', lat: 39.9526, lng: -75.1652, how: 'tap' }));
  afterEach(() => {
    for (const m of PLANNER_MOCKS) vi.doUnmock(m);
    mounts.planner = 0;
    mounts.thumb = 0;
  });
  // The real planner, with its map, Google lines and address field stood in.
  async function renderReal(opts) {
    vi.doMock('../components/planBuilder/PlanMap', () => ({ default: ({ stops }) => <div className="plan-map">{stops.length} pins</div> }));
    vi.doMock('../lib/landmarkRatings', () => ({ LOOKUP_DELAY_MS: 0, RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 }, loadLandmarkRatings: async () => ({ google: null, googleNoRating: true }) }));
    vi.doMock('../components/LocationAutocomplete', () => ({
      default: (p) => {
        startField.last = p;
        return <input id={p.id} name={p.name} value={p.value} onChange={(e) => p.onChange(e.target.value)} />;
      },
    }));
    const el = await renderFlow({ ...opts, realPlanner: true });
    await settle();
    return el;
  }
  const pressed = (el) => [...el.querySelectorAll('.pb-cat[aria-pressed="true"]')].map((b) => b.textContent);
  const checked = (el) => [...el.querySelectorAll('.pb-pick-check[aria-checked="true"]')].map((b) => b.getAttribute('aria-label'));
  const planStops = (el) => [...el.querySelectorAll('.pb-stop')].map((li) => li.textContent);

  // One step forward from each step, keeping what's already picked.
  async function forward(el, id) {
    if (id === 'intro') await click(button(el, 'PITCH NEXT'));
    else if (id === 'city') await click([...el.querySelectorAll('.pb-city')].find((b) => b.textContent.includes('Miami')));
    else if (id === 'categories') {
      if (!pressed(el).length) await click(el.querySelector('.pb-cat'));
      await click(el.querySelector('.pb-next'));
    } else if (id === 'reflect') {
      if (!checked(el).length) for (const b of [...el.querySelectorAll('.pb-pick-check')].slice(0, 2)) await click(b);
      await click(el.querySelector('.pb-next'));
      await settle();
    } else if (id === 'route') {
      await giveStart();
      await click(button(el, 'Start Your Visit'));
    }
    else if (id === 'checkin') await click(button(el, 'Not there yet'));
    else if (id === 'commit') await click(button(el, 'Next'));
    else if (id === 'signup') {
      for (let i = 0; i < 40 && lastStep() === 'signup'; i += 1) {
        if (el.textContent.includes('SIGNUP FORM')) await click(button(el, 'CREATE ACCOUNT'));
        else if (button(el, 'Next tab')) await click(button(el, 'Next tab'));
        else if (button(el, 'Finish')) await click(button(el, 'Finish'));
        else await act(() => new Promise((r) => setTimeout(r, 10)));
      }
    } else if (id === 'home') {
      if (!el.textContent.includes(HOME_SAVED)) {
        if (!cityInput(el).value) await pickCity(el, 'Lake Como');
        await click(button(el, 'Finish'));
      }
      await click(button(el, 'Next'));
    }
    await settle();
  }

  it("walks every step of a guest's run: none on the first, every other one goes back to the step before and forward again", async () => {
    const { flowSteps } = await import('./officialOnboardingSteps');
    const steps = flowSteps({ withSignup: true });
    const el = await renderReal({ user: { uid: 'g', isAnonymous: true, email: null, emailVerified: false }, isGuest: true, firstRunActive: true, profile: { onboardingSource: 'signup' } });
    const seen = [];
    for (let i = 0; i < steps.length; i += 1) {
      const id = steps[i];
      if (i > 0) expect(lastStep(), `on ${id}`).toBe(id);
      await until(() => !!goBack(el) || i === 0);
      if (i === 0 || NO_GO_BACK.includes(id)) {
        expect(goBack(el), id).toBeUndefined();
      } else {
        expect(goBack(el), `Go Back on ${id}`).toBeTruthy();
        await click(goBack(el));
        await settle();
        expect(lastStep(), `Go Back from ${id}`).toBe(steps[i - 1]);
        await forward(el, steps[i - 1]);
        expect(lastStep(), `forward again to ${id}`).toBe(id);
      }
      seen.push(id);
      if (i < steps.length - 1) await forward(el, id);
    }
    expect(seen).toEqual(steps);
    expect(saved.end).not.toHaveBeenCalled();
  });

  it("the planner's city, categories, picks and start time survive Go Back to the pitch and from the check-in", async () => {
    const el = await renderReal({ profile: { onboardingSource: 'signup' }, isNew: true });
    await forward(el, 'intro');
    await forward(el, 'city');
    const cats = [...el.querySelectorAll('.pb-cat')];
    await click(cats[0]);
    await click(cats[1]);
    const pickedCats = pressed(el);
    expect(pickedCats).toHaveLength(2);
    await click(el.querySelector('.pb-next'));
    const boxes = [...el.querySelectorAll('.pb-pick-check')];
    await click(boxes[0]);
    await click(boxes[2]);
    const picks = checked(el);
    await click(el.querySelector('.pb-next'));
    await settle();
    const stops = planStops(el);
    expect(stops).toHaveLength(2);
    await giveStart();
    await click(button(el, 'Start Your Visit'));
    expect(lastStep()).toBe('checkin');
    // From the check-in: the plan as it was, the same stops at the same times.
    await click(goBack(el));
    await settle();
    expect(lastStep()).toBe('route');
    expect(planStops(el)).toEqual(stops);
    // All the way back to the pitch, then forward again.
    for (const to of ['reflect', 'categories', 'city', 'intro']) {
      await click(goBack(el));
      await settle();
      expect(lastStep()).toBe(to);
    }
    expect(el.textContent).toContain('PITCH SCREEN 3');
    await forward(el, 'intro');
    await forward(el, 'city');
    expect(pressed(el)).toEqual(pickedCats);
    await click(el.querySelector('.pb-next'));
    expect(checked(el)).toEqual(picks);
    await click(el.querySelector('.pb-next'));
    await settle();
    expect(planStops(el)).toEqual(stops);
    // "Start Your Visit" again: the same trip, the itinerary not doubled.
    await click(button(el, 'Start Your Visit'));
    expect(lastStep()).toBe('checkin');
    const ids = tripActions.setRegionSelection.mock.calls.map((c) => c[1]);
    expect(ids.at(-1)).toEqual(ids[0]);
  });
});

// The first itinerary celebration and bonus (owner, 2026-12-16): the server
// decides; the celebration shows over the check-in only when it answered
// paid or held within 1.5 s of "Start Your Visit", and once.
describe('Onboarding: the first itinerary celebration (real)', () => {
  const HEADLINE = 'Congratulations on making your first itinerary';
  const PAID = { ok: true, awarded: 100, held: false, already: false };
  const celebration = () => document.body.querySelector('[data-testid="first-itinerary-celebration"]');
  const settle = () => act(async () => {});
  // The first tap while the buttons fade in only skips; then "Not now".
  async function notNow() {
    const c = celebration();
    await click(c.querySelector('.fic-body'));
    await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Not now'));
  }
  afterEach(() => {
    bonusApi.claim.mockReset();
    bonusApi.claim.mockImplementation(async () => NOT_ELIGIBLE);
    localStorage.clear();
  });

  it('paid: celebrates with +100 points once the server says so, after the trip is saved; "Not now" goes on to the check-in', async () => {
    const order = [];
    saved.progress.mockImplementation(async (_uid, p) => {
      if (p.trip) order.push('save');
    });
    bonusApi.claim.mockImplementation(async () => {
      order.push('claim');
      return PAID;
    });
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await settle();
    expect(order.slice(0, 2)).toEqual(['save', 'claim']);
    const c = celebration();
    expect(c.querySelector('h1').textContent).toBe(HEADLINE);
    expect(c.querySelector('.fic-points').textContent).toBe('+100 points');
    expect([...c.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Share my trip', 'Not now']);
    expect(el.textContent).toContain('Your first check-in');
    await notNow();
    expect(celebration()).toBeNull();
    expect(el.textContent).toContain('Your first check-in');
    expect(bonusApi.claim).toHaveBeenCalledTimes(1);
    // The next save says the server answered, so a restart doesn't ask again.
    await click(button(el, 'Not there yet'));
    expect(saved.progress.mock.calls.at(-1)[1]).toMatchObject({ firstItineraryClaimed: true });
    saved.progress.mockImplementation(async () => {});
  });

  it('held until the email is verified: still celebrates, and says the points wait for the email', async () => {
    bonusApi.claim.mockImplementation(async () => ({ ok: true, awarded: 0, held: true, holdReason: 'unverified', already: false }));
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await settle();
    const c = celebration();
    expect(c.querySelector('h1').textContent).toBe(HEADLINE);
    expect(c.textContent).toContain("Your 100 points are waiting for you. They're yours once you verify your email.");
  });

  it('Go Back and "Start Your Visit" again never replays it or asks again', async () => {
    bonusApi.claim.mockImplementation(async () => PAID);
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await settle();
    await notNow();
    await click([...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back'));
    await click(button(el, 'Start Your Visit'));
    await settle();
    expect(celebration()).toBeNull();
    expect(bonusApi.claim).toHaveBeenCalledTimes(1);
  });

  it("no celebration for 'already', 'not-eligible' or no answer; no answer asks again on the next start", async () => {
    for (const answer of [{ ok: true, awarded: 0, held: false, already: true }, NOT_ELIGIBLE]) {
      bonusApi.claim.mockImplementation(async () => answer);
      const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
      await toCheckin(el);
      await settle();
      expect(celebration()).toBeNull();
      act(() => root.unmount());
      root = null;
      container.remove();
      vi.resetModules();
    }
    bonusApi.claim.mockReset();
    bonusApi.claim.mockImplementation(async () => null);
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await settle();
    expect(celebration()).toBeNull();
    await click([...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back'));
    await click(button(el, 'Start Your Visit'));
    await settle();
    expect(bonusApi.claim).toHaveBeenCalledTimes(2);
  });

  it('an answer later than 1.5 s pays but shows no celebration', async () => {
    bonusApi.claim.mockImplementation(() => new Promise((r) => setTimeout(() => r(PAID), 1600)));
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await act(() => new Promise((r) => setTimeout(r, 1700)));
    expect(celebration()).toBeNull();
    expect(bonusApi.claim).toHaveBeenCalledTimes(1);
  });

  it('a restart after the server answered never asks or celebrates again', async () => {
    bonusApi.claim.mockImplementation(async () => PAID);
    const progress = { version: ONBOARDING_VERSION, step: 'route', trip: TRIP, firstItineraryClaimed: true };
    const el = await renderFlow({ profile: { onboardingSource: 'signup', onboardingProgress: progress }, isNew: true });
    await click(button(el, 'Start Your Visit'));
    await settle();
    expect(celebration()).toBeNull();
    expect(bonusApi.claim).not.toHaveBeenCalled();
  });

  it('a restart before the server answered asks it again on entry, without the celebration', async () => {
    bonusApi.claim.mockImplementation(async () => PAID);
    const progress = { version: ONBOARDING_VERSION, step: 'checkin', trip: TRIP };
    await renderFlow({ profile: { onboardingSource: 'signup', onboardingProgress: progress }, isNew: true });
    await settle();
    expect(celebration()).toBeNull();
    expect(bonusApi.claim).toHaveBeenCalledTimes(1);
  });

  it('a guest (held): the points wait for sign-up', async () => {
    bonusApi.claim.mockImplementation(async () => ({ ok: true, awarded: 0, held: true, already: false }));
    const el = await renderFlow({ user: { uid: 'g', isAnonymous: true, email: null, emailVerified: false }, isGuest: true, firstRunActive: true, profile: { onboardingSource: 'signup' } });
    await toCheckin(el);
    await settle();
    const c = celebration();
    expect(c.querySelector('h1').textContent).toBe(HEADLINE);
    expect(c.textContent).toContain("Your 100 points are waiting for you. They're yours once you sign up.");
  });

  it('finishing waits for the answer before deleting the saved trip', async () => {
    let answer;
    bonusApi.claim.mockImplementation(() => new Promise((r) => (answer = r)));
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    // The X on the check-in ends onboarding.
    await click(el.querySelector('.oof-top button[aria-label="Close"]'));
    await settle();
    expect(saved.end).not.toHaveBeenCalled();
    await act(async () => answer(PAID));
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: true });
  });

  it('no last word by then: the trip is kept for the bonus and the next launch asks again', async () => {
    bonusApi.claim.mockImplementation(async () => null);
    const el = await renderFlow({ profile: { onboardingSource: 'signup' }, isNew: true });
    await toCheckin(el);
    await settle();
    await click(el.querySelector('.oof-top button[aria-label="Close"]'));
    await settle();
    // One more ask before ending, then the stops are kept.
    expect(bonusApi.claim).toHaveBeenCalledTimes(2);
    expect(saved.end).toHaveBeenCalledWith('u', { complete: true, isNew: true, keepBonusTrip: expect.objectContaining({ stops: TRIP.stops }) });
    expect(localStorage.getItem('landmarkhunters.firstItineraryPending.u')).toBe('1');
  });
});
