// The Lightbox's open and close flight (components/Lightbox.jsx), as plain
// math so it can be tested: FLIP from the tapped thumbnail to the centered
// photo and back.

// FLIP: the translate (of the centers) and the scale that put the photo,
// laid out at `to`, exactly over the thumbnail at `from`. Cover, not
// contain: the thumbnail shows a centered crop, so the photo starts at the
// size where that crop lines up pixel for pixel. Both are { left, top,
// width, height } in screen px; null when either has no size.
export function flipTransform(from, to) {
  if (!from || !to || !(from.width > 0) || !(from.height > 0) || !(to.width > 0) || !(to.height > 0)) return null;
  return {
    x: from.left + from.width / 2 - (to.left + to.width / 2),
    y: from.top + from.height / 2 - (to.top + to.height / 2),
    s: Math.max(from.width / to.width, from.height / to.height),
  };
}

// While it flies, the photo shows only what the thumbnail showed: the
// clip-path inset (in the photo's own, unscaled px) that crops it to the
// thumbnail's box at the FLIP scale s. Opened back up to none on the way.
export function flipClip(from, to, s) {
  if (!from || !to || !(s > 0)) return null;
  return { x: Math.max(0, (to.width - from.width / s) / 2), y: Math.max(0, (to.height - from.height / s) / 2) };
}

// Where the photo flies home to on close: the thumbnail, if any of it is on
// screen, else nowhere (it fades). Both rects must come from the same page
// layout the thumbnail was opened from (see 'lightbox-covered' below).
export function closeTarget(thumb, layout, vw, vh) {
  return rectOnScreen(thumb, vw, vh) ? flipTransform(thumb, layout) : null;
}

// The photo's place p of the way (0..1) from `a` to `b`.
export function mixView(a, b, p) {
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, s: a.s + (b.s - a.s) * p };
}

export const viewTransform = (v) => `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.s})`;

// Any part of the rect inside the viewport.
export function rectOnScreen(r, vw, vh) {
  return !!r && r.width > 0 && r.height > 0 && r.left < vw && r.top < vh && r.left + r.width > 0 && r.top + r.height > 0;
}
