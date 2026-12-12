#!/usr/bin/env node
// Builds src/data/onboardingRoutes.json: the walking route along real roads
// for every leg the Test tab's Official Onboarding can draw (intro screen 3's
// IntroMap and the first Mapr pick's RouteScene map), fetched once here so
// the app never asks a router at runtime (owner, 2026-12-03). RouteMap draws
// a stored shape when it has one and the old bent line when it doesn't.
//
// Which legs: buildDay (src/screens/officialOnboardingSteps.js) is
// deterministic, so this runs it for every listed city and every other
// pickable region, with every set of that city's categories (and every
// category first, the only order that changes the day), with and without
// the public/places packs loaded (the app builds the day before and after
// they arrive), plus the intro's fixed four-stop Miami Beach day
// (introDay). planDay (Act 3) only lists its stops, no map, so its
// legs aren't fetched.
//
// Routes come from OpenStreetMap's FOSSGIS walking router
// (routing.openstreetmap.de; router.project-osrm.org ignores /foot/ and
// returns car routes), at most one request every 1.1 s, and are credited
// "Routes © OpenStreetMap contributors" under the maps.
//
//   node scripts/build-onboarding-routes.mjs            fetch missing legs, write
//   node scripts/build-onboarding-routes.mjs --dry-run  count legs only
//   node scripts/build-onboarding-routes.mjs --refetch  fetch every leg again
//
// Re-run it whenever the catalog (src/data/landmarks.*.js) or the place packs
// (public/places, src/data/placePacks.manifest.js) change: a day can then
// pick different stops. Legs already stored are kept (unless --refetch),
// except a route whose ends are now over 250 m from its stops and every
// null, which are asked again; legs no day uses any more are dropped. It
// prints every null it keeps, with why. src/data/onboardingRoutes.test.js
// fails while a common day has a leg nobody asked the router for.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'src/data/onboardingRoutes.json');
const ROUTER = 'https://routing.openstreetmap.de/routed-foot/route/v1/foot';
const GAP_MS = 1100;
const TRIES = 4;
// Douglas-Peucker tolerance: 4 m, or a 2000th of the route on long ones (the
// map fits the whole day in about 300 px, so that's still under a pixel).
const SIMPLIFY_M = 4;
const SIMPLIFY_SHARE = 1 / 2000;
// A route is only drawn when it starts and ends within 250 m of its stops
// (the router starts on the nearest road: an island or a summit can be
// kilometers off, and a long straight piece would join pin and road;
// lib/onboardingRoutes.js skips past the same STALE_M at runtime) and isn't
// a wild detour (the map zooms to fit the line). Anything else is stored
// as null, and every null is asked again on each run.
const END_M = 250;
const detour = (road, straight) => road > Math.max(5 * straight, straight + 2000);
const MAX_LEGS = 1500;
const args = new Set(process.argv.slice(2));
const DRY = args.has('--dry-run');
const REFETCH = args.has('--refetch');

// The app's own modules (JSX included), loaded through Vite so this is the
// exact code the app runs.
const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
let regions, steps;
try {
  regions = await vite.ssrLoadModule('/src/data/regions.js');
  steps = await vite.ssrLoadModule('/src/screens/officialOnboardingSteps.js');
} catch (e) {
  await vite.close();
  throw e;
}
const { ALL_LANDMARKS, registerPlaces } = regions;
const { CITIES, OTHER_CITIES, buildDay, cityCategories, introDay } = steps;
const { PLACE_PACKS } = await vite.ssrLoadModule('/src/data/placePacks.manifest.js');

const legs = new Map(); // key -> { from, to }
let days = 0;
const addDay = (day) => {
  days += 1;
  for (let i = 1; i < day.length; i++) {
    const [a, b] = [day[i - 1], day[i]];
    const key = `${a.id}>${b.id}`;
    if (!legs.has(key) && !legs.has(`${b.id}>${a.id}`)) legs.set(key, { from: a, to: b });
  }
};
// Every subset of the city's categories, each with every category first
// (buildDay's second stop reads the first picked kind its first stop isn't).
const orderings = (ids) => {
  const out = [];
  for (let mask = 0; mask < 1 << ids.length; mask++) {
    const set = ids.filter((_, i) => mask & (1 << i));
    if (!set.length) out.push([]);
    else for (const k of set) out.push([k, ...set.filter((x) => x !== k)]);
  }
  return out;
};
const enumerate = () => {
  addDay(introDay());
  addDay(buildDay(CITIES[0], ['history-culture', 'food', 'parks-nature'], []));
  for (const city of [...CITIES, ...OTHER_CITIES]) {
    const regs = new Set(city.regions);
    const here = ALL_LANDMARKS.filter((l) => regs.has(l.regionId || l.region));
    const ids = cityCategories(city, here).map((c) => c.id);
    for (const cats of orderings(ids)) addDay(buildDay(city, cats, [], here));
  }
};

enumerate();
const before = legs.size;
for (const pack of PLACE_PACKS) registerPlaces(JSON.parse(fs.readFileSync(path.join(root, 'public', pack.file), 'utf8')));
enumerate();
await vite.close();
const straight = ({ from: a, to: b }) => Math.hypot((b.lat - a.lat) * 111320, (b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));
const longest = Math.max(0, ...[...legs.values()].map(straight));
console.log(`${days} days, ${legs.size} unique legs (${before} before the place packs load), longest ${(longest / 1000).toFixed(1)} km straight`);
if (process.env.LIST_LONG) for (const l of legs.values()) if (straight(l) > 15000) console.log(`  ${(straight(l) / 1000).toFixed(1)} km ${l.from.regionId}: ${l.from.name} -> ${l.to.name}`);
if (legs.size > MAX_LEGS) {
  console.error(`More than ${MAX_LEGS} legs: check before fetching.`);
  process.exit(1);
}

// Douglas-Peucker on a local flat projection, tolerance in meters.
const M = 111320;
function simplify(points, tol) {
  if (points.length < 3) return points;
  const k = Math.cos((points[0][0] * Math.PI) / 180);
  const xy = points.map(([lat, lng]) => [lng * M * k, lat * M]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = xy[s];
    const [bx, by] = xy[e];
    const len = Math.hypot(bx - ax, by - ay);
    let far = -1;
    let at = -1;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = xy[i];
      const d = len ? Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len : Math.hypot(px - ax, py - ay);
      if (d > far) [far, at] = [d, i];
    }
    if (far > tol) {
      keep[at] = 1;
      stack.push([s, at], [at, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
const r5 = (n) => Math.round(n * 1e5) / 1e5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let last = 0;
// The router's answer when no walking road joins the two (an island, a
// summit): stored as null, so RouteMap bends that leg as before and the test
// knows it was asked.
class NoRoute extends Error {}
async function route(a, b) {
  const url = `${ROUTER}/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
  let error;
  for (let t = 1; t <= TRIES; t++) {
    await sleep(Math.max(0, last + GAP_MS - Date.now()));
    last = Date.now();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'LandmarkHunters-onboarding-routes/1.0 (one-time build script)' } });
      // OSRM answers NoRoute with HTTP 400 and a JSON body: read it first.
      const body = await res.json().catch(() => null);
      if (body?.code === 'NoRoute') throw new NoRoute(`${a.name} -> ${b.name}: no walking route`);
      if (!res.ok || !body) throw new Error(`HTTP ${res.status}`);
      const r = body.routes?.[0];
      if (body.code !== 'Ok' || !r?.geometry?.coordinates?.length) throw new Error(`router said ${body.code}: ${body.message || 'no route'}`);
      return { p: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]), m: Math.round(r.distance), s: Math.round(r.duration) };
    } catch (e) {
      if (e instanceof NoRoute) throw e;
      error = e;
      await sleep(GAP_MS * 2 ** t);
    }
  }
  throw new Error(`${a.name} -> ${b.name}: ${error.message}`);
}

const near = (p, l) => straight({ from: { lat: p[0], lng: p[1] }, to: l });
// A stored route whose ends are now more than END_M from its stops (a place
// moved in the catalog) is asked again, and so is every null (a place may
// have moved onto a road, or the router learned a path).
const stale = (r, { from, to }) => !r || Math.max(near(r.p[0], from), near(r.p[r.p.length - 1], to)) > END_M;
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const out = {};
const todo = [];
for (const [key, leg] of legs) {
  if (!REFETCH && old[key] !== undefined && !stale(old[key], leg)) out[key] = old[key];
  else todo.push([key, leg]);
}
const asked = todo.filter(([key]) => old[key] !== undefined);
console.log(`${Object.keys(out).length} stored already, ${todo.length} to fetch (${asked.filter(([k]) => old[k] === null).length} were null, ${asked.filter(([k]) => old[k]).length} stale)`);
if (DRY) process.exit(0);

// Every leg, new or kept, is checked and simplified the same way on write,
// so a re-run applies today's rules.
const unusable = new Set();
const tidy = (key, r) => {
  if (!r) return null;
  const { from, to } = legs.get(key);
  const far = Math.max(near(r.p[0], from), near(r.p[r.p.length - 1], to));
  if (far > END_M || detour(r.m, straight(legs.get(key)))) {
    unusable.add(`${from.name} -> ${to.name}: ${far > END_M ? `road starts ${Math.round(far)} m from a stop` : `${Math.round(r.m)} m by road for ${Math.round(straight(legs.get(key)))} m`}`);
    return null;
  }
  const p = simplify(r.p, Math.max(SIMPLIFY_M, r.m * SIMPLIFY_SHARE)).map(([lat, lng]) => [r5(lat), r5(lng)]);
  return { p, m: r.m, s: r.s };
};
const write = () => {
  const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, tidy(k, out[k])]));
  fs.writeFileSync(OUT, `${JSON.stringify(sorted)}\n`);
};
const failed = [];
const noRoute = [];
for (const [i, [key, leg]] of todo.entries()) {
  try {
    out[key] = await route(leg.from, leg.to);
  } catch (e) {
    // No walking route is stored as null: asked, and nothing to draw.
    if (e instanceof NoRoute) out[key] = null;
    // A null asked again that fails on the network stays null (not dropped).
    const keptNull = !(e instanceof NoRoute) && old[key] === null;
    if (keptNull) {
      out[key] = null;
      noRoute.push(`${e.message} (asking again failed; kept the old null)`);
    } else (e instanceof NoRoute ? noRoute : failed).push(e.message);
    console.error(`  ${e instanceof NoRoute ? 'no route' : keptNull ? 'kept null' : 'failed'}: ${e.message}`);
  }
  if ((i + 1) % 25 === 0) {
    write();
    console.log(`  ${i + 1} of ${todo.length}`);
  }
}
unusable.clear();
write();
const kept = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const points = Object.values(kept).reduce((n, r) => n + (r?.p.length || 0), 0);
const roads = Object.values(kept).filter(Boolean).length;
console.log(`wrote ${Object.keys(kept).length} legs (${roads} on roads, ${Object.keys(kept).length - roads} null), ${points} points, ${fs.statSync(OUT).size} bytes to ${path.relative(root, OUT)}`);
// Every null kept, with why (each was asked again this run).
const nulls = [...unusable, ...noRoute].sort();
if (nulls.length) console.log(`${nulls.length} legs kept as null (drawn as the bent line):\n${nulls.map((n) => `  ${n}`).join('\n')}`);
const gaps = Object.entries(kept)
  .filter(([, r]) => r)
  .map(([k, r]) => {
    const { from, to } = legs.get(k);
    return [Math.max(near(r.p[0], from), near(r.p[r.p.length - 1], to)), `${from.name} -> ${to.name}`];
  })
  .sort((x, y) => y[0] - x[0]);
if (gaps.length) console.log(`largest stop-to-road gap: ${Math.round(gaps[0][0])} m (${gaps[0][1]})`);
if (failed.length) {
  console.error(`${failed.length} legs failed:\n${failed.join('\n')}`);
  process.exit(1);
}
