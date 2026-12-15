import { act } from 'react';
import { vi } from 'vitest';

// Test helpers for SwipeableRow: a finger drag made of pointer events, with
// fake time between moves so the release speed is what the test says.
// Needs vi.useFakeTimers().

let down = null; // a finger left down by release: false

const fire = (el, type, x, y) =>
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));

// Drag `el` by dx, dy (from where the finger went down) over ms, in 10 px
// steps. release: false leaves the finger down; continue: true picks up a
// finger left down. click: true sends the click a browser sends after it.
export async function swipe(el, { dx = 0, dy = 0, ms = 200, release = true, click = false, continue: more = false } = {}) {
  if (!more || !down) {
    down = { el, x: 300, y: 100, dx: 0, dy: 0 };
    await act(async () => fire(el, 'pointerdown', 300, 100));
  }
  const from = { dx: down.dx, dy: down.dy };
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx - from.dx), Math.abs(dy - from.dy)) / 10));
  for (let i = 1; i <= steps; i++) {
    const x = down.x + from.dx + ((dx - from.dx) * i) / steps;
    const y = down.y + from.dy + ((dy - from.dy) * i) / steps;
    await act(async () => {
      vi.advanceTimersByTime(ms / steps);
      fire(down.el, 'pointermove', x, y);
    });
  }
  down.dx = dx;
  down.dy = dy;
  if (!release) return;
  const { el: target, x, y } = down;
  down = null;
  await act(async () => fire(target, 'pointerup', x + dx, y + dy));
  if (click) await act(async () => target.click());
}

// prefers-reduced-motion: reduce, on or off.
export function setReducedMotion(on) {
  window.matchMedia = (q) => ({
    matches: on && q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  });
}
