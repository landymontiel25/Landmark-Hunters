import { useState } from 'react';
import { prefersReducedMotion } from './fluidSpring';

// Reveal with a mask (design language §8, principle 5): a top-to-bottom
// wipe turns a photo or a card arriving into an entrance. It's decoration,
// never a gate: the element is there and tappable from the first frame,
// nothing waits for the wipe, and it runs once. Never layout: photos move
// clip-path and opacity, cards only a cover's transform.

// Photos: the first time a photo loads on screen, 260 ms ease-out, opacity
// 0.6 to 1 under the wipe. Reduced motion: a 150 ms opacity fade instead.
// A photo that is itself the tap target (the postcard hero opens the
// lightbox) only fades over 260 ms: a clip would leave its unrevealed part
// untappable for that long, and a reveal never gates a tap.
export const PHOTO_REVEAL_MS = 260;
export const PHOTO_FADE_MS = 150;
const EASE_OUT = 'cubic-bezier(0.2, 0, 0, 1)';
// clip-path isn't composited: never more than this many wiping at once.
export const MAX_WIPES = 6;

// List cards: the first few cards of a list's first appearance, 200 ms
// each, 30 ms apart (motion-reveal.css): a cover over the card shrinks
// away top first, never a clip on the card.
export const CARD_LIMIT = 6;
export const CARD_REVEAL_MS = 200;
export const CARD_STAGGER_MS = 30;
// A card keeps its reveal class until its own animation ends, then never gets it back, so a later re-render that
// moves it (sort, filter) never replays it. The cards often paint a few
// hundred ms after the list first has rows (the screen's chunk, a
// skeleton), so the class isn't on a clock from then. A safety ceiling
// drops it from any card whose animation never ran (an off-screen card
// under content-visibility: auto never animates).
export const CARD_WINDOW_MS = 1500;
const OUR_ANIMATIONS = new Set(['mask-reveal-cover', 'mask-reveal-fade']);
// A list that takes longer than this to fill in after its screen mounts
// (slow data) just appears.
export const LIST_WAIT_MS = 1500;

// ---------- Photos ----------

const revealedEls = new WeakSet();
const revealedUrls = new Set();
const visibleEls = new WeakSet();
let observer;
let wiping = 0;

function sharedObserver() {
  if (observer !== undefined) return observer;
  if (typeof IntersectionObserver === 'undefined') return (observer = null);
  observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) visibleEls.add(e.target);
      else visibleEls.delete(e.target);
    }
  });
  return observer;
}

// Tracks whether a photo is on screen, so one that loads below the fold
// just appears. Returns a cleanup. Without IntersectionObserver nothing
// counts as on screen: photos appear as they always did.
export function watchForReveal(el) {
  const io = el ? sharedObserver() : null;
  if (!io) return () => {};
  io.observe(el);
  return () => {
    io.unobserve?.(el);
    visibleEls.delete(el);
  };
}

// The rounded corners of the element, for the clip's own corners:
// [while moving, at rest]. The moving bottom edge stays square (bottom
// corners 0) and takes the photo's corners only as it lands.
function cornerRadius(el) {
  try {
    const cs = getComputedStyle(el);
    const r = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => v || '0px');
    if (r.every((v) => !parseFloat(v))) return ['', ''];
    return [` round ${r[0]} ${r[1]} 0px 0px`, ` round ${r.join(' ')}`];
  } catch {
    return ['', ''];
  }
}

// Decides how a photo that just loaded comes in: 'wipe', 'soft' (a tappable
// photo: opacity only), 'fade' (reduced motion), or null (appears as is). Once per element and once per photo URL:
// a swap on the same tile, a retry, or the same photo seen again after
// coming back to a list never replays it. Only photos on screen at load.
export function photoRevealMode(el, src, { tappable = false } = {}) {
  if (!el) return null;
  const seen = revealedEls.has(el) || (src && revealedUrls.has(src));
  revealedEls.add(el);
  if (src) revealedUrls.add(src);
  if (seen || !visibleEls.has(el)) return null;
  if (prefersReducedMotion()) return 'fade';
  if (tappable) return 'soft';
  return wiping < MAX_WIPES ? 'wipe' : null;
}

// A photo that came in some other way (a swap's crossfade) counts as seen,
// so the tile showing it afterwards never wipes it in again.
export function markPhotoSeen(src) {
  if (src) revealedUrls.add(src);
}

// Wrappers that are exactly the photo's box: while the wipe runs they show
// the loading tint (motion-reveal.css), so the part not yet revealed still
// reads as loading, not bare surface. A bare <img> has none: it shows what
// is behind it for those 260 ms.
const UNDER = '.landmark-thumb-wrap, .place-photo-host';

// Call from a photo's onLoad. Runs the reveal on the element itself
// (WAAPI, so the reduced-motion path is explicit and nothing is left on
// the element afterwards). tappable: the photo is its own tap target.
export function revealPhoto(el, src, opts) {
  const mode = photoRevealMode(el, src, opts);
  if (!mode || typeof el.animate !== 'function') return null;
  if (mode === 'fade' || mode === 'soft') {
    const soft = mode === 'soft';
    el.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: soft ? PHOTO_REVEAL_MS : PHOTO_FADE_MS, easing: soft ? EASE_OUT : 'linear' });
    return mode;
  }
  const [moving, rest] = cornerRadius(el);
  const under = el.parentElement?.matches?.(UNDER) ? el.parentElement : null;
  if (under) {
    under.style.setProperty('--photo-reveal-r', getComputedStyle(el).borderRadius || '0px');
    under.classList.add('photo-reveal-under');
  }
  wiping += 1;
  const anim = el.animate(
    [
      { clipPath: `inset(0 0 100% 0${moving})`, opacity: 0.6 },
      { clipPath: `inset(0${moving})`, opacity: 1, offset: 0.98 },
      { clipPath: `inset(0${rest})`, opacity: 1 },
    ],
    { duration: PHOTO_REVEAL_MS, easing: EASE_OUT }
  );
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    wiping -= 1;
    if (under) {
      under.classList.remove('photo-reveal-under');
      under.style.removeProperty('--photo-reveal-r');
    }
  };
  if (anim) {
    anim.onfinish = finish;
    anim.oncancel = finish;
  } else finish();
  return mode;
}

// ---------- List cards ----------

// Lists that have had their entrance this session, by name: coming back to
// a list (a remount, Back, a sub-tab and back) never replays it.
const claimedLists = new Map();

// Pure core of useListReveal, exported for tests. The first time a list
// shows with any keys it claims its entrance: { order, done } with the
// reveal order of the first CARD_LIMIT keys, or null (skip, reduced
// motion). Later calls return the same claim until CARD_WINDOW_MS has
// passed, then null. done holds the cards whose animation has ended.
export function claimListReveal(listId, keys, { now = Date.now(), skip = false, reduced = prefersReducedMotion() } = {}) {
  const claim = claimedLists.get(listId);
  if (claim) return claim.order && now < claim.until ? claim : null;
  if (!keys.length) return null;
  const order = skip || reduced ? null : new Map(keys.slice(0, CARD_LIMIT).map((k, i) => [k, i]));
  const fresh = { order, done: new Set(), until: now + CARD_WINDOW_MS };
  claimedLists.set(listId, fresh);
  return order ? fresh : null;
}

// The class a card wears while its entrance runs, or null: never again once
// its animation has ended.
export function cardRevealClass(claim, key, look = 'cover') {
  if (!claim || claim.done.has(key) || !claim.order.has(key)) return null;
  return look === 'fade' ? 'mask-reveal-fade' : 'mask-reveal-cover';
}

// The card's animationend (a cover's ::after bubbles to the card): marks it done and takes the class off at once, so the next
// render leaves it off too.
export function endCardReveal(claim, key, e) {
  if (!OUR_ANIMATIONS.has(e?.animationName) || e.target !== e.currentTarget) return;
  claim.done.add(key);
  e.currentTarget.classList.remove('mask-reveal-cover', 'mask-reveal-fade');
}

// Test-only: forget every list and photo reveal.
export function resetReveals() {
  claimedLists.clear();
  revealedUrls.clear();
  wiping = 0;
}

const NO_REVEAL = () => null;

/**
 * The first-appearance wipe for list cards. Call once per screen:
 *   const reveal = useListReveal();
 *   const cardReveal = reveal('landmarks', keys, { skip: !!returned });
 *   const r = cardReveal(key); // { className, style, onAnimationEnd } or null
 * Spread r onto the card's outer element (merge className and style).
 * The class stays until that card's own animation ends.
 * The card itself never changes: a cover the color of the list's surface
 * (its ::after, pointer-events none) shrinks off it, transform only, so it
 * is tappable everywhere from the first frame. look: 'fade' for a list
 * whose surface a cover can't match (Mapr's cards sit in a chat bubble):
 * the card's opacity only.
 * A list waits at most LIST_WAIT_MS after the screen mounts to show its
 * first cards (pass wait: Infinity for one that arrives later by design,
 * like a fresh Mapr answer). Skip it when coming back to the list.
 */
export function useListReveal() {
  const [mountedAt] = useState(() => Date.now());
  return (listId, keys, { skip = false, wait = LIST_WAIT_MS, look = 'cover' } = {}) => {
    const now = Date.now();
    const late = now - mountedAt > wait;
    const claim = claimListReveal(listId, keys, { now, skip: skip || late });
    if (!claim) return NO_REVEAL;
    return (key) => {
      const className = cardRevealClass(claim, key, look);
      if (!className) return null;
      const end = (e) => endCardReveal(claim, key, e);
      // React has no animationcancel prop: a cancelled one is caught by the
      // ceiling (CARD_WINDOW_MS).
      return { className, style: { '--reveal-i': claim.order.get(key) }, onAnimationEnd: end };
    };
  };
}
