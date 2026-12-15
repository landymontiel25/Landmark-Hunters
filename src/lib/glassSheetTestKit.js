// Test helpers for a glass sheet's motion (lib/glassMotion.js): hand-driven
// animation frames and clock, and pointer drags on the sheet's grabber.
// Not a test file itself; the sheet tests import it.
import { vi } from 'vitest';
import { act } from 'react';

export function glassSheetKit() {
  let queue = [];
  let now = 0;
  let nextId = 0;
  const t = { clock: 0 };

  t.install = () => {
    queue = [];
    t.clock = 0;
    vi.stubGlobal('requestAnimationFrame', (fn) => {
      queue.push([++nextId, fn]);
      return nextId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id) => {
      queue = queue.filter(([i]) => i !== id);
    });
    // A drag's velocity comes from performance.now(): the test sets the clock.
    vi.spyOn(performance, 'now').mockImplementation(() => t.clock);
    t.reducedMotion(false);
  };
  t.uninstall = () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  };
  t.reducedMotion = (on) =>
    vi.stubGlobal('matchMedia', (q) => ({ matches: on && q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));

  t.tick = (n = 1) =>
    act(() => {
      for (let i = 0; i < n; i++) {
        now += 1000 / 60;
        const run = queue.splice(0);
        for (const [, fn] of run) fn(now);
      }
    });

  t.card = () => document.querySelector('.modal-card.glass-sheet');
  t.backdrop = () => document.querySelector('.modal-backdrop.glass-backdrop');
  t.translateY = () => {
    const m = /translate3d\(0(?:px)?, ([-\d.]+)px/.exec(t.card()?.style.transform || '');
    return m ? Number(m[1]) : 0;
  };
  t.pointer = (el, type, y) =>
    act(async () => el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientY: y, button: 0 }), { pointerId: 1, pointerType: 'touch' })));

  // A drag on the grabber from y=100 down by `by` px over `ms` ms, in steps.
  // A slow one (ms >= 500) holds still before letting go: not a flick.
  t.drag = async (by, ms) => {
    const grab = document.querySelector('.glass-grabber');
    await t.pointer(grab, 'pointerdown', 100);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      t.clock += ms / steps;
      await t.pointer(grab, 'pointermove', 100 + (by * i) / steps);
    }
    if (ms >= 500) t.clock += 120;
    await t.pointer(grab, 'pointerup', 100 + by);
  };

  // Pulls up by `by` px and holds, without letting go; returns the offset.
  t.pullUp = async (by) => {
    const grab = document.querySelector('.glass-grabber');
    await t.pointer(grab, 'pointerdown', 100 + by);
    t.clock += 50;
    await t.pointer(grab, 'pointermove', 100);
    const y = t.translateY();
    t.clock += 300;
    await t.pointer(grab, 'pointerup', 100);
    return y;
  };

  return t;
}
