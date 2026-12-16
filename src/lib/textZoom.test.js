// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

const getPreferred = vi.fn(async () => ({ value: 1 }));
const set = vi.fn(async () => {});
vi.mock('@capacitor/text-zoom', () => ({
  TextZoom: { getPreferred: () => getPreferred(), set: (o) => set(o) },
}));
let native = false;
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));

import { applyPreferredTextZoom, clampZoom, startTextZoom, MIN_ZOOM, MAX_ZOOM, TEXT_ZOOMED_CLASS } from './textZoom';

// The plugin is a dynamic import, so give it a few ticks to land.
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
};

function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  getPreferred.mockReset();
  getPreferred.mockImplementation(async () => ({ value: 1 }));
  set.mockClear();
  native = false;
});

describe('clampZoom', () => {
  it('keeps the standard iPhone text sizes as they are', () => {
    expect(clampZoom(0.82)).toBe(0.82);
    expect(clampZoom(1)).toBe(1);
    expect(clampZoom(1.35)).toBe(1.35);
  });

  it('caps the Accessibility sizes so the layout stays usable', () => {
    expect(clampZoom(3.12)).toBe(MAX_ZOOM);
    expect(clampZoom(0.5)).toBe(MIN_ZOOM);
  });

  it('falls back to 1 for anything that is not a size', () => {
    expect(clampZoom(undefined)).toBe(1);
    expect(clampZoom(NaN)).toBe(1);
    expect(clampZoom(0)).toBe(1);
  });
});

describe('applyPreferredTextZoom', () => {
  it('does nothing on the web, where browser zoom already works', async () => {
    expect(await applyPreferredTextZoom()).toBeNull();
    expect(getPreferred).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it("applies the iPhone's text size inside the app, clamped", async () => {
    native = true;
    getPreferred.mockResolvedValueOnce({ value: 3.12 });
    expect(await applyPreferredTextZoom()).toBe(MAX_ZOOM);
    expect(set).toHaveBeenCalledWith({ value: MAX_ZOOM });
  });

  it('marks <html> while the text is larger than the default, so cut text can wrap in full', async () => {
    native = true;
    getPreferred.mockResolvedValueOnce({ value: 1.35 });
    await applyPreferredTextZoom();
    expect(document.documentElement.classList.contains(TEXT_ZOOMED_CLASS)).toBe(true);
    getPreferred.mockResolvedValueOnce({ value: 1 });
    await applyPreferredTextZoom();
    expect(document.documentElement.classList.contains(TEXT_ZOOMED_CLASS)).toBe(false);
    getPreferred.mockResolvedValueOnce({ value: 0.82 });
    await applyPreferredTextZoom();
    expect(document.documentElement.classList.contains(TEXT_ZOOMED_CLASS)).toBe(false);
  });

  it('never throws if the plugin fails', async () => {
    native = true;
    getPreferred.mockRejectedValueOnce(new Error('no plugin'));
    expect(await applyPreferredTextZoom()).toBeNull();
    expect(set).not.toHaveBeenCalled();
  });
});

describe('startTextZoom', () => {
  it('does nothing on the web', async () => {
    const stop = startTextZoom();
    setVisibility('visible');
    await flush();
    expect(getPreferred).not.toHaveBeenCalled();
    stop();
  });

  it('applies at startup and again when the app comes back', async () => {
    native = true;
    getPreferred.mockResolvedValue({ value: 1.2 });
    const stop = startTextZoom();
    await flush();
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenLastCalledWith({ value: 1.2 });

    // Hidden: nothing to do yet.
    setVisibility('hidden');
    await flush();
    expect(set).toHaveBeenCalledTimes(1);

    // The text size changed in Settings while the app was away.
    getPreferred.mockResolvedValue({ value: 1.35 });
    setVisibility('visible');
    await flush();
    expect(set).toHaveBeenCalledTimes(2);
    expect(set).toHaveBeenLastCalledWith({ value: 1.35 });
    stop();
  });

  it('tells the page to re-measure only when the size changed', async () => {
    native = true;
    const onResize = vi.fn();
    window.addEventListener('resize', onResize);
    getPreferred.mockResolvedValue({ value: 1 });
    const stop = startTextZoom();
    await flush();
    setVisibility('visible');
    await flush();
    expect(onResize).not.toHaveBeenCalled();

    getPreferred.mockResolvedValue({ value: 1.2 });
    setVisibility('visible');
    await flush();
    expect(onResize).toHaveBeenCalledOnce();
    window.removeEventListener('resize', onResize);
    stop();
  });

  it('starts only once', async () => {
    native = true;
    const stop = startTextZoom();
    startTextZoom();
    await flush();
    expect(getPreferred).toHaveBeenCalledTimes(1);
    stop();
  });
});
