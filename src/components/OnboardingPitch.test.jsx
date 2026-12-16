// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import OnboardingPitch from './OnboardingPitch';
import { PITCH_SCREENS } from './onboardingPitchScreens';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  container = null;
});

async function render(props) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(<OnboardingPitch {...props} />);
  });
  return container;
}

const click = (el) => act(async () => el.click());
const buttons = (el) => [...el.querySelectorAll('button')];
const primary = (el) => el.querySelector('button.btn-primary');
const say = (el) => el.querySelector('.mapr-bubble').textContent;
// No page dots: the pitch doesn't swipe, so dots would promise a gesture
// that isn't there.
const noDots = (el) => !el.querySelector('.onb-pitch-dots, .onb-pitch-dot') && ![...el.querySelectorAll('[aria-label]')].some((n) => /Page \d+ of \d+/.test(n.getAttribute('aria-label')));
const account = (el) => buttons(el).find((b) => b.textContent === 'I already have an account');

describe('OnboardingPitch', () => {
  it('has three screens: the problem, then Mapr, then the map', () => {
    expect(PITCH_SCREENS).toHaveLength(3);
    expect(PITCH_SCREENS[0].say).toBe('Does this sound like you? You land somewhere new and waste hours figuring out where to go, and still end up at the tourist traps.');
    expect(PITCH_SCREENS[1].say).toMatch(/^Hi, I'm Mapr/);
    expect(PITCH_SCREENS[2].say).toBe("We'll build your day from what you like. Tell me what you're into and we'll line up the places.");
  });

  it('shows the three screens in order, Next advances, and onDone runs after the last', async () => {
    const onDone = vi.fn();
    const el = await render({ onDone });
    // Screen 1: the problem, the confused traveler photo.
    expect(say(el)).toBe(PITCH_SCREENS[0].say);
    expect(el.querySelector('.tbay')).toBeNull();
    expect(el.querySelector('img.oo-intro-img.photo').getAttribute('src')).toBe(PITCH_SCREENS[0].image);
    expect(noDots(el)).toBe(true);
    expect(primary(el).textContent).toBe('Next \u{2192}');
    await click(primary(el));
    // Screen 2: Mapr's intro, the vector scene.
    expect(say(el)).toBe(PITCH_SCREENS[1].say);
    expect(el.querySelector('.tbay')).toBeTruthy();
    expect(el.querySelector('img.oo-intro-img')).toBeNull();
    expect(noDots(el)).toBe(true);
    expect(primary(el).textContent).toBe('Next \u{2192}');
    expect(onDone).not.toHaveBeenCalled();
    await click(primary(el));
    // Screen 3: the real map with one you-are-here dot.
    expect(say(el)).toBe(PITCH_SCREENS[2].say);
    expect(el.querySelector('.oo-intro-map .intro-map.leaflet-container')).toBeTruthy();
    expect(el.querySelectorAll('.oo-you-are-here')).toHaveLength(1);
    // Four stops, numbered 1 to 4 (owner, 2026-12-11).
    expect([...el.querySelectorAll('.oo-intro-map .intro-map-pin-num')].map((n) => n.textContent)).toEqual(['1', '2', '3', '4']);
    expect(noDots(el)).toBe(true);
    expect(primary(el).textContent).toBe("Let's build my day \u{2192}");
    expect(onDone).not.toHaveBeenCalled();
    await click(primary(el));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Go Back steps back through the three screens, with no page dots on any', async () => {
    const el = await render({ onDone: () => {}, initialScreen: 2 });
    const back = () => el.querySelector('button.go-back');
    expect(say(el)).toBe(PITCH_SCREENS[2].say);
    expect(noDots(el)).toBe(true);
    await click(back());
    expect(say(el)).toBe(PITCH_SCREENS[1].say);
    expect(el.querySelector('.tbay')).toBeTruthy();
    expect(noDots(el)).toBe(true);
    await click(back());
    expect(say(el)).toBe(PITCH_SCREENS[0].say);
    expect(el.querySelector('img.oo-intro-img.photo')).toBeTruthy();
    expect(noDots(el)).toBe(true);
    expect(back()).toBeFalsy();
  });

  it("starts loading screen 3's road routes on screen 1, before the map shows", async () => {
    vi.resetModules();
    const load = vi.fn(() => Promise.resolve({}));
    vi.doMock('../lib/onboardingRoutes', async (orig) => ({ ...(await orig()), loadOnboardingRoutes: load }));
    const { default: Pitch } = await import('./OnboardingPitch');
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<Pitch onDone={() => {}} />);
    });
    expect(say(container)).toBe(PITCH_SCREENS[0].say);
    expect(container.querySelector('.intro-map')).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    vi.doUnmock('../lib/onboardingRoutes');
  });

  it('has no lab wrappers: no phone frame and no "Screen i of N" counter', async () => {
    const el = await render({ onDone: () => {} });
    expect(el.querySelector('.tut-phone')).toBeNull();
    expect(el.querySelector('.tut-count')).toBeNull();
    expect(el.textContent).not.toContain('Screen 1 of');
  });

  it('shows "I already have an account" on the first screen only, and only when onHaveAccount is given', async () => {
    const onHaveAccount = vi.fn();
    const onDone = vi.fn();
    const el = await render({ onDone, onHaveAccount });
    expect(account(el)).toBeTruthy();
    await click(account(el));
    expect(onHaveAccount).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    await click(primary(el));
    expect(account(el)).toBeFalsy();
  });

  it('leaves the have-account link out without onHaveAccount', async () => {
    const el = await render({ onDone: () => {} });
    expect(account(el)).toBeFalsy();
    expect(buttons(el)).toHaveLength(1);
  });
});
