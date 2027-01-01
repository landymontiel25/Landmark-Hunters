// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, StrictMode } from 'react';
import { readFileSync } from 'node:fs';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let reduced = false;
vi.mock('../lib/fluidSpring', () => ({ prefersReducedMotion: () => reduced }));
const { default: LaunchIntro, OUT_AT_MS, EXIT_MS, FADE_MS, OUT_MS, SKIP_EXIT_MS, SKIP_FADE_MS, SKIP_OUT_MS, CALM_OUT_AT_MS, CALM_OUT_MS, LOAD_CAP_MS, END_GRACE_MS } = await import('./LaunchIntro');
const { default: LaunchIntroHost } = await import('./LaunchIntroHost');
const { resetLaunchIntroForTests } = await import('../lib/launchIntro');

let root;
let host;
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  reduced = false;
  vi.useRealTimers();
});

async function render(ui) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(ui));
}
const intro = () => document.body.querySelector('[data-testid="launch-intro"]');
const wait = (ms) => act(async () => vi.advanceTimersByTime(ms));
// The logo's load event (jsdom never loads images on its own).
const loadLogo = () => act(async () => intro().querySelector('img.li-mark').dispatchEvent(new Event('load')));
// jsdom runs no CSS animations, so the animationend events are fired here.
const ended = (target, animationName) =>
  act(async () => {
    const e = new Event('animationend', { bubbles: true });
    Object.defineProperty(e, 'animationName', { value: animationName });
    target.dispatchEvent(e);
  });
const endUp = () => ended(intro().querySelector('.li-exit-up'), 'li-shoot-up');
const endDown = () => ended(intro().querySelector('.li-exit-down'), 'li-shoot-down');
const endFade = () => ended(intro(), 'li-out');
// With no events at all, the fallbacks: the exit's, then the fade's.
const OUT_FALLBACK_MS = OUT_MS + 2 * END_GRACE_MS;
// Before 2026-12-31: exit at 1,500 ms, 380 ms exit, 180 ms fade, and the
// Reduce Motion hold ended at 850 ms. The owner asked for at least 2 s more.
const OLD_TOTAL_MS = 1500 + 380 + 180;
const OLD_CALM_OUT_AT_MS = 850;
// Flips the page hidden and back, as iOS does on leaving the app and
// returning to it, with the events a resume fires.
const backgroundAndResume = () =>
  act(async () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('focus'));
  });

describe('LaunchIntro', () => {
  it('shows the logo mark and "Landmark Hunters" below it, as one image named for the app, on <body>', async () => {
    await render(<LaunchIntro onDone={() => {}} />);
    const el = intro();
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Landmark Hunters');
    expect(el.parentElement).toBe(document.body);
    const mark = el.querySelector('img.li-mark');
    expect(mark.getAttribute('src')).toBe('/logo.png');
    expect(mark.getAttribute('alt')).toBe('');
    expect(el.querySelector('.li-name').textContent).toBe('Landmark Hunters');
    // The words come after the mark.
    expect(el.querySelector('.li-drop').compareDocumentPosition(el.querySelector('.li-name')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It takes no focus and has nothing focusable.
    expect(el.querySelectorAll('button, a, [tabindex]').length).toBe(0);
    expect(el.contains(document.activeElement)).toBe(false);
    expect(el.dataset.phase).toBe('in');
    expect(el.hasAttribute('data-calm')).toBe(false);
  });

  it('plays, shoots the pieces off, fades the cover and calls onDone once, in about 4.06 s', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await loadLogo();
    await wait(OUT_AT_MS - 1);
    expect(intro().dataset.phase).toBe('in');
    await wait(1);
    // The exit starts; the cover stays opaque and keeps taking taps.
    expect(intro().dataset.phase).toBe('out');
    expect(intro().hasAttribute('data-fading')).toBe(false);
    // A busy main thread runs the CSS late: past EXIT_MS the cover still
    // waits for the pieces to actually leave.
    await wait(EXIT_MS + 50);
    expect(intro().hasAttribute('data-fading')).toBe(false);
    // Other animations ending, or one exit alone, start nothing.
    await ended(intro().querySelector('.li-drop'), 'li-fall');
    await ended(intro().querySelector('.li-exit-down'), 'li-shoot-up');
    await endUp();
    expect(intro().hasAttribute('data-fading')).toBe(false);
    await endDown();
    // Both pieces are gone: now the cover fades.
    expect(intro().hasAttribute('data-fading')).toBe(true);
    // onDone waits for the fade itself to end, not a timer.
    await wait(FADE_MS + 50);
    expect(onDone).not.toHaveBeenCalled();
    await ended(intro().querySelector('.li-exit-up'), 'li-out');
    expect(onDone).not.toHaveBeenCalled();
    await endFade();
    expect(onDone).toHaveBeenCalledTimes(1);
    await endFade();
    expect(EXIT_MS).toBe(380);
    expect(FADE_MS).toBeGreaterThanOrEqual(150);
    expect(FADE_MS).toBeLessThanOrEqual(200);
    expect(OUT_MS).toBe(EXIT_MS + FADE_MS);
    expect(OUT_AT_MS + OUT_MS).toBeGreaterThanOrEqual(OLD_TOTAL_MS + 2000);
    expect(OUT_AT_MS + OUT_MS).toBeLessThanOrEqual(4300);
    await wait(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('stays fully up at least 2 s longer than before (old 2,060 ms total), every event on time', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await loadLogo();
    let t = 0;
    const step = async (ms) => {
      await wait(ms);
      t += ms;
    };
    // Through the old total and 2 s past the old exit: still in, opaque,
    // catching taps.
    await step(OLD_TOTAL_MS);
    expect(intro().dataset.phase).toBe('in');
    await step(1500 + 2000 - 1 - t);
    expect(intro().dataset.phase).toBe('in');
    expect(intro().hasAttribute('data-fading')).toBe(false);
    await step(OUT_AT_MS - t);
    expect(intro().dataset.phase).toBe('out');
    // The browser ends each animation exactly on time.
    await step(EXIT_MS);
    await endUp();
    await endDown();
    expect(intro().hasAttribute('data-fading')).toBe(true);
    await step(FADE_MS);
    expect(onDone).not.toHaveBeenCalled();
    await endFade();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(t).toBeGreaterThanOrEqual(OLD_TOTAL_MS + 2000);
  });

  it('if the animationend events never come, fallbacks start the fade and then call onDone, once', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await loadLogo();
    await wait(OUT_AT_MS);
    expect(intro().dataset.phase).toBe('out');
    await wait(EXIT_MS + END_GRACE_MS - 1);
    expect(intro().hasAttribute('data-fading')).toBe(false);
    await wait(1);
    expect(intro().hasAttribute('data-fading')).toBe(true);
    await wait(FADE_MS + END_GRACE_MS - 1);
    expect(onDone).not.toHaveBeenCalled();
    await wait(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    await wait(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('holds the timeline until the logo has loaded; the cover is up at once', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    const el = intro();
    // The cover is there from the first frame, the pieces wait.
    expect(el).toBeTruthy();
    expect(el.hasAttribute('data-ready')).toBe(false);
    await wait(LOAD_CAP_MS - 50);
    expect(el.hasAttribute('data-ready')).toBe(false);
    await loadLogo();
    expect(el.hasAttribute('data-ready')).toBe(true);
    // The timeline runs from the load, not from the mount.
    await wait(OUT_AT_MS - 1);
    expect(el.dataset.phase).toBe('in');
    await wait(1);
    expect(el.dataset.phase).toBe('out');
    // The cap that would have passed meanwhile starts nothing twice.
    await wait(OUT_MS + 5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a logo that never loads starts it at the cap, and one that errors starts it at once (fail open)', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await wait(LOAD_CAP_MS - 1);
    expect(intro().hasAttribute('data-ready')).toBe(false);
    await wait(1);
    expect(intro().hasAttribute('data-ready')).toBe(true);
    await wait(OUT_AT_MS + OUT_FALLBACK_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    host.remove();
    root = null;

    const onDone2 = vi.fn();
    await render(<LaunchIntro onDone={onDone2} />);
    await act(async () => intro().querySelector('img.li-mark').dispatchEvent(new Event('error')));
    expect(intro().hasAttribute('data-ready')).toBe(true);
    await wait(OUT_AT_MS + OUT_FALLBACK_MS);
    expect(onDone2).toHaveBeenCalledTimes(1);
  });

  it('the CSS keeps every piece paused until the logo is ready', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    expect(css).toMatch(/\.li:not\(\[data-ready\]\) \.li-name \{\s*animation-play-state: paused;/);
    expect(readFileSync('index.html', 'utf8')).toContain('<link rel="preload" as="image" href="/logo.png" />');
  });

  it('a tap mid-hold (during the breath) still skips at once and frees the app fast', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await loadLogo();
    await wait(2000);
    const el = intro();
    expect(el.dataset.phase).toBe('in');
    await act(async () => el.click());
    expect(el.hasAttribute('data-skipped')).toBe(true);
    expect(el.dataset.phase).toBe('out');
    // Even with no animation events at all, the fallbacks free the app
    // well before the timeline would have.
    await wait(SKIP_OUT_MS + 2 * END_GRACE_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    await wait(OUT_AT_MS + 5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a tap anywhere plays the exit fast and dismisses, once', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await wait(100);
    const el = intro();
    await act(async () => el.click());
    await act(async () => el.click());
    expect(el.hasAttribute('data-skipped')).toBe(true);
    expect(el.dataset.phase).toBe('out');
    // The same chain: the fade waits for both exits, onDone for the fade.
    await wait(SKIP_EXIT_MS + 50);
    expect(el.hasAttribute('data-fading')).toBe(false);
    await endUp();
    await endDown();
    expect(el.hasAttribute('data-fading')).toBe(true);
    await wait(SKIP_FADE_MS + 50);
    expect(onDone).not.toHaveBeenCalled();
    await endFade();
    expect(SKIP_EXIT_MS).toBe(220);
    expect(SKIP_FADE_MS).toBe(120);
    expect(SKIP_OUT_MS).toBe(SKIP_EXIT_MS + SKIP_FADE_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    await wait(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('touch-down alone never skips; the click does, and it never reaches the app underneath', async () => {
    const onDone = vi.fn();
    const underneath = vi.fn();
    const appClick = vi.fn();
    await render(
      <div onClick={appClick}>
        <button type="button" onClick={underneath}>
          Play
        </button>
        <LaunchIntro onDone={onDone} />
      </div>
    );
    const el = intro();
    await act(async () => {
      el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      el.dispatchEvent(new Event('touchstart', { bubbles: true }));
    });
    // Still playing and still taking taps, so the lift lands on the cover.
    expect(el.dataset.phase).toBe('in');
    expect(el.hasAttribute('data-skipped')).toBe(false);
    await act(async () => el.click());
    expect(el.dataset.phase).toBe('out');
    expect(el.hasAttribute('data-skipped')).toBe(true);
    // The skipping click went to the cover only: not the button below it,
    // and it doesn't bubble up the React tree into the app.
    expect(underneath).not.toHaveBeenCalled();
    expect(appClick).not.toHaveBeenCalled();
    await wait(SKIP_OUT_MS + 2 * END_GRACE_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Strict Mode: one cover, and onDone once', async () => {
    const onDone = vi.fn();
    await render(
      <StrictMode>
        <LaunchIntro onDone={onDone} />
      </StrictMode>
    );
    expect(document.querySelectorAll('[data-testid="launch-intro"]').length).toBe(1);
    await loadLogo();
    await wait(OUT_AT_MS);
    expect(document.querySelectorAll('[data-testid="launch-intro"]').length).toBe(1);
    await endUp();
    await endDown();
    expect(intro().hasAttribute('data-fading')).toBe(true);
    await endFade();
    expect(onDone).toHaveBeenCalledTimes(1);
    await wait(5000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Reduce Motion: no fall, the end state fades in, holds and dismisses', async () => {
    reduced = true;
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    expect(intro().hasAttribute('data-calm')).toBe(true);
    // No spring easings are handed to the CSS.
    expect(intro().style.getPropertyValue('--li-squash')).toBe('');
    await loadLogo();
    // The hold is 2 s longer than the old 850 ms.
    expect(CALM_OUT_AT_MS).toBeGreaterThanOrEqual(OLD_CALM_OUT_AT_MS + 2000);
    await wait(CALM_OUT_AT_MS - 1);
    expect(intro().dataset.phase).toBe('in');
    expect(intro().hasAttribute('data-fading')).toBe(false);
    await wait(1);
    expect(intro().dataset.phase).toBe('out');
    // No exit to wait for: the cover fades at once (150 ms in the CSS).
    expect(intro().hasAttribute('data-fading')).toBe(true);
    expect(CALM_OUT_MS).toBe(150);
    expect(onDone).not.toHaveBeenCalled();
    await endFade();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('the CSS is transform and opacity only, with a Reduce Motion fade of 150 ms that beats the global rule', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    const props = [...css.matchAll(/@keyframes[^{]+\{([\s\S]*?\n)\}/g)].flatMap((m) => [...m[1].matchAll(/^\s*([a-z-]+)\s*:/gm)].map((p) => p[1]));
    expect(props.length).toBeGreaterThan(0);
    expect([...new Set(props)].sort()).toEqual(['opacity', 'transform']);
    const media = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(media).toContain('animation-duration: 150ms !important');
    expect(css).toContain('pointer-events: none');
  });

  it('on the way out the mark shoots up off the top and the name drops off the bottom, ease-in, before the cover fades', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    const rule = (sel) => {
      const i = css.indexOf(`${sel} {`);
      expect(i).toBeGreaterThan(-1);
      return css.slice(i, css.indexOf('}', i));
    };
    const frames = (name) => {
      const m = css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?\\n)\\}`));
      expect(m).toBeTruthy();
      return m[1];
    };
    const up = rule(".li[data-phase='out'] .li-exit-up");
    const down = rule(".li[data-phase='out'] .li-exit-down");
    expect(up).toContain('animation: li-shoot-up 380ms cubic-bezier(0.55, 0, 1, 0.45) both;');
    expect(down).toContain('animation: li-shoot-down 380ms cubic-bezier(0.55, 0, 1, 0.45) both;');
    // Up is negative, past the top edge; down is positive, past the bottom.
    expect(frames('li-shoot-up')).toMatch(/to \{\s*transform: translateY\(calc\(-50vh - 100%\)\);/);
    expect(frames('li-shoot-down')).toMatch(/to \{\s*transform: translateY\(calc\(50vh \+ 100%\)\);/);
    expect(rule(".li[data-phase='out'][data-skipped] .li-exit-up,\n.li[data-phase='out'][data-skipped] .li-exit-down")).toContain('animation-duration: 220ms;');
    // The cover fades only once fading is set (after the exit), not on the
    // out phase, and only then lets taps through.
    expect(css).not.toMatch(/\.li\[data-phase='out'\] \{/);
    const fade = rule('.li[data-fading]');
    expect(fade).toContain('animation: li-out 180ms');
    expect(fade).toContain('pointer-events: none;');
    expect(rule('.li[data-fading][data-skipped]')).toContain('animation-duration: 120ms;');
    // The slam keyframes stay on their own elements, inside the wrappers.
    expect(rule('.li-drop')).toContain('animation: li-fall');
    // A tap freezes the pieces where they are instead of snapping them.
    expect(css).toMatch(/\.li\[data-skipped\] \.li-name \{\s*animation-play-state: paused;/);
  });

  it('wraps the mark and the name in their own exit wrappers', async () => {
    await render(<LaunchIntro onDone={() => {}} />);
    const el = intro();
    expect(el.querySelector('.li-exit-up > .li-drop > .li-breathe > img.li-mark')).toBeTruthy();
    expect(el.querySelector('.li-exit-down > .li-name')).toBeTruthy();
  });

  it('Reduce Motion with no events at all still leaves, by its fallback', async () => {
    reduced = true;
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await wait(LOAD_CAP_MS + CALM_OUT_AT_MS + CALM_OUT_MS + END_GRACE_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('the hold has one slow breath on the mark: transform only, once, done before the exit, frozen by a tap', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    const i = css.indexOf('.li-breathe {');
    expect(i).toBeGreaterThan(-1);
    const rule = css.slice(i, css.indexOf('}', i));
    const m = rule.match(/animation: li-breathe (\d+)ms cubic-bezier\(0\.37, 0, 0\.63, 1\) (\d+)ms both;/);
    expect(m).toBeTruthy();
    const [dur, delay] = [Number(m[1]), Number(m[2])];
    // After the squash and the words have settled, back at rest before the exit.
    expect(delay).toBeGreaterThanOrEqual(1100);
    expect(delay + dur).toBeLessThanOrEqual(OUT_AT_MS);
    expect(rule).not.toContain('infinite');
    expect(rule).toContain('transform-origin: 50% 100%;');
    const frames = css.match(/@keyframes li-breathe \{([\s\S]*?\n)\}/)[1];
    expect(frames).toContain('transform: scale(1.04);');
    expect(frames).not.toContain('opacity');
    // Paused until ready, frozen by a tap.
    expect(css).toMatch(/\.li:not\(\[data-ready\]\) \.li-breathe,/);
    expect(css).toMatch(/\.li\[data-skipped\] \.li-breathe,/);
  });

  it('Reduce Motion: no breath, nothing moves, opacity only', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    expect(css).toMatch(/\.li\[data-calm\] \.li-breathe,[\s\S]*?\{\s*animation: none;/);
    const media = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(media).toMatch(/\.li \.li-breathe,[\s\S]*?\{\s*animation: none !important;/);
    expect(media).not.toContain('scale');
  });

  it('Reduce Motion: nothing shoots off on the way out, the cover just fades', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    expect(css).toMatch(/\.li\[data-calm\] \.li-exit-up,\s*\.li\[data-calm\] \.li-exit-down \{\s*animation: none;/);
    expect(css).toMatch(/\.li\[data-calm\]\[data-fading\] \{\s*animation-duration: 150ms;/);
    const media = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(media).toMatch(/\.li \.li-exit-up,\s*\.li \.li-exit-down \{\s*animation: none !important;/);
    expect(media).toMatch(/\.li\[data-fading\] \{\s*animation-name: li-out !important;/);
    expect(media).not.toContain('translate');
  });

  it('the mark is 174px (134px plus 30%) and the stage offset comes from the name, not a fixed number', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    expect(css).toContain('--li-mark: 174px;');
    expect(css).not.toContain('--li-mark: 134px');
    expect(css).toMatch(/\.li-mark \{[^}]*height: var\(--li-mark\);/);
    expect(css).toContain('transform: translateY(calc((var(--li-gap) + var(--li-line)) / 2));');
    expect(css).not.toContain('height: 96px');
  });

  it('follows the phone\'s light or dark setting, not the app theme: white and black in light, black and white in dark', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    const base = css.slice(css.indexOf('.li {'), css.indexOf('}', css.indexOf('.li {')));
    expect(base).toContain('--li-bg: #ffffff;');
    expect(base).toContain('--li-text: #000000;');
    expect(base).toContain('background: var(--li-bg);');
    expect(base).toContain('color: var(--li-text);');
    expect(css).not.toContain('var(--nl-');
    const dark = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
    expect(css.indexOf('@media (prefers-color-scheme: dark)')).toBeGreaterThan(-1);
    expect(dark.slice(0, dark.indexOf('}'))).toContain('--li-bg: #000000;');
    expect(dark.slice(0, dark.indexOf('}'))).toContain('--li-text: #ffffff;');
    // The name is a <p>: theme.css's bare `p { color }` follows the app's
    // theme, so .li-name has to set the system text color itself.
    const name = css.slice(css.indexOf('.li-name {'), css.indexOf('}', css.indexOf('.li-name {')));
    expect(name).toContain('color: var(--li-text);');
  });

  it('the Test tab preview plays the same component with no overrides, so it matches app open', () => {
    const src = readFileSync('src/screens/AnimationLab.jsx', 'utf8');
    const uses = [...src.matchAll(/<LaunchIntro\b([\s\S]*?)\/>/g)].map((m) => m[1].trim());
    expect(uses).toHaveLength(1);
    expect(uses[0]).toMatch(/\bonDone=/);
    expect(uses[0]).not.toMatch(/\b(style|className)=/);
  });
});

describe('LaunchIntroHost', () => {
  beforeEach(() => resetLaunchIntroForTests());

  it('plays once per launch: a remount (a tab switch, a navigation) never replays it', async () => {
    await render(
      <StrictMode>
        <LaunchIntroHost />
      </StrictMode>
    );
    expect(document.querySelectorAll('[data-testid="launch-intro"]').length).toBe(1);
    // No load event: the cap starts it.
    await wait(LOAD_CAP_MS + OUT_AT_MS);
    expect(document.querySelectorAll('[data-testid="launch-intro"]').length).toBe(1);
    await wait(OUT_FALLBACK_MS);
    expect(intro()).toBeNull();
    await act(async () => root.render(<div />));
    await act(async () => root.render(<LaunchIntroHost />));
    expect(intro()).toBeNull();
  });

  it('a remount mid-play does not start it over', async () => {
    await render(<LaunchIntroHost />);
    expect(intro()).toBeTruthy();
    await act(async () => root.render(<div />));
    await act(async () => root.render(<LaunchIntroHost />));
    expect(intro()).toBeNull();
  });

  it('a return from the background never replays it, after it has played or mid-play', async () => {
    await render(<LaunchIntroHost />);
    const first = intro();
    expect(first).toBeTruthy();
    // Mid-play: the same cover carries on, nothing restarts.
    await loadLogo();
    await wait(1000);
    await backgroundAndResume();
    expect(document.querySelectorAll('[data-testid="launch-intro"]').length).toBe(1);
    expect(intro()).toBe(first);
    expect(intro().dataset.phase).toBe('in');
    await wait(OUT_AT_MS - 1000);
    expect(intro().dataset.phase).toBe('out');
    await wait(OUT_FALLBACK_MS);
    expect(intro()).toBeNull();
    // After it is gone: a resume, and the remount a resume can cause,
    // show nothing.
    await backgroundAndResume();
    await wait(5000);
    expect(intro()).toBeNull();
    await act(async () => root.render(<div />));
    await act(async () => root.render(<LaunchIntroHost />));
    await backgroundAndResume();
    expect(intro()).toBeNull();
  });

  it('a new launch plays it again', async () => {
    await render(<LaunchIntroHost />);
    expect(intro()).toBeTruthy();
  });
});
