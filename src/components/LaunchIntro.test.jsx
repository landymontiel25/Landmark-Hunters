// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, StrictMode } from 'react';
import { readFileSync } from 'node:fs';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let reduced = false;
vi.mock('../lib/fluidSpring', () => ({ prefersReducedMotion: () => reduced }));
const { default: LaunchIntro, OUT_AT_MS, OUT_MS, SKIP_OUT_MS, CALM_OUT_AT_MS, CALM_OUT_MS, LOAD_CAP_MS } = await import('./LaunchIntro');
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

  it('plays, fades out and calls onDone once, in about 1.75 s', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await loadLogo();
    await wait(OUT_AT_MS - 1);
    expect(intro().dataset.phase).toBe('in');
    await wait(1);
    expect(intro().dataset.phase).toBe('out');
    expect(onDone).not.toHaveBeenCalled();
    await wait(OUT_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(OUT_AT_MS + OUT_MS).toBeGreaterThanOrEqual(1600);
    expect(OUT_AT_MS + OUT_MS).toBeLessThanOrEqual(2000);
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
    await wait(OUT_AT_MS + OUT_MS);
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    host.remove();
    root = null;

    const onDone2 = vi.fn();
    await render(<LaunchIntro onDone={onDone2} />);
    await act(async () => intro().querySelector('img.li-mark').dispatchEvent(new Event('error')));
    expect(intro().hasAttribute('data-ready')).toBe(true);
    await wait(OUT_AT_MS + OUT_MS);
    expect(onDone2).toHaveBeenCalledTimes(1);
  });

  it('the CSS keeps every piece paused until the logo is ready', () => {
    const css = readFileSync('src/components/LaunchIntro.css', 'utf8');
    expect(css).toMatch(/\.li:not\(\[data-ready\]\) \.li-name \{\s*animation-play-state: paused;/);
    expect(readFileSync('index.html', 'utf8')).toContain('<link rel="preload" as="image" href="/logo.png" />');
  });

  it('a tap anywhere skips to the end state and dismisses, once', async () => {
    const onDone = vi.fn();
    await render(<LaunchIntro onDone={onDone} />);
    await wait(100);
    const el = intro();
    await act(async () => el.click());
    await act(async () => el.click());
    expect(el.hasAttribute('data-skipped')).toBe(true);
    expect(el.dataset.phase).toBe('out');
    await wait(SKIP_OUT_MS);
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
    await wait(SKIP_OUT_MS);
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
    await wait(OUT_MS);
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
    await wait(CALM_OUT_AT_MS);
    expect(intro().dataset.phase).toBe('out');
    await wait(CALM_OUT_MS);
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
    await wait(OUT_MS);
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

  it('a new launch plays it again', async () => {
    await render(<LaunchIntroHost />);
    expect(intro()).toBeTruthy();
  });
});
