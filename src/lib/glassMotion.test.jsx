// @vitest-environment jsdom
// Glass sheets (item 21): slide up from the bottom, slide back down before
// the parent unmounts them, and swipe down to close past the threshold (or
// spring back short of it). Uses ConfirmSheet, one of the glass sheets.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useState } from 'react';
import ConfirmSheet, { useConfirm } from '../components/ConfirmSheet';
import { installModalA11y } from './modalA11y';
import { dragOffset, settleSheet } from './useSheetDrag';
import { useReopenKey } from './glassMotion';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let queue = [];
let now = 0;
// Frames are [id, fn]; a cancelled frame never runs, as in a browser.
let nextId = 0;
const tick = (n = 1) =>
  act(() => {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      const run = queue.splice(0);
      for (const [, fn] of run) fn(now);
    }
  });
function reducedMotion(on) {
  vi.stubGlobal('matchMedia', (q) => ({ matches: on && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
}

let container;
let root;
let clock = 0;
beforeEach(() => {
  queue = [];
  clock = 0;
  vi.stubGlobal('requestAnimationFrame', (fn) => {
    queue.push([++nextId, fn]);
    return nextId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id) => {
    queue = queue.filter(([i]) => i !== id);
  });
  // The drag's velocity comes from performance.now(): the test sets the clock.
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  reducedMotion(false);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

let calls;
function Host() {
  const [shown, setShown] = useState(true);
  if (!shown) return <span id="gone" />;
  return (
    <ConfirmSheet
      title="Block them?"
      body="They won't see your trips."
      onConfirm={() => {
        calls.push('confirm');
        setShown(false);
      }}
      onCancel={() => {
        calls.push('cancel');
        setShown(false);
      }}
    />
  );
}

async function render() {
  calls = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<Host />));
}
const card = () => document.querySelector('.modal-card.glass-sheet');
const backdrop = () => document.querySelector('.modal-backdrop.glass-backdrop');
const translateY = () => {
  const m = /translate3d\(0(?:px)?, ([-\d.]+)px/.exec(card().style.transform);
  return m ? Number(m[1]) : 0;
};
const pointer = (el, type, y) => act(async () => el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientY: y, button: 0 }), { pointerId: 1, pointerType: 'touch' })));

// A drag on the grabber from y=100 down by `by` px, over `ms` ms, in steps.
async function drag(by, ms) {
  const grab = document.querySelector('.glass-grabber');
  await pointer(grab, 'pointerdown', 100);
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    clock += ms / steps;
    await pointer(grab, 'pointermove', 100 + (by * i) / steps);
  }
  // Held still before letting go, so it's not a flick.
  if (ms >= 500) clock += 120;
  await pointer(grab, 'pointerup', 100 + by);
}

describe('glass sheet motion', () => {
  it('is glass, and slides up from below on a spring', async () => {
    await render();
    expect(card().classList.contains('glass-surface')).toBe(true);
    // The scrim sits after the card: modalA11y treats the first child as the dialog.
    expect(backdrop().firstElementChild).toBe(card());
    expect(backdrop().lastElementChild.classList.contains('glass-scrim')).toBe(true);
    const start = translateY();
    expect(start).toBeGreaterThan(100);
    expect(card().style.willChange).toBe('transform, opacity');
    await tick(8);
    expect(translateY()).toBeLessThan(start);
    expect(translateY()).toBeGreaterThan(0);
    await tick(120);
    expect(card().style.transform).toBe('');
    expect(card().style.willChange).toBe('');
  });

  it('Cancel slides it down, keeps it mounted while it leaves, then calls onCancel', async () => {
    await render();
    await tick(120);
    const cancel = [...card().querySelectorAll('button')].find((b) => b.textContent === 'Cancel');
    await act(async () => cancel.click());
    expect(calls).toEqual([]);
    expect(card()).toBeTruthy();
    expect(backdrop().classList.contains('is-closing')).toBe(true);
    await tick(6);
    expect(translateY()).toBeGreaterThan(0);
    expect(calls).toEqual([]);
    await tick(120);
    expect(calls).toEqual(['cancel']);
    expect(card()).toBeNull();
  });

  it('a tap on the backdrop dismisses it the same way, once', async () => {
    await render();
    await tick(120);
    await act(async () => backdrop().click());
    await act(async () => backdrop().click());
    await tick(120);
    expect(calls).toEqual(['cancel']);
  });

  it('Confirm still answers at once', async () => {
    await render();
    const confirm = [...card().querySelectorAll('button')].find((b) => b.textContent === 'Continue');
    await act(async () => confirm.click());
    expect(calls).toEqual(['confirm']);
    expect(card()).toBeNull();
  });

  it('a swipe down past half the sheet closes it', async () => {
    await render();
    await tick(120);
    await drag(260, 600);
    expect(backdrop()?.classList.contains('is-closing')).toBe(true);
    await tick(120);
    expect(calls).toEqual(['cancel']);
  });

  it('tracks the finger 1:1, and a slow short drag springs back', async () => {
    await render();
    await tick(120);
    const grab = document.querySelector('.glass-grabber');
    await pointer(grab, 'pointerdown', 100);
    clock += 50;
    await pointer(grab, 'pointermove', 160);
    expect(translateY()).toBe(60);
    clock += 300;
    await pointer(grab, 'pointermove', 160);
    await pointer(grab, 'pointerup', 160);
    expect(backdrop().classList.contains('is-closing')).toBe(false);
    await tick(120);
    expect(card().style.transform).toBe('');
    expect(calls).toEqual([]);
  });

  it('a short fast flick down closes it', async () => {
    await render();
    await tick(120);
    await drag(80, 40);
    await tick(120);
    expect(calls).toEqual(['cancel']);
  });

  it('rubber-bands upward instead of following past the top', async () => {
    await render();
    await tick(120);
    const grab = document.querySelector('.glass-grabber');
    await pointer(grab, 'pointerdown', 300);
    clock += 50;
    await pointer(grab, 'pointermove', 100);
    expect(translateY()).toBeLessThan(0);
    expect(translateY()).toBeGreaterThan(-200);
    clock += 300;
    await pointer(grab, 'pointerup', 100);
    await tick(120);
    expect(card().style.transform).toBe('');
    expect(calls).toEqual([]);
  });

  it('reduced motion: fades, nothing slides', async () => {
    reducedMotion(true);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // A Web Animation, so theme.css's global 0.01ms transition rule can't
    // turn the calm fade into a swap.
    const seen = [];
    Element.prototype.animate = function (frames, opts) {
      seen.push({ el: this, frames, opts });
      return { cancel() {} };
    };
    try {
      await render();
      const scrim = document.querySelector('.glass-scrim');
      expect(card().style.transform).toBe('');
      expect(card().style.transition).toBe('');
      expect(seen.map((a) => a.el)).toEqual([card(), scrim]);
      expect(seen[0].frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
      expect(seen[0].opts).toEqual({ duration: 150, easing: 'linear' });
      expect(card().style.opacity).toBe('1');
      await act(async () => backdrop().click());
      expect(seen[2].frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
      expect(card().style.opacity).toBe('0');
      expect(card().style.transform).toBe('');
      expect(calls).toEqual([]);
      await act(async () => vi.advanceTimersByTime(160));
      expect(calls).toEqual(['cancel']);
    } finally {
      delete Element.prototype.animate;
      vi.useRealTimers();
    }
  });
});

describe('a sheet that opens while another slides out', () => {
  it('useConfirm: cancel A, ask B at once -> only B is a dialog, B has focus, A answered Cancel', async () => {
    let confirm;
    function Asker() {
      const c = useConfirm();
      confirm = c.confirm;
      return c.node;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<Asker />));
    let a;
    await act(async () => {
      a = confirm({ title: 'Report this tip?', body: 'A', confirmLabel: 'Report' });
    });
    await tick(120);
    const cancel = [...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent === 'Cancel');
    await act(async () => cancel.click());
    // Sliding out: already not a dialog, inert, hidden.
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(0);
    expect(backdrop().getAttribute('aria-hidden')).toBe('true');
    let b;
    await act(async () => {
      b = confirm({ title: 'Block @ann?', body: 'B', confirmLabel: 'Block' });
    });
    expect(await a).toBe(false);
    const dialogs = document.querySelectorAll('[role="alertdialog"]');
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].textContent).toContain('Block @ann?');
    expect(document.querySelectorAll('.modal-backdrop')).toHaveLength(1);
    expect(dialogs[0].contains(document.activeElement)).toBe(true);
    // A's exit can no longer answer or close B.
    await tick(120);
    expect(document.querySelector('[role="alertdialog"]').textContent).toContain('Block @ann?');
    const block = [...dialogs[0].querySelectorAll('button')].find((x) => x.textContent === 'Block');
    await act(async () => block.click());
    expect(await b).toBe(true);
  });

  it('separate sheets: the closing one finishes at once, and Escape goes to the open one', async () => {
    const off = installModalA11y();
    try {
      await render();
      await tick(120);
      await act(async () => backdrop().click());
      expect(calls).toEqual([]);
      const second = document.createElement('div');
      document.body.appendChild(second);
      const root2 = createRoot(second);
      const onCancel2 = vi.fn();
      await act(async () => root2.render(<ConfirmSheet title="Block @ann?" body="B" onConfirm={() => {}} onCancel={onCancel2} />));
      // The first one was done the moment the second opened.
      expect(calls).toEqual(['cancel']);
      const dialogs = document.querySelectorAll('[role="alertdialog"]');
      expect(dialogs).toHaveLength(1);
      expect(dialogs[0].contains(document.activeElement)).toBe(true);
      await tick(120);
      await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      await tick(120);
      expect(onCancel2).toHaveBeenCalledTimes(1);
      act(() => root2.unmount());
      second.remove();
    } finally {
      off();
    }
  });
});

describe('useReopenKey: a re-tap on the opener during the exit', () => {
  // The same shape as the AddMemberSheet call sites: a boolean, a key.
  function Opener({ onClose }) {
    const [open, setOpen] = useState(false);
    const [key, reopen] = useReopenKey();
    return (
      <>
        <button
          type="button"
          id="opener"
          onClick={() => {
            setOpen(true);
            reopen();
          }}
        >
          Add someone
        </button>
        {open && (
          <ConfirmSheet
            key={key}
            title="Add someone"
            body="B"
            onConfirm={() => {}}
            onCancel={() => {
              onClose();
              setOpen(false);
            }}
          />
        )}
      </>
    );
  }

  it('opens a fresh sheet; the leaving one never closes it', async () => {
    const onClose = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<Opener onClose={onClose} />));
    const opener = container.querySelector('#opener');
    await act(async () => opener.click());
    await tick(120);
    await act(async () => backdrop().click());
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(0);
    await tick(4); // mid-exit
    await act(async () => opener.click());
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(document.querySelectorAll('.modal-backdrop')).toHaveLength(1);
    await tick(120);
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);
    expect(card().style.transform).toBe('');
  });
});

describe('sheet drag rules', () => {
  it('drags 1:1 down and rubber-bands up', () => {
    expect(dragOffset(120, 400)).toBe(120);
    expect(dragOffset(-100, 400)).toBeLessThan(0);
    expect(dragOffset(-100, 400)).toBeGreaterThan(-100);
  });

  it('closes on the projected point, not just the position', () => {
    expect(settleSheet({ offset: 250, velocity: 0, size: 400 }).close).toBe(true);
    expect(settleSheet({ offset: 120, velocity: 0, size: 400 }).close).toBe(false);
    expect(settleSheet({ offset: 60, velocity: 1200, size: 400 }).close).toBe(true);
    // Dragged far, then flicked back up: springs back.
    expect(settleSheet({ offset: 250, velocity: -1500, size: 400 }).close).toBe(false);
    expect(settleSheet({ offset: -20, velocity: 2000, size: 400 }).close).toBe(false);
  });
});
