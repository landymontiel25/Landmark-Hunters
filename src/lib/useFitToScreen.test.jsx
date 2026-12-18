// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { FIT_MIN_ZOOM, FIT_ZOOM_EVENT, fitBetween, fitDecide, fitRoom, fitZoom, useFitToScreen } from './useFitToScreen';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  document.body.classList.remove('onboarding-open');
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.classList.remove('text-zoomed');
  vi.restoreAllMocks();
});

// jsdom has no layout: the step's height and the room are stubbed on the
// two boxes as they mount.
// `top` is where the step starts in the page (a banner or notice above it),
// or a function returning it, read at each measure.
function mount({ natural, available, top = 0, children = 'step' }) {
  const seen = { zoom: null, scroll: null, box: null, natural, available, zooms: [] };
  const sizeBox = (el) => {
    if (!el) return;
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => seen.natural });
    // Drawn at the zoom set on it, as a browser does; a scrolling box is
    // the height set on it.
    el.getBoundingClientRect = () => {
      const z = Number(el.style.zoom) || 1;
      const height = el.style.height ? parseFloat(el.style.height) : Math.max(seen.natural, parseFloat(el.style.minHeight) || 0) * z;
      const y = typeof top === 'function' ? top() : top;
      return { height, width: 375, top: y, left: 0, right: 375, bottom: y + height };
    };
    seen.box = el;
  };
  const sizeProbe = (el) => {
    if (!el) return;
    el.getBoundingClientRect = () => ({ height: seen.available, width: 0, top: 0, left: 0, right: 0, bottom: seen.available });
  };
  function Step() {
    const { boxRef, probeRef, zoom, scroll } = useFitToScreen({ watch: 'step' });
    if (seen.zoom !== zoom) seen.zooms.push(zoom);
    seen.zoom = zoom;
    seen.scroll = scroll;
    return (
      <div>
        <div
          ref={(el) => {
            sizeProbe(el);
            probeRef.current = el;
          }}
        />
        <div
          ref={(el) => {
            sizeBox(el);
            boxRef.current = el;
          }}
        >
          {children}
        </div>
      </div>
    );
  }
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<Step />));
  return seen;
}

describe('fitZoom', () => {
  it('is 1 when the step fits, or within half a pixel of fitting', () => {
    expect(fitZoom(500, 600)).toBe(1);
    expect(fitZoom(600, 600)).toBe(1);
    expect(fitZoom(600.4, 600)).toBe(1);
    expect(fitZoom(601, 600)).toBeLessThan(1);
  });

  it('is available / natural, rounded down, when the step is taller', () => {
    expect(fitZoom(800, 600)).toBe(0.75);
    expect(fitZoom(700, 600)).toBe(0.857);
    expect(fitZoom(700, 600) * 700).toBeLessThanOrEqual(600);
  });

  it('is 1 with no room to fit into (not full screen) or nothing measured', () => {
    expect(fitZoom(900, 0)).toBe(1);
    expect(fitZoom(0, 600)).toBe(1);
    expect(fitZoom(Number.NaN, 600)).toBe(1);
  });
});

describe('fitBetween', () => {
  it('raises the zoom to the largest that still fits when a zoomed step comes out shorter', () => {
    // Wider in its own pixels, the step wraps less: 700 tall at zoom 1,
    // 600 at any zoom below 0.95 (in its own pixels).
    const heightAt = (z) => (z < 0.95 ? 600 : 700) * z;
    const z = fitBetween(fitZoom(700, 560), 560, heightAt);
    expect(z).toBeGreaterThan(fitZoom(700, 560));
    expect(heightAt(z)).toBeLessThanOrEqual(560.5);
    expect(heightAt(z + 0.01)).toBeGreaterThan(560);
  });

  it('keeps the first guess when nothing larger fits', () => {
    expect(fitBetween(0.8, 560, (z) => 700 * z)).toBeCloseTo(0.8, 2);
  });
});

// Never small (owner, 2026-12-16): the zoom used to go as low as 0.5, and
// on the owner's dad's iPhone (a larger Text Size) a step shrank to the top
// of the screen with a blank band below it. Now it never goes below
// FIT_MIN_ZOOM; past that the step scrolls at full size.
describe('fitDecide', () => {
  const plain = (natural) => (z) => natural * z;

  it('is zoom 1, not scrolling, when the step fits', () => {
    expect(fitDecide(560, 619, plain(560))).toEqual({ zoom: 1, scroll: false });
    expect(fitDecide(2000, 0, plain(2000))).toEqual({ zoom: 1, scroll: false });
  });

  it('zooms a small overflow, never below the floor, with no scrolling', () => {
    const fit = fitDecide(650, 619, plain(650));
    expect(fit.scroll).toBe(false);
    expect(fit.zoom).toBeGreaterThanOrEqual(FIT_MIN_ZOOM);
    expect(fit.zoom).toBeLessThan(1);
    expect(fit.zoom * 650).toBeLessThanOrEqual(619.5);
  });

  it('zooms right to the floor when only the floor fits', () => {
    const natural = 619 / FIT_MIN_ZOOM - 1;
    const fit = fitDecide(natural, 619, plain(natural));
    expect(fit.scroll).toBe(false);
    expect(fit.zoom).toBeGreaterThanOrEqual(FIT_MIN_ZOOM);
  });

  it('scrolls at zoom 1 when the step does not fit even at the floor (was a zoom of 0.5 to 0.8)', () => {
    expect(fitDecide(700, 619, plain(700))).toEqual({ zoom: 1, scroll: true });
    // A large text size: twice the screen.
    expect(fitDecide(1300, 619, plain(1300))).toEqual({ zoom: 1, scroll: true });
  });

  it('counts a zoomed step wrapping less: it fits at the floor when its drawn height does', () => {
    // 680 at zoom 1 (ratio 0.91, under the floor), but 640 in its own
    // pixels at any zoom below 0.95: 589 at the floor, which fits.
    const heightAt = (z) => (z < 0.95 ? 640 : 680) * z;
    const fit = fitDecide(680, 619, heightAt);
    expect(fit.scroll).toBe(false);
    expect(fit.zoom).toBeGreaterThanOrEqual(FIT_MIN_ZOOM);
    expect(heightAt(fit.zoom)).toBeLessThanOrEqual(619.5);
  });

  it('never returns a zoom below the floor', () => {
    for (let n = 620; n < 1400; n += 7) {
      const fit = fitDecide(n, 619, plain(n));
      expect(fit.zoom).toBeGreaterThanOrEqual(FIT_MIN_ZOOM);
      if (!fit.scroll) expect(fit.zoom * n).toBeLessThanOrEqual(619.5);
    }
  });
});

describe('fitRoom', () => {
  it('is the probe when the room below the step is unknown (the Test tab) or larger', () => {
    expect(fitRoom(619, Number.NaN)).toBe(619);
    expect(fitRoom(619, 650)).toBe(619);
  });

  it('is the room below the step when something above it ate into the screen', () => {
    expect(fitRoom(619, 571)).toBe(571);
    expect(fitRoom(619, -20)).toBe(0);
  });

  it('stays off (0) when not full screen, whatever is below', () => {
    expect(fitRoom(0, 400)).toBe(0);
  });
});

describe('useFitToScreen', () => {
  it('leaves a step that fits at zoom 1', () => {
    const seen = mount({ natural: 560, available: 619 });
    expect(seen.zoom).toBe(1);
    expect(seen.box.style.zoom).toBe('');
  });

  it('zooms a step that overflows a little to the room it has', () => {
    const seen = mount({ natural: 650, available: 619 });
    expect(seen.zoom).toBeLessThan(1);
    expect(seen.zoom).toBeGreaterThanOrEqual(fitZoom(650, 619));
    expect(seen.zoom * 650).toBeLessThanOrEqual(619.5);
    expect(seen.scroll).toBe(false);
    expect('fitScroll' in seen.box.dataset).toBe(false);
  });

  // Owner, 2026-12-16 (the dad's iPhone): this used to zoom to 0.884; with
  // more text it went down to 0.5. Now it keeps its size and scrolls in a
  // box the full room tall, so no blank band shows below it.
  it('a step that does not fit at the floor keeps zoom 1 and scrolls in a box the full room tall', () => {
    const seen = mount({ natural: 700, available: 619 });
    expect(seen.zoom).toBe(1);
    expect(seen.scroll).toBe(true);
    expect(seen.box.style.zoom).toBe('');
    expect(seen.box.style.height).toBe('619px');
    expect('fitScroll' in seen.box.dataset).toBe(true);
  });

  it('reads the room from the probe: none (not full screen) means no zoom', () => {
    const seen = mount({ natural: 2000, available: 0 });
    expect(seen.zoom).toBe(1);
    expect(seen.box.style.minHeight).toBe('');
  });

  // Fills the screen (owner, 2026-12-16): a short step's box is at least
  // the room tall (the CSS then puts its button row at the bottom), set
  // after measuring so it never counts as the step's own height.
  it('a step shorter than the room gets a box the room tall, at zoom 1', () => {
    const seen = mount({ natural: 300, available: 619 });
    expect(seen.zoom).toBe(1);
    expect(seen.box.style.minHeight).toBe('619px');
    expect(seen.box.style.height).toBe('');
  });

  it('a zoomed step fills the room too (room / zoom, in its own pixels); a scrolling one is the room tall', () => {
    const zoomed = mount({ natural: 650, available: 619 });
    expect(parseFloat(zoomed.box.style.minHeight) * zoomed.zoom).toBeGreaterThan(618);
    expect(parseFloat(zoomed.box.style.minHeight) * zoomed.zoom).toBeLessThanOrEqual(619);
    act(() => root.unmount());
    root = null;
    const scrolls = mount({ natural: 900, available: 619 });
    expect(scrolls.box.style.minHeight).toBe('');
    expect(scrolls.box.style.height).toBe('619px');
  });

  it('on the real route, counts a banner or notice above the step', () => {
    document.body.classList.add('onboarding-open');
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(667);
    // Fits the 619 --oo-avail-h gives, not the 567 left under a 100px banner.
    const seen = mount({ natural: 600, available: 619, top: 100 });
    expect(seen.zoom).toBeLessThan(1);
    expect(seen.zoom * 600).toBeLessThanOrEqual(567.5);
  });

  it('off the real route (the Test tab), reads the probe alone', () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(667);
    const seen = mount({ natural: 600, available: 619, top: 100 });
    expect(seen.zoom).toBe(1);
  });

  it('on the real route, re-measures when a notice comes and goes above the step', async () => {
    document.body.classList.add('onboarding-open');
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(667);
    // An 80px notice that leaves the body's size alone (min-height 100vh).
    const notice = document.createElement('div');
    const seen = mount({ natural: 600, available: 619, top: () => (notice.isConnected ? 80 : 0) });
    expect(seen.zoom).toBe(1);
    const frame = () => act(() => new Promise((r) => setTimeout(r, 50)));

    document.body.insertBefore(notice, host);
    await frame();
    expect(seen.zoom).toBeLessThan(1);
    expect(seen.zoom * 600).toBeLessThanOrEqual(587.5);

    notice.remove();
    await frame();
    expect(seen.zoom).toBe(1);
    expect(seen.box.style.zoom).toBe('');
  });

  it('off the real route, a notice above the step is not watched', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    mount({ natural: 600, available: 619 });
    const notice = document.createElement('div');
    document.body.insertBefore(notice, host);
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(raf).not.toHaveBeenCalled();
    notice.remove();
  });

  it('re-measures when a picture loads, but not a map tile', () => {
    const seen = mount({
      natural: 500,
      available: 619,
      children: (
        <>
          <img alt="" className="photo" />
          <div className="leaflet-container">
            <img alt="" className="tile" />
          </div>
        </>
      ),
    });
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
    seen.box.querySelector('.tile').dispatchEvent(new Event('load'));
    expect(raf).not.toHaveBeenCalled();
    seen.box.querySelector('.photo').dispatchEvent(new Event('load'));
    expect(raf).toHaveBeenCalledTimes(1);
  });

  // Guard (owner, 2026-12-16): once a step has settled its zoom is locked.
  // Text changing, a list growing or shrinking inside it and a picture
  // loading never re-zoom it; a real change of the window does.
  it('after the lock, mutations, picture loads and text changes never change the zoom; a viewport resize re-fits', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    try {
      const seen = mount({
        natural: 650,
        available: 619,
        children: (
          <>
            <p className="line">Head to Stop A.</p>
            <img alt="" className="photo" width="100" height="50" />
          </>
        ),
      });
      const tick = async (ms = 20) => {
        await act(async () => {
          await Promise.resolve();
          vi.advanceTimersByTime(ms);
        });
      };
      const z0 = seen.zoom;
      expect(z0).toBeLessThan(1);
      // Settled: 600 ms (FIT_SETTLE_MS) and a little.
      await tick(650);
      const style0 = seen.box.style.zoom;
      const changes = seen.zooms.length;

      // Text changes (a route line, a reason), shorter content.
      seen.natural = 630;
      seen.box.querySelector('.line').firstChild.data = 'You are about 60 m away. Walk a little closer to check in.';
      await tick();
      // A row added and taken away.
      const row = document.createElement('div');
      seen.box.appendChild(row);
      await tick();
      row.remove();
      seen.natural = 640;
      await tick();
      // A picture loading.
      seen.box.querySelector('.photo').dispatchEvent(new Event('load'));
      await tick();
      expect(seen.zooms.length).toBe(changes);
      expect(seen.zoom).toBe(z0);
      expect(seen.box.style.zoom).toBe(style0);

      // A real change of the window: the room shrinks, the step re-fits.
      seen.available = 600;
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(648);
      window.dispatchEvent(new Event('resize'));
      await tick();
      expect(seen.zoom).toBeLessThan(z0);
      expect(seen.zoom).toBeGreaterThanOrEqual(FIT_MIN_ZOOM);
      expect(seen.zoom * seen.natural).toBeLessThanOrEqual(600.5);

      // Much less room (was a zoom of 0.78): it scrolls at full size.
      seen.available = 500;
      window.dispatchEvent(new Event('resize'));
      await tick();
      expect(seen.zoom).toBe(1);
      expect(seen.scroll).toBe(true);
      expect(seen.box.style.height).toBe('500px');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a zoom change with a map inside never sends a pretend window resize', () => {
    const resize = vi.fn();
    const zoomed = vi.fn();
    window.addEventListener('resize', resize);
    window.addEventListener(FIT_ZOOM_EVENT, zoomed);
    try {
      mount({ natural: 650, available: 619, children: <div className="leaflet-container" /> });
      expect(zoomed).toHaveBeenCalledTimes(1);
      expect(resize).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('resize', resize);
      window.removeEventListener(FIT_ZOOM_EVENT, zoomed);
    }
  });
  // Locked after FIT_SETTLE_MS (650 ms covers it).
  const locked = async (opts) => {
    const seen = mount(opts);
    await act(async () => {
      await Promise.resolve();
      vi.advanceTimersByTime(650);
    });
    return seen;
  };
  const tick = () =>
    act(async () => {
      await Promise.resolve();
      vi.advanceTimersByTime(20);
    });
  const fake = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });

  it('after the lock, a step that grows past the floor scrolls; one that already scrolls just scrolls further', async () => {
    fake();
    try {
      const seen = await locked({ natural: 650, available: 619, children: <p className="line">Short.</p> });
      expect(seen.zoom).toBeLessThan(1);
      seen.natural = 800;
      seen.box.querySelector('.line').firstChild.data = 'A much longer reply.';
      await tick();
      expect(seen.zoom).toBe(1);
      expect(seen.scroll).toBe(true);

      // Scrolled part way; more growth leaves it where it is.
      seen.box.scrollTop = 120;
      const style = seen.box.getAttribute('style');
      seen.natural = 900;
      seen.box.querySelector('.line').firstChild.data = 'Longer still, and longer.';
      await tick();
      expect(seen.box.getAttribute('style')).toBe(style);
      expect(seen.box.scrollTop).toBe(120);
    } finally {
      vi.useRealTimers();
    }
  });

  it('after the lock, a theme switch re-fits the step (useTheme flips data-theme live)', async () => {
    fake();
    try {
      document.documentElement.setAttribute('data-theme', 'light');
      const seen = await locked({ natural: 700, available: 619 });
      expect(seen.scroll).toBe(true);
      // Measured for the old look; the new one fits.
      seen.natural = 600;
      document.documentElement.setAttribute('data-theme', 'dark');
      await tick();
      expect(seen.scroll).toBe(false);
      expect(seen.zoom).toBe(1);
      expect(seen.box.style.height).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('after the lock, a text size change re-fits the step (html.text-zoomed, textZoom.js)', async () => {
    fake();
    try {
      const seen = await locked({ natural: 600, available: 619 });
      expect(seen.zoom).toBe(1);
      // A larger Text Size: the step is now far taller than the screen.
      seen.natural = 900;
      document.documentElement.classList.add('text-zoomed');
      await tick();
      expect(seen.zoom).toBe(1);
      expect(seen.scroll).toBe(true);
      expect(seen.box.style.height).toBe('619px');
    } finally {
      vi.useRealTimers();
    }
  });

  it('other changes on <html> after the lock change nothing', async () => {
    fake();
    try {
      const seen = await locked({ natural: 600, available: 619 });
      seen.natural = 900;
      document.documentElement.classList.add('some-other-class');
      await tick();
      expect(seen.scroll).toBe(false);
      expect(seen.zoom).toBe(1);
    } finally {
      document.documentElement.classList.remove('some-other-class');
      vi.useRealTimers();
    }
  });
});

// Fills the screen (owner, 2026-12-16), the CSS half: with the box the room
// tall, each step's chain down to the column holding its main button row
// grows; in that column the top bar stays on top, the foot (the row, its
// reason line and what follows) goes to the bottom, and two spacers centre
// the content between them, 2 parts above to 3 below. The steps' shapes
// below are what OfficialOnboardingFlow renders (lab mode).
describe('every step fills its room (OfficialOnboardingFlow.css)', () => {
  const css = readFileSync('src/screens/OfficialOnboardingFlow.css', 'utf8');
  // The selectors of the (one) rule whose body has `marker`.
  const ruleOf = (marker) => {
    const at = css.indexOf(marker);
    expect(at).toBeGreaterThan(-1);
    expect(css.indexOf(marker, at + 1)).toBe(-1);
    const start = css.lastIndexOf('}', at) + 1;
    const open = css.indexOf('{', start);
    return { head: css.slice(start, open).replace(/\/\*[\s\S]*?\*\//g, '').trim(), body: css.slice(open + 1, css.indexOf('}', open)) };
  };
  const FILL = ruleOf('flex-grow: 1;\n  width: 100%;').head;
  const PUSH = ruleOf('margin-top: auto;').head;
  const ORDER_FOOT = ruleOf('order: 2;').head;
  const ORDER_TOP = ruleOf('order: -2;').head;
  const before = ruleOf('order: -1;');
  const after = ruleOf('order: 1;');
  const SPLIT = before.head.replace(/::before$/, '');

  let page;
  afterEach(() => {
    page?.remove();
    page = null;
  });
  const build = (html, { scroll = false, off = false } = {}) => {
    page?.remove();
    page = document.createElement('div');
    page.className = 'oof-full';
    page.innerHTML = `<div class="oo-fit"><div class="oo-fit-box"${scroll ? ' data-fit-scroll' : ''}${off ? ' data-fit-off' : ''}><div class="oo-logo"></div><div class="oo-step oo-step-logo">${html}</div></div></div>`;
    document.body.appendChild(page);
    return page;
  };
  // The chain from the step's root down to `split` grows; `split` holds the
  // spacers; `foot` (and whatever follows it) goes last, and never grows.
  const expectCentred = (html, splitSel, footSel) => {
    const p = build(html);
    const split = p.querySelector(splitSel);
    const foot = p.querySelector(footSel);
    expect(split.matches(SPLIT)).toBe(true);
    expect(foot.parentElement).toBe(split);
    expect(foot.matches(ORDER_FOOT)).toBe(true);
    expect(foot.matches(FILL)).toBe(false);
    for (let n = foot.nextElementSibling; n; n = n.nextElementSibling) expect(n.matches(ORDER_FOOT)).toBe(true);
    // Content before the foot keeps its place between the spacers.
    for (let n = foot.previousElementSibling; n; n = n.previousElementSibling) {
      if (!n.classList.contains('oof-top')) expect([n.className, n.matches(ORDER_FOOT)]).toEqual([n.className, false]);
    }
    for (let n = split; !n.classList.contains('oo-step'); n = n.parentElement) expect([n.className, n.matches(FILL)]).toEqual([n.className, true]);
    // Only one split per step.
    expect([...p.querySelectorAll('.oo-step *')].filter((n) => n.matches(SPLIT))).toEqual([split]);
    return p;
  };
  const row = '<div class="go-back-row"><button class="go-back"></button><button class="btn"></button></div>';
  const top = '<div class="oof-top"></div>';

  it('the box and the step are columns, the step growing', () => {
    expect(css).toMatch(/:is\(body\.onboarding-open, \.oof-full\) \.oo-fit-box \{\s*display: flex;\s*flex-direction: column;\s*\}/);
    expect(css).toMatch(/:is\(body\.onboarding-open, \.oof-full\) \.oo-fit-box > \.oo-step \{\s*display: flex;\s*flex-direction: column;\s*flex: 1 0 auto;\s*\}/);
  });

  it('centres the content optically: 2 parts of the spare height above, 3 below, spacers 0 tall to start', () => {
    expect(before.head).toMatch(/::before$/);
    expect(after.head.replace(/::after$/, '')).toBe(SPLIT);
    expect(before.body).toMatch(/content: '';/);
    expect(before.body).toMatch(/flex: 2 1 0;/);
    expect(after.body).toMatch(/content: '';/);
    expect(after.body).toMatch(/flex: 3 1 0;/);
  });

  it('hometown: content centred, the reason line and the row at the bottom', () => {
    const p = expectCentred(`<div class="oof-gutter"><div class="tut nav-clear"><div class="mapr-bubble"></div><div class="city-search"></div><p class="oo-why"></p>${row}</div></div>`, '.tut', '.oo-why');
    expect(p.querySelector('.go-back-row').matches(ORDER_FOOT)).toBe(true);
    // Saved: Mapr's promise and Next.
    expectCentred(`<div class="oof-gutter"><div class="tut nav-clear"><div class="mapr-says"></div>${row}</div></div>`, '.tut', '.go-back-row');
  });

  it('how did you hear: the question centred, the Skip row (in its wrapper) at the bottom', () => {
    expectCentred(`<div class="oof-gutter"><div class="lab-center nav-clear heard-from"><h1></h1><p></p><div class="chip-grid"></div><div class="wrap">${row}</div></div></div>`, '.heard-from', '.wrap');
  });

  it('the pitch, its first screen (no Go Back) and the others: Mapr and the picture centred', () => {
    expectCentred('<div class="tut nav-clear oof-gutter"><div class="onb-pitch"><div class="mapr-bubble"></div><div class="onb-pitch-card"></div><button class="btn btn-primary"></button><button class="onb-pitch-account"></button></div></div>', '.onb-pitch', '.onb-pitch-card + *');
    expectCentred(`<div class="tut nav-clear oof-gutter"><div class="onb-pitch"><div class="mapr-bubble"></div><div class="onb-pitch-card"></div>${row}</div></div>`, '.onb-pitch', '.go-back-row');
  });

  it('the Mapr Pro screens, the check-in and the summary: the top bar stays on top, the foot at the bottom', () => {
    let p = expectCentred(`<div class="oof oof-fit mz mz-trial">${top}<div class="mz-in"></div><div class="oof-foot mz-foot"><p class="oo-why"></p>${row}<button class="oof-secondary"></button></div></div>`, '.mz', '.oof-foot');
    expect(p.querySelector('.oof-top').matches(ORDER_TOP)).toBe(true);
    // Inside the foot: no second set of spacers.
    expect(p.querySelector('.oof-foot').matches(SPLIT)).toBe(false);
    p = expectCentred(`<div class="oof oof-fit mz mz-paywall">${top}<h1></h1><div class="mz-plans"></div><div class="mz-pay"><p class="mz-subtext"></p>${row}<p class="mz-trust"></p></div></div>`, '.mz', '.mz-pay');
    expect(p.querySelector('.oof-top').matches(ORDER_TOP)).toBe(true);
    expectCentred(`<div class="oof nav-clear oof-fit">${top}<h1></h1><div class="first-stop-map"></div><div class="oof-foot">${row}</div></div>`, '.oof-fit', '.oof-foot');
  });

  // The summary (and Your First Trip) are NO_FIT_STEPS (#1053): their own
  // one-screen layout, cards scrolling above Next. Never centred.
  it('a step the fit is off for (the summary) is not centred', () => {
    const p = build(`<div class="oof nav-clear oof-commit"><div class="oof-commit-body"></div><div class="oof-foot">${row}</div></div>`, { off: true });
    expect([...p.querySelectorAll('.oo-step *')].some((n) => n.matches(SPLIT))).toBe(false);
    expect(p.querySelector('.oof-foot').matches(ORDER_FOOT)).toBe(false);
  });

  it('sign-up: the form stays top-aligned, its button row pushed to the bottom', () => {
    const p = build(`<div class="oof-gutter oof-signup oof-fit"><div class="nav-clear oof-signup-form"><div class="mapr-bubble"></div><div><h1></h1><form><div class="field"></div><p></p>${row}</form></div></div></div>`);
    const foot = p.querySelector('.go-back-row');
    expect(foot.matches(PUSH)).toBe(true);
    for (let n = foot.parentElement; !n.classList.contains('oo-step'); n = n.parentElement) expect([n.className, n.matches(FILL)]).toEqual([n.className, true]);
    expect([...p.querySelectorAll('.oo-step *')].some((n) => n.matches(SPLIT))).toBe(false);
  });

  it('leaves the planner alone (it fills its own room)', () => {
    const p = build(`<div class="oof-plan nav-clear"><div class="pb"><div class="pb-foot">${row}</div></div></div>`);
    expect(p.querySelector('.oof-plan').matches(FILL)).toBe(false);
    expect(p.querySelector('.go-back-row').matches(PUSH)).toBe(false);
    expect([...p.querySelectorAll('.oo-step *')].some((n) => n.matches(SPLIT))).toBe(false);
  });

  it('a step that scrolls is not centred (scroll mode unchanged)', () => {
    const p = build(`<div class="oof-gutter"><div class="tut">${row}</div></div>`, { scroll: true });
    expect(p.querySelector('.tut').matches(SPLIT)).toBe(false);
    expect(p.querySelector('.go-back-row').matches(ORDER_FOOT)).toBe(false);
  });

  it('off the full-screen route nothing changes', () => {
    const p = build(`<div class="oof-gutter"><div class="tut">${row}</div></div>`);
    p.className = '';
    expect(p.querySelector('.tut').matches(FILL)).toBe(false);
    expect(p.querySelector('.tut').matches(SPLIT)).toBe(false);
    expect(p.querySelector('.go-back-row').matches(PUSH)).toBe(false);
  });

  // The heroes grow on a taller phone, from the room, never below their
  // size before, and not at a larger text size or while a step scrolls.
  it('the pitch picture, the reminder bell and the trial timeline grow from the room, text sizes unchanged', () => {
    const guard = 'html:not(.text-zoomed) :is(body.onboarding-open, .oof-full) .oo-fit-box:not([data-fit-scroll], [data-fit-off])';
    const block = (sel) => {
      const at = css.indexOf(`${guard} ${sel} {`);
      expect(at).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf('}', at));
    };
    expect(block('.onb-pitch-card > .oo-intro-img.photo')).toMatch(/height: min\(calc\(var\(--oo-avail-h\) - 200px\), 560px\);/);
    expect(block('.onb-pitch-card > .oo-intro-map .oo-intro-map-inner')).toMatch(/flex-basis: clamp\(380px, /);
    expect(block('.mz-push .mz-art svg')).toMatch(/height: clamp\(96px, calc\(var\(--oo-avail-h\) - 500px\), 176px\);/);
    expect(block('.mz-trial .mz-tl-item:not(:last-child)')).toMatch(/padding-bottom: clamp\(16px, /);
    // Only on phones tall enough (short ones keep their own tighter sizes).
    expect(css).toMatch(/@media \(min-height: 760px\) \{\s*html:not\(\.text-zoomed\)[^{]*\.oo-intro-img\.photo/);
    expect(css).toMatch(/@media \(min-height: 701px\) \{\s*html:not\(\.text-zoomed\)[^{]*\.mz-art svg/);
    // No font size anywhere in the fill and hero rules.
    const fill = css.slice(css.indexOf('/* Every step fills its room'), css.indexOf("/* A step that doesn't fit even at the smallest zoom"));
    expect(fill).not.toMatch(/font-size/);
  });
});
