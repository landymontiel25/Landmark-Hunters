// @vitest-environment jsdom
// Links that open the right screen (item 8): the share URLs, old # links and
// the iPhone app's landmarkhunters:// scheme all come down to one # route;
// the website swaps /l/... and /i/... for it at boot; the app follows
// appUrlOpen and its launch URL.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const app = vi.hoisted(() => ({ listeners: {}, launch: null }));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async (name, fn) => {
      app.listeners[name] = fn;
      return { remove: () => {} };
    }),
    getLaunchUrl: vi.fn(async () => app.launch),
  },
}));

import {
  parseAppLink,
  routeForPath,
  buildLandmarkLink,
  buildItineraryLink,
  rewriteDeepLinkPath,
  installNativeDeepLinks,
} from './deepLinks';

describe('parseAppLink', () => {
  it('reads the https share links', () => {
    expect(parseAppLink('https://landmarkhunters.com/l/miami/vizcaya')).toBe('/landmarks/miami/vizcaya');
    expect(parseAppLink('https://www.landmarkhunters.com/l/miami/osm-w113657169/')).toBe('/landmarks/miami/osm-w113657169');
    expect(parseAppLink('https://landmarkhunters.com/i/AbC123xyz')).toBe('/shared/AbC123xyz');
    expect(parseAppLink('https://landmarkhunters.com/i/AbC123xyz?ref=ana')).toBe('/shared/AbC123xyz');
  });

  it('reads the older # links', () => {
    expect(parseAppLink('https://landmarkhunters.com/#/landmarks/miami/vizcaya')).toBe('/landmarks/miami/vizcaya');
    expect(parseAppLink('https://landmarkhunters.com/#/itinerary')).toBe('/itinerary');
    expect(parseAppLink('https://landmarkhunters.com/?ref=ana#/profile?signup=1')).toBe('/profile?signup=1');
  });

  it('reads the landmarkhunters:// scheme', () => {
    expect(parseAppLink('landmarkhunters://l/miami/vizcaya')).toBe('/landmarks/miami/vizcaya');
    expect(parseAppLink('landmarkhunters:///i/AbC123')).toBe('/shared/AbC123');
    expect(parseAppLink('landmarkhunters://i/AbC123')).toBe('/shared/AbC123');
    expect(parseAppLink('landmarkhunters://landmarks/philly/liberty-bell')).toBe('/landmarks/philly/liberty-bell');
    expect(parseAppLink('landmarkhunters://#/landmarks/miami/vizcaya')).toBe('/landmarks/miami/vizcaya');
    expect(parseAppLink('LandmarkHunters://shared/AbC123')).toBe('/shared/AbC123');
  });

  it('opens the key screens by a one-word scheme link (Spotlight, item 19), and only from the scheme', () => {
    expect(parseAppLink('landmarkhunters://map')).toBe('/');
    expect(parseAppLink('landmarkhunters://landmarks')).toBe('/landmarks');
    expect(parseAppLink('landmarkhunters://settings/')).toBe('/settings');
    expect(parseAppLink('landmarkhunters:///profile')).toBe('/profile');
    expect(parseAppLink('landmarkhunters://help')).toBe('/mapr');
    expect(parseAppLink('landmarkhunters://itinerary')).toBe('/itinerary');
    expect(parseAppLink('landmarkhunters://mapr')).toBe('/mapr');
    expect(parseAppLink('landmarkhunters://itinerary?city=miami')).toBe('/itinerary?city=miami');
    expect(parseAppLink('landmarkhunters:///itinerary/?city=san-francisco')).toBe('/itinerary?city=san-francisco');
    expect(parseAppLink('landmarkhunters://itinerary?city=..%2Fx')).toBe('/itinerary');
    expect(parseAppLink('landmarkhunters://itinerary?city=Bad%20City')).toBe('/itinerary');
    expect(parseAppLink('landmarkhunters://constructor')).toBeNull();
    expect(parseAppLink('https://landmarkhunters.com/settings')).toBeNull();
  });

  it('reads the app icon shortcuts: plan, mapr and itinerary (item 10)', () => {
    expect(parseAppLink('landmarkhunters://plan')).toBe('/itinerary?plan=1');
    expect(parseAppLink('landmarkhunters://mapr')).toBe('/mapr');
    expect(parseAppLink('landmarkhunters://itinerary')).toBe('/itinerary');
    expect(parseAppLink('landmarkhunters:///plan')).toBe('/itinerary?plan=1');
    expect(parseAppLink('landmarkhunters://mapr/')).toBe('/mapr');
    expect(parseAppLink('LandmarkHunters://Itinerary')).toBe('/itinerary');
    // Only on the app's own scheme; the website has no /plan path.
    expect(parseAppLink('https://landmarkhunters.com/plan')).toBeNull();
    expect(parseAppLink('landmarkhunters://plan/extra')).toBeNull();
    expect(parseAppLink('landmarkhunters://constructor')).toBeNull();
    expect(parseAppLink('landmarkhunters://__proto__')).toBeNull();
  });

  it('turns down anything else', () => {
    for (const junk of [
      null,
      undefined,
      '',
      '   ',
      42,
      'not a url',
      'https://evil.example.com/l/miami/vizcaya',
      'https://landmarkhunters.com.evil.com/l/miami/vizcaya',
      'javascript:alert(1)',
      'ftp://landmarkhunters.com/l/miami/vizcaya',
      'https://landmarkhunters.com/',
      'https://landmarkhunters.com/l/miami',
      'https://landmarkhunters.com/l/Miami Beach/x',
      'https://landmarkhunters.com/l/miami/../admin',
      'https://landmarkhunters.com/l/miami/a/b',
      'https://landmarkhunters.com/i/',
      'https://landmarkhunters.com/i/a.b',
      'https://landmarkhunters.com/#//evil.example.com',
      'https://landmarkhunters.com/l/miami/%E0%A4%A',
      'landmarkhunters://',
      'landmarkhunters://settings/delete',
      'landmarkhunters://#//evil.example.com',
      'com.googleusercontent.apps.295564443752-x:/oauth',
    ]) {
      expect(parseAppLink(junk), String(junk)).toBeNull();
    }
  });
});

describe('routeForPath', () => {
  it('maps the short paths and the app routes', () => {
    expect(routeForPath('/l/miami/vizcaya')).toBe('/landmarks/miami/vizcaya');
    expect(routeForPath('/i/abc')).toBe('/shared/abc');
    expect(routeForPath('/shared/abc')).toBe('/shared/abc');
    expect(routeForPath('/l/miami/caf%C3%A9')).toBeNull();
    expect(routeForPath('/x/miami/vizcaya')).toBeNull();
  });
});

describe('build links', () => {
  it('builds the landmark and itinerary links, and they read back', () => {
    const l = buildLandmarkLink('miami', 'vizcaya');
    expect(l).toBe('https://landmarkhunters.com/l/miami/vizcaya');
    expect(parseAppLink(l)).toBe('/landmarks/miami/vizcaya');
    const i = buildItineraryLink('AbC123xyz');
    expect(i).toBe('https://landmarkhunters.com/i/AbC123xyz');
    expect(parseAppLink(i)).toBe('/shared/AbC123xyz');
  });

  it('encodes what does not belong in a path', () => {
    expect(buildLandmarkLink('miami', 'a/b')).toBe('https://landmarkhunters.com/l/miami/a%2Fb');
  });

  it('makes no landmark link when the city or the id is missing', () => {
    expect(buildLandmarkLink(undefined, 'vizcaya')).toBeNull();
    expect(buildLandmarkLink('undefined', 'vizcaya')).toBeNull();
    expect(buildLandmarkLink('', 'vizcaya')).toBeNull();
    expect(buildLandmarkLink('miami', null)).toBeNull();
  });
});

describe('rewriteDeepLinkPath (website boot)', () => {
  const run = (pathname, search = '') => {
    const history = { replaceState: vi.fn() };
    const route = rewriteDeepLinkPath({ pathname, search }, history);
    return { route, history };
  };

  it('turns /l/<region>/<id> into its # route', () => {
    const { route, history } = run('/l/miami/vizcaya');
    expect(route).toBe('/landmarks/miami/vizcaya');
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/#/landmarks/miami/vizcaya');
  });

  it('turns /i/<shareId> into its # route and keeps the query string', () => {
    const { route, history } = run('/i/AbC123', '?ref=ana');
    expect(route).toBe('/shared/AbC123');
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/?ref=ana#/shared/AbC123');
  });

  it('sends a broken /l/ or /i/ link to the not-found screen', () => {
    const { route, history } = run('/l/miami');
    expect(route).toBe('/not-found');
    expect(history.replaceState).toHaveBeenCalledWith(null, '', '/#/not-found');
  });

  it('leaves every other path alone', () => {
    for (const p of ['/', '/dashboard', '/index.html', '/landmarks/miami/vizcaya']) {
      const { route, history } = run(p);
      expect(route).toBeNull();
      expect(history.replaceState).not.toHaveBeenCalled();
    }
  });

  it('rewrites the real location (jsdom)', () => {
    window.history.replaceState(null, '', '/l/philly/liberty-bell');
    rewriteDeepLinkPath();
    expect(window.location.pathname).toBe('/');
    expect(window.location.hash).toBe('#/landmarks/philly/liberty-bell');
  });
});

describe('installNativeDeepLinks (iPhone app)', () => {
  beforeEach(() => {
    app.listeners = {};
    app.launch = null;
  });

  it('navigates when a link opens the running app', async () => {
    const go = vi.fn();
    await installNativeDeepLinks(go);
    expect(go).not.toHaveBeenCalled();
    app.listeners.appUrlOpen({ url: 'landmarkhunters://l/miami/vizcaya' });
    expect(go).toHaveBeenLastCalledWith('/landmarks/miami/vizcaya');
    app.listeners.appUrlOpen({ url: 'https://landmarkhunters.com/i/AbC123' });
    expect(go).toHaveBeenLastCalledWith('/shared/AbC123');
    app.listeners.appUrlOpen({ url: 'https://evil.example.com/i/AbC123' });
    app.listeners.appUrlOpen({});
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('opens the screen an app icon shortcut names', async () => {
    const go = vi.fn();
    await installNativeDeepLinks(go);
    app.listeners.appUrlOpen({ url: 'landmarkhunters://plan' });
    expect(go).toHaveBeenLastCalledWith('/itinerary?plan=1');
    app.listeners.appUrlOpen({ url: 'landmarkhunters://mapr' });
    expect(go).toHaveBeenLastCalledWith('/mapr');
    app.listeners.appUrlOpen({ url: 'landmarkhunters://itinerary' });
    expect(go).toHaveBeenLastCalledWith('/itinerary');
  });

  it('opens the launch link on a cold start', async () => {
    app.launch = { url: 'landmarkhunters://i/Cold1' };
    const go = vi.fn();
    await installNativeDeepLinks(go);
    expect(go).toHaveBeenCalledWith('/shared/Cold1');
  });

  it('by default follows the link through the # route', async () => {
    window.location.hash = '#/';
    await installNativeDeepLinks();
    app.listeners.appUrlOpen({ url: 'landmarkhunters://l/miami/vizcaya' });
    expect(window.location.hash).toBe('#/landmarks/miami/vizcaya');
  });
});

describe('native links never hold anything up', () => {
  it('a launch URL lookup that never answers still leaves warm links working', async () => {
    const { App } = await import('@capacitor/app');
    App.getLaunchUrl.mockImplementationOnce(() => new Promise(() => {}));
    app.listeners = {};
    const go = vi.fn();
    installNativeDeepLinks(go); // not awaited, as main.jsx calls it
    await vi.waitFor(() => expect(app.listeners.appUrlOpen).toBeTypeOf('function'));
    expect(App.getLaunchUrl).toHaveBeenCalled();
    app.listeners.appUrlOpen({ url: 'landmarkhunters://l/miami/vizcaya' });
    expect(go).toHaveBeenCalledWith('/landmarks/miami/vizcaya');
  });

  it('leaves the iPhone app\'s own start page (capacitor://localhost/) alone', () => {
    const history = { replaceState: vi.fn() };
    expect(rewriteDeepLinkPath({ pathname: '/', search: '' }, history)).toBeNull();
    expect(rewriteDeepLinkPath({ pathname: '/index.html', search: '' }, history)).toBeNull();
    expect(history.replaceState).not.toHaveBeenCalled();
  });
});
