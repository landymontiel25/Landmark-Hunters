// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import ErrorBoundary from './ErrorBoundary';
import { pageReload } from '../lib/chunkReload';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.location.hash = '';
});

function Bomb() {
  throw new Error('kaboom');
}

function LoadFailure() {
  throw new TypeError('Failed to fetch dynamically imported module: http://x/assets/Mapr-abc.js');
}

function mountCrash(Child = Bomb) {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ErrorBoundary>
        <Child />
      </ErrorBoundary>
    )
  );
}

describe('ErrorBoundary', () => {
  it('shows the recovery buttons and does not reload on its own', () => {
    mountCrash();
    expect(host.textContent).toContain('Something went wrong');
    expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toContain('Try Again');
    expect(host.textContent).toContain('kaboom');
  });

  it('in a production build shows no error text, only the friendly message and actions', () => {
    vi.stubEnv('DEV', false);
    mountCrash();
    expect(host.textContent).toContain('Something went wrong');
    expect(host.textContent).toContain('Try Again');
    expect(host.textContent).toContain('Back to Map');
    expect(host.textContent).not.toContain('kaboom');
    expect(host.textContent).not.toContain('Details');
    expect(console.error).toHaveBeenCalled();
  });

  it('with a fallback, a crashing piece of chrome drops out while its siblings stay', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root.render(
        <div>
          <ErrorBoundary fallback={null}>
            <Bomb />
          </ErrorBoundary>
          <p>still here</p>
        </div>
      )
    );
    expect(host.textContent).toBe('still here');
  });

  it('a crashed BottomNav leaves plain hash links to every main tab, and the crash is still logged', async () => {
    const { BottomNavFallback } = await import('./BottomNav');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root.render(
        <ErrorBoundary fallback={<BottomNavFallback />}>
          <Bomb />
        </ErrorBoundary>
      )
    );
    const hrefs = [...host.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['#/', '#/landmarks', '#/mapr', '#/itinerary', '#/profile']);
    expect(spy).toHaveBeenCalled();
  });

  it('says so when the device is offline', () => {
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    mountCrash();
    expect(host.textContent).toMatch(/offline/i);
  });

  it('Back to Map still does something when the crashed screen is the map itself', () => {
    mountCrash();
    window.location.hash = '#/';
    const link = host.querySelector('a');
    const evt = new MouseEvent('click', { bubbles: true, cancelable: true });
    // jsdom can't reload; the point is the default (a no-op hash change) is cancelled.
    act(() => {
      link.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(true);
  });

  it('lets Back to Map navigate normally from any other screen', () => {
    mountCrash();
    window.location.hash = '#/settings';
    const link = host.querySelector('a');
    const evt = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      link.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(false);
  });

  // Found by the app simulation: a screen opened while offline stayed on
  // "Something went wrong" after the connection came back, and Try Again
  // while still offline swapped the app for the browser's offline page.
  it('a screen that failed to download offline reloads once the connection is back', () => {
    const reload = vi.spyOn(pageReload, 'run').mockImplementation(() => {});
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    mountCrash(LoadFailure);
    expect(reload).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('Try Again while offline says so instead of reloading', () => {
    const reload = vi.spyOn(pageReload, 'run').mockImplementation(() => {});
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    mountCrash(LoadFailure);
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Try Again');
    act(() => btn.click());
    expect(reload).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Still offline');
  });

  it('an ordinary crash does not reload when the connection comes back', () => {
    const reload = vi.spyOn(pageReload, 'run').mockImplementation(() => {});
    vi.stubGlobal('navigator', { ...navigator, onLine: false });
    mountCrash();
    window.dispatchEvent(new Event('online'));
    expect(reload).not.toHaveBeenCalled();
  });
});
