import { FieldPath } from 'firebase-admin/firestore';
import { STATS_MAX_DOCS, STATS_PAGE_SIZE } from '../../src/lib/statsConstants.js';
import { TIP_SURFACE } from '../../src/lib/maprConstants.js';
import { WOULD_RETURN } from '../../src/lib/ratingFlow.js';
import { anonymousUids } from './referralBonus.js';

// Reads what the admin stats and the study summary need, with the Admin SDK
// (which bypasses Firestore rules), in bounded batches. Each collection is
// read STATS_PAGE_SIZE docs at a time and stops at STATS_MAX_DOCS (then it is
// listed in `truncated`). Only the fields the calculators use are kept, as
// plain numbers/strings; names, emails, photos and locations are never copied.

const ms = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v && typeof v.toMillis === 'function') return v.toMillis();
  if (v && typeof v.seconds === 'number') return v.seconds * 1000;
  return null;
};

// "Would you come back?" answers as saved on reviews ('yes' | 'probably-not' | 'never-again').
const WOULD_RETURN_IDS = new Set(WOULD_RETURN.map((w) => w.id));

// Pages through a query ordered by document id.
export async function readAll(baseQuery, pick, { pageSize = STATS_PAGE_SIZE, maxDocs = STATS_MAX_DOCS } = {}) {
  const rows = [];
  let truncated = false;
  let last = null;
  for (;;) {
    let q = baseQuery.orderBy(FieldPath.documentId()).limit(pageSize);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    for (const d of snap.docs) rows.push(pick(d));
    if (snap.docs.length < pageSize) break;
    last = snap.docs[snap.docs.length - 1];
    if (rows.length >= maxDocs) {
      truncated = true;
      break;
    }
  }
  return { rows, truncated };
}

const parentId = (d) => d.ref?.parent?.parent?.id ?? null;

// The Auth lookup the referral rows need (guests who never signed up are
// left out); tests pass their own, the jobs get the Admin one.
async function defaultAuth() {
  try {
    const { adminAuth } = await import('./firebaseAdmin.js');
    return await adminAuth();
  } catch {
    return null;
  }
}

export async function loadStatsData(db, { auth } = {}) {
  const truncated = [];
  const take = async (name, query, pick) => {
    const r = await readAll(query, pick);
    if (r.truncated) truncated.push(name);
    return r.rows;
  };
  const [users, openDays, reviews, pickFeedback, recommendationLog, checkins, referrals, placeScores, tasteHistory, tips, follows] = await Promise.all([
    take('users', db.collection('users'), (d) => ({ uid: d.id, createdAt: ms(d.data().createdAt) })),
    take('open_days', db.collectionGroup('open_days'), (d) => ({ uid: parentId(d), date: d.id })),
    take('reviews', db.collection('reviews'), (d) => {
      const x = d.data();
      return {
        userId: x.userId,
        landmarkId: x.landmarkId,
        ratingTier: x.ratingTier,
        ratedAt: ms(x.ratedAt),
        updatedAt: ms(x.updatedAt),
        createdAt: ms(x.createdAt),
        pickSetId: x.pickSetId,
        region: x.region ?? null,
        disagreement: x.disagreement ? { reason: x.disagreement.reason } : null,
        // Rating aspects in tap order and would-return (Mapr's aspect tally).
        lovedOrder: Array.isArray(x.lovedOrder) ? x.lovedOrder : [],
        dislikedOrder: Array.isArray(x.dislikedOrder) ? x.dislikedOrder : [],
        wouldReturn: WOULD_RETURN_IDS.has(x.wouldReturn) ? x.wouldReturn : null,
      };
    }),
    take('pick_feedback', db.collection('pick_feedback'), (d) => {
      const x = d.data();
      return { userId: x.userId, landmarkId: x.landmarkId, verdict: x.verdict, at: ms(x.at), pickSetId: x.pickSetId };
    }),
    take('recommendation_log', db.collection('recommendation_log'), (d) => {
      const x = d.data();
      return {
        userId: x.userId,
        landmarkId: x.landmarkId,
        region: x.region,
        setId: x.setId,
        shownAt: ms(x.shownAt),
        predicted: x.predicted ?? null,
        pickType: x.pickType ?? null,
        requestFor: x.requestFor,
        isTest: x.isTest === true,
        surface: x.surface ?? null,
        tipIds: Array.isArray(x.tipIds) ? x.tipIds.slice(0, 50) : null,
        categories: Array.isArray(x.categories) ? x.categories.slice(0, 3) : [],
        // Mapr Phase 1 telemetry (src/lib/recommendationLog.js telemetryFields).
        ...(x.telemetry === true
          ? {
              distanceKm: x.distanceKm ?? null,
              scoreBeforeDecay: x.scoreBeforeDecay ?? null,
              scoreAfterDecay: x.scoreAfterDecay ?? null,
              collabBoost: x.collabBoost ?? null,
              ncfScore: x.ncfScore ?? null,
              ncfModel: x.ncfModel ?? null,
              finalScore: x.finalScore ?? null,
              explore: x.explore === true,
              noveltyScore: x.noveltyScore ?? null,
              epsilon: x.epsilon ?? null,
              rankLatencyMs: x.rankLatencyMs ?? null,
              revisit: x.revisit === true,
              fallbacks: Array.isArray(x.fallbacks) ? x.fallbacks : [],
              communityWeight: x.communityWeight ?? null,
              finderUid: x.finderUid ?? null,
              variants: x.variants && typeof x.variants === 'object' ? x.variants : null,
            }
          : {}),
      };
    }),
    take('checkins', db.collection('checkins'), (d) => {
      const x = d.data();
      return {
        userId: x.userId,
        createdAt: ms(x.createdAt),
        ratingOnly: x.ratingOnly === true,
        // Real visit flag (null on old check-ins: points decide there).
        visited: typeof x.visited === 'boolean' ? x.visited : null,
        points: Number(x.points) || 0,
        landmarkId: x.landmarkId ?? null,
        region: x.region ?? null,
        // Server-verified presence (api/verify-checkin.js); null when never checked.
        presence: x.presence && typeof x.presence === 'object' ? { verified: x.presence.verified === true, reason: x.presence.reason ?? null } : null,
      };
    }),
    take('referrals', db.collection('referrals'), (d) => ({ referrerUid: d.data().referrerUid, referredUid: d.data().referredUid })),
    take('place_scores', db.collectionGroup('place_scores'), (d) => {
      const x = d.data();
      return {
        userId: parentId(d),
        landmarkId: x.landmarkId,
        region: x.region,
        categories: x.categories,
        latestLevel: x.latestLevel,
        latestAt: ms(x.latestAt),
        ratingAt: ms(x.ratingAt),
        missWeight: x.missWeight,
        outcome: x.outcome,
      };
    }),
    take('taste_history', db.collectionGroup('taste_history'), (d) => {
      const x = d.data();
      return { userId: parentId(d), at: ms(x.at), score: x.score ?? null, baselineScore: x.baselineScore ?? null, ratingsCount: x.ratingsCount };
    }),
    // Tips (Phase 1): counts only, never the text.
    take('tips', db.collection('tips'), (d) => {
      const x = d.data();
      return {
        id: d.id,
        authorUid: x.authorUid,
        landmarkId: x.landmarkId,
        region: x.region ?? null,
        status: x.status,
        hidden: x.hidden === true,
        reportCount: x.reportCount || 0,
        createdAt: x.createdAtMs ?? ms(x.createdAt),
        helpful: x.counts?.helpful || 0,
        saved: x.counts?.saved || 0,
        gen: x.gen ?? null,
        verified: x.verified !== false,
        visitMonth: typeof x.visitMonth === 'string' ? x.visitMonth : null,
      };
    }),
    // Follows (Phase 2): who follows whom, for counts on the dashboard.
    take('follows', db.collection('follows'), (d) => ({ followerUid: d.data().followerUid, followeeUid: d.data().followeeUid, createdAt: d.data().createdAtMs ?? ms(d.data().createdAt) })),
  ]);
  // Tip impressions ('landmark-page', Phase 1) share the collection but are
  // not Mapr picks: kept apart so no Mapr metric counts them.
  const tipImpressions = recommendationLog.filter((r) => r.surface === TIP_SURFACE);
  // Feed rows (Phase 6) are mostly other people's tips, not Mapr picks:
  // kept apart too, so the Feed's mix never moves a Mapr metric.
  const feedImpressions = recommendationLog.filter((r) => r.surface === 'feed');
  const picks = recommendationLog.filter((r) => r.surface !== TIP_SURFACE && r.surface !== 'feed');
  // A referral is recorded as a new guest starts (2026-12-16), so the
  // referral coefficient counts only the ones whose account signed up: guests
  // are left out (anonymousUids). Without an Auth lookup, all count, as
  // before, and `truncated` says the guest filter didn't run.
  let friends = referrals;
  if (referrals.length) {
    const guests = await anonymousUids(auth === undefined ? await defaultAuth() : auth, [...new Set(referrals.map((r) => r.referredUid).filter(Boolean))]);
    if (guests) friends = referrals.filter((r) => !guests.has(r.referredUid));
    else truncated.push('referrals (guest filter)');
  }
  return { users, openDays, reviews, pickFeedback, recommendationLog: picks, tipImpressions, feedImpressions, tips, follows, checkins, referrals: friends, placeScores, tasteHistory, truncated };
}
