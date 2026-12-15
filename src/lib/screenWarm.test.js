import { describe, it, expect, vi } from 'vitest';
import { registerScreenWarmer, warmScreen, warmLazy } from './screenWarm';

describe('screenWarm', () => {
  it('runs the registered warmer, and an unknown name does nothing', () => {
    const warm = vi.fn();
    registerScreenWarmer('a', warm);
    warmScreen('a');
    warmScreen('nope');
    expect(warm).toHaveBeenCalledTimes(1);
  });

  it("starts the lazy component's own load once the file is in", async () => {
    const pending = new Promise(() => {});
    const lazyComponent = { _payload: {}, _init: vi.fn(() => { throw pending; }) };
    await warmLazy(lazyComponent, () => Promise.resolve({ default: () => null }));
    expect(lazyComponent._init).toHaveBeenCalledWith(lazyComponent._payload);
  });

  it('a failed download never touches the lazy loader (no reload path)', async () => {
    const lazyComponent = { _payload: {}, _init: vi.fn() };
    await warmLazy(lazyComponent, () => Promise.reject(new Error('Failed to fetch dynamically imported module')));
    expect(lazyComponent._init).not.toHaveBeenCalled();
  });
});
