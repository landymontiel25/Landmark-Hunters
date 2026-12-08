import { FieldValue } from 'firebase-admin/firestore';
import { ALL_LANDMARKS, canonicalRegionId } from '../../src/data/regions.js';
import { placeKinds } from '../../src/lib/placeKinds.js';
import { loadStatsData } from './statsData.js';
import {
  FEATURES,
  METRICS,
  METRICS_COLLECTION,
  MODEL_COLLECTION,
  NCF,
  NCF_V2,
  SIMILARITY_COLLECTION,
  TRENDING_LIMIT,
  VISITS_LIMIT,
  USER_MODEL_COLLECTION,
} from '../../src/lib/maprRank/config.js';
import { computeRegionSimilarity, encodeNeighbors, landmarkFeatures } from '../../src/lib/maprRank/similarity.js';
import { hasDrifted, pairwiseAccuracy, serializeModel, shouldPromote, trainNcf } from '../../src/lib/maprRank/ncf.js';
import { computeDailyReport, slackMessage, stagnatingUserIds } from '../../src/lib/maprRank/metrics.js';
import { slackAlerts } from '../../src/lib/dashboardMetrics.js';
import { writeAlertMetrics, writeDashboardDaily, writeDashboardModels, writeDensityMetrics, writeNeighborMetrics, writeReputationMetrics } from './dashboardDocs.js';
import { runCommunityDensity } from './communityDensity.js';
import { runReputation } from './reputationJob.js';
import { nearbyFindAlerts, nightlyAlerts } from './alerts.js';
import { sweepTipOrphans } from './tipModeration.js';
import { recountRegionStats, scrubCheckinLocation, scrubLeaderboardCheckinIds } from './checkinUpkeep.js';
import { followUpkeep } from './follows.js';
import { runNeighbors } from './neighborsJob.js';
import { runCityArrivals } from './cityArrivals.js';
import { tallyPlaceAspects } from '../../src/lib/maprRank/aspectTally.js';
import { placeKey } from '../../src/lib/maprRank/placeKey.js';

// Mapr Phase 1 batch work, run by api/mapr-nightly.js with the Admin SDK.
//   daily   metrics report -> mapr_metrics/{date}, Slack, stagnation flags
//   weekly  similarity matrix per region -> mapr_similarity/{region}
//           NCF training -> mapr_models/ncf (+ ncf_prev), user embeddings ->
//           mapr_user_models/{uid}, trending -> mapr_models/signals
//           Mapr v2 (while FEATURES.maprV2 is on): a second model with the
//           v2 training -> mapr_models/ncf_v2 (+ ncf_v2_prev), its user
//           embeddings under versions "v2-<time>" in the same user docs
//   daily   rating aspects per place -> mapr_models/aspects
// Totals only in mapr_metrics; per-user data only in owner-only user docs.

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 400;
const dateUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
const TIER_OK = new Set(NCF.positiveTiers);
const reviewAt = (r) => r.ratedAt ?? r.updatedAt ?? r.createdAt ?? null;
// "<canonical region>/<landmarkId>", the key signals and aspects share.
const placeKeyOf = (x) => placeKey(x?.region, x?.landmarkId);

async function commitInBatches(db, writes) {
  for (let i = 0; i < writes.length; i += BATCH) {
    const batch = db.batch();
    for (const w of writes.slice(i, i + BATCH)) w(batch);
    await batch.commit();
  }
}

// Implicit positives for NCF: real check-ins plus "I loved it" ratings.
export function ncfPositives(ds) {
  const out = [];
  for (const c of ds.checkins || []) {
    if (c.ratingOnly === true || !c.region || !c.landmarkId || !Number.isFinite(c.createdAt)) continue;
    out.push({ userId: c.userId, itemKey: `${canonicalRegionId(c.region)}/${c.landmarkId}`, at: c.createdAt });
  }
  for (const r of ds.reviews || []) {
    if (!TIER_OK.has(r.ratingTier) || !r.region || !r.landmarkId || !Number.isFinite(reviewAt(r))) continue;
    out.push({ userId: r.userId, itemKey: `${canonicalRegionId(r.region)}/${r.landmarkId}`, at: reviewAt(r) });
  }
  return out;
}

// Week 2: one sparse matrix per region.
export function computeAllSimilarity(ds, { now = Date.now(), landmarks = ALL_LANDMARKS } = {}) {
  const started = Date.now();
  const byRegion = new Map();
  for (const l of landmarks) {
    if (!l?.regionId) continue;
    if (!byRegion.has(l.regionId)) byRegion.set(l.regionId, []);
    byRegion.get(l.regionId).push({ id: l.id, features: landmarkFeatures(l, placeKinds) });
  }
  const visits = (ds.checkins || []).filter((c) => c.ratingOnly !== true && c.region && c.landmarkId).map((c) => ({ userId: c.userId, landmarkId: c.landmarkId, region: canonicalRegionId(c.region), at: c.createdAt }));
  const liked = (ds.reviews || []).filter((r) => TIER_OK.has(r.ratingTier) && r.region && r.landmarkId);
  const regions = {};
  for (const [region, list] of byRegion) {
    const res = computeRegionSimilarity({
      visits: visits.filter((v) => v.region === region),
      landmarks: list,
      rowOwners: liked.filter((r) => canonicalRegionId(r.region) === region).map((r) => r.landmarkId),
      now,
    });
    if (res.stats.rows) regions[region] = res;
  }
  return { regions, ms: Date.now() - started };
}

// Trending: real check-ins per place over the last 7 days.
export function trendingCounts(ds, now = Date.now(), limit = TRENDING_LIMIT) {
  const since = now - 7 * DAY_MS;
  const counts = new Map();
  for (const c of ds.checkins || []) {
    if (c.ratingOnly === true || !(c.createdAt >= since)) continue;
    // Canonical region + current landmark id, the key every reader builds.
    const k = placeKeyOf(c);
    if (!k) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit));
}

// Most visited (owner, 2026-11-05): how many different people have checked in
// at each place, all time. One person's repeat check-ins count once, so a
// single user cannot push a place up. Rating-only entries are not visits.
// Keys are "<region>/<landmarkId>"; most visited first, up to `limit`.
export function visitCounts(ds, limit = VISITS_LIMIT) {
  const people = new Map();
  for (const c of ds.checkins || []) {
    if (c.ratingOnly === true || !c.region || !c.landmarkId || !c.userId) continue;
    const k = placeKeyOf(c);
    if (!people.has(k)) people.set(k, new Set());
    people.get(k).add(c.userId);
  }
  return Object.fromEntries([...people.entries()].map(([k, set]) => [k, set.size]).sort((a, b) => b[1] - a[1]).slice(0, limit));
}

// The live model's accuracy on this week's data, scored with its own
// embeddings (drift check). Null when it cannot score enough of it.
export function liveAccuracy(live, userEmbeddings, positives, { now = Date.now(), cfg = NCF } = {}) {
  if (!live?.layers || !live?.items) return null;
  const items = Object.keys(live.items);
  if (items.length < 2) return null;
  const since = now - cfg.split.test * cfg.windowDays * DAY_MS;
  const fresh = positives.filter((p) => p.at >= since && userEmbeddings[p.userId] && live.items[p.itemKey]);
  if (!fresh.length) return null;
  // A throwaway model object in the trainer's shape: one user row per scored user.
  const users = [...new Set(fresh.map((p) => p.userId))];
  const uIdx = new Map(users.map((u, n) => [u, n]));
  const iIdx = new Map(items.map((k, n) => [k, n]));
  const d = live.dim;
  const model = {
    dim: d,
    U: Float64Array.from(users.flatMap((u) => userEmbeddings[u])),
    I: Float64Array.from(items.flatMap((k) => live.items[k])),
    layers: live.layers.map((l) => ({ in: l.in, out: l.out, W: Float64Array.from(l.W), b: Float64Array.from(l.b) })),
  };
  const own = new Map();
  for (const p of positives) {
    if (!uIdx.has(p.userId) || !iIdx.has(p.itemKey)) continue;
    if (!own.has(p.userId)) own.set(p.userId, new Set());
    own.get(p.userId).add(iIdx.get(p.itemKey));
  }
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const triples = [];
  for (const p of fresh) {
    const u = uIdx.get(p.userId);
    for (let n = 0; n < cfg.negativesPerPositive; n++) {
      const j = Math.floor(rand() * items.length);
      if (!own.get(p.userId)?.has(j)) triples.push([u, iIdx.get(p.itemKey), j]);
    }
  }
  return pairwiseAccuracy(model, triples);
}

async function readUserModels(db) {
  const snap = await db.collection(USER_MODEL_COLLECTION).get();
  const out = {};
  for (const d of snap.docs) out[d.id] = d.data() || {};
  return out;
}

// Users with at least one positive (real check-in or loved rating) in the
// training window: the count behind NCF's on/off switch.
export function ncfActiveUsers(positives, { now = Date.now(), windowDays = NCF.windowDays } = {}) {
  const since = now - windowDays * DAY_MS;
  return new Set(positives.filter((p) => p.at >= since && p.at <= now).map((p) => p.userId)).size;
}

// Week 3: train, then promote / keep / roll back. Whatever ends up live gets
// `active` (more than NCF.autoEnableAboveUsers users) and `activeUsers`.
// cfg picks the model family: NCF (v1, mapr_models/ncf) or NCF_V2
// (mapr_models/ncf_v2). Each family is promoted and rolled back on its own.
export async function runNcfWeekly(db, ds, { now = Date.now(), cfg = NCF } = {}) {
  const positives = ncfPositives(ds);
  const activeUsers = ncfActiveUsers(positives, { now, windowDays: cfg.windowDays });
  const active = activeUsers > cfg.autoEnableAboveUsers;
  const gate = { active, activeUsers, activeThreshold: cfg.autoEnableAboveUsers };
  const out = await trainAndPublish(db, positives, { now, cfg, gate });
  const live = await db.collection(MODEL_COLLECTION).doc(cfg.modelDoc || 'ncf').get();
  if (live.exists) await db.collection(MODEL_COLLECTION).doc(cfg.modelDoc || 'ncf').set(gate, { merge: true });
  return { ...out, ...gate, family: cfg.family || 'v1' };
}

// Mapr v2 trains only while its rollout is on.
export const maprV2Enabled = (features = FEATURES) => features.maprV2?.enabled === true && features.maprV2.rollout > 0;

// Version strings: v1 "v<time>", v2 "v2-<time>".
const familyOf = (version) => (String(version).startsWith('v2-') ? 'v2' : 'v1');
export const versionFor = (cfg, now) => (cfg.family === 'v2' ? `v2-${now}` : `v${now}`);

// A user's embeddings after adding `version`: its own family keeps the
// latest keep - 1 older versions (a rollback still finds one); the other
// family's versions stay as they are.
export function pruneVersions(prior, version, keep = NCF.keepVersions) {
  const fam = familyOf(version);
  const entries = Object.entries(prior || {});
  const same = entries.filter(([v]) => familyOf(v) === fam && v !== version).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-(keep - 1));
  const other = entries.filter(([v]) => familyOf(v) !== fam);
  return { ...Object.fromEntries(other), ...Object.fromEntries(same) };
}

async function trainAndPublish(db, positives, { now, cfg, gate }) {
  const result = trainNcf(positives, { now, cfg, budgetMs: cfg.trainBudgetMs });
  const ref = db.collection(MODEL_COLLECTION);
  const liveDoc = cfg.modelDoc || 'ncf';
  const prevDoc = cfg.prevDoc || 'ncf_prev';
  const liveSnap = await ref.doc(liveDoc).get();
  const live = liveSnap.exists ? liveSnap.data() : null;
  const userDocs = await readUserModels(db);
  const summary = { trainedAt: now, counts: result.counts, ok: result.ok, reason: result.reason ?? null, evaluation: result.evaluation ? { ...result.evaluation, history: undefined } : null };
  if (!result.ok) return { action: 'skipped', ...summary };

  const newAcc = result.evaluation.testAccuracy;
  const prevAcc = live?.evaluation?.testAccuracy ?? null;
  if (!shouldPromote(newAcc, prevAcc, cfg.maxTestDrop)) {
    // Not promoted. If the live model itself has drifted, fall back a week.
    const liveEmb = Object.fromEntries(Object.entries(userDocs).map(([u, d]) => [u, d.byVersion?.[live?.version]]).filter(([, e]) => Array.isArray(e)));
    const liveAcc = liveAccuracy(live, liveEmb, positives, { now, cfg });
    if (hasDrifted(liveAcc, prevAcc, cfg.maxDriftDrop)) {
      const prev = await ref.doc(prevDoc).get();
      if (prev.exists) {
        await ref.doc(liveDoc).set({ ...prev.data(), rolledBackAt: now, rolledBackFrom: live?.version ?? null });
        return { action: 'rolled-back', liveAcc, ...summary };
      }
    }
    return { action: 'kept-previous', liveAcc, ...summary };
  }

  const version = versionFor(cfg, now);
  const { shared, users } = serializeModel(result, { meta: { version, family: cfg.family || 'v1', trainedAt: now, evaluation: summary.evaluation, counts: result.counts, ...gate } });
  if (live) await ref.doc(prevDoc).set(live);
  await ref.doc(liveDoc).set(JSON.parse(JSON.stringify(shared)));
  const writes = Object.entries(users).map(([uid, emb]) => (batch) => {
    const byVersion = { ...pruneVersions(userDocs[uid]?.byVersion, version, cfg.keepVersions), [version]: emb };
    batch.set(db.collection(USER_MODEL_COLLECTION).doc(uid), { byVersion, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  await commitInBatches(db, writes);
  return { action: 'promoted', version, users: Object.keys(users).length, ...summary };
}

export async function runSimilarityWeekly(db, ds, { now = Date.now(), landmarks = ALL_LANDMARKS } = {}) {
  const { regions, ms } = computeAllSimilarity(ds, { now, landmarks });
  const stats = {};
  let sizeBytes = 0;
  let top = null;
  for (const [region, res] of Object.entries(regions)) {
    const { json, keptPerRow } = encodeNeighbors(res.neighbors);
    await db.collection(SIMILARITY_COLLECTION).doc(region).set({ neighbors: json, keptPerRow, computedAt: now, stats: res.stats });
    stats[region] = { ...res.stats, keptPerRow };
    sizeBytes += json.length;
    for (const [id, row] of Object.entries(res.neighbors)) if (!top || row.length > top.neighbors) top = { region, id, neighbors: row.length };
  }
  return { computedAt: now, ms, regions: stats, sizeBytes, top };
}

export async function runWeekly(db, { now = Date.now(), ds = null, landmarks = ALL_LANDMARKS } = {}) {
  const data = ds || (await loadStatsData(db));
  const similarity = await runSimilarityWeekly(db, data, { now, landmarks });
  const ncf = await runNcfWeekly(db, data, { now });
  const ncfV2 = maprV2Enabled() ? await runNcfWeekly(db, data, { now, cfg: NCF_V2 }) : null;
  await db.collection(MODEL_COLLECTION).doc('signals').set({ trending: trendingCounts(data, now), visits: visitCounts(data), computedAt: now });
  const status = JSON.parse(JSON.stringify({ similarity: { computedAt: similarity.computedAt, ms: similarity.ms, regions: Object.keys(similarity.regions).length }, ncf, ncfV2 }));
  await db.collection(MODEL_COLLECTION).doc('status').set({ ...status, updatedAt: now });
  await writeDashboardModels(db, { ncf, ncfV2, similarity }, { now });
  return status;
}

// Last few daily reports, oldest first (the trend).
async function recentReports(db, before, days = METRICS.trendDays) {
  const snap = await db.collection(METRICS_COLLECTION).orderBy('date', 'desc').limit(days + 1).get();
  return snap.docs.map((d) => d.data()).filter((r) => r?.date && r.date < before).slice(0, days).reverse();
}

// A hung webhook must not eat the job's 60 s (the stagnation flags come after it).
export const SLACK_TIMEOUT_MS = 10000;

export async function postToSlack(text, { url = process.env.SLACK_WEBHOOK_URL, fetchImpl = globalThis.fetch, timeoutMs = SLACK_TIMEOUT_MS } = {}) {
  if (!url) return { posted: false, reason: 'SLACK_WEBHOOK_URL is not set' };
  try {
    const r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(timeoutMs) });
    return { posted: r.ok, status: r.status };
  } catch (e) {
    // The error text can carry the webhook URL (a secret): logs only.
    console.error('slack post failed:', String(e?.message || e));
    return { posted: false, reason: 'post failed' };
  }
}

export async function runDaily(db, { now = Date.now(), ds = null, slack = postToSlack, stagnation = true, tipMetrics = stagnation } = {}) {
  const data = ds || (await loadStatsData(db));
  const statusSnap = await db.collection(MODEL_COLLECTION).doc('status').get();
  const status = statusSnap.exists ? statusSnap.data() : {};
  data.models = {
    ncf: status.ncf ? { trainedAt: status.ncf.action === 'promoted' ? status.ncf.trainedAt : null, evaluation: status.ncf.evaluation, version: status.ncf.version } : null,
    ncfV2: status.ncfV2 ? { trainedAt: status.ncfV2.action === 'promoted' ? status.ncfV2.trainedAt : null, evaluation: status.ncfV2.evaluation, version: status.ncfV2.version ?? null, active: status.ncfV2.active === true } : null,
    similarity: status.similarity || null,
  };
  // A model kept from an earlier week still counts as trained then.
  for (const [key, cfg] of [['ncf', NCF], ['ncfV2', NCF_V2]]) {
    if (!data.models[key] || data.models[key].trainedAt) continue;
    const live = await db.collection(MODEL_COLLECTION).doc(cfg.modelDoc).get();
    if (live.exists) data.models[key].trainedAt = live.data().trainedAt ?? null;
  }
  const date = dateUtc(now - DAY_MS);
  const report = computeDailyReport(data, { date, now });
  const clean = JSON.parse(JSON.stringify(report));
  await db.collection(METRICS_COLLECTION).doc(date).set({ ...clean, createdAt: FieldValue.serverTimestamp() });
  const trend = await recentReports(db, date);
  // The admin dashboard's collections (api/_lib/dashboardDocs.js).
  let dashboardWrites = 0;
  try {
    // Tip metrics are the state at the nightly run: the dashboard's refresh
    // and a manual run leave them alone.
    dashboardWrites = await writeDashboardDaily(db, data, report, { now, tips: tipMetrics });
  } catch (e) {
    console.error('dashboard docs failed:', e?.message || e);
  }
  // Tip marks and views whose tip is gone (Phase 1). Its own try: it must
  // never cost the report.
  let tipOrphans = 0;
  let upkeep = null;
  if (stagnation) {
    try {
      tipOrphans = await sweepTipOrphans(db, { nowMs: now });
    } catch (e) {
      console.error('tip orphan sweep failed:', e?.message || e);
    }
    // Phase 2 upkeep: check-in ids off the public leaderboard entries,
    // region_stats totals, and old location numbers off check-ins. Each in its own
    // try, never costing the report.
    upkeep = {};
    try {
      upkeep.leaderboardIds = await scrubLeaderboardCheckinIds(db);
    } catch (e) {
      console.error('leaderboard check-in id scrub failed:', e?.message || e);
    }
    try {
      upkeep.regionStats = await recountRegionStats(db, data);
    } catch (e) {
      console.error('region_stats recount failed:', e?.message || e);
    }
    try {
      upkeep.follows = await followUpkeep(db);
    } catch (e) {
      console.error('follow upkeep failed:', e?.message || e);
    }
    // Taste neighbors (Phase 2), with their counts added to the day's
    // network_metrics doc.
    try {
      upkeep.neighbors = await runNeighbors(db, data, { nowMs: now });
      await writeNeighborMetrics(db, date, upkeep.neighbors);
    } catch (e) {
      console.error('taste neighbors failed:', e?.message || e);
    }
    // Influence events, local reputation, levels and badges (Phase 4).
    try {
      const { alerts, ...rep } = await runReputation(db, data, { nowMs: now });
      upkeep.reputation = rep;
      await writeReputationMetrics(db, date, rep);
      // Discovery alerts (Phase 5), each group in its own try.
      if (alerts) {
        try {
          upkeep.alerts = await nightlyAlerts(db, { events: alerts.fresh, levelUps: alerts.levelUps, nowMs: now });
        } catch (e) {
          console.error('discovery alerts failed:', e?.message || e);
        }
        try {
          upkeep.nearbyAlerts = await nearbyFindAlerts(db, data, { nowMs: now, reputation: alerts.levels });
        } catch (e) {
          console.error('nearby find alerts failed:', e?.message || e);
        }
        await writeAlertMetrics(db, date, { nightly: upkeep.alerts || 0, nearby: upkeep.nearbyAlerts || 0 }).catch(() => {});
      }
    } catch (e) {
      console.error('reputation failed:', e?.message || e);
    }
    // Community density, ramp and gate per launch region (Phase 3).
    try {
      const density = await runCommunityDensity(db, data, { nowMs: now, date });
      upkeep.density = density.skipped ? density : Object.fromEntries(Object.entries(density).map(([r, d]) => [r, { ramp: d.ramp, gateOpen: d.gateOpen }]));
      await writeDensityMetrics(db, date, density);
    } catch (e) {
      console.error('community density failed:', e?.message || e);
    }
    // Rating aspects per place for ranking (counts only, no user ids).
    try {
      const places = tallyPlaceAspects(data.reviews, placeKeyOf);
      await db.collection(MODEL_COLLECTION).doc('aspects').set({ places, computedAt: now });
      upkeep.aspects = Object.keys(places).length;
    } catch (e) {
      console.error('aspect tally failed:', e?.message || e);
    }
    try {
      upkeep.scrubbed = await scrubCheckinLocation(db);
    } catch (e) {
      console.error('check-in location scrub failed:', e?.message || e);
    }
    // "Your city has been added" to people who asked for theirs, once a
    // new region ships (api/_lib/cityArrivals.js).
    try {
      upkeep.cityArrivals = await runCityArrivals(db, { nowMs: now });
    } catch (e) {
      console.error('city arrivals failed:', e?.message || e);
    }
  }
  const extra = slackAlerts(report, trend[trend.length - 1], status.ncf);
  const link = process.env.DASHBOARD_URL ? `\n<${process.env.DASHBOARD_URL}/dashboard|Open the dashboard>` : '';
  const slackResult = await slack(slackMessage(report, trend) + (extra.length ? `\n:rotating_light: ${extra.join('\n:rotating_light: ')}` : '') + link);

  // Stagnation flags, owner-only (the app raises epsilon and offers "Shake
  // things up?"). Cleared for users who are no longer stagnating.
  const flagged = new Set(stagnatingUserIds(data, now));
  // The dashboard's 5-minute refresh is "numbers only": the flags change what
  // users see, so only the nightly run moves them.
  if (!stagnation) return { date, shown: report.totals.shown, alerts: report.alerts.length + extra.length, slack: slackResult, stagnating: flagged.size, dashboardWrites, tipOrphans };
  const existing = await db.collection(USER_MODEL_COLLECTION).where('stagnating', '==', true).get();
  const writes = [];
  const already = new Set(existing.docs.map((d) => d.id));
  for (const d of existing.docs) if (!flagged.has(d.id)) writes.push((b) => b.set(d.ref, { stagnating: false }, { merge: true }));
  for (const uid of flagged) if (!already.has(uid)) writes.push((b) => b.set(db.collection(USER_MODEL_COLLECTION).doc(uid), { stagnating: true, stagnatingSince: now }, { merge: true }));
  await commitInBatches(db, writes);
  return { date, shown: report.totals.shown, alerts: report.alerts.length + extra.length, slack: slackResult, stagnating: flagged.size, dashboardWrites, tipOrphans, upkeep };
}
