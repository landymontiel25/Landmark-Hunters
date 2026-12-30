// @vitest-environment jsdom
// A city's PDF guides under its trip on the Itinerary tab
// (CityGuides.jsx, src/data/cityGuides.js): Park City's two download
// buttons under its card and inside the open trip, and nothing at all for a
// city without guides.
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});

const h = vi.hoisted(() => {
  const user = { uid: 'me' };
  return {
    auth: { user, firebaseEnabled: true, loading: false },
    favorites: { favorites: [], ready: true, signedIn: true },
    toast: { show: (_msg, opts) => ((h.lastToast = { msg: _msg, ...opts }), 0), dismiss: () => {} },
    lastToast: null,
    geo: { coords: null, refresh: () => {}, refreshing: false },
    checkIn: { user, firebaseEnabled: true, claimedMap: {}, checkingIn: null, checkIn: () => {} },
    friends: { myUsername: 'me', myProfile: null },
    photos: { myPhotos: {} },
    ratings: { ratings: {}, myReviews: {}, reload: () => Promise.resolve() },
    units: { units: 'imperial' },
    download: vi.fn(),
    groups: [],
  };
});
// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on, and one turns it off (flag.quizzesOn = false).
const flag = vi.hoisted(() => ({ quizzesOn: true }));
vi.mock('../lib/featureFlags', async (orig) => {
  const real = await orig();
  return {
    ...real,
    get QUIZZES_ON() {
      return flag.quizzesOn;
    },
  };
});
vi.mock('../lib/AuthContext', () => ({ useAuth: () => h.auth }));
vi.mock('../lib/FavoritesContext', () => ({ useFavorites: () => h.favorites }));
vi.mock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => h.toast }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => h.geo }));
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => h.checkIn }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => h.friends }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => h.photos }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => h.ratings }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => h.units, formatDistance: () => '' }));
vi.mock('../lib/groupTrips', () => ({ listMyGroupTrips: async () => h.groups, listMyGroupInvites: async () => [], acceptGroupInvite: vi.fn(), declineGroupInvite: vi.fn(), createGroupTrip: vi.fn(), MAX_GROUP_MEMBERS: 25 }));
vi.mock('../lib/guideDownload', async (orig) => ({ ...(await orig()), downloadGuide: (...a) => h.download(...a) }));
vi.mock('../lib/customLandmarks', () => ({ getCustomLandmarks: async () => [] }));
vi.mock('../components/StopCard', () => ({ default: ({ stop }) => <div className="card it-stop stub-stop">{stop.name}</div> }));
vi.mock('../lib/routing', async (orig) => ({
  ...(await orig()),
  enhanceRouteWithDrivingTimes: (_o, route) => Promise.resolve(route),
  routeFor: async () => ({ points: [], steps: [] }),
}));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: Stub, Marker: Stub, Popup: Stub, Polyline: () => null, CircleMarker: Stub, useMap: () => ({ invalidateSize() {}, setView() {}, fitBounds() {} }) };
});

const PC = ['the-hirsch-goldener-hirsch', 'riverhorse-on-main'];
const MIA = ['south-beach', 'miami-beach-art-deco-historic-district'];
const CITY = 'https://landmarkhunters.com/guides/Park-City-Winter-2026-27-City-Guide.pdf';
const SKI = 'https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf';

let container;
let root;
beforeEach(() => {
  h.download.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  localStorage.clear();
  h.groups = [];
  vi.restoreAllMocks();
  flag.quizzesOn = true;
});

async function render(byRegion, open = null) {
  const names = { 'park-city': 'Park City weekend', miami: 'Miami days' };
  const itineraryNames = Object.fromEntries(Object.keys(byRegion).map((rid) => [rid, names[rid]]));
  localStorage.setItem('landmarkhunters.trip.v1', JSON.stringify({ byRegion, itineraryNames }));
  if (open) localStorage.setItem('lh.draft.v1.itinerary.openRegion', JSON.stringify({ v: open, t: Date.now() }));
  const { default: Itinerary } = await import('./Itinerary.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () =>
    (root = createRoot(container)).render(
      <MemoryRouter initialEntries={['/itinerary']}>
        <TripProvider>
          <Itinerary />
        </TripProvider>
      </MemoryRouter>
    )
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return container;
}
const $$ = (sel) => [...container.querySelectorAll(sel)];
const tap = (b) => act(async () => b.dispatchEvent(new MouseEvent('click', { bubbles: true })));
// The guides under trips, not the tab's Guides section (GuidesHome).
const tripGuides = () => $$('.city-guides:not(.city-trivia)').filter((s) => !s.closest('.guides-home'));
// The trip card's own wrapper: the card, then its guides (if any).
const tripBlock = (name) =>
  ((c) => c.closest('.swipe-row') || c)($$('.itin-city-card').find((c) => c.textContent.includes(name))).parentElement;

describe('City guides under a trip (src/data/cityGuides.js)', () => {
  it('guidesFor: Park City has its two guides, an unknown city none', async () => {
    const { guidesFor } = await import('../data/cityGuides.js');
    expect(guidesFor('park-city').map((g) => [g.title, g.url])).toEqual([
      ['City Guide', CITY],
      ['Ski Guide', SKI],
    ]);
    expect(guidesFor('unknown')).toEqual([]);
    expect(guidesFor('miami')).toEqual([]);
    expect(guidesFor(undefined)).toEqual([]);
    expect(guidesFor('constructor')).toEqual([]);
  });

  it('a Park City trip card shows both buttons under it, and a tap downloads that PDF', async () => {
    h.download.mockResolvedValue({ method: 'web' });
    await render({ 'park-city': PC, miami: MIA });
    const pc = tripBlock('Park City weekend');
    const section = pc.querySelector('section.city-guides:not(.city-trivia)');
    expect(section).not.toBeNull();
    expect(section.getAttribute('aria-label')).toBe('Park City guides');
    expect(section.querySelector('.city-guides-label').textContent).toBe('Park City guides');
    // Not inside the card's own button (a button can't hold a button).
    expect(section.closest('button')).toBeNull();
    const btns = [...section.querySelectorAll('button.city-guide-btn')];
    expect(btns.map((b) => b.querySelector('.city-guide-text').textContent)).toEqual(['Download City Guide', 'Download Ski Guide']);
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Download the Park City City Guide, PDF', 'Download the Park City Ski Guide, PDF']);
    await tap(btns[0]);
    expect(h.download).toHaveBeenCalledWith({ title: 'City Guide', url: CITY });
    await tap(btns[1]);
    expect(h.download).toHaveBeenLastCalledWith({ title: 'Ski Guide', url: SKI });
    // The tap downloaded; it didn't open the trip.
    expect($$('.route-step')).toHaveLength(0);
  }, 60000);

  it('a Miami trip card has no guides section at all', async () => {
    await render({ miami: MIA });
    expect($$('.itin-city-card')).toHaveLength(1);
    // The tab's own Guides section (GuidesHome) aside (owner, 2026-12-25).
    const block = tripBlock('Miami days');
    expect(block.querySelector('.city-guides:not(.city-trivia)')).toBeNull();
    expect(block.querySelector('.city-guide-btn')).toBeNull();
    expect(block.textContent).not.toMatch(/guides/i);
    expect(tripGuides()).toHaveLength(0);
  }, 60000);

  it('a failed download says so', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.download.mockRejectedValue(new Error('offline'));
    await render({ 'park-city': PC });
    await tap($$('.city-guide-btn')[1]);
    expect(container.querySelector('.city-guides:not(.city-trivia) [role="alert"]').textContent).toBe("Couldn't download the Ski Guide. Check your connection and try again.");
  }, 60000);

  it('the open Park City trip shows the guides; the open Miami trip shows none', async () => {
    h.download.mockResolvedValue({ method: 'web' });
    await render({ 'park-city': PC }, 'park-city');
    expect($$('.route-step').length).toBeGreaterThan(0);
    const btns = $$('.city-guides:not(.city-trivia) .city-guide-btn');
    expect(btns.map((b) => b.querySelector('.city-guide-text').textContent)).toEqual(['Download City Guide', 'Download Ski Guide']);
    await tap(btns[1]);
    expect(h.download).toHaveBeenCalledWith({ title: 'Ski Guide', url: SKI });
    act(() => root.unmount());
    root = null;
    container.remove();
    localStorage.clear();

    await render({ miami: MIA }, 'miami');
    expect($$('.route-step').length).toBeGreaterThan(0);
    expect(container.querySelector('.city-guides:not(.city-trivia)')).toBeNull();
  }, 60000);

  it('a Park City group trip shows the guides under its card; a Miami one none', async () => {
    h.download.mockResolvedValue({ method: 'web' });
    h.groups = [
      { id: 'g1', name: 'Ski crew', regionId: 'park-city', landmarkIds: PC, memberUids: ['me', 'x'], ownerUid: 'me' },
      { id: 'g2', name: 'Beach crew', regionId: 'miami', landmarkIds: MIA, memberUids: ['me', 'y'], ownerUid: 'me' },
    ];
    await render({});
    const block = (name) => $$('.itin-city-card').find((c) => c.textContent.includes(name)).parentElement;
    const ski = block('Ski crew').querySelector('.city-guides:not(.city-trivia)');
    expect(ski.getAttribute('aria-label')).toBe('Park City guides');
    await tap(ski.querySelectorAll('.city-guide-btn')[0]);
    expect(h.download).toHaveBeenCalledWith({ title: 'City Guide', url: CITY });
    expect(block('Beach crew').querySelector('.city-guides:not(.city-trivia)')).toBeNull();
    expect(tripGuides()).toHaveLength(1);
  }, 60000);

  it('the labels only break between words, and the press is 0.96', () => {
    const css = readFileSync(`${process.cwd()}/src/components/CityGuides.css`, 'utf8');
    expect(css).not.toMatch(/overflow-wrap:\s*anywhere|word-break:\s*break-(all|word)|hyphens:\s*auto/);
    expect(css).toMatch(/\.city-guide-text\s*{[^}]*overflow-wrap:\s*normal/);
    expect(css).toMatch(/html\.text-zoomed \.city-guide-kind\s*{\s*display:\s*none/);
    expect(css).toMatch(/:active:not\(:disabled\)\s*{[^}]*scale\(0\.96\)/);
  });
});

// "Test your knowledge" inside an open solo itinerary (owner, 2026-12-24):
// only that trip's quizzed landmarks; nothing when none has a quiz.
describe('Quizzes inside an open itinerary', () => {
  it("lists only the open trip's quizzes", async () => {
    await render({ miami: ['venetian-pool', 'brickell-bay', 'wynwood-walls'] }, 'miami');
    expect(container.textContent).toContain('My Itineraries');
    const hub = container.querySelector('section.quiz-hub');
    expect(hub.querySelector('h2').textContent).toBe('Test your knowledge');
    expect([...hub.querySelectorAll('.quiz-hub-name')].map((n) => n.textContent).sort()).toEqual(['Venetian Pool', 'Wynwood Walls']);
  });

  it('while QUIZZES_ON is off an open trip has no city quiz button and no quiz section; its guides stay (owner, 2026-12-29)', async () => {
    flag.quizzesOn = false;
    await render({ 'park-city': PC }, 'park-city');
    expect(container.textContent).toContain('My Itineraries');
    expect(container.querySelector('.city-trivia')).toBeNull();
    expect(container.querySelector('.quiz-hub')).toBeNull();
    expect(container.textContent).not.toMatch(/quiz|Test your knowledge/i);
    expect($$('.city-guides:not(.city-trivia) .city-guide-btn').length).toBe(2);
    act(() => root.unmount());
    root = null;
    container.remove();
    localStorage.clear();
    await render({ miami: ['venetian-pool', 'brickell-bay', 'wynwood-walls'] }, 'miami');
    expect(container.querySelector('.quiz-hub')).toBeNull();
    expect(container.textContent).not.toMatch(/Test your knowledge/);
  }, 60000);

  it('shows no quiz section for a trip with no quizzed landmark', async () => {
    await render({ 'park-city': PC }, 'park-city');
    expect(container.textContent).toContain('My Itineraries');
    expect(container.querySelector('.quiz-hub')).toBeNull();
  });
});

// "Guides" on the Itinerary tab (GuidesHome.jsx; owner, 2026-12-25): every
// city's guides from allCityGuides(), a search by city, the same buttons.
describe('Guides section on the Itinerary tab', () => {
  const home = () => container.querySelector('section.guides-home');
  const search = async (text) => {
    const input = home().querySelector('input[type="search"]');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      set.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const labels = () => [...home().querySelectorAll('.city-guides:not(.city-trivia)')].map((s) => s.getAttribute('aria-label'));
  const buttons = () => [...home().querySelectorAll('.city-guide-btn .city-guide-text')].map((t) => t.textContent);

  it('lists every city and guide from allCityGuides(), above Test your knowledge', async () => {
    const { allCityGuides } = await import('../data/cityGuides.js');
    const all = allCityGuides();
    expect(all.length).toBeGreaterThan(0);
    await render({ miami: MIA });
    expect(home().querySelector('h2').textContent).toBe('Guides');
    expect(home().querySelector('input[type="search"]')).not.toBeNull();
    expect(labels()).toEqual(all.map((g) => `${g.name} guides`));
    expect(buttons()).toEqual(all.flatMap((g) => g.items.map((i) => `Download ${i.title}`)));
    expect(home().querySelectorAll('.city-guide-btn')).toHaveLength(all.reduce((n, g) => n + g.items.length, 0));
    // Right above "Test your knowledge".
    const hub = container.querySelector('section.quiz-hub');
    expect(hub).not.toBeNull();
    expect(home().compareDocumentPosition(hub) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(home().nextElementSibling).toBe(hub);
  }, 60000);

  it('search suggests city names as typed; tapping Miami says it has none yet (2026-12-26 format)', async () => {
    await render({ miami: MIA });
    expect([...home().querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Global/World', 'Cities']);
    expect(labels()).toEqual(['Park City guides']);
    expect(buttons()).toEqual(['Download City Guide', 'Download Ski Guide']);
    await search('mia');
    const suggestion = [...home().querySelectorAll('.guides-home-suggestion')].find((b) => b.textContent.includes('Miami'));
    expect(suggestion).toBeTruthy();
    await act(async () => suggestion.click());
    expect(home().querySelector('select').value).toBe('miami');
    expect(home().querySelectorAll('.city-guides:not(.city-trivia)')).toHaveLength(0);
    expect(home().querySelector('.guides-home-empty').textContent).toBe('No guides for Miami yet');
  }, 60000);

  it('a guide button downloads the same item as the trip button, with the same error', async () => {
    h.download.mockResolvedValue({ method: 'web' });
    await render({ 'park-city': PC });
    const trip = tripBlock('Park City weekend').querySelectorAll('.city-guide-btn');
    const mine = home().querySelectorAll('.city-guide-btn');
    // The same markup as the trip's buttons.
    expect([...mine].map((b) => b.outerHTML)).toEqual([...trip].map((b) => b.outerHTML));
    await tap(trip[1]);
    const fromTrip = h.download.mock.calls.at(-1);
    await tap(mine[1]);
    expect(h.download.mock.calls.at(-1)).toEqual(fromTrip);
    expect(fromTrip).toEqual([{ title: 'Ski Guide', url: SKI }]);

    vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.download.mockRejectedValue(new Error('offline'));
    await tap(home().querySelectorAll('.city-guide-btn')[0]);
    expect(home().querySelector('[role="alert"]').textContent).toBe("Couldn't download the City Guide. Check your connection and try again.");
  }, 60000);

  it('shows on the empty screen too, and never on Favorites', async () => {
    await render({});
    expect(container.textContent).toContain('No itineraries yet');
    expect(home().querySelector('h2').textContent).toBe('Guides');
    expect(labels()).toEqual(['Park City guides']);
    expect(home().nextElementSibling).toBe(container.querySelector('section.quiz-hub'));
    const fav = [...container.querySelectorAll('button, [role="tab"]')].find((b) => /^Favorites/.test(b.textContent));
    await tap(fav);
    expect(container.querySelector('.guides-home')).toBeNull();
  }, 60000);

  it('shows on the error screen too', async () => {
    const groups = await import('../lib/groupTrips');
    vi.spyOn(groups, 'listMyGroupTrips').mockRejectedValue(new Error('offline'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await render({});
    expect(container.textContent).not.toContain('No itineraries yet');
    expect(container.querySelector('section.guides-home h2')?.textContent).toBe('Guides');
    expect(home().nextElementSibling).toBe(container.querySelector('section.quiz-hub'));
  }, 60000);
});
