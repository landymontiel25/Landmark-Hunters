// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { FIT_ZOOM_EVENT, fitBetween, fitRoom, fitZoom, useFitToScreen } from './useFitToScreen';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  document.body.classList.remove('onboarding-open');
  vi.restoreAllMocks();
});

// jsdom has no layout: the step's height and the room are stubbed on the
// two boxes as they mount.
// `top` is where the step starts in the page (a banner or notice above it),
// or a function returning it, read at each measure.
function mount({ natural, available, top = 0, children = 'step' }) {
  const seen = { zoom: null, box: null, natural, available, zooms: [] };
  const sizeBox = (el) => {
    if (!el) return;
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => seen.natural });
    // Drawn at the zoom set on it, as a browser does.
    el.getBoundingClientRect = () => {
      const height = seen.natural * (Number(el.style.zoom) || 1);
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
    const { boxRef, probeRef, zoom } = useFitToScreen({ watch: 'step' });
    if (seen.zoom !== zoom) seen.zooms.push(zoom);
    seen.zoom = zoom;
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

  it('zooms a step that overflows to the room it has', () => {
    const seen = mount({ natural: 700, available: 619 });
    expect(seen.zoom).toBeLessThan(1);
    expect(seen.zoom).toBeGreaterThanOrEqual(fitZoom(700, 619));
    expect(seen.zoom * 700).toBeLessThanOrEqual(619.5);
  });

  it('reads the room from the probe: none (not full screen) means no zoom', () => {
    const seen = mount({ natural: 2000, available: 0 });
    expect(seen.zoom).toBe(1);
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
        natural: 700,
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
      seen.natural = 640;
      seen.box.querySelector('.line').firstChild.data = 'You are about 60 m away. Walk a little closer to check in.';
      await tick();
      // A row added and taken away.
      const row = document.createElement('div');
      seen.box.appendChild(row);
      await tick();
      row.remove();
      seen.natural = 660;
      await tick();
      // A picture loading.
      seen.box.querySelector('.photo').dispatchEvent(new Event('load'));
      await tick();
      expect(seen.zooms.length).toBe(changes);
      expect(seen.zoom).toBe(z0);
      expect(seen.box.style.zoom).toBe(style0);

      // A real change of the window: the room shrinks, the step re-fits.
      seen.available = 500;
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(548);
      window.dispatchEvent(new Event('resize'));
      await tick();
      expect(seen.zoom).toBeLessThan(z0);
      expect(seen.zoom * seen.natural).toBeLessThanOrEqual(500.5);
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
      mount({ natural: 700, available: 619, children: <div className="leaflet-container" /> });
      expect(zoomed).toHaveBeenCalledTimes(1);
      expect(resize).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('resize', resize);
      window.removeEventListener(FIT_ZOOM_EVENT, zoomed);
    }
  });
});
