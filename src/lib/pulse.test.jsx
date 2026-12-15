// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act, useMemo } from 'react';
import { pulse, usePulseOnChange, PULSE_REDUCED_MS } from './pulse';

function fakeEl() {
  const anims = [];
  return {
    anims,
    animate: vi.fn((keyframes, opts) => {
      const a = { keyframes, opts, cancel: vi.fn() };
      anims.push(a);
      return a;
    }),
  };
}

const setReduced = (on) => {
  window.matchMedia = vi.fn(() => ({ matches: on }));
};

afterEach(() => {
  delete window.matchMedia;
});

describe('pulse', () => {
  it('scales 1 -> 1.08 -> 1 once, transform only', () => {
    const el = fakeEl();
    pulse(el);
    expect(el.animate).toHaveBeenCalledOnce();
    const [keyframes, opts] = el.animate.mock.calls[0];
    expect(keyframes.map((k) => k.scale)).toEqual(['1', '1.08', '1']);
    expect(keyframes.every((k) => !('opacity' in k) && !('width' in k))).toBe(true);
    expect(opts.duration).toBe(360);
    expect(opts.iterations ?? 1).toBe(1);
  });

  it('takes a custom scale and duration', () => {
    const el = fakeEl();
    pulse(el, { scale: 1.04, duration: 300 });
    const [keyframes, opts] = el.animate.mock.calls[0];
    expect(keyframes[1].scale).toBe('1.04');
    expect(opts.duration).toBe(300);
  });

  it('cancels a running pulse on the same element first', () => {
    const el = fakeEl();
    pulse(el);
    pulse(el);
    expect(el.anims[0].cancel).toHaveBeenCalledOnce();
    expect(el.anims[1].cancel).not.toHaveBeenCalled();
  });

  it('with Reduce Motion it only dips opacity briefly, no scale', () => {
    setReduced(true);
    const el = fakeEl();
    pulse(el);
    const [keyframes, opts] = el.animate.mock.calls[0];
    expect(keyframes.some((k) => 'scale' in k || 'transform' in k)).toBe(false);
    expect(keyframes.map((k) => k.opacity)).toEqual([1, 0.7, 1]);
    expect(opts.duration).toBe(PULSE_REDUCED_MS);
  });

  it('never throws with no element, no animate, or a throwing animate', () => {
    expect(pulse(null)).toBeNull();
    expect(pulse(undefined)).toBeNull();
    expect(pulse({})).toBeNull();
    expect(
      pulse({
        animate: () => {
          throw new Error('nope');
        },
      })
    ).toBeNull();
  });
});

describe('usePulseOnChange', () => {
  function Probe({ on, el, onMount }) {
    const ref = useMemo(() => ({ current: el }), [el]);
    usePulseOnChange(ref, on, { onMount });
    return null;
  }

  const mount = async (props) => {
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(<Probe {...props} />));
    return (next) => act(async () => root.render(<Probe {...props} {...next} />));
  };

  it('fires only on false -> true', async () => {
    const el = fakeEl();
    const rerender = await mount({ on: false, el });
    expect(el.animate).not.toHaveBeenCalled();
    await rerender({ on: true });
    expect(el.animate).toHaveBeenCalledOnce();
    await rerender({ on: true });
    expect(el.animate).toHaveBeenCalledOnce();
    await rerender({ on: false });
    expect(el.animate).toHaveBeenCalledOnce();
    await rerender({ on: true });
    expect(el.animate).toHaveBeenCalledTimes(2);
  });

  it('does not fire on first mount, even when already true', async () => {
    const el = fakeEl();
    await mount({ on: true, el });
    expect(el.animate).not.toHaveBeenCalled();
  });

  it('fires on first mount when asked', async () => {
    const el = fakeEl();
    await mount({ on: true, el, onMount: true });
    expect(el.animate).toHaveBeenCalledOnce();
  });
});
