// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { answersFromCats, buildDay, cityById, cityCategories, CITIES, reflectLine } from './officialOnboardingSteps';
import { PITCHES, pitchFor } from './officialOnboardingPitches';
import { ALL_LANDMARKS } from '../data/regions';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
  sessionStorage.clear();
  review.mockClear();
});

// Apple's review prompt: the web answer by default, set per test.
const review = vi.fn(async () => ({ shown: false, reason: 'web' }));

async function render() {
  vi.doMock('../lib/appReview', () => ({ requestAppReview: (...a) => review(...a) }));
  vi.doMock('./tutorialTabScreens', () => ({ TAB_SCREENS: {} }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u', email: 'a@b.c' } }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, loading: false }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: (m) => `${Math.round(m)} m` }));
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
const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)));

describe('Official Onboarding (Test tab)', () => {
  it("lists the owner's 10 steps in order, with the shared controls (the Hometown Transition moved to its own Test-tab subtab, owner 2026-12-02)", async () => {
    const el = await render();
    expect([...el.querySelectorAll('.lab-step')].map((b) => b.textContent)).toEqual([
      '1. Problem + solution',
      '2. City',
      '3. Categories',
      '4. Reflection',
      '5. First Mapr pick',
      '6. First check-in',
      '7. Summary',
      '8. Sign up',
      '9. Hometown',
      '10. How did you hear',
    ]);
    expect(el.textContent).toContain('Nothing here is saved');
    for (const b of ['Restart', 'Back', 'Next step']) expect(button(el, b)).toBeTruthy();
    expect(el.textContent).toContain("Pretend I'm at the place");
    // Mapr's face is the logo in a squircle, no brain anywhere (owner, 2026-11-14).
    expect(el.querySelector('.mapr-bubble-face .mapr-tab-icon img').getAttribute('src')).toBe('/logo.png');
    expect(el.textContent).not.toContain('\u{1F9E0}');
  });

  it('Act 1 Scene 1 is the vector "A trip built around you", not the old infographic image (owner, 2026-12-03)', async () => {
    const el = await render();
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
    expect(bubbles(el)).toContain('I build your day from what you like.');
    const map = el.querySelector('.oo-intro-map .intro-map.leaflet-container');
    expect(map).toBeTruthy();
    // One iOS blue dot with its white ring and halo, no more.
    const you = map.querySelectorAll('.oo-you-are-here');
    expect(you).toHaveLength(1);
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

  it('walks the whole flow: no sign-up before step 8, 10 ratings jump on, check-in +100, summary', async () => {
    const el = await render();
    await click(el.querySelector('.fr-toggle input'));
    const next = () => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Next \u{2192}');
    expect(bubbles(el)).toContain("Hi, I'm Mapr, your personal travel planner and guide. Together, we'll create a trip built around you, your interests, your time, and your sense of adventure. Let's do it!");
    await click(next());
    expect(bubbles(el)).toContain('tourist traps');
    await click(next());
    expect(bubbles(el)).toContain("I build your day from what you like.");
    await click(button(el, "Let's build my day"));

    expect(bubbles(el)).toContain('Where are you exploring?');
    for (const c of ['Miami', 'Villanova / Philly', 'Milan / Monza', 'Lake Como', 'Pick another city']) expect(button(el, c)).toBeTruthy();
    await click(button(el, 'Miami'));
    await click(next());

    // Categories replaced the taste pick (owner, 2026-11-15): straight after
    // the city, every category with places in Miami, icons and all.
    expect(bubbles(el)).not.toContain('Pick 3 to 5 kinds of places');
    expect(bubbles(el)).toContain("Categories you'd like to visit.");
    expect(el.textContent).toContain('0 picked');
    const tile = (name) => [...el.querySelectorAll('.oo-cat')].find((b) => b.querySelector('.oo-cat-name').textContent === name);
    for (const c of ['Food', 'Parks & Nature', 'Art & Culture']) await click(tile(c));
    expect(el.textContent).not.toContain('Rate 10');
    expect(el.querySelector('.lab-card')).toBeNull();
    expect(el.textContent).not.toContain('Sign up with Google');
    expect(el.textContent).toContain('3 picked');
    expect(tile('Food').getAttribute('aria-pressed')).toBe('true');
    expect(tile('Shopping').getAttribute('aria-pressed')).toBe('false');
    expect(tile('Food').querySelector('.oo-cat-icon').textContent).not.toBe('');
    await click(tile('Shopping'));
    expect(el.textContent).toContain('4 picked');
    expect(el.textContent).toContain('+10 Shopping');
    await click(tile('Shopping'));
    expect(el.textContent).toContain('3 picked');
    await click(next());

    // Mapr repeats the picks back.
    expect(bubbles(el)).toContain('Okay, you want food, parks & nature and art & culture. Got it.');
    expect(bubbles(el)).toContain("Anything else you love or hate that the cards didn't cover?");
    await act(async () => {
      const t = el.querySelector('textarea');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'No chains please');
      t.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button(el, 'Save & build my day'));

    // Step 5 in two pages (owner, 2026-12-03): the numbered day and the map,
    // then Arrive prepared and Save to itinerary.
    expect(el.querySelector('.oo-day-title').textContent).toBe('Your Miami day');
    expect(el.querySelectorAll('.oo-day-list li')).toHaveLength(3);
    expect(el.querySelector('.oo-day-meta').textContent).toMatch(/^3 stops · /);
    expect(el.querySelector('.intro-map')).toBeTruthy();
    await click(next());
    expect(el.textContent).toContain('How long it takes');
    await click(button(el, 'Save to itinerary'));
    await click(next());

    // Location primer asks for Always, then iOS: While Using, then the upgrade.
    expect(bubbles(el)).toContain('Allow location Always');
    await click(button(el, 'Allow location'));
    await click(button(el, 'Allow While Using App'));
    expect(el.textContent).toContain('Keep Only While Using');
    await click(button(el, 'Change to Always Allow'));
    await click(button(el, 'Check in now'));
    expect(bubbles(el)).toContain('First check-in! +100.');
    // The review ask at the peak (owner, 2026-11-15): never "five stars" by
    // name, and yes opens Apple's own prompt, not a screen of ours.
    expect(bubbles(el)).toContain("You're on a roll. You just checked in for the first time and I've got your day planned. If you're loving it so far, would you leave us a review? It really helps other travelers find us.");
    expect(el.textContent).not.toMatch(/five-star|5-star|comment optional/i);
    expect(next()).toBeFalsy();
    await click(button(el, 'Yes, I love it'));
    expect(review).toHaveBeenCalledOnce();
    expect(el.querySelector('.oo-review, .oo-stars, textarea')).toBeNull();
    expect(bubbles(el)).toContain('Thank you. That really helps.');
    // In a browser there's no system prompt: Test says what would happen.
    expect(el.querySelector('.oo-review-note').textContent).toBe("On iPhone, this opens Apple's own review prompt right here. A preview can't show it, and Apple decides when it appears.");
    await click(next());

    expect(bubbles(el)).toContain("That's a day planned in 2 minutes, instead of hours of searching.");
    // The summary is built from the real picks (owner, 2026-11-14).
    expect(bubbles(el)).toMatch(/Based on what you picked \((Food|Parks & Nature|Art & Culture), (Food|Parks & Nature|Art & Culture), and (Food|Parks & Nature|Art & Culture)\), I built your Miami day around you\. 3 stops, picked for you, in one afternoon\. This isn't a guess\. It's built from your picks\./);
    expect(bubbles(el)).not.toMatch(/picked nothing|I guessed|your your/);
    // Mapr speaks in the first person with contractions (owner, 2026-11-14).
    expect(bubbles(el)).not.toMatch(/Mapr built|This is not|It is built/);
    // A traveler question, not a commitment one (owner, 2026-11-14): all
    // four for now, the owner keeps one.
    expect(el.textContent).not.toMatch(/committed/i);
    for (const ask of ['What kind of traveler are you?', 'How do you like to spend a day in a new city?', "What's your ideal pace?", 'When are you traveling?']) expect(bubbles(el)).toContain(ask);
    for (const option of ['Explorer', 'Foodie', 'Chill', 'Adventurer', 'Wander and see what happens', 'Plan every stop', 'Follow what locals do', 'Slow and relaxed', 'See as much as possible', 'This weekend', 'Next month', 'Just dreaming for now']) expect(button(el, option)).toBeTruthy();
    expect([...el.querySelectorAll('button')].filter((b) => b.textContent === 'A bit of both')).toHaveLength(2);
    await click(button(el, 'Foodie'));
    expect(button(el, 'Foodie').getAttribute('aria-checked')).toBe('true');
    expect(el.textContent).toContain('128 people built a day like this today.');
    await click(next());

    expect(bubbles(el)).toContain('Save your 100 points + your day. It takes 20 seconds.');
    const buttons = [...el.querySelectorAll('button')].map((b) => b.textContent);
    expect(buttons.findIndex((t) => t.includes('Sign up with Google'))).toBeLessThan(buttons.findIndex((t) => t.includes('Create Account')));
    await click(button(el, 'Sign up with Google'));
    // Every tab in the bar (owner, 2026-11-14), the Map's words as they were.
    expect(el.textContent).toContain('Tab 1 of 5: Map');
    expect([...el.querySelectorAll('.tut-nav-item')].map((b) => b.textContent)).toEqual(['\u{1F310}Map', '\u{1F4CD}Landmarks', 'Mapr', '\u{1F5FA}\u{FE0F}Itinerary', '\u{1F3C6}Profile']);
    expect(el.querySelector('.tut-nav .mapr-tab-icon img')).toBeTruthy();
    expect(el.textContent).toContain('Try it: tap a pin.');
    expect(bubbles(el)).toContain("Tap a pin to see the place and check in when you're there.");
    for (let i = 0; i < 4; i++) await click(button(el, 'Next tab') || button(el, 'Finish'));
    expect(bubbles(el)).toContain("Your points, streaks and check-ins live here.");
    await click(button(el, 'Finish'));
    expect(bubbles(el)).toContain("See you tomorrow, traveler. I'll have 3 new places near you.");
    expect(el.querySelector('.oo-hook-photo img').getAttribute('src')).toBe('/onboarding/onboarding-see-you-tomorrow.jpg');
    await click(button(el, 'Finish'));

    // Step 9: onboarding only asks where home is (owner, 2026-11-14). No
    // pitch. The Hometown Transition moved to its own Test-tab subtab
    // (owner, 2026-12-02; HometownTransitionLab.jsx) and is no longer part
    // of this flow.
    expect(bubbles(el)).toContain("Where's home?");
    expect(el.textContent).not.toContain('already convinced');
    await click(button(el, 'Miami'));
    await click(button(el, 'Finish'));

    // Step 10: the real onboarding's last question, right before the finish.
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    expect(el.textContent).not.toContain('Tutorial finished');
    await click(button(el, 'Facebook'));

    expect(el.textContent).toContain('Tutorial finished');
    expect(el.textContent).toContain('Heard about us: Facebook (not saved, test only)');
    // No em dash anywhere in Official Onboarding (owner, 2026-11-14).
    expect(el.textContent).not.toContain('\u2014');
    expect(el.textContent).toContain('Signed up with: Google');
    expect(el.textContent).toContain('Categories: 3 picked, each +10: Food, Parks & Nature, Art & Culture');
    expect(el.textContent).toContain('First check-in: done');
    expect(el.textContent).toContain('tagScores changes');
    expect(el.textContent).toContain('What Mapr reads');
    expect(el.textContent).toContain('"No chains please"');
    expect(el.textContent).toContain('Location: Always');
    expect(el.textContent).toContain('Saved to itinerary: 3 stops');
    expect(el.querySelectorAll('.oo-summary-list li')).toHaveLength(3);
    // The Hometown Transition's picks are never reached in this flow anymore.
    expect(el.textContent).toContain('Picks: not saved');
    expect(el.textContent).toContain('What happened');
  });

  it("in the iOS app, yes opens Apple's prompt with no preview note", async () => {
    review.mockImplementationOnce(async () => ({ shown: true }));
    const el = await render();
    await click(el.querySelector('input[type="checkbox"]'));
    await click([...el.querySelectorAll('.lab-step')][5]);
    for (const t of ['Allow location', 'Allow While Using App', 'Change to Always Allow', 'Check in now', 'Yes, I love it']) await click(button(el, t));
    expect(review).toHaveBeenCalledOnce();
    expect(el.querySelector('.oo-review-note')).toBeNull();
    expect(bubbles(el)).toContain('Thank you. That really helps.');
  });

  it("the review ask is Apple's prompt only: PR #872's own review screen is gone", async () => {
    const el = await render();
    await click(el.querySelector('input[type="checkbox"]'));
    await click([...el.querySelectorAll('.lab-step')][5]);
    for (const t of ['Allow location', 'Allow While Using App', 'Change to Always Allow', 'Check in now']) await click(button(el, t));
    expect(el.querySelector('.oo-trial-seg, .oo-trial-switch')).toBeNull();
    expect([...el.querySelectorAll('button')].some((b) => /Trial/.test(b.textContent))).toBe(false);
    await click(button(el, 'Yes, I love it'));
    expect(review).toHaveBeenCalledOnce();
    expect(el.querySelector('.oo-review, .oo-review-stars, textarea')).toBeNull();
  });

  it('"Not yet" skips the review ask and it isn\'t asked again this session', async () => {
    const reach = async (el) => {
      await click([...el.querySelectorAll('.lab-step')][5]);
      await click(button(el, 'Allow location'));
      await click(button(el, 'Allow While Using App'));
      await click(button(el, 'Change to Always Allow'));
      await click(button(el, 'Check in now'));
    };
    let el = await render();
    const next = () => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Next \u{2192}');
    await click(el.querySelector('input[type="checkbox"]'));
    await reach(el);
    expect(bubbles(el)).toContain('would you leave us a review?');
    await click(button(el, 'Not yet'));
    expect(review).not.toHaveBeenCalled();
    expect(bubbles(el)).not.toContain('would you leave us a review?');
    expect(el.querySelector('.oo-review')).toBeNull();
    expect(next()).toBeTruthy();
    // A new run in the same session: no ask.
    container.remove();
    vi.resetModules();
    el = await render();
    await click(el.querySelector('input[type="checkbox"]'));
    await reach(el);
    expect(bubbles(el)).toContain('First check-in! +100.');
    expect(bubbles(el)).not.toContain('would you leave us a review?');
    // The Test-only link brings it back for the owner.
    await click(button(el, 'Show the ask again (Test only)'));
    expect(bubbles(el)).toContain('would you leave us a review?');
    expect(el.textContent).not.toContain('\u2014');
  });

  it("skipping the check-in doesn't block", async () => {
    const el = await render();
    await click([...el.querySelectorAll('.lab-step')][5]);
    await click(button(el, 'Not now'));
    expect(button(el, 'Check in now')).toBeFalsy();
    await click(button(el, 'Skip for now'));
    expect(bubbles(el)).toContain('What kind of traveler are you?');
  });

  // The Hometown Transition moved out to its own Test-tab subtab (owner,
  // 2026-12-02; HometownTransitionLab.jsx, built from HometownTransition.jsx).
  // Nothing in this simulation shows or mentions it anymore.
  it('never shows or mentions the Hometown Transition, the back-home notification, or their copy', async () => {
    const el = await render();
    for (const step of [...el.querySelectorAll('.lab-step')]) {
      await click(step);
      expect(el.textContent).not.toContain('Hometown Transition');
      expect(el.textContent).not.toMatch(/back[- ]home/i);
    }
    const { readFileSync } = await import('node:fs');
    for (const f of ['src/screens/OfficialOnboardingLab.jsx', 'src/screens/officialOnboardingSteps.js']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/Hometown Transition|back[- ]home|hometownSay|hometownNotification/i);
    }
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

  it('writes the summary from the real picks, never "picked nothing" or "I guessed" (owner, 2026-11-14)', async () => {
    const { summaryLines } = await import('./officialOnboardingSteps');
    const day = buildDay(miami, ['food'], []);
    const [line] = summaryLines({ city: miami, chips: ['food', 'parks-nature'], loved: ['Vizcaya'], stops: day });
    expect(line).toBe("Based on what you picked (Food and Parks & Nature) and the places you loved (Vizcaya), I built your Miami day around you. 3 stops, picked for you, in one afternoon. This isn't a guess. It's built from your picks.");
    for (const chips of [[], ['food']]) {
      const text = summaryLines({ city: miami, chips, stops: day }).join(' ');
      expect(text).not.toMatch(/picked nothing|I guessed|your your|\u2014/);
    }
  });

  it("says the reflection in the owner's words and turns picks into love-it answers", () => {
    expect(reflectLine(['food', 'local-life'])).toBe('Okay, you want food and nightlife. Got it.');
    expect(reflectLine([])).toContain('Got it.');
    expect(answersFromCats(['food']).map((a) => [a.card.tag, a.answer])).toEqual([['food', 'love']]);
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

// Step 5, the first Mapr day (owner, 2026-12-03): a real numbered list, two
// pages that each fit an iPhone, and "Save to itinerary" that keeps the day
// in the simulation's memory only.
describe('Official Onboarding: the first Mapr day (Act 2, step 5)', () => {
  const firestoreWrites = vi.fn();

  async function atRoute() {
    vi.doMock('firebase/firestore', async (orig) => {
      const real = await orig();
      const spy = (name) => (...a) => (firestoreWrites(name, ...a), Promise.resolve());
      return { ...real, setDoc: spy('setDoc'), addDoc: spy('addDoc'), updateDoc: spy('updateDoc'), writeBatch: () => ({ set: spy('batch.set'), update: spy('batch.update'), commit: async () => {} }) };
    });
    const el = await render();
    await click([...el.querySelectorAll('.lab-step')].find((b) => b.textContent === '5. First Mapr pick'));
    return el;
  }
  const next = (el) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Next \u{2192}');
  // No element in the scene scrolls on its own (no inner scroll areas).
  const scrolls = (root) =>
    [root, ...root.querySelectorAll('*')].filter((n) => {
      const cs = getComputedStyle(n);
      return [cs.overflow, cs.overflowX, cs.overflowY, n.style.overflow, n.style.overflowY].some((v) => v === 'scroll' || v === 'auto');
    });
  afterEach(() => {
    firestoreWrites.mockClear();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('shows the day as a heading, a real numbered list with no arrows, and a meta line', async () => {
    const el = await atRoute();
    const list = el.querySelector('.mapr-bubble ol.oo-day-list');
    expect(list).toBeTruthy();
    expect(list.querySelectorAll('li')).toHaveLength(3);
    expect(el.querySelector('.oo-day-title').textContent).toBe('Your Miami day');
    expect(el.querySelector('.oo-day-meta').textContent).toMatch(/^3 stops · \d+ m$/);
    const bubble = list.closest('.mapr-bubble').textContent;
    expect(bubble).not.toContain('\u{2192}');
    expect(bubble).not.toMatch(/: 1\./);
  });

  it('splits the scene into two pages with Next, and nothing in it scrolls', async () => {
    const el = await atRoute();
    const scene = el.querySelector('.oo-page');
    expect(el.textContent).toContain('Page 1 of 2');
    expect(el.querySelector('.intro-map')).toBeTruthy();
    expect(el.textContent).not.toContain('Arrive prepared');
    expect(button(el, 'Save to itinerary')).toBeFalsy();
    expect(scrolls(scene)).toEqual([]);
    await click(next(el));
    expect(el.textContent).toContain('Page 2 of 2');
    expect(el.querySelector('.oo-day-list')).toBeNull();
    expect(el.querySelector('.intro-map')).toBeNull();
    expect(bubbles(el)).toContain('Arrive prepared at');
    expect(el.querySelector('.intro-prepared')).toBeTruthy();
    expect(scrolls(el.querySelector('.oo-page'))).toEqual([]);
    // The CSS for these pages adds no scroll areas either.
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/styles/ux-3.css', 'utf8');
    const rules = css.match(/[^{}]*\.oo-(?:page|day-[a-z]+|intro|summary-list)[^{}]*\{[^}]*\}/g) || [];
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) expect(r, r).not.toMatch(/overflow[^:]*:\s*(auto|scroll)/);
  });

  it('"Save to itinerary" keeps the day in the simulation only (no Firestore, localStorage or sessionStorage), shows it saved, and lists it in the summary', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const el = await atRoute();
    const names = [...el.querySelectorAll('.oo-day-list li')].map((li) => li.textContent);
    await click(next(el));
    expect(button(el, 'Save this day')).toBeFalsy();
    const save = button(el, 'Save to itinerary');
    expect(save.textContent).toBe('Save to itinerary');
    expect(save.disabled).toBe(false);
    // The saved line is in the page from the start, so screen readers hear it.
    const status = el.querySelector('.oo-save-status');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('');
    expect(next(el)).toBeFalsy();
    await click(save);
    // One button: Save turns into Next, with the saved line above it.
    expect(el.querySelector('.oo-save-status')).toBe(status);
    expect(status.textContent).toBe('Saved to itinerary \u{2713}');
    expect(button(el, 'Save to itinerary')).toBeFalsy();
    expect(el.querySelectorAll('.oo-page button.btn-primary')).toHaveLength(1);
    await click(next(el));
    expect(bubbles(el)).toContain('Allow location Always');
    // On to the summary: the saved itinerary is there, stop by stop, in order.
    await click([...el.querySelectorAll('.lab-step')].find((b) => b.textContent === '10. How did you hear'));
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain('Tutorial finished');
    expect(el.textContent).toMatch(/Saved to itinerary: 3 stops · \d+ m \(test only, not stored\)/);
    expect([...el.querySelectorAll('.oo-summary-list li')].map((li) => li.textContent)).toEqual(names);
    // The control bar's log says it was a test save, not an account save.
    expect(el.textContent).toMatch(/Saved to itinerary: 3 stops, \d+ m \(test only, not stored\)/);
    expect(el.textContent).not.toMatch(/Saved the day \(pretend\)/);
    expect(firestoreWrites).not.toHaveBeenCalled();
    // Nothing persists: no localStorage, no sessionStorage.
    expect(setItem.mock.contexts.filter((c) => c === localStorage)).toEqual([]);
    expect(setItem.mock.contexts.filter((c) => c === sessionStorage)).toEqual([]);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('without a save, the summary says the day was not saved', async () => {
    const el = await atRoute();
    await click([...el.querySelectorAll('.lab-step')].find((b) => b.textContent === '10. How did you hear'));
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain('(not saved to itinerary)');
    expect(el.querySelector('.oo-summary-list')).toBeNull();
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
    const shown = [...el.querySelectorAll('.heard-from-option')].map((b) => b.textContent);
    expect(shown).toEqual(ORDER);
    expect(shown).toEqual(HEARD_FROM.map((o) => o.label));
    expect(el.textContent).not.toContain('News article');
    expect(button(el, 'Skip')).toBeTruthy();
    const { OO_STEPS } = await import('./officialOnboardingSteps');
    expect(OO_STEPS.at(-1).id).toBe('heard');
  });

  it('one tap advances to the finish and writes nothing', async () => {
    const el = await atHeard();
    await click(button(el, 'Instagram'));
    expect(el.textContent).toContain('Tutorial finished');
    expect(el.textContent).toContain('Heard about us: Instagram (not saved, test only)');
    expect(firestoreWrites).not.toHaveBeenCalled();
    expect(realSave).not.toHaveBeenCalled();
  });

  it('Other opens a 100-character box with Save; Skip stays; Save advances and writes nothing', async () => {
    const el = await atHeard();
    await click(button(el, 'Other'));
    expect(el.textContent).not.toContain('Tutorial finished');
    expect(button(el, 'Skip')).toBeTruthy();
    const input = el.querySelector('.heard-from-other-input');
    expect(input.maxLength).toBe(100);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'A ski instructor');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button(el, 'Save'));
    expect(el.textContent).toContain('Tutorial finished');
    expect(el.textContent).toContain('Heard about us: Other (A ski instructor) (not saved, test only)');
    expect(firestoreWrites).not.toHaveBeenCalled();
    expect(realSave).not.toHaveBeenCalled();
  });

  it('Skip advances, with or without the Other box open, and writes nothing', async () => {
    let el = await atHeard();
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain('Tutorial finished');
    expect(el.textContent).toContain('Heard about us: skipped');
    container.remove();
    vi.resetModules();
    el = await atHeard();
    await click(button(el, 'Other'));
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain('Tutorial finished');
    expect(firestoreWrites).not.toHaveBeenCalled();
    expect(realSave).not.toHaveBeenCalled();
  });

  it('never imports the saving code: the screen and the answers are Firestore-free', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['src/components/HeardFromQuestion.jsx', 'src/lib/heardFromOptions.js']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/firebase|saveHeardFrom|setDoc/);
    }
    const lab = readFileSync('src/screens/OfficialOnboardingLab.jsx', 'utf8');
    expect(lab).not.toMatch(/saveHeardFrom|from '\.\.\/lib\/heardFrom'/);
  });
});
