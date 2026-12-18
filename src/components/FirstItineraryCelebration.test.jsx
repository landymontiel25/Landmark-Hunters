// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const shareLink = vi.fn(async () => ({ method: 'web' }));
vi.mock('../lib/share', () => ({ shareLink: (...a) => shareLink(...a) }));
let reduced = false;
vi.mock('../lib/fluidSpring', () => ({ prefersReducedMotion: () => reduced }));
const { default: FirstItineraryCelebration, BUTTONS_SHOWN_MS } = await import('./FirstItineraryCelebration');
const { FIRST_ITINERARY_COPY: COPY } = await import('./firstItineraryCopy');

let root;
let host;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  reduced = false;
  shareLink.mockClear();
});

async function render(props = {}) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const onDone = vi.fn();
  await act(async () => root.render(<FirstItineraryCelebration onDone={onDone} city="Miami" username="sam" {...props} />));
  const el = document.body.querySelector('[data-testid="first-itinerary-celebration"]');
  return { el, onDone };
}
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text);
const click = (b) => act(async () => b.click());
// Past the buttons' fade-in (a first tap before it only skips).
const shown = () => act(() => new Promise((r) => setTimeout(r, 450)));

describe('FirstItineraryCelebration', () => {
  it('shows the exact headline, +100 points, Mapr share push and both buttons, as a dialog over the page', async () => {
    const { el } = await render();
    expect(el.getAttribute('role')).toBe('dialog');
    expect(el.querySelector('h1').textContent).toBe('Congratulations on making your first itinerary');
    expect(el.querySelector('.fic-points').textContent).toBe('+100 points');
    expect(el.querySelector('.nl-mapr').textContent).toBe(
      "Share your trip and you'll have company at the stops. You'll get 100 points for each new friend who signs up from your link, verifies their number and checks in."
    );
    expect(button(el, 'Share my trip')).toBeTruthy();
    expect(button(el, 'Not now')).toBeTruthy();
    // The big version: the burst of numbered trip pins.
    expect(el.hasAttribute('data-calm')).toBe(false);
    expect(el.querySelectorAll('.fic-pin').length).toBeGreaterThan(0);
    expect([...el.querySelectorAll('.fic-pin')].map((p) => p.textContent).slice(0, 3)).toEqual(['1', '2', '3']);
    // Rendered on <body>, so the step's fit-to-screen zoom never scales it.
    expect(el.parentElement).toBe(document.body);
  });

  it('"Share my trip" shares the trip with the invite link; then "Continue" moves on', async () => {
    const { el, onDone } = await render();
    await shown();
    await click(button(el, 'Share my trip'));
    expect(shareLink).toHaveBeenCalledWith({
      title: 'Landmark Hunters',
      text: 'I planned my first trip to Miami on Landmark Hunters. Come along and check in with me.',
      url: 'https://landmarkhunters.com/?ref=sam',
    });
    expect(onDone).not.toHaveBeenCalled();
    await click(button(el, 'Continue'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a copied link says so; a cancelled share sheet keeps "Not now"', async () => {
    shareLink.mockResolvedValueOnce({ method: 'web', cancelled: true });
    const { el } = await render();
    await shown();
    await click(button(el, 'Share my trip'));
    expect(button(el, 'Not now')).toBeTruthy();
    shareLink.mockResolvedValueOnce({ method: 'clipboard' });
    await click(button(el, 'Share my trip'));
    expect(el.querySelector('[role="status"]').textContent).toBe('Link copied');
  });

  it('a tap on a button before it shows only skips to the end state; the next one works', async () => {
    const { el, onDone } = await render();
    await click(button(el, 'Not now'));
    expect(onDone).not.toHaveBeenCalled();
    expect(el.hasAttribute('data-skipped')).toBe(true);
    await click(button(el, 'Not now'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('"Not now" goes on with one tap once the buttons show (by 400 ms)', async () => {
    const { el, onDone } = await render();
    await shown();
    await click(button(el, 'Not now'));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(BUTTONS_SHOWN_MS).toBeLessThanOrEqual(600);
  });

  it("the headline's focus on open draws no ring; the buttons keep theirs", async () => {
    const { el } = await render();
    expect(document.activeElement).toBe(el.querySelector('h1'));
    const css = readFileSync('src/components/FirstItineraryCelebration.css', 'utf8');
    expect(css).toMatch(/\.fic \.fic-title:focus,\s*\.fic \.fic-title:focus-visible \{\s*outline: none;/);
    expect(css).not.toMatch(/\.fic[^{]*button[^{]*\{[^}]*outline: none/);
  });

  it('a tap anywhere skips to the end state', async () => {
    const { el } = await render();
    expect(el.hasAttribute('data-skipped')).toBe(false);
    await click(el.querySelector('.fic-body'));
    expect(el.hasAttribute('data-skipped')).toBe(true);
    // Every piece's resting style is its end state; a skip turns the
    // animations off (FirstItineraryCelebration.css).
    const css = readFileSync('src/components/FirstItineraryCelebration.css', 'utf8');
    expect(css).toMatch(/\.fic\[data-skipped\] \.fic-piece \{\s*animation: none;/);
  });

  it('a guest: the points wait for sign-up, and the share is the app link with no referral', async () => {
    const { el } = await render({ guest: true, username: null });
    await shown();
    expect(el.textContent).toContain("Your 100 points are waiting for you. They're yours once you sign up.");
    expect(el.querySelector('.nl-mapr').textContent).toBe(
      "Share your trip and you'll have company at the stops. Once you sign up, you'll get 100 points for each new friend who joins from your link, verifies their number and checks in."
    );
    await click(button(el, 'Share my trip'));
    expect(shareLink.mock.calls[0][0].url).toBe('https://landmarkhunters.com');
  });

  it("an unverified email account: the celebration stays, and says the points wait for the email", async () => {
    const { el } = await render({ verifyEmail: true });
    await shown();
    expect(el.querySelector('h1').textContent).toBe(COPY.headline);
    expect(el.textContent).toContain("Your 100 points are waiting for you. They're yours once you verify your email.");
    expect(el.textContent).not.toContain('once you sign up');
  });

  it('a paid account shows no waiting note', async () => {
    const { el } = await render();
    await shown();
    expect(el.textContent).not.toContain('are waiting for you');
  });

  it('Reduce Motion: the calm version, the same end state with no burst', async () => {
    reduced = true;
    const { el, onDone } = await render();
    expect(el.hasAttribute('data-calm')).toBe(true);
    expect(el.querySelector('.fic-burst')).toBeNull();
    expect(el.querySelector('h1').textContent).toBe(COPY.headline);
    expect(el.querySelector('.fic-points').textContent).toBe('+100 points');
    expect(button(el, 'Not now')).toBeTruthy();
    // The global Reduce Motion rule cuts animations to 0.01ms; the calm fade
    // keeps its 150 ms on purpose.
    const css = readFileSync('src/components/FirstItineraryCelebration.css', 'utf8');
    expect(css).toMatch(/\.fic\[data-calm\] \{\s*animation: fic-fade 150ms/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*\.fic\[data-calm\]:not\(\[data-skipped\]\) \{\s*animation-duration: 150ms !important;/);
    // Nothing fades up late: the buttons work on the first tap.
    await click(button(el, 'Not now'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('the lab shares nothing and says nothing is awarded', async () => {
    const note = vi.fn();
    const { el } = await render({ lab: true, note });
    await shown();
    expect(el.textContent).toContain("This is a test run, so nothing's awarded here.");
    await click(button(el, 'Share my trip'));
    expect(shareLink).not.toHaveBeenCalled();
    expect(note).toHaveBeenCalledWith('Share my trip (lab: nothing shared)');
  });

  it('motion budget: transform and opacity only, nothing past 1.6 s, the buttons in by 600 ms', () => {
    const css = readFileSync('src/components/FirstItineraryCelebration.css', 'utf8');
    // Keyframes move only transform and opacity.
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    expect(frames.length).toBeGreaterThan(0);
    for (const f of frames) {
      const props = [...f.matchAll(/^\s*([a-z-]+):/gm)].map((m) => m[1]);
      expect(props.every((p) => p === 'transform' || p === 'opacity')).toBe(true);
    }
    expect(css).not.toMatch(/filter\s*:/);
    // The burst: 1000 ms plus at most 150 ms of delay.
    expect(css).toMatch(/fic-burst 1000ms/);
    // Mapr's line and the buttons: 240 ms after 280 ms.
    expect(css).toMatch(/\.fic-after \{[\s\S]*?animation: fic-rise 240ms var\(--fic-ease-out\) 280ms both;/);
  });
});
