import { useEffect, useLayoutEffect, useRef } from 'react';
import { SPRING, Spring } from './fluidSpring';

// A pill that slides to the selected item on a critically damped spring
// (docs/design-language.md §8). A second tap mid-slide retargets from where
// the pill is and how fast it is going, so it never jumps.
//
// wrapRef: the positioned container (the pill's and the items' offset
// parent). pillRef: the one absolutely positioned pill inside it. key:
// changes when the selection changes; that animates.
//
// Options:
// - selector: finds the selected item inside wrapRef.
// - layoutKey: changes when the set of items changes (a tab added or
//   removed); the pill then jumps into place instead of sliding.
// - stretch: { max, lead } stretches the pill toward where it is going
//   while it travels (scaleX from the trailing edge), by how far it would
//   move in `lead` seconds at its current speed, at most `max` of its
//   width. It is back to scale 1 as it lands, because the spring's speed
//   is. Keep lead under 1 / (2 * PI / response) so the leading edge never
//   passes the target. Off (null) by default.
//
// Geometry is measured once per selection change or resize, never per
// frame; each frame only writes transform.
export function pillTransform(x, scale = 1) {
  return scale === 1 ? `translateX(${x}px)` : `translateX(${x}px) scaleX(${scale})`;
}

export function stretchScale(velocity, width, stretch) {
  if (!stretch || !width || !velocity) return 1;
  const extra = Math.abs(velocity) * stretch.lead;
  return 1 + Math.min(stretch.max, extra / width);
}

export default function useSlidingPill(wrapRef, pillRef, key, options = {}) {
  const { selector = '[data-on="true"]', layoutKey, stretch = null, spring: springParams = SPRING.tab } = options;
  const spring = useRef(null);
  // Last measured box of the selected item; null while nothing is shown.
  const box = useRef(null);
  const place = (animate) => {
    const wrap = wrapRef.current;
    const pill = pillRef.current;
    if (!pill) return;
    const on = wrap?.querySelector(selector);
    if (!on) {
      pill.style.opacity = '0';
      box.current = null;
      return;
    }
    // Not laid out (the bar is display: none): nothing to measure yet. The
    // ResizeObserver places it once it shows.
    if (!wrap.offsetWidth && !on.offsetWidth) {
      box.current = null;
      return;
    }
    const wasShown = box.current != null;
    pill.style.opacity = '';
    const next = { left: on.offsetLeft, top: on.offsetTop, width: on.offsetWidth, height: on.offsetHeight };
    box.current = next;
    pill.style.width = `${next.width}px`;
    pill.style.height = `${next.height}px`;
    pill.style.top = `${next.top}px`;
    if (!spring.current) {
      spring.current = new Spring(next.left, (x) => {
        const s = spring.current;
        const v = s ? s.velocity : 0;
        const scale = stretchScale(v, box.current?.width, stretch);
        // Grow from the trailing edge, toward the destination.
        if (stretch) pill.style.transformOrigin = v < 0 ? 'right center' : 'left center';
        pill.style.transform = pillTransform(x, scale);
      });
    }
    if (animate && wasShown) spring.current.to(next.left, springParams);
    else {
      spring.current.velocity = 0;
      spring.current.set(next.left);
    }
  };
  const placeRef = useRef(place);
  useLayoutEffect(() => {
    placeRef.current = place;
  });
  // A selection change slides; the very first placement jumps.
  useLayoutEffect(() => {
    placeRef.current(spring.current != null);
  }, [key]);
  // The items themselves changed (a tab added or removed): jump.
  const firstLayout = useRef(true);
  useLayoutEffect(() => {
    if (firstLayout.current) {
      firstLayout.current = false;
      return;
    }
    placeRef.current(false);
  }, [layoutKey]);
  // When the control or an item changes size (full screen, a hidden bar
  // shown again, a font loading), jump the pill into place; a real
  // selection change animates. Only acts if the selected item's box moved,
  // so the observer's first report never interrupts a slide.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      const on = wrap.querySelector(selector);
      const b = box.current;
      if (on && b && on.offsetLeft === b.left && on.offsetTop === b.top && on.offsetWidth === b.width && on.offsetHeight === b.height) return;
      placeRef.current(false);
    });
    ro.observe(wrap);
    for (const child of wrap.children) if (child !== pillRef.current) ro.observe(child);
    return () => ro.disconnect();
  }, [layoutKey, selector]); // eslint-disable-line react-hooks/exhaustive-deps -- refs are stable
  useEffect(() => () => spring.current?.stop(), []);
}
