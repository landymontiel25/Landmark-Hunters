// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { buildDay, cityById, cityCategories, CITIES } from './officialOnboardingSteps';
import { PITCHES, pitchFor } from './officialOnboardingPitches';
import { ALL_LANDMARKS } from '../data/regions';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
  review.mockClear();
  firestoreWrites.mockClear();
  document.body.style.overflow = '';
  document.querySelectorAll('.oof-full').forEach((n) => n.remove());
  document.querySelectorAll('.fic').forEach((n) => n.remove());
});

// Apple's review prompt: the web answer by default, set per test.
const review = vi.fn(async () => ({ shown: false, reason: 'web' }));
// Google's cities for the hometown search (the /api/places-autocomplete proxy).
const googleCities = vi.fn(async () => []);
const firestoreWrites = vi.fn();
const plannerProps = vi.fn();

// The planner's trip ("Start Your Visit"), two stops in Miami.
const TRIP = {
  cityId: 'miami',
  regionId: 'miami',
  cityLabel: 'Miami',
  name: 'Your First Trip · Miami',
  categoryIds: ['food'],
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

// The planner (its own tests: components/planBuilder) as a stand-in that
// reports its screens and starts the visit.
const PLAN_IDS = ['city', 'categories', 'pick', 'plan'];
function FakePlanBuilder(props) {
  const { mode, onStart } = props;
  plannerProps(props);
  const onStepChange = (id) => {
    props.onStepChange?.(id);
    props.onStateChange?.({ step: PLAN_IDS.indexOf(id) });
  };
  // Opened again with its kept choices (initialState), on the step it was
  // left on, like the real one.
  useEffect(() => {
    onStepChange(props.initialState ? PLAN_IDS[props.initialState.step] : props.initialCityId ? 'categories' : 'city');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fake-planner">
      <p>PLANNER mode:{mode}</p>
      {['city', 'categories', 'pick', 'plan'].map((id) => (
        <button key={id} type="button" onClick={() => onStepChange(id)}>
          PLAN {id}
        </button>
      ))}
      <button type="button" onClick={() => onStart(TRIP)}>
        Start Your Visit
      </button>
      {props.onClose && (
        <button type="button" onClick={props.onClose}>
          Close planner
        </button>
      )}
      {/* The real builder's Go Back on its city step (its own tests). */}
      {props.onGoBack && (
        <button type="button" onClick={props.onGoBack}>
          PLANNER GO BACK
        </button>
      )}
    </div>
  );
}

async function render({ planner = true, firstStopMap = null } = {}) {
  vi.doMock('../lib/appReview', () => ({ requestAppReview: (...a) => review(...a) }));
  vi.doMock('../lib/places', () => ({ searchPlaces: (...a) => googleCities(...a), getPlaceDetails: vi.fn(), makeSessionToken: () => 'session' }));
  vi.doMock('./tutorialTabScreens', () => ({ TAB_SCREENS: {} }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u', email: 'a@b.c' } }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, loading: false }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: (m) => `${Math.round(m)} m` }));
  vi.doMock('../lib/onboardingRanks', () => ({ firstWinRanks: async () => ({ city: 2, global: 17 }) }));
  vi.doMock('../components/OnboardingFirstStopMap', firstStopMap || (() => ({ default: ({ stops }) => <div className="first-stop-map">{stops.length} stops</div> })));
  // The lab never checks in for real or saves a trip: these throw if it tries.
  vi.doMock('../lib/useCheckIn', () => ({
    useCheckIn: () => {
      throw new Error('the lab must not use the real check-in');
    },
  }));
  vi.doMock('../lib/TripContext', () => ({
    useTrip: () => {
      throw new Error('the lab must not save a trip');
    },
  }));
  vi.doMock('firebase/firestore', async (orig) => {
    const real = await orig();
    const spy = (name) => (...a) => (firestoreWrites(name, ...a), Promise.resolve());
    return { ...real, setDoc: spy('setDoc'), addDoc: spy('addDoc'), updateDoc: spy('updateDoc'), writeBatch: () => ({ set: spy('batch.set'), update: spy('batch.update'), commit: async () => {} }) };
  });
  if (planner) vi.doMock('../components/planBuilder/PlanBuilder', () => ({ default: FakePlanBuilder }));
  const { default: OfficialOnboardingLab } = await import('./OfficialOnboardingLab.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <MemoryRouter initialEntries={['/test']}>
        <OfficialOnboardingLab />
      </MemoryRouter>
    );
  });
  return container;
}

const click = (el) => act(async () => el.click());
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const bubbles = (el) => [...el.querySelectorAll('.mapr-bubble')].map((b) => b.textContent).join(' ');
const maprLines = (el) => [...el.querySelectorAll('.nl-mapr')].map((b) => b.textContent).join(' ');
// The flow's own Next (not the controls' "Next step").
const next = (el) => [...el.querySelectorAll('button')].find((b) => /^Next( \u{2192})?$/u.test(b.textContent.trim()));
const stepButton = (el, label) => [...el.querySelectorAll('.lab-step')].find((b) => b.textContent === label);
const doneCard = (el) => el.querySelector('.oof-done');
// Mapr Pro's screens after "How did you hear": on through each, then the
// controls' Next step to the end card (the lab's plans buy nothing).
const trialScreen = (el) => el.querySelector('.mz-trial');
async function throughPro(el) {
  expect(trialScreen(el)).toBeTruthy();
  await click(button(el, 'Continue'));
  await click(button(el, 'Enable notifications'));
  expect(el.querySelector('.mz-paywall')).toBeTruthy();
  await click(button(el, 'Next step'));
}
// The hometown step's city search and its Mapr replies.
const HOME_ASK = "One last thing. What city do you live in? I'll have a few gems for you to explore when you get back.";
const HOME_SUPPORTED = "Your city's already in Landmark Hunters! Head home and I'll line up places near you that fit your taste perfectly!";
const HOME_REQUESTED = "Your city isn't in Landmark Hunters yet but we're adding new cities all the time. We'll let you know when yours arrives!";
const cityInput = (el) => el.querySelector('input[role="combobox"]');
const cityOption = (el, text) => [...el.querySelectorAll('[role="option"]')].find((o) => o.querySelector('.cs-option-name').textContent === text);
async function pickCity(el, text) {
  await act(async () => cityInput(el).focus());
  await click(cityOption(el, text));
}
async function typeCity(el, text) {
  await act(async () => cityInput(el).focus());
  await act(async () => {
    const input = cityInput(el);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(() => new Promise((r) => setTimeout(r, 350)));
}
const pitchNext = (el) => [...el.querySelectorAll('button')].find((b) => /^(Next|Let's build my day) \u{2192}$/u.test(b.textContent.trim()));

// Through the pitch and the planner to the first check-in.
async function toCheckin(el) {
  for (let i = 0; i < 3; i += 1) await click(pitchNext(el));
  await click(button(el, 'PLAN categories'));
  await click(button(el, 'PLAN pick'));
  await click(button(el, 'PLAN plan'));
  await click(button(el, 'Start Your Visit'));
}

describe('Official Onboarding (Test tab)', () => {
  // The first itinerary celebration (2026-12-16): the lab shows it, once a
  // run, and awards nothing (no ledger read, no server call, no write).
  it('shows the first itinerary celebration once a run, awarding nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      throw new Error('the lab must not call the server');
    });
    const claim = vi.fn();
    vi.doMock('../lib/firstItineraryBonus', async (orig) => ({ ...(await orig()), claimFirstItineraryBonus: claim }));
    try {
      const el = await render();
      await toCheckin(el);
      const c = [...document.querySelectorAll('[data-testid="first-itinerary-celebration"]')].at(-1);
      expect(c.querySelector('h1').textContent).toBe('Congratulations on making your first itinerary');
      expect(c.querySelector('.fic-points').textContent).toBe('+100 points');
      expect(c.textContent).toContain("This is a test run, so nothing's awarded here.");
      // The first tap while the buttons fade in only skips the animation.
      await click(c.querySelector('.fic-body'));
      await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Share my trip'));
      await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Continue'));
      expect(document.querySelector('[data-testid="first-itinerary-celebration"]')).toBeNull();
      expect(el.textContent).toContain('Your first check-in');
      expect(claim).not.toHaveBeenCalled();
      // Nothing to the bonus endpoint (the lab's map tiles and photos may load).
      expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes('first-itinerary-bonus'))).toEqual([]);
      expect(firestoreWrites).not.toHaveBeenCalled();
      // Go Back to the plan and start again: not twice in a run.
      await click([...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back'));
      await click(button(el, 'Start Your Visit'));
      expect(document.querySelector('[data-testid="first-itinerary-celebration"]')).toBeNull();
    } finally {
      fetchSpy.mockRestore();
      vi.doUnmock('../lib/firstItineraryBonus');
    }
  });

  it("lists the owner's 10 steps and Mapr Pro's 3 in order, with the shared controls", async () => {
    const el = await render();
    expect([...el.querySelectorAll('.lab-step')].map((b) => b.textContent)).toEqual([
      '1. Problem + solution',
      '2. City',
      '3. Categories',
      '4. Pick landmarks',
      '5. Your First Trip',
      '6. First check-in',
      '7. Summary',
      '8. Sign up',
      '9. Hometown',
      '10. How did you hear',
      '11. Free trial',
      '12. Trial reminder',
      '13. Mapr Pro plans',
    ]);
    expect(el.textContent).toContain('Nothing here is saved');
    for (const b of ['Restart', 'Back', 'Next step', 'Full screen']) expect(button(el, b)).toBeTruthy();
    expect(el.textContent).toContain("Pretend I'm at the place");
    // Mapr's face is the logo in a squircle, no brain anywhere (owner, 2026-11-14).
    expect(el.querySelector('.mapr-bubble-face .mapr-tab-icon img').getAttribute('src')).toBe('/logo.png');
    expect(el.textContent).not.toContain('\u{1F9E0}');
  });

  // The logo over every step, as in the real flow (owner, 2026-12-11): the
  // owner's wordmark file (2026-12-16), once, at the top of the step.
  it('shows the Landmark Hunters logo at the top of every step, the end card too, and not on the map preview', async () => {
    const el = await render();
    const logo = () => el.querySelectorAll('.oo-logo');
    for (const b of [...el.querySelectorAll('.lab-step')]) {
      await click(b);
      expect(logo()).toHaveLength(1);
      const box = el.querySelector('.oo-fit-box');
      expect(box.firstElementChild.classList.contains('oo-logo')).toBe(true);
      // The light file and its dark twin; the theme shows one.
      const imgs = logo()[0].querySelectorAll('img');
      expect(imgs).toHaveLength(2);
      expect(imgs[0].getAttribute('src')).toBe('/brand/landmark-hunters-logo.png');
      expect(imgs[1].getAttribute('src')).toBe('/brand/landmark-hunters-logo-dark.png');
      expect(logo()[0].textContent).toBe('');
      expect(logo()[0].getAttribute('aria-hidden')).toBe('true');
    }
    await click(button(el, 'Next step'));
    expect(doneCard(el)).not.toBeNull();
    expect(logo()).toHaveLength(1);
    await click(button(el, 'See the map'));
    expect(logo()).toHaveLength(0);
  });

  it('Act 1 Scene 1 is the problem, the confused traveler photo (owner, 2026-12-07)', async () => {
    const el = await render();
    expect(bubbles(el)).toBe('Does this sound like you? You land somewhere new and waste hours figuring out where to go, and still end up at the tourist traps.');
    expect(el.querySelector('img.oo-intro-img.photo').getAttribute('src')).toBe('/onboarding/onboarding-confused-traveler.jpg');
    expect(el.querySelector('.tbay')).toBeNull();
  });

  it('Act 1 Scene 2 is the vector "A trip built around you", not the old infographic image (owner, 2026-12-03)', async () => {
    const el = await render();
    await click([...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Next \u{2192}'));
    const art = el.querySelector('.tbay');
    expect(art).toBeTruthy();
    expect(art.getAttribute('role')).toBe('img');
    expect(art.getAttribute('aria-label')).toContain('A trip built around you');
    expect(art.querySelector('.tbay-title').textContent).toBe('A trip built around you');
    expect([...art.querySelectorAll('.tbay-input-label')].map((n) => n.textContent)).toEqual(['Your interests', 'Your time', 'Your adventure']);
    expect(art.querySelectorAll('.tbay-icon')).toHaveLength(3);
    expect(art.querySelector('.tbay-mapr').textContent).toBe('Mapr');
    expect(art.querySelector('.tbay-mapr-pin text').textContent).toBe('LH');
    expect(art.querySelector('.tbay-route')).toBeTruthy();
    expect(art.querySelectorAll('.tbay-stop')).toHaveLength(3);
    expect(art.querySelector('.tbay-caption').textContent).toBe('Your personalized itinerary');
    // Top to bottom, as in the owner's reference.
    const order = ['.tbay-title', '.tbay-inputs', '.tbay-connect', '.tbay-mapr-pin', '.tbay-mapr', '.tbay-arrow', '.tbay-map', '.tbay-caption'].map((s) => art.querySelector(s));
    for (let k = 1; k < order.length; k += 1) expect(order[k - 1].compareDocumentPosition(order[k]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The raster infographic is gone; Mapr's words and the Next button stay.
    expect(el.querySelector('img[src*="onboarding-infographic"]')).toBeNull();
    expect(el.querySelector('.oo-intro-img')).toBeNull();
    expect(bubbles(el)).toContain("Hi, I'm Mapr, your personal travel planner and guide.");
    expect([...el.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Next \u{2192}')).toBe(true);
  });

  it('Act 1 screen 3 shows exactly one you-are-here dot, and the place pins are not location dots (owner, 2026-12-03)', async () => {
    const el = await render();
    const next = () => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Next \u{2192}');
    await click(next());
    await click(next());
    expect(bubbles(el)).toBe("We'll build your day from what you like. Tell me what you're into and we'll line up the places.");
    const map = el.querySelector('.oo-intro-map .intro-map.leaflet-container');
    expect(map).toBeTruthy();
    // One iOS blue dot with its white ring and halo, no more.
    const you = map.querySelectorAll('.oo-you-are-here');
    expect(you).toHaveLength(1);
    // The same four-stop day as the real pitch, numbered 1 to 4.
    expect([...map.querySelectorAll('.intro-map-pin-num')].map((n) => n.textContent)).toEqual(['1', '2', '3', '4']);
    expect(you[0].querySelector('.oo-you-are-here-dot')).toBeTruthy();
    expect(you[0].querySelector('.oo-you-are-here-halo')).toBeTruthy();
    // Its own class, not Leaflet's white-square leaflet-div-icon.
    expect(you[0].classList.contains('leaflet-div-icon')).toBe(false);
    // The city's other places: neutral gray, no white ring, never the blue.
    const pins = [...map.querySelectorAll('path.intro-map-other')];
    expect(pins.length).toBeGreaterThan(0);
    for (const p of pins) {
      expect(p.getAttribute('fill').toLowerCase()).not.toMatch(/#0a84ff|#007aff/);
      expect(p.getAttribute('stroke').toLowerCase()).not.toMatch(/#fff\b|#ffffff|white/);
      // Not tappable: Leaflet leaves leaflet-interactive off.
      expect(p.classList.contains('leaflet-interactive')).toBe(false);
    }
  });


  it('runs the real flow in lab mode: the planner is steps 2 to 5, and "Start Your Visit" saves nothing', async () => {
    const el = await render();
    for (let i = 0; i < 3; i += 1) await click(pitchNext(el));
    expect(el.textContent).toContain('PLANNER mode:lab');
    expect(stepButton(el, '2. City').classList.contains('active')).toBe(true);
    await click(button(el, 'PLAN categories'));
    expect(stepButton(el, '3. Categories').classList.contains('active')).toBe(true);
    await click(button(el, 'PLAN pick'));
    expect(stepButton(el, '4. Pick landmarks').classList.contains('active')).toBe(true);
    await click(button(el, 'PLAN plan'));
    expect(stepButton(el, '5. Your First Trip').classList.contains('active')).toBe(true);
    await click(button(el, 'Start Your Visit'));
    expect(stepButton(el, '6. First check-in').classList.contains('active')).toBe(true);
    expect(el.textContent).toContain('Start Your Visit: Your First Trip · Miami, 2 stops (not saved)');
    expect(firestoreWrites).not.toHaveBeenCalled();
  });

  // Offline after load (owner, 2026-12-16): a piece that can't download
  // used to unmount the whole flow and trap the user. Now it says so in its
  // own place, with "Try again", and everything else stays.
  it('a map that fails to download shows "Try again" in its place, keeps the flow on the step, and Try again loads it', async () => {
    const net = { down: true };
    const el = await render({
      firstStopMap: () => {
        if (net.down) throw new Error('Failed to fetch dynamically imported module');
        return { default: ({ stops }) => <div className="first-stop-map">{stops.length} stops</div> };
      },
    });
    await toCheckin(el);
    const failed = () => el.querySelector('.oof-map.oo-load-error');
    for (let i = 0; i < 300 && !failed(); i += 1) await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(failed()).not.toBeNull();
    expect(failed().getAttribute('role')).toBe('alert');
    expect(failed().textContent).toContain("This part didn't load. Check your connection, then try again.");
    // The step is all still there, and works.
    expect(el.querySelector('.oof-title').textContent).toBe('Your first check-in');
    expect(stepButton(el, '6. First check-in').classList.contains('active')).toBe(true);
    expect(button(el, 'Not there yet')).toBeTruthy();
    expect(el.querySelector('.first-stop-map')).toBeNull();

    net.down = false;
    await click(button(el, 'Try again'));
    for (let i = 0; i < 100 && !el.querySelector('.first-stop-map'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.querySelector('.first-stop-map').textContent).toBe('2 stops');
    expect(failed()).toBeNull();
    expect(el.querySelector('.oof-title').textContent).toBe('Your first check-in');
  }, 15000);

  it('walks the whole flow with a pretend check-in: +100, ranks, the review ask, the summary, sign-up, hometown, heard, Done', async () => {
    const el = await render();
    await click(el.querySelector('.fr-toggle input'));
    await toCheckin(el);
    expect(el.querySelector('.first-stop-map').textContent).toBe('2 stops');
    // Mapr's line stays put (owner, 2026-12-16); "You're at" is the
    // check-in's own line under the button.
    expect(maprLines(el)).toContain('Head to Stop A.');
    expect(el.querySelector('.oof-checkin-why').textContent).toBe("You're at Stop A. Check in now.");
    // No Always location anywhere: no primer, no pretend iOS dialogs.
    expect(el.textContent).not.toMatch(/\bAlways\b|Allow While Using App|Keep Only While Using/);
    await click(button(el, 'Check in'));
    expect(el.textContent).toContain('Checked In!');
    expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
    await act(async () => {});
    expect(el.querySelector('.oof-ranks').textContent).toContain('#2');
    expect(el.querySelector('.oof-ranks').textContent).toContain('#17');
    await click(button(el, 'Compete on the Leaderboard'));
    expect(maprLines(el)).toContain('would you leave a review?');
    expect(el.textContent).not.toMatch(/five[- ]stars?|5[- ]stars?/i);
    await click(button(el, 'Leave a review'));
    expect(review).toHaveBeenCalledOnce();
    // In a browser there's no system prompt: the lab says what would happen.
    expect(maprLines(el)).toContain('Thank you. That really helps.');
    expect(el.querySelector('.oof-note').textContent).toBe("On iPhone, this opens Apple's own review prompt right here. A preview can't show it, and Apple decides when it appears.");
    await click(next(el));

    expect(el.querySelector('.oof-title').textContent).toBe('Your First Trip · Miami');
    expect(maprLines(el)).toBe('We built your Miami day around you.');
    await click(next(el));

    // Sign-up (pretend) comes right after the summary.
    expect(stepButton(el, '8. Sign up').classList.contains('active')).toBe(true);
    // The pretend sign-up form loads on its own (Test tab only).
    for (let i = 0; i < 50 && !button(el, 'Sign up with Google'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    // Sign-up as it was (owner, 2026-12-06: kept as is).
    expect(bubbles(el)).toContain('Save your 100 points + your day. It takes 20 seconds.');
    // Every time, in bold, not caps (owner, 2026-12-03).
    expect(bubbles(el)).toContain("Every time you're at a place, tap it on the map and choose an option: check in, rate, or save. Every time. That's how I learn what you like.");
    expect([...el.querySelectorAll('strong.oo-every')].map((b) => b.textContent)).toEqual(['Every time', 'Every time']);
    expect(el.textContent).not.toContain('EVERY TIME');
    // The back-home note is gone (owner, 2026-12-07).
    expect(el.textContent).not.toMatch(/back[- ]home/i);
    const buttons = [...el.querySelectorAll('button')].map((b) => b.textContent);
    expect(buttons.findIndex((t) => t.includes('Sign up with Google'))).toBeLessThan(buttons.findIndex((t) => t.includes('Create Account')));
    await click(button(el, 'Sign up with Google'));
    // Every tab in the bar (owner, 2026-11-14).
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain('Tab 1 of 5: Map');
    // The pretend sign-up has no phone step: the real flow's "Verify your
    // number" never shows in the lab.
    expect(el.querySelector('.pv')).toBeNull();
    expect(el.textContent).not.toContain('Verify your number');
    expect([...el.querySelectorAll('.tut-nav-item')].map((b) => b.textContent)).toEqual(['\u{1F310}Map', '\u{1F4CD}Landmarks', 'Mapr', '\u{1F5FA}\u{FE0F}Itinerary', '\u{1F3C6}Profile']);
    expect(el.querySelector('.tut-nav .mapr-tab-icon img')).toBeTruthy();
    expect(el.textContent).toContain('Try it: tap a pin.');
    // No inbox line: no verification email is sent.
    expect(el.textContent).not.toMatch(/verify|inbox/i);
    // No Back on the first tab: sign-up can't be undone.
    expect(el.querySelector('button.tut-back')).toBeNull();
    for (let i = 0; i < 4; i += 1) await click(button(el, 'Next tab'));
    // The pretend check-in's 100 points count (owner, 2026-12-07).
    expect(bubbles(el)).toBe("Your points, streaks and check-ins live here. You're at 100 already.");
    await click(button(el, 'Finish'));
    // The closing line, exactly (owner, 2026-12-03).
    expect(bubbles(el)).toBe('Start your journey now!');
    expect(el.querySelector('.oo-hook-photo img').getAttribute('src')).toBe('/onboarding/onboarding-see-you-tomorrow.jpg');
    await click(button(el, 'Finish'));
    // Onboarding's hometown line: no promise to remember it, and the lab
    // saves nothing, so it never says it will.
    expect(bubbles(el)).toBe(HOME_ASK);
    expect(button(el, 'Finish').disabled).toBe(true);
    await pickCity(el, 'Miami');
    // The lab still shows Mapr's reply; it just saves nothing.
    expect(el.textContent).toContain(HOME_SUPPORTED);
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    expect(el.textContent).not.toMatch(/remember/i);
    expect(el.textContent).toContain('Hometown: Miami (not saved)');
    await click(button(el, 'Facebook'));
    await throughPro(el);

    const done = doneCard(el);
    // Still no phone step anywhere, start to end.
    expect(el.querySelector('.pv')).toBeNull();
    expect(el.textContent).not.toContain('Verify your number');
    expect(done.querySelector('.oof-title').textContent).toBe('Done');
    expect(done.textContent).toContain("You're all set. Start your journey now!");
    expect(done.textContent).toContain('Trip: Your First Trip · Miami');
    expect(done.textContent).toContain('First check-in: Stop A, +100 (pretend)');
    expect(done.textContent).toContain('Hometown: Miami');
    expect(done.textContent).toContain('Heard about us: Facebook');
    expect(done.textContent).toContain("Next, the map with the Itinerary tab's coach. Nothing here was saved.");
    expect(done.textContent).not.toContain('Then the map');
    expect(button(done, 'See the map')).toBeTruthy();
    expect(button(done, 'Restart')).toBeTruthy();
    expect(el.textContent).toContain('What happened');
    // No em dash anywhere in Official Onboarding (owner, 2026-11-14).
    expect(el.textContent).not.toContain('—');
    expect(firestoreWrites).not.toHaveBeenCalled();
  });

  it("in the iOS app, Leave a review opens Apple's prompt and moves on, with no preview note", async () => {
    review.mockImplementationOnce(async () => ({ shown: true }));
    const el = await render();
    await click(el.querySelector('.fr-toggle input'));
    await toCheckin(el);
    await click(button(el, 'Check in'));
    await click(button(el, 'Compete on the Leaderboard'));
    await click(button(el, 'Leave a review'));
    expect(review).toHaveBeenCalledOnce();
    expect(el.querySelector('.oof-note')).toBeNull();
    expect(stepButton(el, '7. Summary').classList.contains('active')).toBe(true);
  });

  it('"Not now" skips the review ask without asking Apple', async () => {
    const el = await render();
    await click(el.querySelector('.fr-toggle input'));
    await toCheckin(el);
    await click(button(el, 'Check in'));
    await click(button(el, 'Compete on the Leaderboard'));
    await click(button(el, 'Not now'));
    expect(review).not.toHaveBeenCalled();
    expect(stepButton(el, '7. Summary').classList.contains('active')).toBe(true);
  });

  it("not at the place: no check-in button, and \"Not there yet\" doesn't block", async () => {
    const el = await render();
    await toCheckin(el);
    expect(maprLines(el)).toContain("Head to Stop A. When you're there, check in and you'll earn your first 100 points!");
    expect(button(el, 'Check in')).toBeFalsy();
    await click(button(el, 'Not there yet'));
    expect(stepButton(el, '7. Summary').classList.contains('active')).toBe(true);
    expect(el.textContent).toContain('Not there yet; Stop A waits in the trip');
  });

  it('jumping past the planner uses a sample trip; jumping into it starts the planner again', async () => {
    const el = await render();
    await click(stepButton(el, '4. Pick landmarks'));
    expect(el.textContent).toContain('PLANNER mode:lab');
    await click(stepButton(el, '9. Hometown'));
    expect(el.textContent).toContain('What city do you live in?');
    // Required: Finish stays off until a city is picked, and there's no Skip.
    expect(button(el, 'Finish').disabled).toBe(true);
    expect(button(el, 'Skip')).toBeFalsy();
    // While it's off, the reason sits right above it (owner, 2026-12-16).
    expect(el.querySelector('#oo-home-why').textContent).toBe('Pick your city to finish.');
    expect(button(el, 'Finish').getAttribute('aria-describedby')).toBe('oo-home-why');
    await pickCity(el, 'Lake Como');
    expect(button(el, 'Finish').disabled).toBe(false);
    expect(el.querySelector('#oo-home-why').textContent).toBe('');
  });

  it("hometown in the lab: a city that isn't in the app shows its reply, saves nothing and moves on", async () => {
    googleCities.mockImplementation(async () => [{ placeId: 'p-austin', primary: 'Austin', secondary: 'TX, USA' }]);
    try {
      const el = await render();
      await click(stepButton(el, '9. Hometown'));
      await typeCity(el, 'Austin');
      await click(cityOption(el, 'Austin'));
      expect(el.textContent).toContain(HOME_REQUESTED);
      expect(el.textContent).not.toContain(HOME_SUPPORTED);
      await click(button(el, 'Finish'));
      expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
      expect(el.textContent).toContain('Hometown request: Austin, TX, USA (not saved)');
      expect(firestoreWrites).not.toHaveBeenCalled();
    } finally {
      googleCities.mockReset();
      googleCities.mockImplementation(async () => []);
    }
  });

  it('signing up with email in the lab goes straight to the tab tour, with no inbox line', async () => {
    const el = await render();
    await click(stepButton(el, '8. Sign up'));
    for (let i = 0; i < 50 && !button(el, 'Create Account'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    const type = async (sel, value) =>
      act(async () => {
        const input = el.querySelector(sel);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await type('#lab-name', 'Ana');
    await type('#lab-email', 'ana@example.com');
    await type('#lab-password', 'secret123');
    await click(el.querySelector('.lab-age input'));
    await act(async () => el.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.textContent).toContain('Tab 1 of 5: Map');
    // Signed up with email: straight on, no inbox line or verify step.
    expect(el.textContent).not.toMatch(/verify|inbox/i);
  });

  it('Restart goes back to the pitch and clears the log', async () => {
    const el = await render();
    await click(stepButton(el, '10. How did you hear'));
    expect(el.textContent).toContain('What happened');
    await click(button(el, 'Restart'));
    expect(stepButton(el, '1. Problem + solution').classList.contains('active')).toBe(true);
    expect(el.textContent).not.toContain('What happened');
  });

  it('"Full screen" shows the flow alone above everything; Exit and Escape close it, keeping the step; Restart works there', async () => {
    const el = await render();
    await click(stepButton(el, '9. Hometown'));
    await click(button(el, 'Full screen'));
    const overlay = document.body.querySelector(':scope > .oof-full');
    expect(overlay).toBeTruthy();
    expect(overlay.getAttribute('role')).toBe('dialog');
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    expect(el.contains(overlay)).toBe(false);
    expect(overlay.textContent).toContain('What city do you live in?');
    expect(document.body.style.overflow).toBe('hidden');
    const exit = [...overlay.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Exit full screen');
    expect(exit.textContent).toBe('Exit');
    expect(exit.classList.contains('oof-full-btn')).toBe(true);
    expect(document.activeElement).toBe(exit);
    await click(exit);
    expect(document.body.querySelector(':scope > .oof-full')).toBeNull();
    expect(el.textContent).toContain('What city do you live in?');
    expect(document.body.style.overflow).toBe('');
    // Escape closes it too.
    await click(button(el, 'Full screen'));
    expect(document.body.querySelector(':scope > .oof-full')).toBeTruthy();
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(document.body.querySelector(':scope > .oof-full')).toBeNull();
    // Restart inside full screen goes back to the pitch, still full screen.
    await click(button(el, 'Full screen'));
    const full = document.body.querySelector(':scope > .oof-full');
    await click([...full.querySelectorAll('button')].find((b) => b.textContent.includes('Restart')));
    expect(document.body.querySelector(':scope > .oof-full')).toBeTruthy();
    expect(full.textContent).toContain('Does this sound like you?');
  });

  it("Full screen hides the iPhone's status bar like the real route, and Exit brings it back", async () => {
    const holds = [];
    vi.doMock('../lib/statusBarHold', () => ({ useHideStatusBar: (active) => holds.push(active) }));
    const el = await render();
    // Inline, the Test tab's header shows: the bar stays.
    expect(holds.at(-1)).toBe(false);
    await click(button(el, 'Full screen'));
    expect(holds.at(-1)).toBe(true);
    const full = document.body.querySelector(':scope > .oof-full');
    await click([...full.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Exit full screen'));
    expect(holds.at(-1)).toBe(false);
    vi.doUnmock('../lib/statusBarHold');
  });

  it('the full-screen overlay sits above the tab bar, with 44 pt controls', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/screens/OfficialOnboardingFlow.css', 'utf8');
    const rule = css.match(/\.oof-full \{[^}]*\}/)[0];
    expect(rule).toMatch(/position: fixed/);
    expect(rule).toMatch(/inset: 0/);
    expect(Number(rule.match(/z-index: (\d+)/)[1])).toBeGreaterThanOrEqual(10000);
    const btn = css.match(/\.oof-full-btn \{[^}]*\}/)[0];
    expect(btn).toMatch(/min-width: 44px/);
    expect(btn).toMatch(/min-height: 44px/);
  });

  // Nothing in this simulation shows the Hometown Transition, and nothing
  // mentions the back-home notification (the sign-up note went, owner,
  // 2026-12-07).
  it('never shows the Hometown Transition or the back-home notification', async () => {
    const { SAY } = await import('./officialOnboardingSteps');
    expect(SAY.homeRider).toBeUndefined();
    const el = await render();
    for (const step of [...el.querySelectorAll('.lab-step')]) {
      await click(step);
      await act(() => new Promise((r) => setTimeout(r, 20)));
      expect(el.textContent).not.toContain('Hometown Transition');
      expect(el.querySelector('.oo-home-phone, .oo-home-map, .oo-home-picks, .oo-home-save')).toBeNull();
      expect(el.querySelector('.oo-rider')).toBeNull();
      expect(el.textContent).not.toMatch(/back[- ]home/i);
    }
    const { readFileSync } = await import('node:fs');
    for (const f of ['src/screens/OfficialOnboardingLab.jsx', 'src/screens/OfficialOnboardingFlow.jsx', 'src/screens/officialOnboardingSteps.js']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/\bBackHome\b|<Hometown\b|Hometown Transition|hometownSay|hometownNotification/);
      expect(src, f).not.toMatch(/back[- ]home|homeRider|oo-rider/i);
    }
  });
});

// The city picker flickered on a phone (2026-12-10): the app's where-am-i
// row sat above the step, and its Check in pill came and went as GPS
// drifted across 30 m from a place, moving the step and re-zooming it. The
// lab holds the row off (whereAmIHold.js), inline and full screen, like the
// real route. Drawn here as App.jsx does: the row, then the page.
describe('Official Onboarding: the city picker sits still (Test tab)', () => {
  const CITY_LABELS = ['Miami', 'Villanova / Philly', 'Milan / Monza', 'Lake Como', 'Abacos', 'Park City'];
  const SUBLINE = "Tell me where you're headed and I'll help you plan it.";
  const BUDARE = { id: 'budare', region: 'custom', name: 'Budare Bistro', lat: 25.7601, lng: -80.2101 };
  const AT_BUDARE = { lat: 25.7601, lng: -80.2101, accuracy: 10 }; // inside 30 m
  const PAST_BUDARE = { lat: 25.76045, lng: -80.2101, accuracy: 10 }; // ~39 m
  const mounts = { planner: 0, thumb: 0 };
  const checkIn = vi.fn();
  // GPS (GeoContext) and the lab being open, both live.
  let geo = { coords: AT_BUDARE, loading: false };
  const subs = new Set();
  let setLab = null;
  let root = null;
  const whereamiH = () => document.documentElement.style.getPropertyValue('--whereami-h');
  const settle = () => act(async () => {});
  const moveTo = async (coords) => {
    await act(async () => {
      geo = { coords, loading: false };
      subs.forEach((f) => f());
    });
    await settle();
  };
  const drift = async (times = 6) => {
    for (let i = 0; i < times; i += 1) await moveTo(i % 2 ? PAST_BUDARE : AT_BUDARE);
  };

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    mounts.planner = 0;
    mounts.thumb = 0;
    geo = { coords: AT_BUDARE, loading: false };
    subs.clear();
    checkIn.mockClear();
    document.documentElement.style.removeProperty('--whereami-h');
  });

  async function renderWithRow({ open = true } = {}) {
    vi.doMock('../lib/appReview', () => ({ requestAppReview: (...a) => review(...a) }));
    vi.doMock('../lib/places', () => ({ searchPlaces: (...a) => googleCities(...a), getPlaceDetails: vi.fn(), makeSessionToken: () => 'session' }));
    vi.doMock('./tutorialTabScreens', () => ({ TAB_SCREENS: {} }));
    vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u', email: 'a@b.c' } }) }));
    vi.doMock('../lib/GeoContext', async () => {
      const { useSyncExternalStore } = await import('react');
      return {
        useGeo: () =>
          useSyncExternalStore(
            (cb) => {
              subs.add(cb);
              return () => subs.delete(cb);
            },
            () => geo
          ),
      };
    });
    vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: (m) => `${Math.round(m)} m` }));
    vi.doMock('../lib/onboardingRanks', () => ({ firstWinRanks: async () => ({ city: 2, global: 17 }) }));
    // The app's row checks in for real; the lab never calls it (checkIn
    // stays untouched).
    vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => ({ user: { uid: 'u' }, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn }) }));
    vi.doMock('../lib/TripContext', () => ({
      useTrip: () => {
        throw new Error('the lab must not save a trip');
      },
    }));
    vi.doMock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [BUDARE] }));
    vi.doMock('../lib/geocode', () => ({ streetAddress: async () => '1801 SW 3rd Avenue, Miami, Florida' }));
    vi.doMock('../lib/placeLookup', () => ({ reverseGeocodePlace: async () => null }));
    vi.doMock('../lib/smartSearch', () => ({ useSmartCitySearch: () => ({ cities: [], loading: false }) }));
    // The real planner and its tiles' real photos, their mounts counted.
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
    const { default: OfficialOnboardingLab } = await import('./OfficialOnboardingLab.jsx');
    const { default: WhereAmI } = await import('../components/WhereAmI.jsx');
    function Shell() {
      const [lab, set] = useState(open);
      useEffect(() => {
        setLab = set;
      }, []);
      return (
        <>
          <WhereAmI />
          <main className="app-main">{lab ? <OfficialOnboardingLab /> : <p>other test</p>}</main>
        </>
      );
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/test']}>
          <Shell />
        </MemoryRouter>
      );
    });
    await settle();
    return container;
  }
  async function toCityStep() {
    const el = await renderWithRow();
    for (let i = 0; i < 3; i += 1) await click(pitchNext(el));
    await settle();
    return el;
  }

  it('the row and its Check in pill show on other tests, and are not rendered while the lab shows', async () => {
    const el = await renderWithRow({ open: false });
    expect(el.querySelector('.where-am-i-row')).not.toBeNull();
    expect(el.querySelector('.where-am-i-checkin')).not.toBeNull();
    expect(whereamiH()).not.toBe('');
    await act(async () => setLab(true));
    expect(el.querySelector('.where-am-i-row')).toBeNull();
    expect(el.querySelector('.where-am-i-checkin')).toBeNull();
    expect(whereamiH()).toBe('');
    await act(async () => setLab(false));
    await settle();
    expect(el.querySelector('.where-am-i-checkin')).not.toBeNull();
    expect(checkIn).not.toHaveBeenCalled();
  });

  it('is Step 1 after the intro: the question, Mapr, the search, the six cities in order and "Pick another city"', async () => {
    const el = await toCityStep();
    expect(stepButton(el, '2. City').classList.contains('active')).toBe(true);
    expect(el.querySelector('.pb-title').textContent).toBe('Where are you going?');
    expect(el.querySelector('.nl-mapr').textContent).toContain(SUBLINE);
    expect(el.querySelector('input[name="region-search"]').getAttribute('placeholder')).toBe('Search for another city');
    const names = [...el.querySelectorAll('.pb-city .pb-city-name')].map((n) => n.textContent);
    expect(names).toEqual([...CITY_LABELS, 'Pick another city']);
    expect(CITIES.map((c) => c.label)).toEqual(CITY_LABELS);
    expect(el.querySelector('.pb-city-other').tagName).toBe('BUTTON');
  });

  it('GPS drifting across 30 m changes nothing above the step, inline or full screen, and never its zoom', async () => {
    const el = await toCityStep();
    const main = el.querySelector('main');
    expect(el.firstElementChild).toBe(main);
    const check = async (box) => {
      const zoom = [box.style.zoom, box.dataset.fitZoom];
      const records = [];
      const mo = new MutationObserver((r) => records.push(...r));
      mo.observe(el, { childList: true });
      mo.observe(main, { childList: true });
      mo.observe(box, { attributes: true, attributeFilter: ['style', 'data-fit-zoom'] });
      await drift();
      mo.disconnect();
      expect(records).toHaveLength(0);
      expect([box.style.zoom, box.dataset.fitZoom]).toEqual(zoom);
      expect(el.firstElementChild).toBe(main);
      expect(document.querySelector('.where-am-i-row')).toBeNull();
      expect(whereamiH()).toBe('');
    };
    const box = el.querySelector('.oo-fit-box');
    await check(box);
    await click(button(el, 'Full screen'));
    const full = document.body.querySelector(':scope > .oof-full');
    expect(full.querySelector('.oo-fit-box')).toBe(box);
    expect(full.querySelector('.pb-title').textContent).toBe('Where are you going?');
    await check(box);
    expect(mounts.planner).toBe(1);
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
    for (const img of imgs) await act(async () => img.dispatchEvent(new Event('load')));
    const loading = () => el.querySelectorAll('.pb-cities .img-loading, .pb-cities .is-pending, .pb-cities .photo-tile');
    expect(loading()).toHaveLength(0);
    await drift();
    for (const img of imgs) await act(async () => img.dispatchEvent(new Event('load')));
    mo.disconnect();
    const withImg = (n) => n.nodeName === 'IMG' || !!n.querySelector?.('img');
    expect(records.flatMap((r) => [...r.removedNodes]).filter(withImg)).toHaveLength(0);
    expect(records.flatMap((r) => [...r.addedNodes]).filter(withImg)).toHaveLength(0);
    expect(records.filter((r) => r.type === 'attributes')).toHaveLength(0);
    expect([...el.querySelectorAll('.pb-cities img')]).toEqual(imgs);
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(srcs);
    expect([...el.querySelectorAll('.pb-city')]).toEqual(tiles);
    expect(mounts.planner).toBe(1);
    expect(mounts.thumb).toBe(CITY_LABELS.length);
    expect(loading()).toHaveLength(0);
  });

  it('a tap on a city tile picks it and goes straight to the categories', async () => {
    const el = await toCityStep();
    await click([...el.querySelectorAll('.pb-city')].find((b) => b.textContent.includes('Miami')));
    expect(el.querySelector('.pb-title').textContent).toBe('What do you want to explore in Miami?');
    expect(stepButton(el, '3. Categories').classList.contains('active')).toBe(true);
    expect(mounts.planner).toBe(1);
    expect(checkIn).not.toHaveBeenCalled();
  });
});

describe('Official Onboarding pieces', () => {
  const miami = cityById('miami');

  it('lists only categories the city has places for, with the app icons', () => {
    const cats = cityCategories(miami);
    expect(cats.map((c) => c.id)).toEqual(expect.arrayContaining(['food', 'history-culture', 'parks-nature']));
    expect(cats.every((c) => c.icon && c.count > 0)).toBe(true);
    for (const city of CITIES) expect(cityCategories(city).length).toBeGreaterThan(2);
  });

  it('builds a 3-stop day from the picked categories', () => {
    const day = buildDay(miami, ['food', 'parks-nature'], []);
    expect(day).toHaveLength(3);
    expect(new Set(day.map((s) => s.id)).size).toBe(3);
    expect(day[1].categories).toContain('food');
  });

  it('only writes blurbs for places that exist, short enough for a card', () => {
    const ids = new Set(ALL_LANDMARKS.map((l) => l.id));
    for (const [id, text] of Object.entries(PITCHES)) {
      expect(ids.has(id), id).toBe(true);
      expect(text.length, id).toBeLessThan(200);
      expect(text, id).not.toContain('\u2014');
    }
    expect(pitchFor({ id: 'nope', facts: ['A fact.'] })).toBe('A fact.');
  });
});

// "How did you hear about Landmark Hunters?" in the simulation (owner,
// 2026-12-02): the real step's screen and answers, and it saves nothing.
describe('Official Onboarding: "How did you hear" (Test tab)', () => {
  const ORDER = ['T.V.', 'Airline', 'Airport', 'Hotel', 'Instagram', 'TikTok', 'Facebook', 'YouTube', 'Tour guide', 'Friend or family', 'Google search', 'App Store', 'Other'];
  const firestoreWrites = vi.fn();
  const realSave = vi.fn();

  // Jump straight to the step, with Firestore and the real save watched.
  async function atHeard() {
    vi.doMock('firebase/firestore', async (orig) => {
      const real = await orig();
      const spy = (name) => (...a) => (firestoreWrites(name, ...a), Promise.resolve());
      return { ...real, setDoc: spy('setDoc'), addDoc: spy('addDoc'), updateDoc: spy('updateDoc'), writeBatch: () => ({ set: spy('batch.set'), update: spy('batch.update'), commit: async () => {} }) };
    });
    vi.doMock('../lib/heardFrom', () => ({ saveHeardFrom: realSave }));
    const el = await render();
    await click([...el.querySelectorAll('.lab-step')].find((b) => b.textContent === '10. How did you hear'));
    return el;
  }
  afterEach(() => {
    firestoreWrites.mockClear();
    realSave.mockClear();
  });

  it('is the last step, with the same answers in the same order as the real step, and a Skip', async () => {
    const el = await atHeard();
    const { HEARD_FROM } = await import('../lib/heardFromOptions');
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    const shown = [...el.querySelectorAll('.heard-from-option .heard-from-label')].map((s) => s.textContent);
    expect(shown).toEqual(ORDER);
    expect(shown).toEqual(HEARD_FROM.map((o) => o.label));
    expect(el.textContent).not.toContain('News article');
    expect(button(el, 'Skip')).toBeTruthy();
    // The onboarding's last question; only Mapr Pro's screens come after it.
    const { OO_STEPS } = await import('./officialOnboardingSteps');
    expect(OO_STEPS.slice(-4).map((s) => s.id)).toEqual(['heard', 'proTrial', 'proPush', 'proPaywall']);
  });

  it('one tap advances to the finish and writes nothing', async () => {
    const el = await atHeard();
    await click(button(el, 'Instagram'));
    expect(trialScreen(el)).toBeTruthy();
    expect(el.textContent).toContain('Heard about us: Instagram');
    expect(firestoreWrites).not.toHaveBeenCalled();
    expect(realSave).not.toHaveBeenCalled();
  });

  it('Other opens a 100-character box with Save; Skip stays; Save advances and writes nothing', async () => {
    const el = await atHeard();
    await click(button(el, 'Other'));
    expect(doneCard(el)).toBeFalsy();
    expect(button(el, 'Skip')).toBeTruthy();
    const input = el.querySelector('.heard-from-other-input');
    expect(input.maxLength).toBe(100);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'A ski instructor');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button(el, 'Save'));
    expect(trialScreen(el)).toBeTruthy();
    expect(el.textContent).toContain('Heard about us: Other (A ski instructor)');
    expect(firestoreWrites).not.toHaveBeenCalled();
    expect(realSave).not.toHaveBeenCalled();
  });

  it('Skip advances, with or without the Other box open, and writes nothing', async () => {
    let el = await atHeard();
    await click(button(el, 'Skip'));
    expect(trialScreen(el)).toBeTruthy();
    expect(el.textContent).toContain('Skipped "How did you hear"');
    container.remove();
    vi.resetModules();
    el = await atHeard();
    await click(button(el, 'Other'));
    await click(button(el, 'Skip'));
    expect(trialScreen(el)).toBeTruthy();
    expect(firestoreWrites).not.toHaveBeenCalled();
    expect(realSave).not.toHaveBeenCalled();
  });

  it('never imports the saving code: the screen and the answers are Firestore-free', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['src/components/HeardFromQuestion.jsx', 'src/lib/heardFromOptions.js']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/firebase|saveHeardFrom|setDoc/);
    }
    for (const f of ['src/screens/OfficialOnboardingLab.jsx', 'src/screens/OfficialOnboardingFlow.jsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/saveHeardFrom|from '\.\.\/lib\/heardFrom'/);
    }
  });
});

// After Done (owner, 2026-12-07): the map with the Itinerary coach, as a
// preview. Its stage is plain state: the real coach (per-account storage)
// is never touched, and nothing is saved or navigated.
describe('Official Onboarding: the coach preview after Done (Test tab)', () => {
  const coach = {
    getCoachStage: vi.fn(() => 'off'),
    startItineraryCoach: vi.fn(),
    coachOpenedItinerary: vi.fn(),
    coachBuiltTrip: vi.fn(),
    subscribeItineraryCoach: vi.fn(() => () => {}),
    useItineraryCoach: vi.fn(() => 'off'),
  };
  const navigate = vi.fn();
  let setItem;
  let consoleError;

  async function atPreview() {
    localStorage.clear();
    setItem = vi.spyOn(Storage.prototype, 'setItem');
    consoleError = vi.spyOn(console, 'error');
    vi.doMock('../lib/itineraryCoach', () => coach);
    vi.doMock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => navigate }));
    const el = await render();
    await click(stepButton(el, '10. How did you hear'));
    await click(button(el, 'Skip'));
    await throughPro(el);
    expect(doneCard(el)).toBeTruthy();
    await click(button(doneCard(el), 'See the map'));
    return el;
  }
  afterEach(() => {
    setItem?.mockRestore();
    consoleError?.mockRestore();
    navigate.mockClear();
    plannerProps.mockClear();
    Object.values(coach).forEach((f) => f.mockClear());
  });

  const log = (el) => el.querySelector('.oo-log').textContent;
  const tab = (el, label) => [...el.querySelectorAll('.lcp-tab')].find((b) => b.textContent.includes(label));
  function expectNothingSaved() {
    for (const f of Object.values(coach)) expect(f).not.toHaveBeenCalled();
    expect(Object.keys(localStorage).filter((k) => k.startsWith('itineraryCoach'))).toEqual([]);
    expect(setItem.mock.calls.filter(([k]) => String(k).startsWith('itineraryCoach'))).toEqual([]);
    expect(firestoreWrites).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  }

  it('Done leads into the map preview with the gold ring on the Itinerary tab', async () => {
    const el = await atPreview();
    expect(doneCard(el)).toBeNull();
    expect(el.querySelector('.lcp-map')).not.toBeNull();
    expect(tab(el, 'Itinerary').querySelector('.itin-coach-tab-ring')).not.toBeNull();
    expect(el.querySelectorAll('.itin-coach-tab-ring')).toHaveLength(1);
    // The lab's own bar is untouched: the preview has no real nav links.
    expect(el.querySelectorAll('.lcp-phone a')).toHaveLength(0);
    expect(log(el)).toContain('Coach: tab');
    expect(el.querySelector('.oo-act')).toBeNull();
    expect(el.textContent).not.toContain('\u{2014}');
    // The preview and the flow beside it never share a key (React's "two
    // children with the same key").
    expect(consoleError.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([]);
    expectNothingSaved();
  });

  it('Itinerary moves the coach to the +; + opens the five-step planner; Start Your Visit ends it, saving nothing', async () => {
    const el = await atPreview();
    await click(tab(el, 'Itinerary'));
    expect(el.querySelector('.itin-coach-tab-ring')).toBeNull();
    const plus = el.querySelector('.lcp-phone .itin-plus');
    expect(plus.querySelector('.itin-coach-ring')).not.toBeNull();
    expect(el.querySelectorAll('.itin-coach-arrow')).toHaveLength(3);
    expect(el.querySelector('.itin-coach-label').textContent).toBe('You can build');
    expect(log(el)).toContain('Coach: plus');

    await click(el.querySelector('.fr-toggle input'));
    await click(plus);
    expect(el.textContent).toContain('PLANNER mode:lab');
    const props = plannerProps.mock.calls.at(-1)[0];
    expect(props.withCheckin).toBe(true);
    expect(props.checkinProps).toMatchObject({ mode: 'lab', pretendAtPlace: true, uid: null });

    await click(button(el, 'Start Your Visit'));
    expect(log(el)).toContain('Coach: done (nothing saved)');
    await click(button(el, 'Close planner'));
    expect(el.querySelector('.itin-coach-ring')).toBeNull();
    expect(el.querySelector('.itin-coach-hint')).toBeNull();
    expect(el.querySelector('.itin-coach-tab-ring')).toBeNull();
    expect(el.querySelector('.lcp-trip').textContent).toBe('Your First Trip \u{00B7} Miami');
    expectNothingSaved();
  });

  it("Restart from the preview starts over, and the lab's Back returns to the last step", async () => {
    let el = await atPreview();
    await click(tab(el, 'Itinerary'));
    await click(button(el.querySelector('.lcp'), 'Restart'));
    expect(el.querySelector('.lcp')).toBeNull();
    expect(stepButton(el, '1. Problem + solution').classList.contains('active')).toBe(true);
    expect(el.querySelector('.oo-log')).toBeNull();
    expectNothingSaved();

    container.remove();
    vi.resetModules();
    el = await atPreview();
    await click(button(el, 'Back'));
    expect(el.querySelector('.lcp')).toBeNull();
    expect(stepButton(el, '13. Mapr Pro plans').classList.contains('active')).toBe(true);
    expectNothingSaved();
  });

  // The X (owner, 2026-12-08): a real run ends onboarding onto the map with
  // the coach, so the lab goes on to the coach preview, saving nothing.
  // Only from the check-in on: no X before "Start Your Visit" (owner,
  // 2026-12-24).
  async function atFlow() {
    localStorage.clear();
    setItem = vi.spyOn(Storage.prototype, 'setItem');
    consoleError = vi.spyOn(console, 'error');
    vi.doMock('../lib/itineraryCoach', () => coach);
    vi.doMock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => navigate }));
    return render();
  }

  it("the planner has no X: it's never handed an onClose", async () => {
    const el = await atFlow();
    for (let i = 0; i < 3; i += 1) await click(pitchNext(el));
    for (const b of ['PLAN categories', 'PLAN pick', 'PLAN plan']) {
      await click(button(el, b));
      expect(plannerProps.mock.calls.at(-1)[0].onClose).toBeUndefined();
      expect(button(el, 'Close planner')).toBeFalsy();
    }
    expect(el.querySelector('.fake-planner')).not.toBeNull();
    expect(log(el)).not.toContain('Quit with the X');
    expectNothingSaved();
  });

  it("the check-in's X quits the run onto the map preview, saving nothing", async () => {
    const el = await atFlow();
    await toCheckin(el);
    const x = el.querySelector('.oof > .oof-top button.pb-close[aria-label="Close"]');
    expect(x).not.toBeNull();
    await click(x);
    expect(el.querySelector('.oof-top')).toBeNull();
    expect(el.querySelector('.lcp-map')).not.toBeNull();
    expect(log(el)).toContain('Quit with the X');
    expectNothingSaved();
  });
});

// Mapr Pro's screens (owner, 2026-12-09): always in the lab, after "How did
// you hear", so they can be previewed. Nothing is bought, restored, asked
// for or saved.
describe('Official Onboarding: Mapr Pro screens (Test tab)', () => {
  // The lab reads the store's prices (never typed in) and buys nothing.
  const sub = (displayPrice, unit) => ({ displayPrice, type: 'autoRenewable', trialEligible: true, price: null, currencyCode: null, period: { unit, value: 1 }, trialPeriod: { unit: 'week', value: 1 } });
  const store = {
    loadProducts: vi.fn(async () => ({
      ok: true,
      products: { 'com.landmarkhunters.app.pro.monthly': sub('$7.00', 'month'), 'com.landmarkhunters.app.pro.annual': sub('$42.00', 'year') },
    })),
    purchase: vi.fn(async () => ({ status: 'purchased' })),
    restorePurchases: vi.fn(async () => ({ status: 'restored' })),
  };
  const askPush = vi.fn(async () => true);
  afterEach(() => {
    Object.values(store).forEach((f) => f.mockClear());
    askPush.mockClear();
    vi.doUnmock('../lib/purchases');
    vi.doUnmock('../lib/pushNotifications');
  });

  async function atHeard() {
    vi.doMock('../lib/purchases', async (orig) => ({ ...(await orig()), ...store }));
    vi.doMock('../lib/pushNotifications', async (orig) => ({ ...(await orig()), requestPushPermission: askPush }));
    const el = await render();
    await click(stepButton(el, '10. How did you hear'));
    return el;
  }

  it('shows the trial, the reminder ask and the plans in order, then Done, buying and saving nothing', async () => {
    const el = await atHeard();
    await click(button(el, 'Skip'));
    // The lab has no store trial period, so no trial words (2026-12-31).
    expect(el.querySelector('.mz-trial h1').textContent).toBe('Mapr Pro');
    expect(el.textContent).not.toMatch(/free for \d/);
    expect(stepButton(el, '11. Free trial').classList.contains('active')).toBe(true);
    await click(button(el, 'Continue'));
    expect(el.textContent).toContain("Don't lose your free trial");
    expect(stepButton(el, '12. Trial reminder').classList.contains('active')).toBe(true);
    await click(button(el, 'Enable notifications'));
    expect(askPush).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Unlock Mapr Pro');
    expect(stepButton(el, '13. Mapr Pro plans').classList.contains('active')).toBe(true);
    await click(button(el, 'Try free and subscribe'));
    expect(el.textContent).toContain('Preview only. Nothing was bought.');
    await click(button(el, 'Restore purchases'));
    expect(el.querySelector('.mz-paywall')).toBeTruthy();
    await click(button(el, 'Next step'));
    expect(doneCard(el)).toBeTruthy();
    expect(store.purchase).not.toHaveBeenCalled();
    expect(store.restorePurchases).not.toHaveBeenCalled();
    // Reading the prices is all it asks the store.
    expect(store.loadProducts).toHaveBeenCalledTimes(1);
    expect(firestoreWrites).not.toHaveBeenCalled();
  });

  it('"Not now" or the X on any of them is the X: on to the coach preview, saving nothing', async () => {
    for (const [at, how] of [
      ['11. Free trial', 'Not now'],
      ['12. Trial reminder', 'Not now'],
      ['13. Mapr Pro plans', 'X'],
      ['11. Free trial', 'X'],
    ]) {
      const el = await atHeard();
      await click(stepButton(el, at));
      const target = how === 'X' ? el.querySelector('.mz .oof-top button[aria-label="Close"]') : button(el, 'Not now');
      expect(target, `${at} ${how}`).toBeTruthy();
      await click(target);
      expect(el.querySelector('.mz')).toBeNull();
      expect(el.querySelector('.lcp-map'), `${at} ${how}`).not.toBeNull();
      expect(el.querySelector('.oo-log').textContent).toContain('Quit with the X');
      container.remove();
      vi.resetModules();
    }
    expect(store.purchase).not.toHaveBeenCalled();
    expect(askPush).not.toHaveBeenCalled();
    expect(firestoreWrites).not.toHaveBeenCalled();
  });
});

describe('Official Onboarding: Go Back (Test tab, owner 2026-12-11)', () => {
  const goBack = (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back');
  const rowOf = (el) => [...goBack(el).parentElement.children].map((b) => b.textContent.replace(' \u{2192}', '').trim());
  const active = (el) => el.querySelector('.lab-step.active')?.textContent;

  it('the pitch: none on the first screen, then left of the main button, back one screen at a time', async () => {
    const el = await render();
    expect(bubbles(el)).toContain('Does this sound like you?');
    expect(goBack(el)).toBeUndefined();
    await click(pitchNext(el));
    expect(rowOf(el)).toEqual(['Go Back', 'Next']);
    await click(pitchNext(el));
    // The map scene: Go Back left of "Let's build my day".
    expect(rowOf(el)).toEqual(['Go Back', "Let's build my day"]);
    await click(goBack(el));
    expect(bubbles(el)).toContain("Hi, I'm Mapr");
    await click(goBack(el));
    expect(bubbles(el)).toContain('Does this sound like you?');
    expect(goBack(el)).toBeUndefined();
  });

  it("the planner's city screen goes back to the pitch's map scene, logged as Go Back", async () => {
    const el = await render();
    for (let i = 0; i < 3; i += 1) await click(pitchNext(el));
    expect(active(el)).toBe('2. City');
    expect(plannerProps.mock.calls.at(-1)[0].onGoBack).toBeTypeOf('function');
    await click(button(el, 'PLANNER GO BACK'));
    expect(active(el)).toBe('1. Problem + solution');
    expect(pitchNext(el).textContent).toContain("Let's build my day");
    expect(el.textContent).toContain('Go Back: City \u{2192} Problem + solution');
  });

  it('the check-in goes back to the plan; the summary goes back to the pretend win, kept', async () => {
    const el = await render();
    await click(el.querySelector('.fr-toggle input'));
    await toCheckin(el);
    expect(rowOf(el)).toEqual(['Go Back', 'Not there yet']);
    await click(goBack(el));
    expect(active(el)).toBe('5. Your First Trip');
    expect(el.textContent).toContain('Go Back: First check-in \u{2192} Your First Trip');
    await click(button(el, 'Start Your Visit'));
    await click(button(el, 'Check in'));
    expect(el.textContent).toContain('Checked In!');
    expect(rowOf(el)).toEqual(['Go Back', 'Compete on the Leaderboard']);
    await click(button(el, 'Compete on the Leaderboard'));
    await click(button(el, 'Not now'));
    expect(rowOf(el)).toEqual(['Go Back', 'Next']);
    await click(goBack(el));
    expect(active(el)).toBe('6. First check-in');
    expect(el.textContent).toContain('Checked In!');
    expect(el.querySelector('.oof-points').textContent).toBe('+100 Points');
  });

  it('sign-up, hometown, "How did you hear" and Mapr Pro each go back one screen with their state kept', async () => {
    const el = await render();
    await toCheckin(el);
    await click(button(el, 'Not there yet'));
    await click(next(el));
    for (let i = 0; i < 50 && !button(el, 'Sign up with Google'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    // The pretend form: Go Back left of Create Account.
    expect(rowOf(el)).toEqual(['Go Back', 'Create Account']);
    await click(goBack(el));
    expect(active(el)).toBe('7. Summary');
    await click(next(el));
    for (let i = 0; i < 50 && !button(el, 'Sign up with Google'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    // The pretend form's words survive Go Back (never the password).
    await act(async () => {
      const input = el.querySelector('#lab-name');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Ana');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(goBack(el));
    await click(next(el));
    for (let i = 0; i < 50 && !button(el, 'Sign up with Google'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(el.querySelector('#lab-name').value).toBe('Ana');
    expect(el.querySelector('#lab-password').value).toBe('');
    await click(button(el, 'Sign up with Google'));
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    // The tour's first tab: back to the pretend form, its words kept.
    expect(rowOf(el)).toEqual(['Go Back', 'Next tab']);
    await click(goBack(el));
    for (let i = 0; i < 50 && !button(el, 'Sign up with Google'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    expect(active(el)).toBe('8. Sign up');
    expect(el.querySelector('#lab-name').value).toBe('Ana');
    await click(button(el, 'Sign up with Google'));
    for (let i = 0; i < 50 && !el.textContent.includes('Tab 1 of 5'); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
    for (let i = 0; i < 4; i += 1) await click(button(el, 'Next tab'));
    await click(button(el, 'Finish'));
    expect(bubbles(el)).toBe('Start your journey now!');
    expect(rowOf(el)).toEqual(['Go Back', 'Finish']);
    await click(goBack(el));
    expect(el.textContent).toContain('Tab 5 of 5: Profile');
    await click(button(el, 'Finish'));
    await click(button(el, 'Finish'));
    expect(bubbles(el)).toBe(HOME_ASK);
    await pickCity(el, 'Miami');
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    expect(rowOf(el)).toEqual(['Go Back', 'Skip']);
    await click(goBack(el));
    // The pick kept: in the field, Mapr's reply, Finish on.
    expect(active(el)).toBe('9. Hometown');
    expect(cityInput(el).value).toBe('Miami');
    expect(el.textContent).toContain(HOME_SUPPORTED);
    expect(button(el, 'Finish').disabled).toBe(false);
    await click(goBack(el));
    // Back on sign-up where it was left: the photo, not the form.
    expect(active(el)).toBe('8. Sign up');
    expect(bubbles(el)).toBe('Start your journey now!');
    await click(button(el, 'Finish'));
    await click(button(el, 'Finish'));
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    await click(button(el, 'Skip'));
    expect(trialScreen(el)).toBeTruthy();
    // Mapr Pro: Go Back left of each gold action, one screen back.
    expect(rowOf(el)).toEqual(['Go Back', 'Continue']);
    await click(goBack(el));
    expect(active(el)).toBe('10. How did you hear');
    await click(button(el, 'Skip'));
    await click(button(el, 'Continue'));
    expect(rowOf(el)).toEqual(['Go Back', 'Enable notifications']);
    await click(goBack(el));
    expect(active(el)).toBe('11. Free trial');
    await click(button(el, 'Continue'));
    await click(button(el, 'Enable notifications'));
    expect(el.querySelector('.mz-paywall')).toBeTruthy();
    // Off the iPhone app the store has no prices: Subscribe, off.
    expect(rowOf(el)).toEqual(['Go Back', 'Subscribe']);
    await click(goBack(el));
    expect(active(el)).toBe('12. Trial reminder');
    await click(button(el, 'Enable notifications'));
    // The end card goes back to the plans.
    await click(button(el, 'Next step'));
    expect(doneCard(el)).not.toBeNull();
    expect(rowOf(el)).toEqual(['Go Back', 'See the map']);
    await click(goBack(el));
    expect(active(el)).toBe('13. Mapr Pro plans');
    expect(el.textContent).not.toContain('\u{2014}');
    expect(firestoreWrites).not.toHaveBeenCalled();
  });
});

// The guard (owner, 2026-12-14), as in the real flow's tests: every step of
// the Test tab's simulation but the first, the end card too, has a Go Back
// that lands on the step before, and going back and forward keeps what was
// picked. Walked over the lab's own step list with the real planner.
describe('Official Onboarding: Go Back on every step (guard)', () => {
  // Steps where Go Back can't exist, each with its reason. Keep it empty.
  const NO_GO_BACK = [];
  const goBack = (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Go Back');
  const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
  const until = async (ok) => {
    for (let i = 0; i < 100 && !ok(); i += 1) await act(() => new Promise((r) => setTimeout(r, 10)));
  };
  const MOCKS = ['../components/planBuilder/PlanMap', '../lib/landmarkRatings', '../components/LocationAutocomplete', '../components/LandmarkThumb', '../lib/smartSearch'];
  // The start field's last props: Start Your Visit waits for a starting
  // point (owner, 2026-12-16). A home in Philadelphia: an answer, but not a
  // stop of the Miami trip, so the plan's stops stay the picks.
  const startField = { last: null };
  const giveStart = () => act(async () => startField.last?.onSelect({ primary: 'Home', lat: 39.9526, lng: -75.1652, how: 'tap' }));
  afterEach(() => {
    for (const m of MOCKS) vi.doUnmock(m);
  });
  async function renderReal() {
    vi.doUnmock('../components/planBuilder/PlanBuilder');
    vi.doMock('../components/planBuilder/PlanMap', () => ({ default: ({ stops }) => <div className="plan-map">{stops.length} pins</div> }));
    vi.doMock('../lib/landmarkRatings', () => ({ LOOKUP_DELAY_MS: 0, RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 }, loadLandmarkRatings: async () => ({ google: null, googleNoRating: true }) }));
    vi.doMock('../components/LocationAutocomplete', () => ({
      default: (p) => {
        startField.last = p;
        return <input id={p.id} name={p.name} value={p.value} onChange={(e) => p.onChange(e.target.value)} />;
      },
    }));
    vi.doMock('../components/LandmarkThumb', () => ({ default: ({ landmark }) => <span className="thumb">{landmark?.name}</span> }));
    vi.doMock('../lib/smartSearch', () => ({ useSmartCitySearch: () => ({ cities: [], loading: false }) }));
    const el = await render({ planner: false });
    await settle();
    return el;
  }
  // The step showing, by the controls' highlighted step; past them, 'done'.
  const current = (el) => {
    if (doneCard(el)) return 'done';
    const label = el.querySelector('.lab-step.active')?.textContent || '';
    return STEPS[Number(label.split('.')[0]) - 1];
  };
  let STEPS = [];
  const pressed = (el) => [...el.querySelectorAll('.pb-cat[aria-pressed="true"]')].map((b) => b.textContent);
  const checked = (el) => [...el.querySelectorAll('.pb-pick-check[aria-checked="true"]')].map((b) => b.getAttribute('aria-label'));
  const planStops = (el) => [...el.querySelectorAll('.pb-stop')].map((li) => li.textContent);

  async function forward(el, id) {
    if (id === 'intro') {
      for (let i = 0; i < 3 && current(el) === 'intro'; i += 1) await click(pitchNext(el));
    } else if (id === 'city') await click([...el.querySelectorAll('.pb-city')].find((b) => b.textContent.includes('Miami')));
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
    else if (id === 'commit') await click(next(el));
    else if (id === 'signup') {
      for (let i = 0; i < 40 && current(el) === 'signup'; i += 1) {
        if (button(el, 'Sign up with Google')) await click(button(el, 'Sign up with Google'));
        else if (button(el, 'Next tab')) await click(button(el, 'Next tab'));
        else if (button(el, 'Finish')) await click(button(el, 'Finish'));
        else await act(() => new Promise((r) => setTimeout(r, 10)));
      }
    } else if (id === 'home') {
      if (!cityInput(el).value) await pickCity(el, 'Miami');
      await click(button(el, 'Finish'));
    } else if (id === 'heard') await click(button(el, 'Skip'));
    else if (id === 'proTrial') await click(button(el, 'Continue'));
    else if (id === 'proPush') await click(button(el, 'Enable notifications'));
    // The lab's plans buy nothing: the controls' Next step is the way on.
    else if (id === 'proPaywall') await click(button(el, 'Next step'));
    await settle();
  }

  // Your First Trip's start gate (2026-12-16) and the first itinerary
  // celebration (#1051): a blocked Start Your Visit starts nothing; once a
  // starting point is in, the tap starts the visit and the celebration shows.
  it('the real planner: Start Your Visit waits for a starting point, then the celebration shows over the check-in', async () => {
    const { flowSteps } = await import('./officialOnboardingSteps');
    STEPS = flowSteps({ withSignup: true, withProOffer: true, withProPush: true });
    const el = await renderReal();
    for (const id of ['intro', 'city', 'categories', 'reflect']) await forward(el, id);
    expect(current(el)).toBe('route');
    const start = () => button(el, 'Start Your Visit');
    expect(start().getAttribute('aria-disabled')).toBe('true');
    await click(start());
    expect(current(el)).toBe('route');
    expect(document.querySelector('[data-testid="first-itinerary-celebration"]')).toBeNull();
    await giveStart();
    expect(start().hasAttribute('aria-disabled')).toBe(false);
    await click(start());
    expect(current(el)).toBe('checkin');
    await until(() => !!document.querySelector('[data-testid="first-itinerary-celebration"]'));
    expect(document.querySelector('[data-testid="first-itinerary-celebration"]')).not.toBeNull();
    expect(firestoreWrites).not.toHaveBeenCalled();
  });

  it('walks every step and the end card: none on the first, every other one goes back to the step before and forward again', async () => {
    const { flowSteps } = await import('./officialOnboardingSteps');
    STEPS = flowSteps({ withSignup: true, withProOffer: true, withProPush: true });
    const walk = [...STEPS, 'done'];
    const el = await renderReal();
    for (let i = 0; i < walk.length; i += 1) {
      const id = walk[i];
      expect(current(el), `on ${id}`).toBe(id);
      await until(() => !!goBack(el) || i === 0);
      if (i === 0 || NO_GO_BACK.includes(id)) {
        expect(goBack(el), id).toBeUndefined();
      } else {
        expect(goBack(el), `Go Back on ${id}`).toBeTruthy();
        await click(goBack(el));
        await settle();
        expect(current(el), `Go Back from ${id}`).toBe(walk[i - 1]);
        await until(() => walk[i - 1] !== 'signup' || !!button(el, 'Finish'));
        await forward(el, walk[i - 1]);
        expect(current(el), `forward again to ${id}`).toBe(id);
      }
      if (i < walk.length - 1) await forward(el, id);
    }
    expect(firestoreWrites).not.toHaveBeenCalled();
  });

  it("the planner's city, categories, picks and start time survive Go Back to the pitch and from the check-in, and a jump starts it fresh", async () => {
    const { flowSteps } = await import('./officialOnboardingSteps');
    STEPS = flowSteps({ withSignup: true, withProOffer: true, withProPush: true });
    const el = await renderReal();
    for (let i = 0; i < 3; i += 1) await click(pitchNext(el));
    await forward(el, 'city');
    const cats = [...el.querySelectorAll('.pb-cat')];
    await click(cats[0]);
    await click(cats[1]);
    const pickedCats = pressed(el);
    await click(el.querySelector('.pb-next'));
    const boxes = [...el.querySelectorAll('.pb-pick-check')];
    await click(boxes[1]);
    await click(boxes[2]);
    const picks = checked(el);
    await click(el.querySelector('.pb-next'));
    await settle();
    const stops = planStops(el);
    expect(stops).toHaveLength(2);
    await giveStart();
    await click(button(el, 'Start Your Visit'));
    expect(current(el)).toBe('checkin');
    await click(goBack(el));
    await settle();
    expect(current(el)).toBe('route');
    expect(planStops(el)).toEqual(stops);
    for (const to of ['reflect', 'categories', 'city', 'intro']) {
      await click(goBack(el));
      await settle();
      expect(current(el)).toBe(to);
    }
    await click(pitchNext(el));
    await forward(el, 'city');
    expect(pressed(el)).toEqual(pickedCats);
    await click(el.querySelector('.pb-next'));
    expect(checked(el)).toEqual(picks);
    await click(el.querySelector('.pb-next'));
    await settle();
    expect(planStops(el)).toEqual(stops);
    // The controls' jump into the planner starts it again (on the trip's
    // city), nothing else kept.
    await click(stepButton(el, '3. Categories'));
    await settle();
    expect(current(el)).toBe('categories');
    expect(pressed(el)).toEqual([]);
    expect(firestoreWrites).not.toHaveBeenCalled();
  });
});
