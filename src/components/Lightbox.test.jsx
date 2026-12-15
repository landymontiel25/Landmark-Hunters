// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import Lightbox from './Lightbox';
import { flipTransform, flipClip, closeTarget, mixView, rectOnScreen, viewTransform } from '../lib/lightboxFlip';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.scrollTo = () => {};
let root;
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const pointer = (type, el, x = 100, y = 100, id = 1) => {
  const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerId', { value: id });
  el.dispatchEvent(e);
};
async function open(onClose = vi.fn()) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" alt="A place" onClose={onClose} />));
  return { onClose, stage: document.querySelector('.lightbox-stage'), img: () => document.querySelector('.lightbox-stage img') };
}

describe('Lightbox', () => {
  it('opens full-screen with a Close button', async () => {
    const { onClose } = await open();
    const close = document.querySelector('.lightbox-close');
    expect(close.getAttribute('aria-label')).toBe('Close');
    await act(async () => close.click());
    expect(onClose).toHaveBeenCalled();
  });

  it('double-tap zooms in and back out', async () => {
    const { img } = await open();
    const tap = async () => {
      await act(async () => pointer('pointerdown', img()));
      await act(async () => pointer('pointerup', img()));
    };
    await tap();
    await tap();
    expect(img().style.transform).toContain('scale(2.5)');
    await tap();
    await tap();
    expect(img().style.transform).toContain('scale(1)');
  });

  it('pinches to zoom, never past the limit once settled', async () => {
    const { img } = await open();
    await act(async () => pointer('pointerdown', img(), 100, 100, 1));
    await act(async () => pointer('pointerdown', img(), 200, 100, 2));
    await act(async () => pointer('pointermove', img(), 400, 100, 2));
    expect(Number(/scale\(([\d.]+)\)/.exec(img().style.transform)[1])).toBeGreaterThan(2);
    await act(async () => pointer('pointerup', img(), 400, 100, 2));
    await act(async () => pointer('pointerup', img(), 100, 100, 1));
    expect(Number(/scale\(([\d.]+)\)/.exec(img().style.transform)[1])).toBeLessThanOrEqual(5);
  });

  it('a tap beside the photo closes it', async () => {
    const { onClose, stage } = await open();
    await act(async () => stage.click());
    expect(onClose).toHaveBeenCalled();
  });

  it("shows a Wikimedia Commons photo's credit line", async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const commonsCredit = { author: 'Ann Lee', license: 'CC BY-SA 4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
    await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" commonsCredit={commonsCredit} onClose={() => {}} />));
    const line = document.querySelector('.lightbox-credit');
    expect(line.textContent).toBe('Photo: Ann Lee, CC BY-SA 4.0');
    expect(line.querySelector('a').getAttribute('href')).toBe(commonsCredit.pageUrl);
  });

  it("shows only the Google credit when given both it and a Commons one", async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    const credit = { attributions: [{ name: 'Joe Smith', uri: 'https://maps.google.com/joe' }] };
    const commonsCredit = { author: 'Ann Lee', license: 'CC BY-SA 4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
    await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" credit={credit} commonsCredit={commonsCredit} onClose={() => {}} />));
    const lines = document.querySelectorAll('.lightbox-credit');
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toContain('Joe Smith');
    expect(lines[0].textContent).toContain('via Google Maps');
    expect(document.body.textContent).not.toContain('Ann Lee');
  });
});

describe('Lightbox grows out of its thumbnail', () => {
  it('flipTransform puts the photo over the thumbnail, cover-sized', () => {
    // A 100x100 thumb at (20, 40); the photo laid out 300x200 at (45, 300).
    const t = flipTransform({ left: 20, top: 40, width: 100, height: 100 }, { left: 45, top: 300, width: 300, height: 200 });
    expect(t.x).toBe(70 - 195);
    expect(t.y).toBe(90 - 400);
    // Cover: the photo's short side matches the thumb (200 * 0.5 = 100).
    expect(t.s).toBe(0.5);
    expect(flipTransform(null, { left: 0, top: 0, width: 1, height: 1 })).toBe(null);
    expect(flipTransform({ left: 0, top: 0, width: 10, height: 10 }, { left: 0, top: 0, width: 0, height: 0 })).toBe(null);
  });

  it('mixView runs from the thumbnail to the centered photo', () => {
    const a = { x: -100, y: 50, s: 0.5 };
    const b = { x: 0, y: 0, s: 1 };
    expect(mixView(a, b, 0)).toEqual(a);
    expect(mixView(a, b, 1)).toEqual(b);
    expect(mixView(a, b, 0.5)).toEqual({ x: -50, y: 25, s: 0.75 });
    expect(viewTransform(b)).toBe('translate3d(0px, 0px, 0) scale(1)');
  });

  it('rectOnScreen: only a thumbnail still in view gets the photo back', () => {
    expect(rectOnScreen({ left: 10, top: 10, width: 50, height: 50 }, 390, 844)).toBe(true);
    expect(rectOnScreen({ left: 10, top: -80, width: 50, height: 50 }, 390, 844)).toBe(false);
    expect(rectOnScreen({ left: 10, top: 900, width: 50, height: 50 }, 390, 844)).toBe(false);
    expect(rectOnScreen(null, 390, 844)).toBe(false);
  });

  it('flipClip crops the flying photo to the thumbnail box', () => {
    // A 100x100 thumb over a 300x200 photo at s 0.5: the thumb's box is
    // 200x200 of the photo's own px, so 50 px off each side, none top/bottom.
    const from = { left: 20, top: 40, width: 100, height: 100 };
    const to = { left: 45, top: 300, width: 300, height: 200 };
    expect(flipClip(from, to, flipTransform(from, to).s)).toEqual({ x: 50, y: 0 });
    expect(flipClip(null, to, 1)).toBe(null);
  });

  it('closeTarget flies home only to a thumbnail still on screen', () => {
    const to = { left: 45, top: 300, width: 300, height: 200 };
    const thumb = { left: 20, top: 270, width: 100, height: 100 };
    expect(closeTarget(thumb, to, 390, 844)).toEqual(flipTransform(thumb, to));
    expect(closeTarget({ ...thumb, top: -200 }, to, 390, 844)).toBe(null);
  });

  describe('with a measurable layout', () => {
    let restore;
    afterEach(() => restore?.());
    const sizeImages = () => {
      const w = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
      const h = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return this.tagName === 'IMG' ? 300 : 0; } });
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return this.tagName === 'IMG' ? 200 : 0; } });
      const r = HTMLElement.prototype.getBoundingClientRect;
      HTMLElement.prototype.getBoundingClientRect = function () {
        return this.classList.contains('lightbox-stage') ? { left: 0, top: 0, width: 390, height: 800 } : r.call(this);
      };
      restore = () => {
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', w);
        Object.defineProperty(HTMLElement.prototype, 'offsetHeight', h);
        HTMLElement.prototype.getBoundingClientRect = r;
        delete window.matchMedia;
      };
    };

    it('starts the photo exactly over the thumbnail, with nothing behind it yet', async () => {
      sizeImages();
      const host = document.createElement('div');
      document.body.appendChild(host);
      root = createRoot(host);
      const origin = { left: 20, top: 40, width: 100, height: 100 };
      await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" origin={origin} onClose={() => {}} />));
      const img = document.querySelector('.lightbox-stage img');
      // Synchronously after mount, before any frame: the FLIP start.
      const t = flipTransform(origin, { left: 45, top: 300, width: 300, height: 200 });
      expect(img.style.transform).toBe(viewTransform(t));
      expect(document.querySelector('.lightbox').style.getPropertyValue('--lb-p')).toBe('0');
    });

    it('closes to the thumbnail in the layout it opened from (header back first)', async () => {
      sizeImages();
      // The thumb sits 76 px higher whenever the header is hidden, as the
      // sticky header's display: none does to the page.
      const thumb = document.createElement('button');
      document.body.appendChild(thumb);
      const seen = [];
      thumb.getBoundingClientRect = () => {
        const covered = document.body.classList.contains('lightbox-covered');
        seen.push(covered);
        return { left: 20, top: covered ? 194 : 270, width: 100, height: 100 };
      };
      const host = document.createElement('div');
      document.body.appendChild(host);
      root = createRoot(host);
      await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" origin={thumb} onClose={() => {}} />));
      // Fully open: now the header may hide.
      await act(async () => new Promise((r) => setTimeout(r, 1200)));
      expect(document.body.classList.contains('lightbox-covered')).toBe(true);
      expect(document.body.classList.contains('lightbox-open')).toBe(true);
      await act(async () => root.render(<Lightbox src={null} origin={thumb} onClose={() => {}} />));
      // Measured on open and on close, never with the header hidden.
      expect(seen).toEqual([false, false]);
      expect(document.body.classList.contains('lightbox-covered')).toBe(false);
    });

    it('Reduce Motion: no flight, a short opacity crossfade in and out', async () => {
      sizeImages();
      window.matchMedia = vi.fn(() => ({ matches: true }));
      const animations = [];
      const animate = vi.fn(function (frames, opts) {
        const a = { frames, opts, onfinish: null, cancel: vi.fn() };
        animations.push(a);
        return a;
      });
      HTMLElement.prototype.animate = animate;
      try {
        const host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
        const origin = { left: 20, top: 40, width: 100, height: 100 };
        await act(async () => root.render(<Lightbox src="https://example.com/a.jpg" origin={origin} onClose={() => {}} />));
        const img = document.querySelector('.lightbox-stage img');
        expect(img.style.transform).toBe('translate3d(0px, 0px, 0) scale(1)');
        expect(animations[0].frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
        expect(animations[0].opts.duration).toBe(150);
        await act(async () => root.render(<Lightbox src={null} origin={origin} onClose={() => {}} />));
        // Still there, fading, and it takes no taps.
        expect(document.querySelector('.lightbox.is-closing')).not.toBe(null);
        expect(animations[1].frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
        await act(async () => animations[1].onfinish());
        expect(document.querySelector('.lightbox')).toBe(null);
      } finally {
        delete HTMLElement.prototype.animate;
      }
    });
  });

  it('closing leaves the page usable at once and calls onClose once', async () => {
    const { onClose } = await open();
    await act(async () => document.querySelector('.lightbox-close').click());
    expect(onClose).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<Lightbox src={null} alt="A place" onClose={onClose} />));
    expect(document.body.classList.contains('lightbox-open')).toBe(false);
    const ghost = document.querySelector('.lightbox');
    // On its way out (no thumbnail: a fade) it's ignored by touch and by
    // screen readers, then it's gone.
    expect(ghost.classList.contains('is-closing')).toBe(true);
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    await act(async () => new Promise((r) => setTimeout(r, 1200)));
    expect(document.querySelector('.lightbox')).toBe(null);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
