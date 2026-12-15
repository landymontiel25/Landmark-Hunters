// A bottom-anchored sheet that changes height between detents (the Map
// tab's "Picked for you" sheet) used to animate `height`, which re-lays out
// every frame. Now the height changes at once and, when the sheet grew, it
// slides up into place instead (FLIP: start translated down by the growth,
// end at 0), transform only, 200 ms. The parent clips only its bottom edge
// while it runs, so the part still below the landing spot never draws over
// the tab bar. Shrinking lands at once: collapsing is the "out of my way"
// action, and a short sheet slid down from above would leave a gap. Reduced
// motion: no slide.
import { prefersReducedMotion } from './fluidSpring';

export const SHEET_GROW_MS = 200;
const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

// Pure decision, kept apart so it can be tested: how far (px) to slide the
// sheet up from, or 0 for no slide.
export function growOffset(prevH, nextH, reduced) {
  if (reduced || !(prevH > 0) || !(nextH > 0)) return 0;
  const d = Math.round(nextH - prevH);
  return d > 1 ? d : 0;
}

// Returns the running Animation, or null when nothing slid.
export function slideGrownSheet(el, prevH, nextH, reduced = prefersReducedMotion()) {
  const d = growOffset(prevH, nextH, reduced);
  if (!d || !el || typeof el.animate !== 'function') return null;
  const parent = el.parentElement;
  const prevClip = parent ? parent.style.clipPath : '';
  // Clip the bottom edge only; the sheet's shadow still shows on the sides.
  if (parent) parent.style.clipPath = 'inset(-48px -48px 0 -48px)';
  const anim = el.animate([{ transform: `translateY(${d}px)` }, { transform: 'translateY(0)' }], {
    duration: SHEET_GROW_MS,
    easing: EASE,
  });
  const done = () => {
    if (parent) parent.style.clipPath = prevClip;
  };
  anim.onfinish = done;
  anim.oncancel = done;
  return anim;
}
