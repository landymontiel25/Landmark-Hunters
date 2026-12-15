// @vitest-environment jsdom
// GlassSheet: the glass sheet wrapper the old modal sheets moved onto
// (principle 4, nothing slams into a wall). A swipe down past half closes it
// (onClose once), a short one springs back, a pull up past the top
// rubber-bands, and its content is whatever it was given.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import GlassSheet from './GlassSheet';
import { glassSheetKit } from '../lib/glassSheetTestKit';
import { dragOffset } from '../lib/useSheetDrag';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const k = glassSheetKit();
let container;
let root;
beforeEach(() => k.install());
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  k.uninstall();
});

async function render(props = {}) {
  const onClose = vi.fn();
  const onInside = vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const draw = () =>
    root.render(
      <GlassSheet onClose={onClose} className="save-sheet" backdropClassName="save-sheet-backdrop" role="dialog" aria-label="Save" onClick={onInside} {...props}>
        {(dismiss) => (
          <>
            <h3>Save</h3>
            <button type="button" onClick={() => dismiss()}>
              Done
            </button>
          </>
        )}
      </GlassSheet>
    );
  await act(async () => draw());
  return { onClose, onInside };
}

describe('GlassSheet', () => {
  it('keeps the modal classes, adds the glass ones, and renders the content after a grabber', async () => {
    await render();
    const card = k.card();
    expect(card.className).toBe('modal-card save-sheet glass-surface glass-sheet');
    expect(k.backdrop().className).toBe('modal-backdrop save-sheet-backdrop glass-backdrop');
    expect(card.getAttribute('role')).toBe('dialog');
    expect(card.getAttribute('aria-label')).toBe('Save');
    expect(card.firstElementChild.classList.contains('glass-grabber')).toBe(true);
    expect(card.querySelector('h3').textContent).toBe('Save');
    // Portaled to the body; the scrim sits after the card.
    expect(container.contains(card)).toBe(false);
    expect(k.backdrop().lastElementChild.classList.contains('glass-scrim')).toBe(true);
  });

  it('a drag down past half closes it, calling onClose once', async () => {
    const { onClose } = await render();
    await k.tick(120);
    await k.drag(260, 600);
    expect(k.backdrop().classList.contains('is-closing')).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    await k.tick(120);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a short slow drag springs back and stays open', async () => {
    const { onClose } = await render();
    await k.tick(120);
    await k.drag(60, 600);
    expect(k.backdrop().classList.contains('is-closing')).toBe(false);
    await k.tick(120);
    expect(k.card().style.transform).toBe('');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a pull up past the top rubber-bands (moves less than the finger), then settles', async () => {
    const { onClose } = await render();
    await k.tick(120);
    const y = await k.pullUp(200);
    expect(y).toBeLessThan(0);
    expect(Math.abs(y)).toBeLessThan(200);
    await k.tick(120);
    expect(k.card().style.transform).toBe('');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('reduced motion: a pull up stays at the top (no rubber band), a pull down still follows the finger', async () => {
    k.reducedMotion(true);
    expect(Math.abs(dragOffset(-120, 600))).toBe(0);
    expect(dragOffset(80, 600)).toBe(80);
    const { onClose } = await render();
    await k.tick(120);
    expect(await k.pullUp(120)).toBe(0);
    expect(onClose).not.toHaveBeenCalled();
    const grab = document.querySelector('.glass-grabber');
    await k.pointer(grab, 'pointerdown', 100);
    k.clock += 50;
    await k.pointer(grab, 'pointermove', 180);
    expect(k.translateY()).toBe(80);
    k.clock += 300;
    await k.pointer(grab, 'pointerup', 180);
  });

  it('dismiss() from the content slides it out before onClose', async () => {
    const { onClose, onInside } = await render();
    await k.tick(120);
    await act(async () => k.card().querySelector('button').click());
    // A tap inside goes to the card's own onClick, not to dismiss.
    expect(onInside).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await k.tick(120);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a tap inside the card does not close it; the scrim does', async () => {
    const { onClose } = await render();
    await k.tick(120);
    await act(async () => k.card().querySelector('h3').click());
    await k.tick(120);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => document.querySelector('.glass-scrim').click());
    await k.tick(120);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('locked: no drag and no backdrop dismiss', async () => {
    const { onClose } = await render({ locked: true });
    await k.tick(120);
    await k.drag(300, 600);
    await act(async () => k.backdrop().click());
    await k.tick(120);
    expect(k.backdrop().classList.contains('is-closing')).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('portal={false} renders in place', async () => {
    await render({ portal: false });
    expect(container.contains(k.card())).toBe(true);
  });

  it('reduced motion: fades in and out, nothing slides', async () => {
    k.reducedMotion(true);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const seen = [];
    Element.prototype.animate = function (frames, opts) {
      seen.push({ frames, opts });
      return { cancel() {} };
    };
    try {
      const { onClose } = await render();
      expect(k.card().style.transform).toBe('');
      expect(seen[0].frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
      await act(async () => k.card().querySelector('button').click());
      expect(k.card().style.transform).toBe('');
      expect(seen.at(-1).frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
      expect(onClose).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTime(160));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      delete Element.prototype.animate;
      vi.useRealTimers();
    }
  });
});
