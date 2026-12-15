// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// A controllable IntersectionObserver: nothing is on screen until we say so.
let io = null;
class IO {
  constructor(cb) {
    this.cb = cb;
    this.els = new Set();
    io = this;
  }
  observe(el) {
    this.els.add(el);
  }
  unobserve(el) {
    this.els.delete(el);
  }
  disconnect() {}
}
const onScreen = (el, yes = true) => io.cb([{ target: el, isIntersecting: yes }]);

let reduced = false;
function setReduced(v) {
  reduced = v;
}

// The module's photo and list memory is module-wide on purpose (once per
// session): forgotten between tests. Without IntersectionObserver it needs
// a fresh copy (its observer is made once).
async function load({ withIO = true } = {}) {
  if (!withIO) {
    vi.resetModules();
    delete globalThis.IntersectionObserver;
    return import('./maskReveal');
  }
  // Back from a copy without it: a fresh copy that makes its observer again.
  if (globalThis.IntersectionObserver !== IO) vi.resetModules();
  globalThis.IntersectionObserver = IO;
  const m = await import('./maskReveal');
  m.resetReveals();
  return m;
}

function img() {
  const el = document.createElement('img');
  el.animate = vi.fn(() => ({}));
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  reduced = false;
  window.matchMedia = (q) => ({ matches: q.includes('reduce') && reduced, addEventListener() {}, removeEventListener() {} });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('photo reveal: once per element and URL, only on screen', () => {
  it('wipes a photo that loads on screen, and only the first time', async () => {
    const m = await load();
    const el = img();
    m.watchForReveal(el);
    onScreen(el);
    expect(m.revealPhoto(el, 'a.jpg')).toBe('wipe');
    expect(el.animate).toHaveBeenCalledTimes(1);
    const [frames, opts] = el.animate.mock.calls[0];
    expect(frames[0].clipPath).toMatch(/^inset\(0 0 100% 0/);
    expect(frames[0].opacity).toBe(0.6);
    expect(frames[1].opacity).toBe(1);
    expect(opts.duration).toBe(m.PHOTO_REVEAL_MS);
    // The same tile loading another photo (a swap, a retry): no replay.
    expect(m.revealPhoto(el, 'b.jpg')).toBeNull();
    expect(el.animate).toHaveBeenCalledTimes(1);
  });

  it("the wipe's moving edge is square; the photo's corners come back as it lands", async () => {
    const m = await load();
    const el = img();
    for (const c of ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft']) el.style[`border${c}Radius`] = '12px';
    m.watchForReveal(el);
    onScreen(el);
    m.revealPhoto(el, 'r.jpg');
    const [frames] = el.animate.mock.calls[0];
    expect(frames[0].clipPath).toBe('inset(0 0 100% 0 round 12px 12px 0px 0px)');
    expect(frames.at(-2).clipPath).toBe('inset(0 round 12px 12px 0px 0px)');
    expect(frames.at(-1).clipPath).toBe('inset(0 round 12px 12px 12px 12px)');
  });

  it('never wipes the same photo twice, even in a new element (back to a list)', async () => {
    const m = await load();
    const first = img();
    m.watchForReveal(first);
    onScreen(first);
    expect(m.revealPhoto(first, 'a.jpg')).toBe('wipe');
    const again = img();
    m.watchForReveal(again);
    onScreen(again);
    expect(m.revealPhoto(again, 'a.jpg')).toBeNull();
  });

  it('a photo that arrived by a swap counts as seen', async () => {
    const m = await load();
    m.markPhotoSeen('swapped.jpg');
    const el = img();
    m.watchForReveal(el);
    onScreen(el);
    expect(m.revealPhoto(el, 'swapped.jpg')).toBeNull();
  });

  it('a photo that loads off screen just appears, and never wipes later', async () => {
    const m = await load();
    const el = img();
    m.watchForReveal(el);
    expect(m.revealPhoto(el, 'a.jpg')).toBeNull();
    expect(el.animate).not.toHaveBeenCalled();
    // Scrolled into view afterwards: it's already there, nothing replays.
    onScreen(el);
    expect(m.revealPhoto(el, 'a.jpg')).toBeNull();
  });

  it('one that left the screen before loading just appears', async () => {
    const m = await load();
    const el = img();
    m.watchForReveal(el);
    onScreen(el);
    onScreen(el, false);
    expect(m.revealPhoto(el, 'a.jpg')).toBeNull();
  });

  it('without IntersectionObserver, photos appear as they always did', async () => {
    const m = await load({ withIO: false });
    const el = img();
    m.watchForReveal(el);
    expect(m.revealPhoto(el, 'a.jpg')).toBeNull();
    expect(el.animate).not.toHaveBeenCalled();
  });

  it('Reduce Motion: a short opacity fade, no wipe', async () => {
    setReduced(true);
    const m = await load();
    const el = img();
    m.watchForReveal(el);
    onScreen(el);
    expect(m.revealPhoto(el, 'a.jpg')).toBe('fade');
    const [frames, opts] = el.animate.mock.calls[0];
    expect(frames.every((f) => f.clipPath === undefined)).toBe(true);
    expect(opts.duration).toBe(m.PHOTO_FADE_MS);
  });

  it('a photo that is its own tap target fades, never clipped', async () => {
    const m = await load();
    const el = img();
    m.watchForReveal(el);
    onScreen(el);
    expect(m.revealPhoto(el, 'hero.jpg', { tappable: true })).toBe('soft');
    const [frames, opts] = el.animate.mock.calls[0];
    expect(frames.every((f) => f.clipPath === undefined)).toBe(true);
    expect(opts.duration).toBe(m.PHOTO_REVEAL_MS);
  });

  it('a wrapper that is the photo box shows the loading tint while the wipe runs', async () => {
    const m = await load();
    const wrap = document.createElement('span');
    wrap.className = 'landmark-thumb-wrap';
    document.body.appendChild(wrap);
    const el = document.createElement('img');
    const anim = {};
    el.animate = vi.fn(() => anim);
    wrap.appendChild(el);
    m.watchForReveal(el);
    onScreen(el);
    expect(m.revealPhoto(el, 'w.jpg')).toBe('wipe');
    expect(wrap.classList.contains('photo-reveal-under')).toBe(true);
    anim.onfinish();
    expect(wrap.classList.contains('photo-reveal-under')).toBe(false);
    expect(wrap.getAttribute('style') || '').not.toMatch(/--photo-reveal-r/);
  });

  it(`wipes at most ${6} photos at a time; the rest just appear`, async () => {
    const m = await load();
    const anims = [];
    const els = Array.from({ length: m.MAX_WIPES + 1 }, () => {
      const el = img();
      el.animate = vi.fn(() => {
        const a = {};
        anims.push(a);
        return a;
      });
      m.watchForReveal(el);
      onScreen(el);
      return el;
    });
    const modes = els.map((el, i) => m.revealPhoto(el, `p${i}.jpg`));
    expect(modes.slice(0, m.MAX_WIPES).every((x) => x === 'wipe')).toBe(true);
    expect(modes.at(-1)).toBeNull();
    // One finishes: the next photo may wipe again.
    anims[0].onfinish();
    const next = img();
    m.watchForReveal(next);
    onScreen(next);
    expect(m.revealPhoto(next, 'next.jpg')).toBe('wipe');
  });
});

describe('list cards: first appearance only', () => {
  const keys = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  it('orders the first six cards of the first appearance', async () => {
    const m = await load();
    const claim = m.claimListReveal('list', keys, { now: 0, reduced: false });
    expect([...claim.order.entries()]).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 2],
      ['d', 3],
      ['e', 4],
      ['f', 5],
    ]);
  });

  it('a re-render (filter, sort) inside the window keeps the same order, then nothing', async () => {
    const m = await load();
    const first = m.claimListReveal('list', keys, { now: 0, reduced: false });
    // A filter: other keys now, but the claim stands; nothing new joins.
    expect(m.claimListReveal('list', ['h', 'g'], { now: 100, reduced: false })).toBe(first);
    expect(m.claimListReveal('list', keys, { now: m.CARD_WINDOW_MS + 1, reduced: false })).toBeNull();
  });

  it('waits for the list to have cards before it decides', async () => {
    const m = await load();
    expect(m.claimListReveal('list', [], { now: 0, reduced: false })).toBeNull();
    expect(m.claimListReveal('list', keys, { now: 10, reduced: false })).not.toBeNull();
  });

  it('coming back to the list (skip) never wipes it, not even later', async () => {
    const m = await load();
    expect(m.claimListReveal('list', keys, { now: 0, skip: true, reduced: false })).toBeNull();
    expect(m.claimListReveal('list', keys, { now: 1, reduced: false })).toBeNull();
  });

  it('Reduce Motion: no wipe', async () => {
    const m = await load();
    expect(m.claimListReveal('list', keys, { now: 0, reduced: true })).toBeNull();
  });

  // The hook, as the screens use it.
  function List({ useListReveal, items, skip }) {
    const reveal = useListReveal();
    const cardReveal = reveal('screen', items, { skip });
    return (
      <ul>
        {items.map((k) => {
          const r = cardReveal(k);
          return <li key={k} data-k={k} className={r?.className} style={r?.style} onAnimationEnd={r?.onAnimationEnd} />;
        })}
      </ul>
    );
  }
  async function mount(m, props) {
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => root.render(<List useListReveal={m.useListReveal} {...props} />));
    const classes = () => [...container.querySelectorAll('li')].map((li) => li.className);
    const rerender = (p) => act(async () => root.render(<List useListReveal={m.useListReveal} {...p} />));
    return { container, root, classes, rerender };
  }

  it('first mount wipes the first six, staggered; a filter after it, a remount, never', async () => {
    vi.useFakeTimers();
    const m = await load();
    const { container, root, classes, rerender } = await mount(m, { items: keys });
    expect(classes().filter((c) => c === 'mask-reveal-cover')).toHaveLength(6);
    expect(container.querySelector('[data-k="c"]').style.getPropertyValue('--reveal-i')).toBe('2');
    expect(container.querySelector('[data-k="g"]').className).toBe('');
    // A filter after the entrance: no class, so nothing replays.
    await act(async () => vi.advanceTimersByTime(m.CARD_WINDOW_MS + 1));
    await rerender({ items: ['h', 'a'] });
    expect(classes()).toEqual(['', '']);
    await act(async () => root.unmount());
    // Back to the list (a fresh mount): already had its entrance.
    const again = await mount(m, { items: keys });
    expect(again.classes().every((c) => c === '')).toBe(true);
  });

  // jsdom has no AnimationEvent, so React listens for the prefixed name
  // there: send both (the handler is idempotent).
  const animationEnd = (el, animationName, target = el) => {
    for (const type of ['animationend', 'webkitAnimationEnd']) {
      const e = new Event(type, { bubbles: true });
      Object.defineProperty(e, 'animationName', { value: animationName });
      act(() => target.dispatchEvent(e));
    }
  };

  it("keeps each card's class until its own animation ends, however late the cards paint", async () => {
    vi.useFakeTimers();
    const m = await load();
    const { container, classes, rerender } = await mount(m, { items: keys });
    // The cards paint 500 ms after the list first had rows (a skeleton, the
    // screen's chunk): their covers are only now running. The class stays.
    await act(async () => vi.advanceTimersByTime(500));
    await rerender({ items: keys });
    expect(classes().filter((c) => c === 'mask-reveal-cover')).toHaveLength(6);
    // Card a's cover ends: its class goes at once and stays gone.
    const a = container.querySelector('[data-k="a"]');
    animationEnd(a, 'mask-reveal-cover');
    expect(a.className).toBe('');
    await rerender({ items: keys });
    expect(a.className).toBe('');
    expect(container.querySelector('[data-k="b"]').className).toBe('mask-reveal-cover');
    // Another animation ending (a child's, or another name) doesn't end it.
    const b = container.querySelector('[data-k="b"]');
    const child = document.createElement('span');
    b.appendChild(child);
    animationEnd(b, 'mask-reveal-cover', child);
    animationEnd(b, 'photo-tile-shimmer');
    expect(b.className).toBe('mask-reveal-cover');
    // The rest end; a filter or sort after that never brings the class back.
    for (const k of ['b', 'c', 'd', 'e', 'f']) animationEnd(container.querySelector(`[data-k="${k}"]`), 'mask-reveal-cover');
    await rerender({ items: [...keys].reverse() });
    expect(classes().every((c) => c === '')).toBe(true);
  });

  it('a card whose animation never runs (off screen) loses the class at the ceiling', async () => {
    vi.useFakeTimers();
    const m = await load();
    const { classes, rerender } = await mount(m, { items: keys });
    await act(async () => vi.advanceTimersByTime(m.CARD_WINDOW_MS + 1));
    await rerender({ items: keys });
    expect(classes().every((c) => c === '')).toBe(true);
  });

  it('the card itself never gets a clip or pointer-events change: only a cover over it moves', async () => {
    vi.useFakeTimers();
    const m = await load();
    const { container } = await mount(m, { items: keys });
    const li = container.querySelector('[data-k="a"]');
    expect(li.style.clipPath).toBe('');
    expect(li.style.pointerEvents).toBe('');
    expect([...li.style].filter((p) => p !== '--reveal-i')).toEqual([]);
    // The stylesheet: the card's own rules set no clip-path, pointer-events,
    // opacity or transform; the cover (::after) is pointer-events none and
    // moves by transform only.
    const css = readFileSync(resolve(process.cwd(), 'src/styles/motion-reveal.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ sel: sel.trim(), body }));
    const card = rules.filter((r) => /\.mask-reveal-cover\)?$/.test(r.sel));
    expect(card.length).toBeGreaterThan(0);
    for (const r of card) expect(r.body).not.toMatch(/clip-path|pointer-events|opacity|transform|animation/);
    const cover = rules.find((r) => r.sel === '.mask-reveal-cover::after');
    expect(cover.body).toMatch(/pointer-events:\s*none/);
    expect(cover.body).not.toMatch(/clip-path/);
    expect(css).toMatch(/@keyframes mask-reveal-cover\s*\{\s*from\s*\{\s*transform: scaleY\(1\);\s*\}\s*to\s*\{\s*transform: scaleY\(0\);\s*\}/);
  });

  it('the onboarding pitch card (live map inside) fades, never clipped; the closing photo wipes', () => {
    const pitch = readFileSync(resolve(process.cwd(), 'src/components/OnboardingPitch.css'), 'utf8');
    const card = pitch.match(/\.onb-pitch-card \{([^}]*)\}/)[1];
    expect(card).toMatch(/animation: mask-reveal-fade-in 260ms/);
    const css = readFileSync(resolve(process.cwd(), 'src/styles/motion-reveal.css'), 'utf8');
    const fade = css.match(/@keyframes mask-reveal-fade-in \{([\s\S]*?)\n\}/)[1];
    expect(fade).toMatch(/opacity/);
    expect(fade).not.toMatch(/clip-path/);
    expect(css).toMatch(/\.oo-hook-photo \{\s*animation: mask-reveal-hero/);
  });

  it("a list a cover can't match (Mapr) fades the card instead", async () => {
    vi.useFakeTimers();
    const m = await load();
    function Faded() {
      const cardReveal = m.useListReveal()('mapr', ['x'], { look: 'fade' });
      return <i className={cardReveal('x')?.className} />;
    }
    const container = document.createElement('div');
    await act(async () => createRoot(container).render(<Faded />));
    expect(container.querySelector('i').className).toBe('mask-reveal-fade');
  });

  it('a list returned to (listReturn) starts without the wipe', async () => {
    vi.useFakeTimers();
    const m = await load();
    const { classes } = await mount(m, { items: keys, skip: true });
    expect(classes().every((c) => c === '')).toBe(true);
  });

  it('cards that arrive long after the screen mounted just appear', async () => {
    vi.useFakeTimers();
    const m = await load();
    const { classes, rerender } = await mount(m, { items: [] });
    await act(async () => vi.advanceTimersByTime(m.LIST_WAIT_MS + 1));
    await rerender({ items: keys });
    expect(classes().every((c) => c === '')).toBe(true);
  });

  it('Reduce Motion: cards are simply there', async () => {
    setReduced(true);
    const m = await load();
    const { classes } = await mount(m, { items: keys });
    expect(classes().every((c) => c === '')).toBe(true);
  });
});
