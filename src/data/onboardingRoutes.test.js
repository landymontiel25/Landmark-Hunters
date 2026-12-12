// @vitest-environment jsdom
// Official Onboarding's route maps follow real roads stored in the app
// (owner, 2026-12-03; scripts/build-onboarding-routes.mjs writes
// onboardingRoutes.json). If this fails after a catalog or place-pack
// change, re-run that script: a day now picks a leg nobody fetched.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ROUTES from './onboardingRoutes.json';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { registerPlaces } from './regions.js';
import { buildDay, cityCategories, CITIES, INTRO_DAY_IDS, introDay, routeMeters } from '../screens/officialOnboardingSteps';
import { MIAMI_LANDMARKS } from './landmarks.miami.js';
import { storedLeg as lookup } from '../lib/onboardingRoutes';
import { distanceMeters } from '../lib/geo';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const storedLeg = (a, b) => lookup(a, b, ROUTES);
const INTRO_CATS = ['history-culture', 'food', 'parks-nature'];
const miami = CITIES[0];
const fetched = (a, b) => `${a.id}>${b.id}` in ROUTES || `${b.id}>${a.id}` in ROUTES;
// The days a traveler gets most: no picks, one category, and the planner's
// Miami day with Art & Culture, Food and Parks & Nature.
const commonDays = () => [
  buildDay(miami, INTRO_CATS, []),
  ...CITIES.flatMap((city) => [[], INTRO_CATS, ...cityCategories(city).map((c) => [c.id])].map((cats) => buildDay(city, cats, []))),
];
const missing = (days) =>
  days.flatMap((day) =>
    day.slice(1).flatMap((b, i) => {
      const a = day[i];
      // null: the router was asked and no walking road joins them (an island).
      return fetched(a, b) ? [] : [`${a.regionId}: ${a.name} -> ${b.name}`];
    })
  );

describe('onboardingRoutes.json', () => {
  it("has the planner's Miami day (Art & Culture, Food, Parks & Nature) on roads, every leg", () => {
    const day = buildDay(miami, INTRO_CATS, []);
    expect(day.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < day.length; i++) expect(storedLeg(day[i - 1], day[i])?.points.length).toBeGreaterThan(2);
  });

  it('has every leg of the common days in every listed city', () => {
    expect(missing(commonDays())).toEqual([]);
  });

  it('still has them once the place packs load', () => {
    for (const p of PLACE_PACKS) registerPlaces(JSON.parse(fs.readFileSync(path.join('public', p.file), 'utf8')));
    expect(missing(commonDays())).toEqual([]);
  });

  it('stores [lat, lng] rounded to 5 decimals, with road meters and seconds', () => {
    for (const r of Object.values(ROUTES)) {
      if (r === null) continue;
      expect(r.p.length).toBeGreaterThanOrEqual(2);
      expect(r.m).toBeGreaterThanOrEqual(0);
      expect(r.s).toBeGreaterThanOrEqual(0);
      for (const [lat, lng] of r.p) {
        expect(Math.abs(lat)).toBeLessThanOrEqual(90);
        expect(Math.round(lat * 1e5) / 1e5).toBe(lat);
        expect(Math.round(lng * 1e5) / 1e5).toBe(lng);
      }
    }
  });

  it('is never statically imported by the real app: only a dynamic import() loads it', () => {
    // Every static import / export-from, file by file, from each entry.
    const resolve = (from, spec) => {
      const base = path.resolve(path.dirname(from), spec);
      return [base, `${base}.js`, `${base}.jsx`, path.join(base, 'index.js'), path.join(base, 'index.jsx')].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    };
    const reach = (entry) => {
      const seen = new Set();
      const todo = [path.resolve(entry)];
      while (todo.length) {
        const f = todo.pop();
        if (seen.has(f)) continue;
        seen.add(f);
        if (!/\.(js|jsx)$/.test(f)) continue;
        const src = fs.readFileSync(f, 'utf8');
        for (const m of src.matchAll(/^\s*(?:import|export)\s[^;]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) {
          const to = resolve(f, m[1] || m[2]);
          if (to) todo.push(to);
        }
      }
      return seen;
    };
    const json = path.resolve('src/data/onboardingRoutes.json');
    for (const entry of ['src/main.jsx', 'src/screens/Onboarding.jsx', 'src/components/OnboardingPitch.jsx', 'src/screens/HometownTransition.jsx']) {
      const files = reach(entry);
      // The walk does follow imports (RouteMap is in the pitch's tree)...
      if (entry.includes('OnboardingPitch')) expect(files.has(path.resolve('src/components/RouteMap.jsx'))).toBe(true);
      expect([entry, files.has(json)]).toEqual([entry, false]);
    }
    // ...and the one way in is the lazy loader's import().
    expect(fs.readFileSync('src/lib/onboardingRoutes.js', 'utf8')).toMatch(/import\('\.\.\/data\/onboardingRoutes\.json'\)/);
  });

  it('reads a leg backwards from its reverse key', () => {
    const [a, b] = buildDay(miami, INTRO_CATS, []);
    const ab = storedLeg(a, b);
    const ba = storedLeg(b, a);
    expect(ba.points).toEqual([...ab.points].reverse());
    expect(ba.meters).toBe(ab.meters);
  });
});

describe('routeMeters', () => {
  it('uses the stored road meters', () => {
    const day = buildDay(miami, INTRO_CATS, []);
    const road = day.slice(1).reduce((n, b, i) => n + storedLeg(day[i], b).meters, 0);
    expect(routeMeters(day, ROUTES)).toBe(road);
  });

  it('falls back to the straight line for a leg that is not stored', () => {
    const [a, b] = buildDay(miami, INTRO_CATS, []);
    const x = { ...b, id: 'not-a-stored-place' };
    expect(routeMeters([a, x], ROUTES)).toBeCloseTo(distanceMeters(a.lat, a.lng, x.lat, x.lng), 6);
  });
});

describe('RouteMap', () => {
  let container;
  afterEach(() => {
    container?.remove();
    vi.resetModules();
  });

  // Leaflet stand-ins: the Polyline keeps the line it was given.
  async function draw(stops, props = {}, loaded = true) {
    const lines = [];
    const markers = [];
    const map = { fitBounds: vi.fn(), invalidateSize: vi.fn(), on: vi.fn(), off: vi.fn(), getContainer: () => document.createElement('div') };
    vi.doMock('react-leaflet', () => {
      const Stub = ({ children }) => children ?? null;
      return {
        MapContainer: ({ children }) => createElement('div', { className: 'map' }, children),
        TileLayer: Stub,
        Marker: (props) => {
          markers.push(props);
          return null;
        },
        CircleMarker: Stub,
        Polyline: ({ positions }) => {
          lines.push(positions);
          return null;
        },
        useMap: () => map,
      };
    });
    const { RouteMap } = await import('../components/RouteMap.jsx');
    const { loadOnboardingRoutes } = await import('../lib/onboardingRoutes');
    // The table loads in its own chunk; most tests draw once it's in.
    if (loaded) await loadOnboardingRoutes();
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(createElement(RouteMap, { stops, onOpen: () => {}, ...props }));
    });
    return { lines, markers, map, line: lines[lines.length - 1], credit: container.querySelector('.intro-map-osm'), loadOnboardingRoutes };
  }

  // How far along a drawn line (meters) the point nearest to p sits.
  const along = (line, p) => {
    const k = Math.cos((line[0][0] * Math.PI) / 180);
    const xy = ([lat, lng]) => [lng * 111320 * k, lat * 111320];
    const [px, py] = xy(p);
    let walked = 0;
    let best = { d: Infinity, at: 0 };
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = xy(line[i - 1]);
      const [bx, by] = xy(line[i]);
      const len = Math.hypot(bx - ax, by - ay);
      const t = len ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / len ** 2)) : 0;
      const d = Math.hypot(ax + t * (bx - ax) - px, ay + t * (by - ay) - py);
      if (d < best.d) best = { d, at: walked + t * len };
      walked += len;
    }
    return best.at;
  };

  it('draws a stop with no photo as a plain filled circle, never an empty <img>', async () => {
    const [a, b] = introDay();
    const { markers } = await draw([{ ...a, images: [], introPhoto: null }, b]);
    const pins = markers.filter((m) => m.icon?.options.className.startsWith('intro-map-pin'));
    const holder = document.createElement('div');
    holder.innerHTML = pins[0].icon.options.html;
    expect(holder.querySelector('.intro-map-pin-photo.no-photo')).toBeTruthy();
    expect(holder.querySelector('img')).toBeNull();
    expect(holder.querySelector('.intro-map-pin-num').textContent).toBe('1');
    // A stop with a photo keeps it.
    holder.innerHTML = pins[1].icon.options.html;
    expect(holder.querySelector('.intro-map-pin-photo.no-photo')).toBeNull();
    expect(holder.querySelector('.intro-map-pin-photo img').getAttribute('src')).toBe(b.images[0]);
  });

  it("draws the pitch's intro day as four Miami Beach stops, numbered 1 to 4 in order along the road route, about evenly spaced (owner, 2026-12-11)", async () => {
    const day = introDay();
    // Four catalog places, with the catalog's own coordinates.
    expect(day.map((s) => s.id)).toEqual(INTRO_DAY_IDS);
    expect(day).toHaveLength(4);
    for (const s of day) {
      const c = MIAMI_LANDMARKS.find((l) => l.id === s.id);
      expect([s.lat, s.lng]).toEqual([c.lat, c.lng]);
      // Every stop shows a photo (the photo audit keeps only verified ones).
      expect(s.introPhoto?.url || s.images?.[0]).toBeTruthy();
    }
    // Every leg on real roads (a straight stretch of Ocean Drive simplifies
    // to its two ends).
    for (let i = 1; i < day.length; i++) {
      const leg = storedLeg(day[i - 1], day[i]);
      expect(leg?.points.length).toBeGreaterThanOrEqual(2);
      expect(leg.meters).toBeGreaterThan(0);
    }
    const { line, markers, credit } = await draw(day, { untangle: true });
    expect(credit.textContent).toBe('Routes © OpenStreetMap contributors');
    // The pins, numbered 1 to 4 in the day's order.
    const pins = markers.filter((m) => m.icon?.options.className.startsWith('intro-map-pin'));
    expect(pins.map((m) => m.icon.options.html.match(/intro-map-pin-num">(\d+)</)[1])).toEqual(['1', '2', '3', '4']);
    expect(pins.map((m) => m.title)).toEqual(day.map((s) => s.name));
    // Each pin farther along the drawn route than the one before.
    const at = pins.map((m) => along(line, m.position));
    for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]);
    // About even: no gap more than twice another.
    const gaps = at.slice(1).map((m, i) => m - at[i]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(2 * Math.min(...gaps));
  });

  it('draws the old line until the stored routes load, then the roads, and fits them', async () => {
    const day = buildDay(miami, INTRO_CATS, []);
    const first = await draw(day, { untangle: true }, false);
    expect(first.lines[0]).toHaveLength(1 + 16 * (day.length - 1));
    await act(async () => {
      await first.loadOnboardingRoutes();
    });
    const last = first.lines[first.lines.length - 1];
    expect(last).not.toHaveLength(1 + 16 * (day.length - 1));
    expect(container.querySelector('.intro-map-osm')).toBeTruthy();
    expect(first.map.fitBounds).toHaveBeenCalled();
  });

  it('is still exported from ExplainerImagesLab', async () => {
    const lab = await import('../screens/ExplainerImagesLab.jsx');
    const { RouteMap } = await import('../components/RouteMap.jsx');
    expect(lab.RouteMap).toBe(RouteMap);
  });

  it('draws each stored road route, from pin to pin, and credits OpenStreetMap', async () => {
    const day = buildDay(miami, INTRO_CATS, []);
    const { line, credit } = await draw(day, { untangle: true });
    // More than the straight line: each leg's road has corners of its own.
    expect(line.length).toBeGreaterThan(day.length);
    for (let i = 1; i < day.length; i++) {
      const road = storedLeg(day[i - 1], day[i]).points;
      // The whole road, in order, somewhere in the line.
      const has = line.some((_, at) => road.every((p, j) => line[at + j]?.[0] === p[0] && line[at + j]?.[1] === p[1]));
      expect(has).toBe(true);
    }
    expect(credit.textContent).toBe('Routes © OpenStreetMap contributors');
  });

  it('draws a longer road leg with more points than the bent line', async () => {
    const [key] = Object.entries(ROUTES)
      .filter(([, r]) => r && r.p.length > 16 && r.m < 5000)
      .sort((x, y) => y[1].p.length - x[1].p.length)[0];
    const [from, to] = key.split('>');
    const r = ROUTES[key];
    const stops = [
      { id: from, name: 'A', lat: r.p[0][0], lng: r.p[0][1] },
      { id: to, name: 'B', lat: r.p[r.p.length - 1][0], lng: r.p[r.p.length - 1][1] },
    ];
    const { line } = await draw(stops, { untangle: true });
    expect(line.length).toBeGreaterThan(1 + 16);
  });

  it('falls back to the bent line for a leg that is not stored, and shows no credit', async () => {
    const day = buildDay(miami, INTRO_CATS, []).map((s, i) => ({ ...s, id: `not-stored-${i}` }));
    const bent = await draw(day, { untangle: true });
    expect(bent.line).toHaveLength(1 + 16 * (day.length - 1));
    expect(bent.credit).toBeNull();
    vi.resetModules();
    const straight = await draw(day);
    expect(straight.line).toHaveLength(day.length);
  });

  it('mixes: a stored leg on roads, the next one bent', async () => {
    const [a, b] = buildDay(miami, INTRO_CATS, []);
    const far = { ...b, id: 'not-stored', lat: b.lat + 0.01 };
    const { line } = await draw([a, b, far], { untangle: true });
    const road = storedLeg(a, b).points;
    // Pin, the road, pin 2, then the 16 points of the bent leg to pin 3.
    expect(line).toHaveLength(1 + road.length + 1 + 16);
  });
});
