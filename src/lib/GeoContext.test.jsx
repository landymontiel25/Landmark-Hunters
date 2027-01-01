// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

// `script` gets the watch callback; the plugin's watchPosition resolves to an id.
async function mount(script) {
  let watchCb;
  vi.doMock('@capacitor/geolocation', () => ({
    Geolocation: {
      getCurrentPosition: () => new Promise(() => {}),
      watchPosition: (_opts, cb) => {
        watchCb = cb;
        return Promise.resolve('w1');
      },
      clearWatch: () => {},
    },
  }));
  const { GeoProvider, useGeo } = await import('./GeoContext');
  const seen = {};
  function Probe() {
    Object.assign(seen, useGeo());
    return null;
  }
  host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(
      <GeoProvider>
        <Probe />
      </GeoProvider>
    );
  });
  await act(async () => script(watchCb));
  return seen;
}

describe('GeoProvider', () => {
  it('shows a plain-language message, not the raw browser text, when permission is denied', async () => {
    const seen = await mount((cb) => cb(null, { code: 1, message: 'User denied Geolocation' }));
    expect(seen.coords).toBeNull();
    expect(seen.error).toMatch(/location is turned off/i);
    expect(seen.error).not.toMatch(/User denied/);
  });

  it('does not nag about a timeout while a good fix is already known', async () => {
    const seen = await mount((cb) => {
      cb({ coords: { latitude: 25.7, longitude: -80.2, accuracy: 10 } });
      cb(null, { code: 3, message: 'Timeout expired' });
    });
    expect(seen.coords).toMatchObject({ lat: 25.7, lng: -80.2 });
    expect(seen.error).toBeNull();
  });

  it('ignores a fix with NaN or out-of-range coordinates instead of handing it to the map', async () => {
    const seen = await mount((cb) => {
      cb({ coords: { latitude: NaN, longitude: null, accuracy: undefined } });
    });
    expect(seen.coords).toBeNull();
    expect(seen.error).toBeTruthy();
  });

  it('ignores a latitude outside -90..90', async () => {
    const seen = await mount((cb) => cb({ coords: { latitude: 400, longitude: 10, accuracy: 5 } }));
    expect(seen.coords).toBeNull();
  });

  it('treats sub-5m GPS jitter as the same fix but a real move as new', async () => {
    const { isSameFix } = await import('./GeoContext');
    const a = { lat: 25.7, lng: -80.2, accuracy: 10 };
    expect(isSameFix(a, { lat: 25.70002, lng: -80.2, accuracy: 11 })).toBe(true); // ~2m
    expect(isSameFix(a, { lat: 25.7001, lng: -80.2, accuracy: 10 })).toBe(false); // ~11m
    expect(isSameFix(a, { lat: 25.7, lng: -80.2, accuracy: 30 })).toBe(false); // accuracy changed
    expect(isSameFix(null, a)).toBe(false);
  });

  it('does not re-render consumers for a repeated identical fix', async () => {
    let renders = 0;
    let watchCb;
    vi.doMock('@capacitor/geolocation', () => ({
      Geolocation: {
        getCurrentPosition: () => new Promise(() => {}),
        watchPosition: (_o, cb) => {
          watchCb = cb;
          return Promise.resolve('w1');
        },
        clearWatch: () => {},
      },
    }));
    const { GeoProvider, useGeo } = await import('./GeoContext');
    function Probe() {
      useGeo();
      renders++;
      return null;
    }
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(
        <GeoProvider>
          <Probe />
        </GeoProvider>
      );
    });
    const fix = { coords: { latitude: 25.7, longitude: -80.2, accuracy: 10 } };
    await act(async () => watchCb(fix));
    const after = renders;
    for (let i = 0; i < 5; i++) await act(async () => watchCb({ coords: { ...fix.coords } }));
    expect(renders).toBe(after);
  });
});

// The location primer (pre-launch sweep, 2026-12-31, after review): the app
// still asks on open exactly as before (the approved onboarding flow relies
// on it); the primer is only for a denied or unavailable location.
describe('GeoProvider: asks on open, primer only when denied or unavailable', () => {
  async function mountWith({ permission = 'prompt', native = false } = {}) {
    const calls = { watch: 0, current: 0, checks: 0 };
    let watchCb;
    let resume;
    vi.doMock('@capacitor/core', async (orig) => ({ ...(await orig()), Capacitor: { isNativePlatform: () => native } }));
    vi.doMock('@capacitor/app', () => ({
      App: {
        addListener: async (_e, cb) => {
          resume = cb;
          return { remove: () => {} };
        },
      },
    }));
    vi.doMock('@capacitor/geolocation', () => ({
      Geolocation: {
        checkPermissions: async () => {
          calls.checks++;
          return { location: typeof permission === 'function' ? permission() : permission };
        },
        getCurrentPosition: () => {
          calls.current++;
          return new Promise(() => {});
        },
        watchPosition: (_o, cb) => {
          calls.watch++;
          watchCb = cb;
          return Promise.resolve(`w${calls.watch}`);
        },
        clearWatch: () => {},
      },
    }));
    const { GeoProvider, useGeo } = await import('./GeoContext');
    const seen = {};
    function Probe() {
      Object.assign(seen, useGeo());
      return null;
    }
    host = document.createElement('div');
    document.body.appendChild(host);
    await act(async () => {
      root = createRoot(host);
      root.render(
        <GeoProvider>
          <Probe />
        </GeoProvider>
      );
    });
    return { seen, calls, fire: (...a) => watchCb(...a), resume: () => resume?.() };
  }

  afterEach(() => {
    localStorage.clear();
    vi.doUnmock('@capacitor/core');
    vi.doUnmock('@capacitor/app');
  });

  it('onboarding path as on main: the OS ask starts on open, even when never asked before, and no primer', async () => {
    const { seen, calls } = await mountWith({ permission: 'prompt' });
    expect(calls.current).toBe(1);
    expect(calls.watch).toBe(1);
    expect(calls.checks).toBe(0);
    expect(seen.locationPrimer).toBeNull();
  });

  it('denied: the primer shows; Not now hides it, saves when, and it stays away on the next open', async () => {
    const first = await mountWith();
    await act(async () => first.fire(null, { code: 1, message: 'User denied Geolocation' }));
    expect(first.seen.locationPrimer).toBe('denied');
    await act(async () => first.seen.dismissLocationPrimer());
    expect(first.seen.locationPrimer).toBeNull();
    expect(Number(localStorage.getItem('lh.locationPrimerDismissedAt'))).toBeGreaterThan(0);
    act(() => root.unmount());
    host.remove();
    vi.resetModules();
    const again = await mountWith();
    await act(async () => again.fire(null, { code: 1, message: 'denied' }));
    expect(again.seen.locationPrimer).toBeNull();
    expect(again.seen.error).toMatch(/location is turned off/i);
  });

  it('unavailable: the primer shows too; a timeout does not', async () => {
    const a = await mountWith();
    await act(async () => a.fire(null, { code: 2, message: 'Position unavailable' }));
    expect(a.seen.locationPrimer).toBe('unavailable');
    await act(async () => a.fire(null, { code: 3, message: 'Timeout expired' }));
    expect(a.seen.locationPrimer).toBeNull();
  });

  it('resume: once location reads granted after an error, the watch starts again', async () => {
    let perm = 'denied';
    const { seen, calls, fire, resume } = await mountWith({ native: true, permission: () => perm });
    await act(async () => fire(null, { code: 1, message: 'denied' }));
    expect(calls.watch).toBe(1);
    await act(async () => resume());
    expect(calls.watch).toBe(1);
    perm = 'granted';
    await act(async () => resume());
    expect(calls.watch).toBe(2);
    await act(async () => fire({ coords: { latitude: 25.7, longitude: -80.2, accuracy: 10 } }));
    expect(seen.coords).toMatchObject({ lat: 25.7 });
    expect(seen.locationPrimer).toBeNull();
  });
});
