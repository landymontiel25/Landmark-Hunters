// @vitest-environment jsdom
// The iPhone app's first screen never waits on native link handling
// (item 8): main.jsx renders the app even when the @capacitor/app bridge
// never answers, and starts link handling only after that render.
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const order = vi.hoisted(() => []);
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(() => {
      order.push('links');
      return new Promise(() => {});
    }),
    getLaunchUrl: vi.fn(() => new Promise(() => {})),
  },
}));
vi.mock('./App.jsx', () => ({
  default: () => {
    order.push('render');
    return <p id="app-shell">app</p>;
  },
}));
vi.mock('./dashboard/LazyDashboardRoot.jsx', () => ({ default: () => null }));
vi.mock('./lib/referrals', () => ({ capturePendingReferralFromUrl: () => {}, routeReferralLinkToSignup: () => {} }));
vi.mock('./lib/offlineMap', () => ({ registerOfflineServiceWorker: () => {} }));
vi.mock('./lib/versionCheck', () => ({ watchForNewVersion: () => {} }));
vi.mock('./lib/placePacks', () => ({ ensurePlacePacks: () => Promise.resolve() }));

describe('main.jsx boot on the iPhone app', () => {
  it('renders the app shell while the native link bridge is still silent', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    window.history.replaceState(null, '', '/');
    await act(async () => {
      await import('./main.jsx');
    });
    expect(document.getElementById('app-shell')).not.toBeNull();
    expect(window.location.hash).toBe('');
    expect(order[0]).toBe('render');
  });
});
