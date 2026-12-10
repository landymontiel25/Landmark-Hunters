// How many ratings does Mapr need to know what someone loves? Fake users with
// a hidden taste rate real catalog places (Miami, then Philly as a new city),
// and the REAL Mapr ranker (src/lib/maprRank/surfaces.js rankPlaces, with the
// real taste profile, aspect tally and item-item similarity built from the
// fake users' reviews and check-ins) ranks a random 20% of the city each user
// was never allowed to visit. Accuracy is measured against the hidden taste.
//   node scripts/mapr-taste-simulation.mjs            full run (~10 minutes)
//   node scripts/mapr-taste-simulation.mjs --quick    small smoke run
//   node scripts/mapr-taste-simulation.mjs --seed 7   another seed
//   node scripts/mapr-taste-simulation.mjs --out DIR  write somewhere else
// The full run writes docs/mapr-taste-simulation/results.csv and README.md;
// --quick writes to a temp folder (os.tmpdir()) unless --out is given.
// Nothing here is a copy of the ranking: every score comes from the app's
// own modules. Place qualities and users are synthetic (see README).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_LANDMARKS, registerPlaces, normalizeCategories } from '../src/data/regions.js';
import { PLACE_PACKS } from '../src/data/placePacks.manifest.js';
import { ratingCategory, aspectsFor, tierStars } from '../src/lib/ratingFlow.js';
import { rebuildGlobalTaste, effectiveTagScores, GLOBAL_TASTE } from '../src/lib/tagScores.js';
import { placeKinds, mainKinds, tasteKindAffinity, kindBoost } from '../src/lib/placeKinds.js';
import { rankPlaces, aspectScorer } from '../src/lib/maprRank/surfaces.js';
import { FEATURES } from '../src/lib/maprRank/config.js';
import { fnv1a, seededRandom } from '../src/lib/maprRank/experiments.js';
import { tallyPlaceAspects, userAspectTally, ASPECT_TALLY_LIMIT } from '../src/lib/maprRank/aspectTally.js';
import { aspectBoost } from '../src/lib/maprRank/aspectTaste.js';
import { placeKey } from '../src/lib/maprRank/placeKey.js';
import { computeRegionSimilarity, encodeNeighbors, decodeNeighbors, landmarkFeatures } from '../src/lib/maprRank/similarity.js';
import { sinksToBottom } from '../src/lib/maprRank/mallsLast.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const QUICK = argv.includes('--quick');
const seedAt = argv.indexOf('--seed');
const SEED = seedAt >= 0 ? Number(argv[seedAt + 1]) || 1 : 1;
const outAt = argv.indexOf('--out');
const OUT_DIR = outAt >= 0 ? path.resolve(argv[outAt + 1]) : QUICK ? path.join(os.tmpdir(), 'mapr-taste-simulation-quick') : path.join(ROOT, 'docs', 'mapr-taste-simulation');
const NOW = Date.UTC(2026, 11, 1, 12);
const HOUR = 3600 * 1000;
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1)}s]`, ...a);

// --- Sizes --------------------------------------------------------------------
const CFG = QUICK
  ? {
      background: 100,
      backgroundRatings: 50,
      testUsers: 16,
      batches: [5, 10, 20, 50],
      crossOthers: [0, 50, 100],
      crossOwn: 10,
      compTestUsers: 8,
      compY: [20, 50],
      compX: [10, 20],
      cityTestUsers: 8,
      cityRatingsEach: 20,
      cityCheckpoints: [0, 200, 500, 1000],
    }
  : {
      background: 1000,
      backgroundRatings: 50,
      testUsers: 200,
      batches: [5, 10, 15, 20, 30, 50, 75, 100, 150, 200],
      crossOthers: [0, 100, 1000],
      crossOwn: 10,
      compTestUsers: 96,
      compY: [50, 200, 1000],
      compX: [10, 20, 30, 50],
      cityTestUsers: 96,
      cityRatingsEach: 20,
      cityCheckpoints: [0, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000],
    };

// --- Hidden-truth knobs (printed in the README) ------------------------------
const TRUTH = {
  holdoutShare: 0.2, // random share of each user's city they can never visit (the test set)
  idioShare: 0.275, // share of each user's affinity variance no place feature explains
  kindShare: 0.2, // target share of affinity variance from the kind-of-place preference
  kindAligned: 0.5, // kind preference center for kinds that fit the archetype (others 0)
  kindJitter: 1.0, // per-user per-kind spread around that center
  favShare: 0.1, // favorites = top 10% of the city by true affinity
  expectNoise: 0.5, // expectation noise sd, in units of the user's affinity sd
  tau: 0.7, // visit softmax temperature, in units of the user's affinity sd
  rateNoise: 0.35, // rating noise sd, in units of the user's affinity sd
  highShare: 0.35, // top 35% -> highly-recommend
  skipShare: 0.25, // bottom 25% -> probably-skip
  tapProb: 0.7, // chance the user taps any aspect on a shown aspect question
  tapNoise: 0.15, // noise on the tap order
  returnProb: 0.6, // chance the user answers "Would you come back?"
  ridgeLambda: 1, // ridge penalty of the ablation's reference learner
};

// Mapr's switches for this run: decay + item similarity as live (treatment
// at rollout 100), NCF / exploration / community / Mapr v2 off.
const SIM_FEATURES = {
  ...FEATURES,
  ncf: { ...FEATURES.ncf, enabled: false },
  exploration: { ...FEATURES.exploration, enabled: false },
  communityPicks: { ...FEATURES.communityPicks, enabled: false },
  maprV2: { ...FEATURES.maprV2, enabled: false },
};

const ARCHETYPES = {
  foodie: { cats: ['food'], aspects: ['food', 'atmosphere'] },
  'art-culture': { cats: ['history-culture'], aspects: ['exhibits', 'architecture'] },
  outdoors: { cats: ['parks-nature'], aspects: ['scenery', 'upkeep'] },
  nightlife: { cats: ['local-life'], aspects: ['vibe', 'crowd'] },
  attractions: { cats: ['attractions'], aspects: ['fun-factor', 'crowd-level'] },
  shopping: { cats: ['shopping'], aspects: ['selection', 'staff'] },
  sports: { cats: ['sports', 'stadiums'], aspects: ['facilities', 'atmosphere', 'seating'] },
  balanced: { cats: [], aspects: [] },
};
const ARCH = Object.keys(ARCHETYPES);
// Which archetypes a kind of place (placeKinds.js) fits. Every eating kind
// fits the foodie; kinds not listed fit no archetype (center 0).
const KIND_ARCH = {
  bar: ['nightlife'],
  brewery: ['nightlife'],
  cocktails: ['nightlife'],
  wine: ['nightlife'],
  nightclub: ['nightlife'],
  'live-music': ['nightlife'],
  'sports-bar': ['nightlife', 'sports'],
  shopping: ['shopping'],
  bookstore: ['shopping', 'art-culture'],
  gallery: ['shopping', 'art-culture'],
  art: ['art-culture'],
  history: ['art-culture'],
  science: ['art-culture', 'attractions'],
  beach: ['outdoors'],
  trails: ['outdoors'],
  garden: ['outdoors'],
  'dog-park': ['outdoors'],
};
const kindFits = (kind, arch) => (KIND_ARCH[kind] ? KIND_ARCH[kind].includes(arch) : arch === 'foodie');
// Rating categories a fake user rates (ratingFlow.js RATEABLE_CATEGORIES minus
// airports, benches, tech and formula-1: none or one place per city).
const SIM_CATEGORIES = new Set(['food', 'history-culture', 'parks-nature', 'local-life', 'attractions', 'shopping', 'sports', 'stadiums']);

// --- Small helpers ------------------------------------------------------------
const rngFor = (...parts) => seededRandom(fnv1a([SEED, ...parts].join('|')));
const gaussOf = (rng) => () => {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
};
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
const sd = (xs) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};
const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))];
const pts = (x) => (x == null ? 'n/a' : (x * 100).toFixed(1));
const shuffle = (xs, rng) => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [xs[i], xs[j]] = [xs[j], xs[i]];
  }
  return xs;
};
// The nightly's place key (api/_lib/maprNightly.js placeKeyOf).
const placeKeyOf = (x) => placeKey(x?.region, x?.landmarkId);

// --- Catalog --------------------------------------------------------------------
const registered = new Set();
function loadCity(region) {
  if (!registered.has(region)) {
    for (const p of PLACE_PACKS) if (p.region === region) registerPlaces(JSON.parse(readFileSync(path.join(ROOT, 'public', p.file), 'utf8')));
    registered.add(region);
  }
  const all = ALL_LANDMARKS.filter((l) => l.regionId === region);
  const rng = rngFor('quality', region);
  const places = [];
  for (const l of all) {
    const cat = ratingCategory(l);
    if (!SIM_CATEGORIES.has(cat) || l.permanentlyClosed === true) continue;
    const aspects = aspectsFor(l).map((a) => a.id);
    // Hidden true quality per aspect, in [-1, 1] (synthetic: real per-place
    // aspect quality only exists in Firestore reviews).
    const q = Object.fromEntries(aspects.map((a) => [a, rng() * 2 - 1]));
    // The kinds the scorer reads (placeKinds.js mainKinds, what kindAffinity
    // and kindBoost use).
    places.push({ idx: places.length, l, id: l.id, cat, cats: normalizeCategories(l.categories), aspects, q, kinds: mainKinds(l) });
  }
  const catList = [...new Set(places.flatMap((p) => p.cats))].sort();
  const aspectList = [...new Set(places.flatMap((p) => p.aspects))].sort();
  const kindList = [...new Set(places.flatMap((p) => p.kinds))].sort();
  // Every landmark of the region feeds the similarity features, as in the
  // nightly (computeAllSimilarity).
  const simLandmarks = all.map((l) => ({ id: l.id, features: landmarkFeatures(l, placeKinds) }));
  return { region, places, byId: new Map(places.map((p) => [p.id, p])), catList, aspectList, kindList, simLandmarks };
}

// --- Fake users -----------------------------------------------------------------
// tierMode 'catalog': tier cut points are quantiles of the user's whole city;
// 'visited': quantiles of the places the user visits (sensitivity run).
function makeUser(city, role, i, arch, nVisits, tierMode = 'catalog') {
  const uid = `sim-${city.region}-${role}-${i}`;
  const rng = rngFor('user', city.region, role, i);
  const g = gaussOf(rng);
  const a = ARCHETYPES[arch];
  const catPref = {};
  for (const c of city.catList) catPref[c] = (a.cats.includes(c) ? 1.0 : arch === 'balanced' ? 0.3 : -0.2) + 0.4 * g();
  const aspW = {};
  for (const x of city.aspectList) {
    const center = x === 'price' || x === 'location' ? 0.35 : a.aspects.includes(x) ? 0.9 : 0.35;
    aspW[x] = Math.max(0, center + (x === 'price' || x === 'location' ? 0.3 : 0.25) * g());
  }
  const kindPref = {};
  for (const k of city.kindList) kindPref[k] = (kindFits(k, arch) ? TRUTH.kindAligned : 0) + TRUTH.kindJitter * g();
  const n = city.places.length;
  const base = city.places.map((p) => mean(p.cats.map((c) => catPref[c])) + p.aspects.reduce((s, x) => s + aspW[x] * p.q[x], 0));
  // Kind term: mean preference over the place's main kinds (0 with none),
  // scaled so it is about kindShare of the affinity variance.
  const kindRaw = city.places.map((p) => (p.kinds.length ? mean(p.kinds.map((k) => kindPref[k])) : 0));
  const kc = TRUTH.kindShare / (1 - TRUTH.idioShare);
  const kindScale = Math.sqrt((kc / (1 - kc)) * sd(base) ** 2) / (sd(kindRaw) || 1);
  const kind = kindRaw.map((x) => x * kindScale);
  const structured = base.map((x, p) => x + kind[p]);
  const idioSd = Math.sqrt((TRUTH.idioShare / (1 - TRUTH.idioShare)) * sd(structured) ** 2);
  const idio = structured.map(() => idioSd * g());
  const aff = structured.map((s, p) => s + idio[p]);
  const affSd = sd(aff);
  const sorted = [...aff].sort((x, y) => x - y);
  const favCut = quantile(sorted, 1 - TRUTH.favShare);
  const fav = new Uint8Array(n);
  for (let p = 0; p < n; p++) if (aff[p] >= favCut) fav[p] = 1;
  // The test set: a random share of the city, drawn before any visit, that
  // this user can never visit or rate.
  const holdout = shuffle(
    city.places.map((p) => p.idx),
    rngFor('holdout', uid)
  )
    .slice(0, Math.round(TRUTH.holdoutShare * n))
    .sort((x, y) => x - y);
  const held = new Uint8Array(n);
  for (const p of holdout) held[p] = 1;
  // Visits: sequential, without replacement, P ∝ exp(expected / tau), over
  // the places not held out. The Gumbel-top-k trick draws exactly that
  // sequence in one sort.
  const keys = [];
  for (let p = 0; p < n; p++) {
    const k = (aff[p] + TRUTH.expectNoise * affSd * g()) / (TRUTH.tau * affSd) - Math.log(-Math.log(Math.max(rng(), 1e-12)));
    if (!held[p]) keys.push({ p, k });
  }
  keys.sort((x, y) => y.k - x.k);
  const visits = keys.slice(0, nVisits).map((x) => x.p);
  const cut = tierMode === 'visited' ? visits.map((p) => aff[p]).sort((x, y) => x - y) : sorted;
  const hiT = quantile(cut, 1 - TRUTH.highShare);
  const loT = quantile(cut, TRUTH.skipShare);
  const neverT = quantile(cut, 0.1);
  const midT = quantile(cut, 0.5);
  const reviews = [];
  const checkins = [];
  visits.forEach((p, j) => {
    const place = city.places[p];
    const r = aff[p] + TRUTH.rateNoise * affSd * g();
    const tier = r >= hiT ? 'highly-recommend' : r <= loT ? 'probably-skip' : 'worth-trying';
    let wouldReturn = null;
    if (rng() < TRUTH.returnProb) {
      if (tier === 'highly-recommend') wouldReturn = 'yes';
      else if (tier === 'probably-skip') wouldReturn = r <= neverT ? 'never-again' : 'probably-not';
      else wouldReturn = r >= midT ? 'yes' : 'probably-not';
    }
    const contrib = place.aspects.map((x) => ({ x, c: aspW[x] * place.q[x], o: aspW[x] * place.q[x] + TRUTH.tapNoise * g() }));
    const taps = (list) => (list.length && rng() < TRUTH.tapProb ? list.slice(0, 1 + Math.floor(rng() * Math.min(4, list.length))).map((t) => t.x) : []);
    // RatingFlow.jsx: "What made it great?" for highly-recommend and
    // worth-trying, "What let it down?" for worth-trying and probably-skip.
    const lovedOrder = tier !== 'probably-skip' ? taps(contrib.filter((t) => t.c > 0).sort((u, v) => v.o - u.o)) : [];
    const dislikedOrder = tier !== 'highly-recommend' ? taps(contrib.filter((t) => t.c < 0).sort((u, v) => u.o - v.o)) : [];
    const at = NOW - (nVisits - j) * HOUR;
    // The review doc src/lib/reviews.js writes (minus server timestamps and
    // photos); the visit is a separate check-in.
    reviews.push({
      userId: uid,
      userName: 'Sim user',
      landmarkId: place.id,
      landmarkName: place.l.name,
      region: city.region,
      stars: tierStars(tier),
      ratingTier: tier,
      highlights: [],
      lovedOrder,
      dislikedOrder,
      visitFrequency: null,
      wouldReturn,
      ratedAt: at,
      fromOnboarding: false,
      comment: '',
      categories: place.l.categories || [],
      visibility: 'public',
      hidden: false,
    });
    checkins.push({ userId: uid, landmarkId: place.id, region: city.region, createdAt: at - HOUR / 2 });
  });
  const affVar = affSd ** 2;
  return { uid, arch, role, aff, structured, fav, holdout, held, idioSd, affSd, kindVarShare: sd(kind) ** 2 / affVar, idioVarShare: sd(idio) ** 2 / affVar, visits, reviews, checkins };
}

function population(city, role, count, nVisits, tierMode = 'catalog') {
  return Array.from({ length: count }, (_, i) => makeUser(city, role, i, ARCH[i % ARCH.length], nVisits, tierMode));
}

// --- The system's shared models (what the nightly / weekly jobs write) -------
// mapr_models/aspects: tallyPlaceAspects over every review (maprNightly.js
// runDaily). mapr_similarity/{region}: computeRegionSimilarity fed the way
// maprNightly.js computeAllSimilarity feeds it (check-ins as visits,
// "I loved it" ratings as row owners), stored through encodeNeighbors.
function buildModels(city, reviews, checkins) {
  const aspects = tallyPlaceAspects(reviews, placeKeyOf);
  return { aspects, similarity: { [city.region]: buildSimilarity(city, reviews, checkins) } };
}
function buildSimilarity(city, reviews, checkins) {
  const res = computeRegionSimilarity({
    visits: checkins.map((c) => ({ userId: c.userId, landmarkId: c.landmarkId, at: c.createdAt })),
    landmarks: city.simLandmarks,
    rowOwners: reviews.filter((r) => r.ratingTier === 'highly-recommend').map((r) => r.landmarkId),
    now: NOW,
  });
  return decodeNeighbors(encodeNeighbors(res.neighbors).json);
}

// A background system plus one user's own reviews, built exactly: the aspect
// tally is per place (and under ASPECT_TALLY_LIMIT places), so only the
// places the user rated need a re-tally; similarity is rebuilt in full.
function makeBase(city, users, ratingsEach) {
  const reviews = users.flatMap((u) => u.reviews.slice(0, ratingsEach));
  const checkins = users.flatMap((u) => u.checkins.slice(0, ratingsEach));
  const byPlace = new Map();
  for (const r of reviews) {
    if (!byPlace.has(r.landmarkId)) byPlace.set(r.landmarkId, []);
    byPlace.get(r.landmarkId).push(r);
  }
  const aspects = tallyPlaceAspects(reviews, placeKeyOf);
  if (Object.keys(aspects).length >= ASPECT_TALLY_LIMIT) throw new Error('aspect tally limit reached; per-place merge would not be exact');
  return { reviews, checkins, byPlace, aspects };
}
function modelsWithOwn(city, base, own, ownCheckins) {
  const touched = own.flatMap((r) => base.byPlace.get(r.landmarkId) || []);
  const aspects = { ...base.aspects, ...tallyPlaceAspects([...touched, ...own], placeKeyOf) };
  return { aspects, similarity: { [city.region]: buildSimilarity(city, [...base.reviews, ...own], [...base.checkins, ...ownCheckins]) } };
}

// --- Ranking + metrics ----------------------------------------------------------
// A user's taste profile the way the app keeps it: one overall taste
// (tagScores.all) rebuilt from their ratings with the live math
// (tagScores.js rebuildGlobalTaste). No onboarding answers.
function profileFrom(reviews) {
  const m = rebuildGlobalTaste({ reviews, nowMs: NOW });
  return { tagScores: { [GLOBAL_TASTE]: m.scores }, tagScoresAt: { [GLOBAL_TASTE]: m.at }, tagCounts: { [GLOBAL_TASTE]: m.counts } };
}

// The three parts of tasteScorer's sum (surfaces.js), from the same real
// functions with the same inputs: category tag scores, kind boost, aspect
// boost (clamped by the kind affinity, as tasteScorer does).
function scorerParts(city, own, models) {
  const myReviews = Object.fromEntries(own.map((r) => [r.landmarkId, r]));
  const profile = own.length ? profileFrom(own) : null;
  const findLandmark = (r) => city.byId.get(r.landmarkId)?.l || null;
  const tags = profile ? effectiveTagScores(profile, city.region, NOW) : {};
  const affinity = tasteKindAffinity(myReviews, findLandmark, profile);
  const aspectOf = aspectScorer({ aspects: models?.aspects || null, myReviews, affinity, findLandmark });
  return {
    tag: (l) => (l.categories || []).reduce((s, c) => s + (tags[c] || 0), 0),
    kind: (l) => kindBoost(l, affinity),
    aspect: aspectOf,
  };
}

// Reference learner for the ablation: per-user ridge regression of the star
// rating on what is observable about a place (category one-hot + main-kind
// one-hot), fit on the user's own ratings only.
function ridgeScorer(city, own) {
  const cols = new Map([...city.catList.map((c) => `c:${c}`), ...city.kindList.map((k) => `k:${k}`)].map((x, i) => [x, i]));
  const D = cols.size;
  const xOf = (p) => [...p.cats.map((c) => cols.get(`c:${c}`)), ...p.kinds.map((k) => cols.get(`k:${k}`))].filter((i) => i != null);
  const ys = own.map((r) => r.stars);
  const yMean = mean(ys);
  const A = Array.from({ length: D }, (_, i) => Array.from({ length: D + 1 }, (_, j) => (i === j ? TRUTH.ridgeLambda : 0)));
  own.forEach((r, n) => {
    const x = xOf(city.byId.get(r.landmarkId));
    for (const i of x) {
      for (const j of x) A[i][j] += 1;
      A[i][D] += ys[n] - yMean;
    }
  });
  // Gaussian elimination (A is symmetric positive definite).
  for (let i = 0; i < D; i++) {
    const piv = A[i][i];
    for (let r = i + 1; r < D; r++) {
      const f = A[r][i] / piv;
      if (f) for (let c2 = i; c2 <= D; c2++) A[r][c2] -= f * A[i][c2];
    }
  }
  const w = new Array(D).fill(0);
  for (let i = D - 1; i >= 0; i--) {
    let s = A[i][D];
    for (let j = i + 1; j < D; j++) s -= A[i][j] * w[j];
    w[i] = s / A[i][i];
  }
  return (l) => xOf(city.byId.get(l.id)).reduce((s, i) => s + w[i], 0);
}

// Exact pairwise accuracy (favorite ranked above non-favorite, ties 0.5) over
// every favorite x non-favorite pair of `items` ({ g: rank group, fav }).
function pairwise(items) {
  const groups = new Map();
  let F = 0;
  let N = 0;
  for (const it of items) {
    if (!groups.has(it.g)) groups.set(it.g, [0, 0]);
    const c = groups.get(it.g);
    if (it.fav) {
      c[0]++;
      F++;
    } else {
      c[1]++;
      N++;
    }
  }
  if (!F || !N) return null;
  let wins = 0;
  let nonFavBefore = 0;
  for (const g of [...groups.keys()].sort((a, b) => a - b)) {
    const [f, n] = groups.get(g);
    wins += f * (N - nonFavBefore - n) + 0.5 * f * n;
    nonFavBefore += n;
  }
  return { value: wins / (F * N), pairs: F * N };
}
function precisionAt10(items) {
  const top = items.slice(0, 10);
  if (!top.length || !items.some((x) => x.fav)) return null;
  return { value: top.filter((x) => x.fav).length / top.length, random: items.filter((x) => x.fav).length / items.length };
}

// Ranks the user's held-out places with the real rankPlaces and scores the
// order against their hidden favorites. With NCF and exploration off, every
// place's score depends only on the place and the user, so ranking just the
// held-out places gives the same order as ranking every unrated place and
// keeping those. Returns { group -> metrics }.
function evaluate(city, user, own, models, scoreOf = null, diagnose = false) {
  const myReviews = Object.fromEntries(own.map((r) => [r.landmarkId, r]));
  if (own.some((r) => user.held[city.byId.get(r.landmarkId).idx])) throw new Error('a held-out place was rated');
  // Shuffled per user and batch, so ties never follow catalog order.
  const places = shuffle(
    user.holdout.map((p) => city.places[p].l),
    rngFor('shuffle', user.uid, own.length)
  );
  const profile = own.length ? profileFrom(own) : null;
  const { ranked } = rankPlaces({ places, uid: user.uid, profile, myReviews, models, now: NOW, features: SIM_FEATURES, scoreOf });
  // Rank groups: equal finalScore (and the same side of the malls-last
  // split) is a tie.
  let g = -1;
  let prev = null;
  const items = ranked.map((l) => {
    const key = `${sinksToBottom(l)}|${l.finalScore}`;
    if (key !== prev) g++;
    prev = key;
    const p = city.byId.get(l.id);
    return { g, fav: user.fav[p.idx] === 1, p };
  });
  const out = {};
  const put = (type, group, list) => {
    const pw = pairwise(list);
    const pk = precisionAt10(list);
    if (pw || pk) out[`${type}|${group}`] = { pw, pk };
  };
  put('overall', 'all', items);
  if (diagnose) {
    // How big each part of tasteScorer's sum is over this user's held-out
    // places: the spread (sd across places, what moves the order) and the
    // largest absolute value.
    const parts = scorerParts(city, own, models);
    for (const [name, f] of Object.entries(parts)) {
      const xs = places.map(f);
      out[`diagnostic|sd_${name}`] = { d: sd(xs) };
      out[`diagnostic|max_${name}`] = { d: Math.max(0, ...xs.map(Math.abs)) };
    }
  }
  for (const c of new Set(items.map((x) => x.p.cat))) put('category', c, items.filter((x) => x.p.cat === c));
  for (const a of city.aspectList) put('aspect', a, items.filter((x) => x.p.aspects.includes(a)));
  return out;
}

// The pure feature ceiling: the held-out places sorted by the user's true
// category, aspect and kind terms (no idiosyncratic part), no Mapr code.
function ceilingOf(city, user) {
  const sorted = [...user.holdout].sort((x, y) => user.structured[y] - user.structured[x]);
  let g = -1;
  let prev = null;
  const items = sorted.map((p) => {
    if (user.structured[p] !== prev) g++;
    prev = user.structured[p];
    return { g, fav: user.fav[p] === 1 };
  });
  return { 'overall|all': { pw: pairwise(items), pk: precisionAt10(items) } };
}

// Mean over users (each user counts once) per archetype and group.
function aggregator() {
  const acc = new Map();
  const add = (k, v) => {
    if (v == null) return;
    const e = acc.get(k) || { s: 0, n: 0 };
    e.s += v;
    e.n++;
    acc.set(k, e);
  };
  return {
    add(arch, res) {
      for (const [grp, m] of Object.entries(res)) {
        if (m.d != null) {
          add(`all|${grp}|mean`, m.d);
          continue;
        }
        for (const a of grp === 'overall|all' ? ['all', arch] : ['all']) {
          add(`${a}|${grp}|pairwise_acc`, m.pw?.value);
          add(`${a}|${grp}|p_at_10`, m.pk?.value);
          add(`${a}|${grp}|p_at_10_random`, m.pk?.random);
          if (m.pw) add(`${a}|${grp}|pairwise_random`, 0.5);
        }
      }
    },
    rows(base) {
      return [...acc.entries()].map(([k, e]) => {
        const [archetype, groupType, group, metric] = k.split('|');
        return { ...base, archetype, group_type: groupType, group, metric, value: e.s / e.n, n: e.n };
      });
    },
  };
}

const ROWS = [];
const COLS = ['experiment', 'city', 'archetype', 'group_type', 'group', 'others_users', 'others_ratings_each', 'own_ratings', 'metric', 'value', 'n'];
const get = (rows, f) => rows.find((r) => Object.entries(f).every(([k, v]) => r[k] === v))?.value ?? null;
const overall = (rows, metric, extra = {}) => get(rows, { archetype: 'all', group_type: 'overall', group: 'all', metric, ...extra });

// --- Curve analysis -------------------------------------------------------------
// First own-ratings count where the curve reaches `target`, by linear
// interpolation between batches; null if never.
function crossing(points, target) {
  if (points[0] && points[0].v >= target) return { at: points[0].k, atOrBefore: true };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.v < target && b.v >= target) return { at: a.k + ((target - a.v) / (b.v - a.v)) * (b.k - a.k), atOrBefore: false };
  }
  return null;
}
// Plateau: the first batch from which every later step gains under 1 point
// per 10 more ratings.
function plateau(points) {
  const slope = (i) => ((points[i + 1].v - points[i].v) / (points[i + 1].k - points[i].k)) * 10;
  for (let i = 0; i < points.length - 1; i++) {
    let ok = true;
    for (let j = i; j < points.length - 1; j++) if (slope(j) >= 0.01) ok = false;
    if (ok) return points[i];
  }
  return { ...points[points.length - 1], last: true };
}
const fmtCross = (c) => (c == null ? `never (by ${Math.max(...CFG.batches)})` : c.atOrBefore ? `<= ${c.at}` : `${c.at.toFixed(0)}`);
const fmtPlat = (pl) => `${pl.k}${pl.last ? ' (not reached)' : ''}`;
const tierMix = (users) => {
  const t = { 'highly-recommend': 0, 'worth-trying': 0, 'probably-skip': 0 };
  const rs = users.flatMap((u) => u.reviews);
  for (const r of rs) t[r.ratingTier]++;
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / rs.length]));
};
const fmtMix = (m) => `highly-recommend ${pts(m['highly-recommend'])}%, worth-trying ${pts(m['worth-trying'])}%, probably-skip ${pts(m['probably-skip'])}%`;

// --- Run ------------------------------------------------------------------------
function main() {
  log(`seed ${SEED}${QUICK ? ' (quick)' : ''}, writing to ${OUT_DIR}`);
  const miami = loadCity('miami');
  log(`Miami: ${miami.places.length} rateable places, ${miami.kindList.length} kinds, categories ${miami.catList.join(', ')}`);

  // Step 1: the real scorer imports and gives sane numbers.
  {
    const u = makeUser(miami, 'check', 0, 'foodie', 30);
    const models = buildModels(miami, u.reviews, u.checkins);
    const tally = userAspectTally(u.reviews);
    const k = Object.keys(models.aspects)[0];
    const res = rankPlaces({ places: miami.places.map((p) => p.l), uid: u.uid, profile: profileFrom(u.reviews), myReviews: Object.fromEntries(u.reviews.map((r) => [r.landmarkId, r])), models, now: NOW, features: SIM_FEATURES });
    log(`scorer check: ranked ${res.ranked.length}, top score ${res.ranked[0].finalScore}, variants ${JSON.stringify(res.meta.variants)}, aspect tally places ${Object.keys(models.aspects).length}, user tally n=${tally.n}, aspectBoost(${k}, self)=${aspectBoost(models.aspects[k], tally)} (n<2 -> 0); held out ${u.holdout.length}, favorites in it ${u.holdout.filter((p) => u.fav[p]).length}`);
    // The metric itself: sorting by the hidden truth must score 100%. Through
    // rankPlaces the same oracle loses a little (item similarity multiplies
    // scores, malls sink), and a constant score is about 50% pairwise.
    const pure = ceilingOf(miami, { ...u, structured: u.aff })['overall|all'];
    const oracle = evaluate(miami, u, u.reviews, models, (l) => u.aff[miami.byId.get(l.id).idx])['overall|all'];
    const flat = evaluate(miami, u, u.reviews, models, () => 0)['overall|all'];
    if (pure.pw.value !== 1 || pure.pk.value !== 1) throw new Error('metric check failed');
    log(`metric check: sorted by truth pairwise ${pts(pure.pw.value)}% p@10 ${pts(pure.pk.value)}%; truth through rankPlaces ${pts(oracle.pw.value)}% / ${pts(oracle.pk.value)}%; constant score through rankPlaces ${pts(flat.pw.value)}%`);
  }

  // Step 2: users, visit bias, tier mix and the truth's variance shares.
  const test = population(miami, 'test', CFG.testUsers, Math.max(...CFG.batches));
  const bg = population(miami, 'bg', Math.max(CFG.background, ...CFG.crossOthers), CFG.backgroundRatings);
  {
    let fv = 0;
    let fn = 0;
    let nv = 0;
    let nn = 0;
    for (const u of bg) {
      const seen = new Set(u.visits);
      for (let p = 0; p < u.fav.length; p++) {
        if (u.held[p]) continue;
        if (u.fav[p]) {
          fn++;
          if (seen.has(p)) fv++;
        } else {
          nn++;
          if (seen.has(p)) nv++;
        }
      }
    }
    TRUTH.visitBias = { favRate: fv / fn, nonFavRate: nv / nn };
    TRUTH.tiersBg = tierMix(bg);
    TRUTH.tiersTest = tierMix(test);
    TRUTH.kindVarShare = mean(bg.map((u) => u.kindVarShare));
    TRUTH.idioVarShare = mean(bg.map((u) => u.idioVarShare));
    TRUTH.holdoutSize = test[0].holdout.length;
    TRUTH.holdoutFavShare = mean(test.map((u) => u.holdout.filter((p) => u.fav[p]).length / u.holdout.length));
    log(`visit rate: favorites ${pts(fv / fn)}% vs non-favorites ${pts(nv / nn)}% (x${(fv / fn / (nv / nn)).toFixed(1)}); tiers bg ${fmtMix(TRUTH.tiersBg)}; test ${fmtMix(TRUTH.tiersTest)}; variance shares kind ${pts(TRUTH.kindVarShare)}% idio ${pts(TRUTH.idioVarShare)}%; holdout ${TRUTH.holdoutSize} places, ${pts(TRUTH.holdoutFavShare)}% favorites`);
  }

  // Feature ceiling: pure sort on the true features, once per user (the
  // held-out set does not change with the batch).
  const ceil = aggregator();
  for (const u of test) ceil.add(u.arch, ceilingOf(miami, u));
  const ceilRows = ceil.rows({ experiment: 'feature_ceiling', city: 'miami', others_users: '', others_ratings_each: '', own_ratings: '' });
  ROWS.push(...ceilRows);
  const ceiling = { pw: overall(ceilRows, 'pairwise_acc'), pk: overall(ceilRows, 'p_at_10') };
  log(`feature ceiling (held-out set): pairwise ${pts(ceiling.pw)}% p@10 ${pts(ceiling.pk)}%`);

  // Experiment 1: main curve ("our system"), the 0-background curve and the
  // scorer-parts ablation.
  const bgMain = bg.slice(0, CFG.background);
  const bgReviews = bgMain.flatMap((u) => u.reviews);
  const bgCheckins = bgMain.flatMap((u) => u.checkins);
  const VARIANTS = ['real', 'tag_aspect', 'kind_only', 'ridge'];
  const curves = { main: [], nobg: [], ablation: [], sens: [] };
  for (const k of CFG.batches) {
    const own = test.map((u) => u.reviews.slice(0, k));
    const ownC = test.map((u) => u.checkins.slice(0, k));
    const shared = buildModels(miami, [...bgReviews, ...own.flat()], [...bgCheckins, ...ownC.flat()]);
    const aggMain = aggregator();
    const aggNo = aggregator();
    const aggAbl = Object.fromEntries(VARIANTS.map((v) => [v, aggregator()]));
    test.forEach((u, i) => {
      const res = evaluate(miami, u, own[i], shared, null, true);
      aggMain.add(u.arch, res);
      aggAbl.real.add(u.arch, res);
      aggNo.add(u.arch, evaluate(miami, u, own[i], buildModels(miami, own[i], ownC[i])));
      const parts = scorerParts(miami, own[i], shared);
      aggAbl.tag_aspect.add(u.arch, evaluate(miami, u, own[i], shared, (l) => Math.round((parts.tag(l) + parts.aspect(l)) * 10) / 10));
      aggAbl.kind_only.add(u.arch, evaluate(miami, u, own[i], shared, parts.kind));
      aggAbl.ridge.add(u.arch, evaluate(miami, u, own[i], shared, ridgeScorer(miami, own[i])));
    });
    const rm = aggMain.rows({ experiment: 'main', city: 'miami', others_users: CFG.background, others_ratings_each: CFG.backgroundRatings, own_ratings: k });
    const rn = aggNo.rows({ experiment: 'main_no_background', city: 'miami', others_users: 0, others_ratings_each: 0, own_ratings: k });
    // Ablation rows: overall only, one row group per scorer variant.
    const ra = VARIANTS.flatMap((v) =>
      aggAbl[v]
        .rows({ experiment: 'ablation', city: 'miami', others_users: CFG.background, others_ratings_each: CFG.backgroundRatings, own_ratings: k })
        .filter((r) => r.archetype === 'all' && r.group_type === 'overall')
        .map((r) => ({ ...r, group_type: 'variant', group: v }))
    );
    ROWS.push(...rm, ...rn, ...ra);
    curves.main.push(rm);
    curves.nobg.push(rn);
    curves.ablation.push(ra);
    const av = (v, m) => pts(get(ra, { group: v, metric: m }));
    log(`main k=${k}: pairwise ${pts(overall(rm, 'pairwise_acc'))}% p@10 ${pts(overall(rm, 'p_at_10'))}% | no background ${pts(overall(rn, 'pairwise_acc'))}% / ${pts(overall(rn, 'p_at_10'))}% | ablation pw ${VARIANTS.map((v) => `${v} ${av(v, 'pairwise_acc')}`).join(', ')}`);
  }
  const series = (rowsByK, metric, f = {}) => CFG.batches.map((k, i) => ({ k, v: get(rowsByK[i], { archetype: 'all', group_type: 'overall', group: 'all', metric, ...f }) })).filter((p) => p.v != null);
  const plateauOf = (key, metric) => plateau(series(curves[key], metric));
  const mainPlat = { pairwise_acc: plateauOf('main', 'pairwise_acc'), p_at_10: plateauOf('main', 'p_at_10') };

  // Sensitivity: the main curve (overall only) with tiers cut relative to
  // each user's own visited places instead of their whole city.
  const testS = population(miami, 'test', CFG.testUsers, Math.max(...CFG.batches), 'visited');
  const bgS = population(miami, 'bg', CFG.background, CFG.backgroundRatings, 'visited');
  TRUTH.tiersSensBg = tierMix(bgS);
  TRUTH.tiersSensTest = tierMix(testS);
  {
    const bgSR = bgS.flatMap((u) => u.reviews);
    const bgSC = bgS.flatMap((u) => u.checkins);
    for (const k of CFG.batches) {
      const own = testS.map((u) => u.reviews.slice(0, k));
      const ownC = testS.map((u) => u.checkins.slice(0, k));
      const shared = buildModels(miami, [...bgSR, ...own.flat()], [...bgSC, ...ownC.flat()]);
      const agg = aggregator();
      testS.forEach((u, i) => {
        const res = evaluate(miami, u, own[i], shared);
        agg.add(u.arch, { 'overall|all': res['overall|all'] });
      });
      const rows = agg.rows({ experiment: 'tier_sensitivity', city: 'miami', others_users: CFG.background, others_ratings_each: CFG.backgroundRatings, own_ratings: k });
      ROWS.push(...rows);
      curves.sens.push(rows);
      log(`tiers by visited k=${k}: pairwise ${pts(overall(rows, 'pairwise_acc'))}% p@10 ${pts(overall(rows, 'p_at_10'))}%`);
    }
    log(`tier mix by visited: bg ${fmtMix(TRUTH.tiersSensBg)}; test ${fmtMix(TRUTH.tiersSensTest)}`);
  }

  // Experiment 2: cross-user. Test users at crossOwn ratings; the system is
  // N other users + this user only.
  const cross = [];
  for (const N of CFG.crossOthers) {
    const agg = aggregator();
    const base = makeBase(miami, bg.slice(0, N), CFG.backgroundRatings);
    for (const u of test) {
      const own = u.reviews.slice(0, CFG.crossOwn);
      agg.add(u.arch, evaluate(miami, u, own, modelsWithOwn(miami, base, own, u.checkins.slice(0, CFG.crossOwn))));
    }
    const rows = agg.rows({ experiment: 'cross_user', city: 'miami', others_users: N, others_ratings_each: CFG.backgroundRatings, own_ratings: CFG.crossOwn });
    ROWS.push(...rows);
    cross.push({ N, pw: overall(rows, 'pairwise_acc'), pk: overall(rows, 'p_at_10') });
    log(`cross-user N=${N}: pairwise ${pts(cross.at(-1).pw)}% p@10 ${pts(cross.at(-1).pk)}%`);
  }

  // Experiment 3: competitor. Y users x X ratings is the whole system; its
  // test users (Y-1 others + self) have X ratings.
  const compTest = test.slice(0, CFG.compTestUsers);
  const compPop = population(miami, 'comp', Math.max(...CFG.compY), Math.max(...CFG.compX));
  const comp = [];
  for (const Y of CFG.compY) {
    for (const X of CFG.compX) {
      const agg = aggregator();
      const base = makeBase(miami, compPop.slice(0, Y - 1), X);
      for (const u of compTest) {
        const own = u.reviews.slice(0, X);
        agg.add(u.arch, evaluate(miami, u, own, modelsWithOwn(miami, base, own, u.checkins.slice(0, X))));
      }
      const rows = agg.rows({ experiment: 'competitor', city: 'miami', others_users: Y - 1, others_ratings_each: X, own_ratings: X });
      ROWS.push(...rows);
      comp.push({ Y, X, pw: overall(rows, 'pairwise_acc'), pk: overall(rows, 'p_at_10') });
      log(`competitor Y=${Y} X=${X}: pairwise ${pts(comp.at(-1).pw)}% p@10 ${pts(comp.at(-1).pk)}%`);
    }
  }

  // Experiment 4: new city (Philly) cold start. Test users with the main
  // curve's pairwise plateau count of own ratings.
  const philly = loadCity('philly');
  log(`Philly: ${philly.places.length} rateable places`);
  const cityOwn = Math.min(Math.max(...CFG.batches), mainPlat.pairwise_acc.k);
  const cityTest = population(philly, 'test', CFG.cityTestUsers, cityOwn);
  const cityPop = population(philly, 'pop', Math.ceil(Math.max(...CFG.cityCheckpoints) / CFG.cityRatingsEach), CFG.cityRatingsEach);
  const city = [];
  for (const T of CFG.cityCheckpoints) {
    const users = T / CFG.cityRatingsEach;
    const agg = aggregator();
    const base = makeBase(philly, cityPop.slice(0, users), CFG.cityRatingsEach);
    for (const u of cityTest) agg.add(u.arch, evaluate(philly, u, u.reviews, modelsWithOwn(philly, base, u.reviews, u.checkins)));
    const rows = agg.rows({ experiment: 'new_city', city: 'philly', others_users: users, others_ratings_each: CFG.cityRatingsEach, own_ratings: cityOwn });
    ROWS.push(...rows);
    city.push({ T, users, pw: overall(rows, 'pairwise_acc'), pk: overall(rows, 'p_at_10') });
    log(`Philly ${T} ratings (${users} users): pairwise ${pts(city.at(-1).pw)}% p@10 ${pts(city.at(-1).pk)}%`);
  }

  const runtime = (Date.now() - started) / 1000;
  log(`done in ${runtime.toFixed(0)} s`);
  mkdirSync(OUT_DIR, { recursive: true });
  const csv = [COLS.join(','), ...ROWS.map((r) => COLS.map((c) => (typeof r[c] === 'number' && !Number.isInteger(r[c]) ? r[c].toFixed(5) : r[c])).join(','))].join('\n') + '\n';
  writeFileSync(path.join(OUT_DIR, 'results.csv'), csv);
  writeFileSync(path.join(OUT_DIR, 'README.md'), readme({ miami, philly, curves, series, mainPlat, plateauOf, ceiling, cross, comp, city, cityOwn, runtime }));
  log(`wrote ${ROWS.length} rows to ${OUT_DIR}`);
}

// --- README -----------------------------------------------------------------------
function readme({ miami, philly, curves, series, mainPlat, plateauOf, ceiling, cross, comp, city, cityOwn, runtime }) {
  const L = [];
  const p = (s = '') => L.push(s);
  const M = { pairwise_acc: 'Pairwise accuracy', p_at_10: 'Precision@10' };
  const K = CFG.batches;
  const kMax = K[K.length - 1];
  const at = (key, i, metric, f = {}) => get(curves[key][i], { archetype: 'all', group_type: 'overall', group: 'all', metric, ...f });
  p('# Mapr taste simulation');
  p();
  p(`Generated by \`node scripts/mapr-taste-simulation.mjs${QUICK ? ' --quick' : ''}${SEED !== 1 ? ` --seed ${SEED}` : ''}\` (seed ${SEED}, runtime ${(runtime / 60).toFixed(1)} min). Every number below comes from \`results.csv\`; nothing is hand-picked, and every curve is shown in full.`);
  p();
  p("**All users are fake and every place's quality is synthetic.** The places are the real Miami and Philly catalogs (static landmarks plus place packs), and the ranking is the real Mapr code, but real per-place aspect quality only exists in Firestore reviews, so each place gets a hidden quality in [-1, 1] for each of the 4 aspects of its rating category, drawn at random.");
  p();
  p('## Scorer wiring');
  p();
  p("- Ranking: `rankPlaces` (`src/lib/maprRank/surfaces.js`) with `uid`, `profile`, `myReviews`, `models` and a fixed `now`. Its default `tasteScorer` gives tag scores + kind boost + aspect boost; `scorePicks` (`rank.js`) adds the rest. It ranks the user's held-out places; with NCF and exploration off each place's score depends only on that place and the user, so this is the same order as ranking every unrated place and keeping the held-out ones.");
  p('- Taste profile: `rebuildGlobalTaste` (`src/lib/tagScores.js`), the same math the live rating path (`maprLearning.js` applyRating) uses, written as the one overall taste `tagScores.all`. No onboarding answers, swipe answers, comments, pick votes or visit frequency (a user with no onboarding).');
  p('- Aspect model: `tallyPlaceAspects` over every review in the system, keyed like the nightly (`api/_lib/maprNightly.js` placeKeyOf), passed as `models.aspects`. A place needs 2+ reviews with aspects before it gets any aspect boost, so with no other users the aspect boost is always 0.');
  p('- Item-item similarity: `computeRegionSimilarity` (`src/lib/maprRank/similarity.js`), fed the way `maprNightly.js` computeAllSimilarity feeds it (check-ins as visits, "highly recommend" ratings as row owners, features from `landmarkFeatures(l, placeKinds)` for every landmark in the region), then `encodeNeighbors` / `decodeNeighbors` like the Firestore round trip. Wrapper: computeAllSimilarity itself is not imported because `maprNightly.js` imports `firebase-admin`; the five lines that feed it are repeated here.');
  p('- Feature flags: distance decay and item similarity on (treatment, as live); NCF off (needs the weekly trained model); exploration off (keeps runs deterministic; `count` not passed); community picks off (needs tips); Mapr v2 off (only changes NCF).');
  p('- Distance: no `origin` is passed, so every place has distance multiplier 1 and distance never confounds taste.');
  p('- Malls-last (`mallsLast.js`) stays on, as live. Ties (equal final score) count 0.5 in pairwise accuracy; the place list is shuffled per user so ties never follow catalog order.');
  p(`- Reviews are the object \`src/lib/reviews.js\` writes (tier, stars, lovedOrder, dislikedOrder in tap order, wouldReturn, categories, ratedAt...). The visit is a separate check-in record (\`userId, landmarkId, region, createdAt\`); the review itself has no \`visited\` field. Aspect questions follow \`RatingFlow.jsx\`: "What made it great?" only for highly-recommend and worth-trying, "What let it down?" only for worth-trying and probably-skip. Ratings are one hour apart and end at a fixed now, so all ${kMax} fall within ${Math.ceil(kMax / 24)} days: the 90-day similarity window keeps every one, and the 90-day tag half-life weights them 0.94 to 1.0 by age (the oldest lose under 7%).`);
  p();
  p('## Assumptions (hidden truth)');
  p();
  p(`- Catalog: Miami ${miami.places.length} places, Philly ${philly.places.length} places (rating categories food, history-culture, parks-nature, local-life, attractions, shopping, sports, stadiums; airports, benches, tech, formula-1 and unrateable places left out).`);
  p('- Archetypes (equal shares): foodie, art-culture, outdoors, nightlife, attractions, shopping, sports, balanced. Each user: a preference for each category (archetype center + noise), a weight for each aspect (archetype aspects centered higher; price and location sensitivity vary per user) and a preference for each kind of place.');
  p(`- Kind preference: the kinds are the scorer's own (\`mainKinds\` in \`src/lib/placeKinds.js\`, the function \`kindAffinity\` and \`kindBoost\` read; ${miami.kindList.length} kinds in Miami). Each user's preference per kind is ${TRUTH.kindAligned} for kinds that fit the archetype (every eating kind for foodies, bars and clubs for nightlife, beach/trails/garden for outdoors, art/history for art-culture...) and 0 otherwise, plus per-user noise (sd ${TRUTH.kindJitter}); a place's kind term is the mean over its main kinds (0 if it has none). It is scaled to **${pts(TRUTH.kindVarShare)}% of each user's affinity variance** (measured, background users).`);
  p(`- True affinity = mean category preference of the place's categories + sum of aspect weight x place quality + kind term + an idiosyncratic per-user-per-place term. The idiosyncratic term is **${pts(TRUTH.idioVarShare)}% of each user's affinity variance** (measured): taste no feature of a place explains, which caps what any ranker can reach.`);
  p(`- Favorites = the user's top ${pts(TRUTH.favShare)}% of the whole city by true affinity.`);
  p(`- Held-out set: before any visit, a random ${pts(TRUTH.holdoutShare)}% of the city (${TRUTH.holdoutSize} Miami places, seeded per user) is set aside; the user can never visit or rate those. ${pts(TRUTH.holdoutFavShare)}% of the held-out places are favorites on average.`);
  p(`- Visits: sequential without replacement over the other places, P proportional to exp(expected affinity / tau), expected = affinity + noise (sd ${TRUTH.expectNoise} x affinity sd), tau = ${TRUTH.tau} x affinity sd. Favorites were visited at ${pts(TRUTH.visitBias.favRate)}% vs ${pts(TRUTH.visitBias.nonFavRate)}% for other places (background users, ${CFG.backgroundRatings} visits each).`);
  p(`- Rating: affinity + noise (sd ${TRUTH.rateNoise} x affinity sd); top ${pts(TRUTH.highShare)}% of the user's whole-city distribution = highly-recommend (5 stars), bottom ${pts(TRUTH.skipShare)}% = probably-skip (1), else worth-trying (3).`);
  p(`- **Tier mix (key assumption).** Because visits lean hard toward favorites, those city-wide cut points make most ratings a "highly recommend": background users (${CFG.backgroundRatings} ratings) ${fmtMix(TRUTH.tiersBg)}; test users (all ${kMax} ratings) ${fmtMix(TRUTH.tiersTest)}. The sensitivity run below cuts tiers at the top ${pts(TRUTH.highShare)}% / bottom ${pts(TRUTH.skipShare)}% of what each user visited instead: background ${fmtMix(TRUTH.tiersSensBg)}; test ${fmtMix(TRUTH.tiersSensTest)}.`);
  p(`- Aspect taps: on a shown question the user taps anything with probability ${TRUTH.tapProb}, then 1 to 4 of the aspects whose contribution (weight x quality) has the right sign, ordered by contribution + noise (sd ${TRUTH.tapNoise}).`);
  p(`- "Would you come back?" answered with probability ${TRUTH.returnProb}: yes for highly-recommend; probably-not or yes for worth-trying (below/above the user's median); probably-not or never-again for probably-skip (never-again in the user's bottom 10%).`);
  p('- Metrics, all on the held-out set: pairwise accuracy = share of (held-out favorite, held-out non-favorite) pairs where Mapr ranks the favorite higher, computed exactly over every such pair, ties 0.5; random = 50%. Precision@10 = share of Mapr\'s top 10 held-out places that are favorites; random = the favorite share of the held-out set. Each user counts once (mean over users). Per category: pairs and top 10 within the place\'s rating category; per aspect: within places whose aspect set has that aspect.');
  p('- The earlier version scored "every unrated place" (a set that shrinks and loses its easy favorites as the user rates) and "places never visited in 200 visits" (which by construction keeps the favorites features predict worst). Both were replaced by the random held-out set, which is fixed per user and unbiased.');
  p(`- Sizes: ${CFG.testUsers} Miami test users (equal per archetype), ${CFG.background} background users x ${CFG.backgroundRatings} ratings. In the main curve the system also holds the other test users' ratings at the same count; in every other experiment the system is exactly the stated other users plus the test user.`);
  p();
  p('## Overall curve (Miami)');
  p();
  p(`"Our system" = ${CFG.background.toLocaleString('en-US')} background users + the test users. "No background" = each user alone.`);
  p();
  p('| Own ratings | Pairwise, our system | Pairwise, no background | P@10, our system | P@10, no background | P@10 random |');
  p('|---|---|---|---|---|---|');
  K.forEach((k, i) => p(`| ${k} | ${pts(at('main', i, 'pairwise_acc'))}% | ${pts(at('nobg', i, 'pairwise_acc'))}% | ${pts(at('main', i, 'p_at_10'))}% | ${pts(at('nobg', i, 'p_at_10'))}% | ${pts(at('main', i, 'p_at_10_random'))}% |`));
  p();
  p(`Feature ceiling (pure: the held-out places sorted by each user's true category, aspect and kind terms, without the idiosyncratic part and without any Mapr code): **${pts(ceiling.pw)}% pairwise, ${pts(ceiling.pk)}% precision@10**.`);
  p();
  p('## Per archetype (our system)');
  p();
  const ks = [K[0], K[1], mainPlat.pairwise_acc.k, kMax].filter((v, i, a) => a.indexOf(v) === i);
  p(`| Archetype | ${ks.map((k) => `Pairwise @${k}`).join(' | ')} | ${ks.map((k) => `P@10 @${k}`).join(' | ')} |`);
  p(`|---|${ks.map(() => '---').join('|')}|${ks.map(() => '---').join('|')}|`);
  for (const a of ARCH) {
    const v = (k, metric) => pts(get(curves.main[K.indexOf(k)], { archetype: a, group_type: 'overall', group: 'all', metric }));
    p(`| ${a} | ${ks.map((k) => `${v(k, 'pairwise_acc')}%`).join(' | ')} | ${ks.map((k) => `${v(k, 'p_at_10')}%`).join(' | ')} |`);
  }
  p();
  p('## Per category and aspect plateau (our system)');
  p();
  p('Ranking within the group (pairs and top 10 inside it, held-out places only). Plateau = first batch from which every later step adds under 1 point per 10 ratings. Users (n) = users whose held-out set has both a favorite and a non-favorite in the group. An aspect asked in one rating category only ranks exactly that category\'s places, so only aspects shared across categories get their own row.');
  p();
  p(`| Group | Pairwise plateau at | Pairwise there | Pairwise @${kMax} | P@10 plateau at | P@10 there | P@10 @${kMax} | Users (n) |`);
  p('|---|---|---|---|---|---|---|---|');
  const lastMain = curves.main[curves.main.length - 1];
  for (const type of ['category', 'aspect']) {
    const catsOf = (x) => new Set(miami.places.filter((pl) => pl.aspects.includes(x)).map((pl) => pl.cat));
    const groups = [...new Set(lastMain.filter((r) => r.group_type === type).map((r) => r.group))].filter((x) => type === 'category' || catsOf(x).size > 1).sort();
    for (const c of groups) {
      const f = { group_type: type, group: c };
      const s1 = K.map((k, i) => ({ k, v: get(curves.main[i], { archetype: 'all', metric: 'pairwise_acc', ...f }) })).filter((x) => x.v != null);
      const s2 = K.map((k, i) => ({ k, v: get(curves.main[i], { archetype: 'all', metric: 'p_at_10', ...f }) })).filter((x) => x.v != null);
      if (s1.length < 2 || s2.length < 2) continue;
      const a = plateau(s1);
      const b = plateau(s2);
      const n = lastMain.find((r) => r.group_type === type && r.group === c && r.metric === 'pairwise_acc')?.n ?? 0;
      p(`| ${type} ${c} | ${fmtPlat(a)} | ${pts(a.v)}% | ${pts(s1.at(-1).v)}% | ${fmtPlat(b)} | ${pts(b.v)}% | ${pts(s2.at(-1).v)}% | ${n} |`);
    }
  }
  p();
  p('## Crossings and plateau');
  p();
  p(`Own-ratings count where each metric first reaches the target, by linear interpolation between batches ("never" = not by ${kMax} ratings).`);
  p();
  p(`| Curve | Metric | 90% | 95% | 99% | Plateau at | Value there | Value @${kMax} |`);
  p('|---|---|---|---|---|---|---|---|');
  const CURVE_NAME = { main: 'our system', nobg: 'no background', sens: 'our system, tiers by visited places' };
  for (const key of ['main', 'nobg', 'sens']) {
    for (const metric of ['pairwise_acc', 'p_at_10']) {
      const s = series(curves[key], metric);
      const pl = plateauOf(key, metric);
      p(`| ${CURVE_NAME[key]} | ${M[metric]} | ${fmtCross(crossing(s, 0.9))} | ${fmtCross(crossing(s, 0.95))} | ${fmtCross(crossing(s, 0.99))} | ${fmtPlat(pl)} | ${pts(pl.v)}% | ${pts(s.at(-1).v)}% |`);
    }
  }
  const any = (t) => ['main', 'nobg', 'sens'].some((key) => ['pairwise_acc', 'p_at_10'].some((m) => crossing(series(curves[key], m), t)));
  p();
  p(`${any(0.99) ? 'A metric reached 99% (see table).' : '**99% was never reached** on either metric in any curve.'} ${any(0.9) ? '' : '90% was never reached either.'} The pure feature ceiling is ${pts(ceiling.pw)}% pairwise and ${pts(ceiling.pk)}% precision@10${ceiling.pw < 0.99 && ceiling.pk < 0.99 ? ', so 99% is out of reach for any ranker that only sees place features, with these assumptions' : ''}.`);
  p();
  p('## Scorer-parts ablation (diagnostic)');
  p();
  p("The headline numbers above are the real scorer as-is. Here the main curve is re-ranked through the same `rankPlaces` with `scoreOf` built from the real functions: (a) real `tasteScorer`; (b) tag scores + aspect boost, no kind boost (`effectiveTagScores` + `aspectScorer`); (c) kind boost only (`tasteKindAffinity` + `kindBoost`); (d) a per-user ridge regression of stars on category one-hot + main-kind one-hot, fit on the user's own ratings (lambda " + TRUTH.ridgeLambda + '), as a reference for how much signal the ratings hold.');
  p();
  p('| Own ratings | (a) real | (b) tag+aspect | (c) kind only | (d) ridge | (a) P@10 | (b) P@10 | (c) P@10 | (d) P@10 |');
  p('|---|---|---|---|---|---|---|---|---|');
  const VARIANTS = ['real', 'tag_aspect', 'kind_only', 'ridge'];
  const ab = (i, v, metric) => get(curves.ablation[i], { group: v, metric });
  K.forEach((k, i) => p(`| ${k} | ${VARIANTS.map((v) => `${pts(ab(i, v, 'pairwise_acc'))}%`).join(' | ')} | ${VARIANTS.map((v) => `${pts(ab(i, v, 'p_at_10'))}%`).join(' | ')} |`));
  p();
  p("Size of each part of `tasteScorer`'s sum over the held-out places (mean over test users): spread = sd across places (what moves the order), max = largest absolute value. Tag scores are capped at 100 per category; the aspect boost at 8; the kind boost has no cap.");
  p();
  p('| Own ratings | Tag spread | Kind spread | Aspect spread | Max tag | Max kind | Max aspect |');
  p('|---|---|---|---|---|---|---|');
  const dg = (i, g) => get(curves.main[i], { archetype: 'all', group_type: 'diagnostic', group: g, metric: 'mean' });
  K.forEach((k, i) => p(`| ${k} | ${dg(i, 'sd_tag')?.toFixed(1)} | ${dg(i, 'sd_kind')?.toFixed(1)} | ${dg(i, 'sd_aspect')?.toFixed(1)} | ${dg(i, 'max_tag')?.toFixed(0)} | ${dg(i, 'max_kind')?.toFixed(0)} | ${dg(i, 'max_aspect')?.toFixed(1)} |`));
  const overSpread = K.find((k, i) => dg(i, 'sd_kind') > dg(i, 'sd_tag'));
  const overMax = K.find((k, i) => dg(i, 'max_kind') > dg(i, 'max_tag'));
  const best = (i, metric) => VARIANTS.slice(0, 3).reduce((a, v) => (ab(i, v, metric) > ab(i, a, metric) ? v : a), 'real');
  const NAME = { real: '(a) real', tag_aspect: '(b) tag+aspect', kind_only: '(c) kind only', ridge: '(d) ridge' };
  const last = K.length - 1;
  const gap = (ab(last, 'tag_aspect', 'pairwise_acc') - ab(last, 'real', 'pairwise_acc')) * 100;
  const gapK = (ab(last, 'tag_aspect', 'p_at_10') - ab(last, 'real', 'p_at_10')) * 100;
  const peakOf = (v, metric) => K.map((k, i) => ({ k, v: ab(i, v, metric) })).reduce((a, b) => (b.v > a.v ? b : a));
  const pb = peakOf('tag_aspect', 'pairwise_acc');
  const pa = peakOf('real', 'pairwise_acc');
  const signed = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;
  p();
  p(
    `The kind boost's spread ${overSpread != null ? `overtakes the tag scores' at **${overSpread} ratings**` : `stays below the tag scores' through ${kMax} ratings`}, and its largest value ${overMax != null ? `passes the largest tag score at ${overMax} ratings` : `stays below the largest tag score`}; by ${kMax} ratings the kind spread is ${dg(last, 'sd_kind')?.toFixed(0)} against ${dg(last, 'sd_tag')?.toFixed(0)} for tags and ${dg(last, 'sd_aspect')?.toFixed(1)} for aspects, so ${dg(last, 'sd_kind') > dg(last, 'sd_tag') ? 'the kind boost dominates the order' : 'tag scores still dominate the order'}. ` +
      `At ${kMax} ratings the best of (a)-(c) on pairwise is ${NAME[best(last, 'pairwise_acc')]}: without the kind boost (b) the score is ${signed(gap)} pairwise and ${signed(gapK)} precision@10 points against the real scorer (a). The real scorer peaks at ${pts(pa.v)}% pairwise (${pa.k} ratings), (b) at ${pts(pb.v)}% (${pb.k} ratings); the ridge reference (d) reaches ${pts(ab(last, 'ridge', 'pairwise_acc'))}% at ${kMax} (feature ceiling ${pts(ceiling.pw)}%). ` +
      `Precision@10 at ${K[0]} -> ${kMax} ratings: (a) ${pts(ab(0, 'real', 'p_at_10'))}% -> ${pts(ab(last, 'real', 'p_at_10'))}%, (b) ${pts(ab(0, 'tag_aspect', 'p_at_10'))}% -> ${pts(ab(last, 'tag_aspect', 'p_at_10'))}%, (c) ${pts(ab(0, 'kind_only', 'p_at_10'))}% -> ${pts(ab(last, 'kind_only', 'p_at_10'))}%, (d) ${pts(ab(0, 'ridge', 'p_at_10'))}% -> ${pts(ab(last, 'ridge', 'p_at_10'))}%. ` +
      'Whether to cap or normalize the kind boost is an owner decision; no app code was changed.'
  );
  p();
  p('## Tier-calibration sensitivity');
  p();
  p(`The main curve (overall only) with tiers cut at the top ${pts(TRUTH.highShare)}% / bottom ${pts(TRUTH.skipShare)}% of what each user visited instead of their whole city (same users, visits and held-out sets). Crossings and plateau are in the table above.`);
  p();
  p('| Own ratings | Pairwise, main | Pairwise, tiers by visited | P@10, main | P@10, tiers by visited |');
  p('|---|---|---|---|---|');
  K.forEach((k, i) => p(`| ${k} | ${pts(at('main', i, 'pairwise_acc'))}% | ${pts(at('sens', i, 'pairwise_acc'))}% | ${pts(at('main', i, 'p_at_10'))}% | ${pts(at('sens', i, 'p_at_10'))}% |`));
  const sensPlat = { pairwise_acc: plateauOf('sens', 'pairwise_acc'), p_at_10: plateauOf('sens', 'p_at_10') };
  p();
  p(`Plateau: main ${fmtPlat(mainPlat.pairwise_acc)} ratings (${pts(mainPlat.pairwise_acc.v)}% pairwise) and ${fmtPlat(mainPlat.p_at_10)} (${pts(mainPlat.p_at_10.v)}% precision@10); tiers by visited ${fmtPlat(sensPlat.pairwise_acc)} (${pts(sensPlat.pairwise_acc.v)}%) and ${fmtPlat(sensPlat.p_at_10)} (${pts(sensPlat.p_at_10.v)}%).`);
  p();
  p('## Cross-user: do other users help a new user?');
  p();
  p(`Test users with exactly ${CFG.crossOwn} ratings; the system is N other users (${CFG.backgroundRatings} ratings each) plus the test user.`);
  p();
  p('| Other users | Pairwise | vs 0 (points) | P@10 | vs 0 (points) |');
  p('|---|---|---|---|---|');
  const c0 = cross[0];
  for (const c of cross) p(`| ${c.N} | ${pts(c.pw)}% | ${((c.pw - c0.pw) * 100).toFixed(1)} | ${pts(c.pk)}% | ${((c.pk - c0.pk) * 100).toFixed(1)} |`);
  const big = cross[cross.length - 1];
  const dpw = (big.pw - c0.pw) * 100;
  const dpk = (big.pk - c0.pk) * 100;
  const mid = cross.length > 2 ? cross[1] : null;
  p();
  p(
    Math.abs(dpw) < 0.5 && Math.abs(dpk) < 0.5
      ? `**Other users' data has essentially no effect** (${dpw.toFixed(1)} pairwise and ${dpk.toFixed(1)} precision@10 points with ${big.N} others).`
      : `**Other users ${dpw > 0 || dpk > 0 ? 'help' : 'hurt'} a new user:** with ${big.N} others, pairwise moves ${dpw >= 0 ? '+' : ''}${dpw.toFixed(1)} points and precision@10 ${dpk >= 0 ? '+' : ''}${dpk.toFixed(1)} points versus the user alone${mid ? ` (${mid.N} others: ${((mid.pw - c0.pw) * 100).toFixed(1)} and ${((mid.pk - c0.pk) * 100).toFixed(1)})` : ''}. This comes through the aspect tally and item similarity, the only parts that read other users.`
  );
  p();
  p('## Competitor: how small can a clone be?');
  p();
  p(`A clone with Y users who each have X ratings (that is the whole system); its test users have X ratings. Compared with our plateau: pairwise ${pts(mainPlat.pairwise_acc.v)}% at ${mainPlat.pairwise_acc.k} ratings, precision@10 ${pts(mainPlat.p_at_10.v)}% at ${mainPlat.p_at_10.k} ratings.`);
  p();
  p('| Y users | X ratings | X*Y | Pairwise | vs our plateau | P@10 | vs our plateau |');
  p('|---|---|---|---|---|---|---|');
  for (const c of comp) p(`| ${c.Y} | ${c.X} | ${c.X * c.Y} | ${pts(c.pw)}% | ${((c.pw - mainPlat.pairwise_acc.v) * 100).toFixed(1)} | ${pts(c.pk)}% | ${((c.pk - mainPlat.p_at_10.v) * 100).toFixed(1)} |`);
  const smallest = (key, target) => comp.filter((c) => c[key] >= target - 0.02).sort((a, b) => a.X * a.Y - b.X * b.Y || a.X - b.X)[0] || null;
  const sp = smallest('pw', mainPlat.pairwise_acc.v);
  const sk = smallest('pk', mainPlat.p_at_10.v);
  p();
  p(`Smallest clone within 2 points of our plateau: pairwise ${sp ? `**${sp.X * sp.Y} ratings** (${sp.Y} users x ${sp.X})` : '**none tested**'}; precision@10 ${sk ? `**${sk.X * sk.Y} ratings** (${sk.Y} users x ${sk.X})` : '**none tested**'}.`);
  p();
  p('## New city cold start (Philly)');
  p();
  p(`Philly starts empty and grows a population of fake users with ${CFG.cityRatingsEach} ratings each. Test users there have ${cityOwn} own ratings (the Miami pairwise plateau count) and their own random held-out set.`);
  p();
  p('| City ratings | Users | Pairwise | P@10 |');
  p('|---|---|---|---|');
  for (const c of city) p(`| ${c.T} | ${c.users} | ${pts(c.pw)}% | ${pts(c.pk)}% |`);
  const sat = city[city.length - 1];
  const need = (key, target) => city.find((c) => c[key] >= target - 0.01) || null;
  const miamiAt = (metric) => {
    const s = series(curves.main, metric);
    return (s.find((x) => x.k === cityOwn) || s.at(-1)).v;
  };
  const fmtNeed = (c) => (!c ? 'not within the tested range' : c === sat && city.length > 1 ? `${c.T} ratings (only at the largest checkpoint: still rising)` : `${c.T} ratings`);
  p();
  p(`Within 1 point of Philly's saturated value (${sat.T} ratings): pairwise ${fmtNeed(need('pw', sat.pw))}, precision@10 ${fmtNeed(need('pk', sat.pk))}. Within 1 point of Miami (our system at ${cityOwn} own ratings: ${pts(miamiAt('pairwise_acc'))}% / ${pts(miamiAt('p_at_10'))}%): pairwise ${fmtNeed(need('pw', miamiAt('pairwise_acc')))}, precision@10 ${fmtNeed(need('pk', miamiAt('p_at_10')))}. (Philly has a different catalog, so its ceiling can differ from Miami's.)`);
  p();
  p('## Time to get there');
  p();
  p('Tourist = 3 ratings per trip x 2 trips a year (6 a year). Hometown = about 3 ratings a week.');
  p();
  p('| Milestone (our system) | Ratings | Tourist | Hometown |');
  p('|---|---|---|---|');
  const time = (k) => `${(k / 6).toFixed(1)} years | ${(k / 3).toFixed(0)} weeks (${(k / 3 / 4.345).toFixed(1)} months)`;
  for (const metric of ['pairwise_acc', 'p_at_10']) {
    const s = series(curves.main, metric);
    for (const t of [0.9, 0.95, 0.99]) {
      const c = crossing(s, t);
      p(`| ${M[metric]} ${pts(t)}% | ${c ? (c.atOrBefore ? `<= ${c.at}` : c.at.toFixed(0)) : 'never'} | ${c ? time(c.at) : 'never | never'} |`);
    }
    const pl = mainPlat[metric];
    p(`| ${M[metric]} plateau (${pts(pl.v)}%) | ${fmtPlat(pl)} | ${time(pl.k)} |`);
  }
  p();
  p('## What it means for a competitor');
  p();
  const pw = series(curves.main, 'pairwise_acc');
  const pk = series(curves.main, 'p_at_10');
  const peak = pw.reduce((a, b) => (b.v > a.v ? b : a));
  const end = pw.at(-1);
  const smallestPw = sp ? `${sp.X * sp.Y} ratings in total (${sp.Y} users x ${sp.X})` : null;
  p(
    `On a random held-out set, our pairwise accuracy goes from ${pts(pw[0].v)}% at ${pw[0].k} ratings ${peak.k === end.k ? `to ${pts(end.v)}% at ${end.k}` : `to a peak of ${pts(peak.v)}% at ${peak.k} and ${end.v < peak.v - 0.01 ? `falls back to ${pts(end.v)}%` : `ends at ${pts(end.v)}%`} at ${end.k}`}; precision@10 goes from ${pts(pk[0].v)}% to ${pts(pk.at(-1).v)}% (random ${pts(at('main', 0, 'p_at_10_random'))}%). ` +
      `${crossing(pw, 0.9) ? `It reaches 90% at ${fmtCross(crossing(pw, 0.9))} ratings` : `It never reaches 90% by ${kMax} ratings`} (pure feature ceiling ${pts(ceiling.pw)}%). ` +
      `${dpw > 0.5 || dpk > 0.5 ? `Other users help a new user (${dpw >= 0 ? '+' : ''}${dpw.toFixed(1)} pairwise, ${dpk >= 0 ? '+' : ''}${dpk.toFixed(1)} precision@10 at ${CFG.crossOwn} ratings with ${big.N} others)` : `Other users barely change a new user's picks (${dpw.toFixed(1)} / ${dpk.toFixed(1)} points with ${big.N} others)`}, ` +
      `${smallestPw ? `but a clone with ${smallestPw} came within 2 points of our pairwise plateau` : 'and no tested clone came within 2 points of our pairwise plateau'}${sk ? `, and ${sk.X * sk.Y} ratings (${sk.Y} x ${sk.X}) within 2 points on precision@10` : ', and none within 2 points on precision@10'}. ` +
      `${sp ? `So with the scorer as it is, ${sp.Y} users with ${sp.X} ratings each are enough to match us on pairwise accuracy within 2 points. ` : ''}` +
      `Our plateau is ${((ceiling.pw - mainPlat.pairwise_acc.v) * 100).toFixed(0)} pairwise points under the pure feature ceiling. Without the kind boost the same ranker peaks at ${pts(pb.v)}% (${pb.k} ratings) and the ridge reference reaches ${pts(ab(last, 'ridge', 'pairwise_acc'))}% at ${kMax}, so ${Math.max(pb.v, ab(last, 'ridge', 'pairwise_acc')) - mainPlat.pairwise_acc.v < 0.5 * (ceiling.pw - mainPlat.pairwise_acc.v) ? 'most of that gap stays either way' : 'a better use of the same ratings closes most of that gap'}. ` +
      'All of this is on synthetic users and synthetic place qualities; real reviews could make the aspect, kind and similarity signals stronger or weaker.'
  );
  p();
  return L.join('\n');
}

// Run when called as a script (importable for one-off checks).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

export { loadCity, makeUser, buildModels, profileFrom, evaluate, scorerParts, ridgeScorer, ceilingOf, NOW, SIM_FEATURES };
