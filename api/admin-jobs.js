import { secretOk } from './_lib/secretOk.js';
import { isBlocked, recordFailure } from './_lib/rateLimit.js';
import { adminAuth, adminBucket, adminDb, SERVICE_ACCOUNT_MISSING } from './_lib/firebaseAdmin.js';
import { deleteAccountOnRequest } from './_lib/adminAccountDelete.js';
import { backfillCreatedAt } from './_lib/createdAtBackfill.js';
import { runPhotoBackfill } from './_lib/photoBackfill.js';
import { ensureServerPlacePacks } from './_lib/placePacks.js';
import { loadStatsData } from './_lib/statsData.js';
import { runDaily, runWeekly } from './_lib/maprNightly.js';
import { ALL_LANDMARKS } from '../src/data/regions.js';
import { moderateTip, tipsQueue } from './_lib/tipModeration.js';
import { landmarksQueue, moderateLandmark } from './_lib/landmarkModeration.js';
import { closeTipReports, decideReport, reportsQueue } from './_lib/moderationQueue.js';
import { runPhotoBonusBackfill } from './_lib/photoBonusBackfill.js';
import { runCityArrivals } from './_lib/cityArrivals.js';
import { backfillPrivateProfiles } from './_lib/privateProfileBackfill.js';

// The owner's admin tools, now driven only by the separate admin dashboard
// (admin-dashboard/), server to server. The app itself has no admin stats
// page or route any more. The dashboard's server sends
// `Authorization: Bearer ${ADMIN_JOBS_SECRET}`; the secret never reaches a
// browser. With ADMIN_JOBS_SECRET unset this answers 503 (never open).
//   POST { action: 'mapr-run' }        Mapr nightly job now, weekly models included
//   POST { action: 'refresh' }         rebuild the dashboard numbers only: no model
//                                      training, no Slack message (auto-refresh)
//   POST { action: 'landmarks-queue' }  user-added landmarks waiting for approval
//   POST { action: 'landmark-moderate', landmarkId, decision: 'approve' | 'reject' }
//   POST { action: 'backfill' }        sign-up date backfill (users.createdAt)
//   POST { action: 'photo-backfill' }  one batch of the Google place-ID backfill
//   POST { action: 'photo-bonus-backfill' }  one batch of the photo bonus
//                                      back-pay (+10 per place for earlier photos)
//   POST { action: 'tips-queue' }      tips waiting for the owner (Content page)
//   POST { action: 'tip-moderate', tipId, decision: 'approve' | 'remove' | 'clear' }
//   POST { action: 'reports-queue' }   the moderation queue (docs/moderation.md):
//                                      open reports grouped by what they point
//                                      at, and ratings or replies the word
//                                      filter held
//   POST { action: 'report-decide', kind, targetId, decision: 'remove' | 'dismiss' | 'eject' }
//   POST { action: 'city-arrivals' }   tell people whose requested city has
//                                      shipped (the nightly job does it too)
//   POST { action: 'private-profile-backfill' }  one batch (up to 2000) of old
//                                      public profiles' email/home/location
//                                      moved to private/main (the nightly job
//                                      does it too); counts only
//   POST { action: 'delete-account-on-request', target, confirm, reason }
//                                      delete one account (email or uid) for
//                                      someone who asked by email and can't
//                                      sign in: the app's own wipe, then the
//                                      sign-in, plus an audit record
//                                      (api/_lib/adminAccountDelete.js)
// Returns summaries only (counts, statuses), never user data, except the
// tips and reports queues, which show the owner what to review (text, author,
// report reasons; never who reported).

export { secretOk };

// Wrong secrets per IP (security pass 6): after 20 wrong ones in
// 10 minutes that IP gets 429, even with the right secret, so guessing it is
// throttled. A right secret is never counted (Vercel's outbound IPs are
// shared, so counting every call could let other traffic starve this
// route). In-memory, per instance (rateLimit.js).
export const ADMIN_JOBS_FAILURES = { limit: 20, windowMs: 10 * 60 * 1000 };

export default async function handler(req, res) {
  const secret = process.env.ADMIN_JOBS_SECRET;
  if (!secret) {
    res.status(503).json({ error: 'ADMIN_JOBS_SECRET is not set in Vercel.' });
    return;
  }
  if (isBlocked(req, 'admin-jobs', ADMIN_JOBS_FAILURES)) {
    res.status(429).json({ error: 'Too many failed attempts -- wait a bit and try again.' });
    return;
  }
  if (!secretOk(req.headers?.authorization, secret)) {
    recordFailure(req, 'admin-jobs', ADMIN_JOBS_FAILURES);
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  let body;
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) || {};
  } catch {
    res.status(400).json({ error: 'Body must be JSON.' });
    return;
  }
  try {
    const db = adminDb();
    if (body.action === 'mapr-run') {
      const now = Date.now();
      const ds = await loadStatsData(db);
      await ensureServerPlacePacks();
      const models = await runWeekly(db, { now, ds });
      // tip_metrics stays the nightly run's snapshot.
      const daily = await runDaily(db, { now, ds, tipMetrics: false });
      res.status(200).json({ ok: true, daily, models });
      return;
    }
    if (body.action === 'refresh') {
      const ds = await loadStatsData(db);
      await ensureServerPlacePacks();
      const daily = await runDaily(db, { now: Date.now(), ds, slack: async () => ({ posted: false, skipped: true }), stagnation: false });
      res.status(200).json({ ok: true, daily });
      return;
    }
    if (body.action === 'backfill') {
      res.status(200).json(await backfillCreatedAt(db, await adminAuth()));
      return;
    }
    if (body.action === 'photo-backfill') {
      if (!process.env.GOOGLE_PLACES_API_KEY) {
        res.status(503).json({ error: 'GOOGLE_PLACES_API_KEY is not set in Vercel, so photos cannot be looked up.' });
        return;
      }
      await ensureServerPlacePacks();
      res.status(200).json(await runPhotoBackfill(db, ALL_LANDMARKS, { apiKey: process.env.GOOGLE_PLACES_API_KEY }));
      return;
    }
    if (body.action === 'photo-bonus-backfill') {
      if (!process.env.ANTHROPIC_API_KEY) {
        res.status(503).json({ error: 'ANTHROPIC_API_KEY is not set in Vercel, so photos cannot be checked.' });
        return;
      }
      await ensureServerPlacePacks();
      res.status(200).json(await runPhotoBonusBackfill(db));
      return;
    }
    if (body.action === 'private-profile-backfill') {
      res.status(200).json({ ok: true, ...(await backfillPrivateProfiles(db, { timeBudgetMs: 45_000 })) });
      return;
    }
    if (body.action === 'city-arrivals') {
      res.status(200).json({ ok: true, ...(await runCityArrivals(db)) });
      return;
    }
    if (body.action === 'tips-queue') {
      res.status(200).json(await tipsQueue(db));
      return;
    }
    if (body.action === 'tip-moderate') {
      // gen (string or null) is the post the owner reviewed; always sent.
      const out = await moderateTip(db, body.tipId, body.decision, typeof body.gen === 'string' || body.gen === null ? { gen: body.gen } : {});
      // The same tip's reports in the moderation queue close with it.
      if (out.status === 200) await closeTipReports(db, body.tipId, body.decision).catch((e) => console.error('closing tip reports failed', e?.message || e));
      res.status(out.status).json(out.body);
      return;
    }
    if (body.action === 'reports-queue') {
      res.status(200).json(await reportsQueue(db));
      return;
    }
    if (body.action === 'report-decide') {
      const auth = body.decision === 'eject' ? await adminAuth() : null;
      const out = await decideReport(db, { kind: body.kind, targetId: body.targetId, decision: body.decision }, { auth });
      res.status(out.status).json(out.body);
      return;
    }
    if (body.action === 'delete-account-on-request') {
      const out = await deleteAccountOnRequest(db, await adminAuth(), { target: body.target, confirm: body.confirm, reason: body.reason }, { bucket: await adminBucket() });
      res.status(out.status).json(out.body);
      return;
    }
    if (body.action === 'landmarks-queue') {
      res.status(200).json(await landmarksQueue(db));
      return;
    }
    if (body.action === 'landmark-moderate') {
      const out = await moderateLandmark(db, body.landmarkId, body.decision);
      res.status(out.status).json(out.body);
      return;
    }
    res.status(400).json({ error: 'Unknown action.' });
  } catch (e) {
    const msg = String(e?.message || e);
    if (msg.includes(SERVICE_ACCOUNT_MISSING)) {
      res.status(503).json({ error: 'FIREBASE_SERVICE_ACCOUNT is not set in Vercel.' });
      return;
    }
    // The detail stays in the server logs; the caller gets a plain line.
    console.error('admin-jobs failed:', msg);
    res.status(500).json({ error: 'The job failed. See the server logs.' });
  }
}
