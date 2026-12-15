// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { flyMap, mapFlyOptions, mapAnimate, MAP_FLY_S } from './mapMotion';
import { scrollBehavior } from './scrollMotion';
import { growOffset, slideGrownSheet, SHEET_GROW_MS } from './sheetGrow';

describe('map flights', () => {
  it('fly for 0.4 s normally', () => {
    const map = { flyTo: vi.fn() };
    flyMap(map, [1, 2], 14, false);
    expect(map.flyTo).toHaveBeenCalledWith([1, 2], 14, { duration: MAP_FLY_S });
    expect(MAP_FLY_S).toBe(0.4);
  });
  it('jump with animate: false under Reduce Motion', () => {
    const map = { flyTo: vi.fn() };
    flyMap(map, [1, 2], 14, true);
    expect(map.flyTo).toHaveBeenCalledWith([1, 2], 14, { animate: false });
    expect(mapFlyOptions(true)).toEqual({ animate: false });
    expect(mapAnimate(true)).toBe(false);
    expect(mapAnimate(false)).toBe(true);
  });
  it('reads the system setting when not told', () => {
    const real = window.matchMedia;
    window.matchMedia = () => ({ matches: true });
    const map = { flyTo: vi.fn() };
    flyMap(map, [1, 2], 14);
    expect(map.flyTo.mock.calls[0][2]).toEqual({ animate: false });
    expect(scrollBehavior()).toBe('auto');
    window.matchMedia = real;
  });
  it('no map yet: does nothing', () => {
    expect(() => flyMap(null, [1, 2], 14, false)).not.toThrow();
  });
});

describe('scrollBehavior', () => {
  it('smooth normally, auto under Reduce Motion', () => {
    expect(scrollBehavior(false)).toBe('smooth');
    expect(scrollBehavior(true)).toBe('auto');
  });
});

describe('picks sheet grow slide', () => {
  it('slides only when the sheet grew, never under Reduce Motion or on first measure', () => {
    expect(growOffset(80, 400, false)).toBe(320);
    expect(growOffset(400, 80, false)).toBe(0);
    expect(growOffset(80, 400, true)).toBe(0);
    expect(growOffset(0, 400, false)).toBe(0);
    expect(growOffset(400, 401, false)).toBe(0);
  });
  it('translates up from the old top in 200 ms and clips only the parent bottom edge meanwhile', () => {
    const parent = document.createElement('div');
    const el = document.createElement('section');
    parent.appendChild(el);
    let anim;
    el.animate = vi.fn((frames, opts) => {
      anim = { frames, opts, cancel() {} };
      return anim;
    });
    const out = slideGrownSheet(el, 100, 400, false);
    expect(out).toBe(anim);
    expect(anim.frames).toEqual([{ transform: 'translateY(300px)' }, { transform: 'translateY(0)' }]);
    expect(anim.opts.duration).toBe(SHEET_GROW_MS);
    expect(SHEET_GROW_MS).toBeLessThanOrEqual(200);
    expect(parent.style.clipPath).toMatch(/inset\(-48px -48px 0/);
    anim.onfinish();
    expect(parent.style.clipPath).toBe('');
  });
  it('does nothing when it shrank or under Reduce Motion', () => {
    const el = document.createElement('section');
    el.animate = vi.fn();
    expect(slideGrownSheet(el, 400, 100, false)).toBeNull();
    expect(slideGrownSheet(el, 100, 400, true)).toBeNull();
    expect(el.animate).not.toHaveBeenCalled();
  });
});
