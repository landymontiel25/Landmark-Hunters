// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { createPortal } from 'react-dom';
import { readFileSync } from 'node:fs';
import SwipeableRow from './SwipeableRow';
import { swipe, setReducedMotion } from './swipeTestUtils';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.useRealTimers();
});

async function render(ui) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(ui));
  return container;
}
const content = (el = container) => el.querySelector('.swipe-row-content');
const main = (el = container) => el.querySelector('.row-main');
const shift = (el) => content(el).style.transform;
const shiftPx = (el) => Number(shift(el).match(/translate3d\((-?[\d.]+)px/)[1]);
// Let a spring run to rest.
const rest = async () => act(async () => vi.advanceTimersByTime(2000));

function Row({ onAction = vi.fn(), onOpen = vi.fn(), name = 'Row', ...props }) {
  return (
    <SwipeableRow actions={[{ label: 'Delete', tone: 'destructive', onAction }]} {...props}>
      <button type="button" className="row-main" onClick={onOpen}>
        {name}
      </button>
    </SwipeableRow>
  );
}

describe('SwipeableRow', () => {
  it('a full swipe past the line runs the action and the row springs back', async () => {
    const onAction = vi.fn();
    await render(<Row onAction={onAction} />);
    await swipe(main(), { dx: -220 });
    expect(onAction).toHaveBeenCalledTimes(1);
    await rest();
    expect(shift()).toBe('');
  });

  it('a fast flick runs the action even short of the line', async () => {
    const onAction = vi.fn();
    await render(<Row onAction={onAction} />);
    // 90 px in 40 ms: the projected landing is far past the line.
    await swipe(main(), { dx: -90, ms: 40 });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('a short drag springs back shut, and a drag past half the buttons stays open', async () => {
    const onAction = vi.fn();
    await render(<Row onAction={onAction} />);
    await swipe(main(), { dx: -30, ms: 600 });
    await rest();
    expect(onAction).not.toHaveBeenCalled();
    expect(shift()).toBe('');

    await swipe(main(), { dx: -60, ms: 600 });
    await rest();
    expect(onAction).not.toHaveBeenCalled();
    expect(shift()).toBe('translate3d(-80px, 0, 0)');
    expect(container.querySelector('.swipe-row').classList.contains('is-active')).toBe(true);
  });

  it('tracks the finger 1:1 and rubber-bands past the buttons', async () => {
    await render(<Row />);
    await swipe(main(), { dx: -50, release: false });
    // 10 px of slop first, then 1:1 from there.
    expect(shift()).toBe('translate3d(-40px, 0, 0)');
    await swipe(main(), { dx: -150, release: false, continue: true });
    const x = shiftPx();
    expect(x).toBeLessThan(-80);
    expect(x).toBeGreaterThan(-140);
  });

  it('reduced motion: an over-swipe stops hard at the last button, and a full swipe still runs', async () => {
    setReducedMotion(true);
    const onAction = vi.fn();
    await render(<Row onAction={onAction} />);
    await swipe(main(), { dx: -50, release: false });
    expect(shift()).toBe('translate3d(-40px, 0, 0)');
    await swipe(main(), { dx: -150, release: false, continue: true });
    expect(shiftPx()).toBe(-80);
    // The full swipe reads the finger's travel, not the clamped row.
    await swipe(main(), { dx: -220, continue: true });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('a vertical drag is a scroll: nothing moves and nothing runs', async () => {
    const onAction = vi.fn();
    const onOpen = vi.fn();
    await render(<Row onAction={onAction} onOpen={onOpen} />);
    await swipe(main(), { dx: -40, dy: 120 });
    await rest();
    expect(shift()).toBe('');
    expect(onAction).not.toHaveBeenCalled();
    // The row's own tap still works afterwards.
    await act(async () => container.querySelector('.row-main').click());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('a click on the content still fires, and the click that ends a swipe does not', async () => {
    const onOpen = vi.fn();
    await render(<Row onOpen={onOpen} />);
    await act(async () => container.querySelector('.row-main').click());
    expect(onOpen).toHaveBeenCalledTimes(1);

    await swipe(main(), { dx: -30, ms: 600, click: true });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('tapping an open row closes it instead of opening it; its button runs the action', async () => {
    const onAction = vi.fn();
    const onOpen = vi.fn();
    await render(<Row onAction={onAction} onOpen={onOpen} />);
    await swipe(main(), { dx: -70, ms: 600 });
    await rest();
    await act(async () => container.querySelector('.row-main').click());
    await rest();
    expect(onOpen).not.toHaveBeenCalled();
    expect(shift()).toBe('');

    await swipe(main(), { dx: -70, ms: 600 });
    await rest();
    const btn = container.querySelector('.swipe-row-action');
    expect(btn.getAttribute('tabindex')).toBe('0');
    await act(async () => btn.click());
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('one row open at a time, and a tap elsewhere closes it', async () => {
    await render(
      <div>
        <Row name="A" />
        <Row name="B" />
        <p className="elsewhere">Elsewhere</p>
      </div>
    );
    const [a, b] = container.querySelectorAll('.swipe-row');
    await swipe(main(a), { dx: -70, ms: 600 });
    await rest();
    expect(shift(a)).toBe('translate3d(-80px, 0, 0)');
    await swipe(main(b), { dx: -70, ms: 600 });
    await rest();
    expect(shift(a)).toBe('');
    expect(shift(b)).toBe('translate3d(-80px, 0, 0)');

    await act(async () => container.querySelector('.elsewhere').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await rest();
    expect(shift(b)).toBe('');
  });

  it('can be grabbed mid-spring from where it is', async () => {
    await render(<Row />);
    await swipe(main(), { dx: -70, ms: 600 });
    // A few frames into the spring: somewhere between 0 and -80.
    await act(async () => vi.advanceTimersByTime(48));
    const mid = shiftPx();
    expect(mid).toBeLessThan(0);
    expect(mid).toBeGreaterThan(-80);
    // Grab it (the spring stops where it is) and pull: past the 10 px slop
    // it moves on from there 1:1, with no jump.
    await swipe(main(), { dx: -8, release: false });
    expect(shiftPx()).toBe(mid);
    // Steps of -14 (past the slop: it locks there) then -20: 6 px on.
    await swipe(main(), { dx: -20, release: false, continue: true });
    expect(shiftPx()).toBeCloseTo(mid - 6, 5);
  });

  it('reduced motion: it opens and shuts at once, with no spring', async () => {
    setReducedMotion(true);
    await render(<Row />);
    await swipe(main(), { dx: -70, ms: 600 });
    expect(shift()).toBe('translate3d(-80px, 0, 0)');
    await act(async () => vi.advanceTimersByTime(1));
    await act(async () => container.querySelector('.row-main').click());
    expect(shift()).toBe('');
  });

  it('the hidden buttons stay out of reach unless the row asks for them, and focusing one opens the row', async () => {
    await render(<Row />);
    const actions = container.querySelector('.swipe-row-actions');
    expect(actions.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.swipe-row-action').getAttribute('tabindex')).toBe('-1');
    act(() => root.unmount());
    container.remove();

    setReducedMotion(true);
    await render(<Row accessibleActions />);
    const btn = container.querySelector('.swipe-row-action');
    expect(container.querySelector('.swipe-row-actions').getAttribute('aria-hidden')).toBeNull();
    expect(btn.getAttribute('tabindex')).toBe('0');
    await act(async () => btn.focus());
    expect(shift()).toBe('translate3d(-80px, 0, 0)');
  });

  it('does nothing when disabled', async () => {
    const onAction = vi.fn();
    await render(<Row onAction={onAction} disabled />);
    await swipe(main(), { dx: -220 });
    expect(onAction).not.toHaveBeenCalled();
    expect(container.querySelector('.swipe-row-actions')).toBeNull();
  });

  // Tester, 2026-12-15: the buttons wait past the row's right edge; unclipped,
  // shut rows widened the page to 672 px on a 390 px phone.
  it("a shut row's buttons never widen the page: the row is always clipped", async () => {
    const css = readFileSync('src/components/SwipeableRow.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (sel) => css.match(new RegExp(`(^|\\n)${sel.replace(/\./g, '\\.')}\\s*\\{([^}]*)\\}`, 'g')).join('\n');
    // The bare .swipe-row rule clips (clip, with hidden as the fallback),
    // not only .swipe-row.is-active.
    expect(rule('.swipe-row')).toMatch(/overflow:\s*clip/);
    expect(rule('.swipe-row')).toMatch(/overflow:\s*hidden/);
    expect(css).not.toMatch(/\.swipe-row\.is-active\s*\{[^}]*overflow/);
    // Only a row with its swipe off (no buttons rendered) may overflow.
    expect(rule('.swipe-row.swipe-row-off')).toMatch(/overflow:\s*visible/);
    await render(<Row disabled />);
    expect(container.querySelector('.swipe-row').classList.contains('swipe-row-off')).toBe(true);
    expect(container.querySelector('.swipe-row-actions')).toBeNull();
    act(() => root.unmount());
    container.remove();
    await render(<Row />);
    expect(container.querySelector('.swipe-row').classList.contains('swipe-row-off')).toBe(false);
  });

  it('at rest it sits exactly at 0: no transform left behind', async () => {
    await render(<Row />);
    await swipe(main(), { dx: -70, ms: 600 });
    await rest();
    await act(async () => vi.advanceTimersByTime(1));
    await act(async () => main().click());
    // Most of the way home; under half a pixel off counts as home.
    for (let i = 0; i < 200 && shift(); i++) await act(async () => vi.advanceTimersByTime(16));
    expect(shift()).toBe('');
    expect(container.querySelector('.swipe-row').classList.contains('is-active')).toBe(false);
  });

  it("a drag inside a sheet a row's button opened (a portal) doesn't swipe the row", async () => {
    const onAction = vi.fn();
    const sheet = document.createElement('div');
    document.body.appendChild(sheet);
    await render(
      <SwipeableRow actions={[{ label: 'Delete', tone: 'destructive', onAction }]}>
        <button type="button" className="row-main">
          Row
        </button>
        {createPortal(<p className="in-sheet">Sheet</p>, sheet)}
      </SwipeableRow>
    );
    await swipe(sheet.querySelector('.in-sheet'), { dx: -220 });
    expect(onAction).not.toHaveBeenCalled();
    expect(shift()).toBe('');
    sheet.remove();
  });
});
