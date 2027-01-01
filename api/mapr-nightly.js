import { secretOk } from './_lib/secretOk.js';
import { isBlocked, recordFailure } from './_lib/rateLimit.js';
import { adminDb, adminAuth, adminBucket, SERVICE_ACCOUNT_MISSING } from './_lib/firebaseAdmin.js';
import { sweepDeletedAccounts } from './_lib/accountWipe.js';
import { ensureServerPlacePacks } from './_lib/placePacks.js';
import { loadStatsData } from './_lib/statsData.js';
import { runDaily, runWeekly } from './_lib/maprNightly.js';
import { backfillPrivateProfiles } from './_lib/privateProfileBackfill.js';
import { runStoreUpkeep } from './_lib/storeUpkeep.js';
import { RETRAIN_WEEKDAY } from '../src/lib/maprRank/config.js';

// Mapr Phase 1 nightly job (vercel.json "crons", 00:23 UTC). Same guard as
// api/study-summary.js: only Vercel's cron call, which carries
// `Authorization: Bearer ${CRON_SECRET}`, gets through.
//   every night   daily metrics report, Slack message, stagnation flags
//   Mondays       + similarity matrix, NCF retrain, trending (weekly models)
//   every night   App Store upkeep: the trial reminder push 2 days before a
//                 free trial ends, and pro: false on runs that ended
//                 (api/_lib/storeUpkeep.js)
// `?weekly=1` runs the weekly part on any day (same secret), e.g. the first
// time, so the models exist before the next Monday.

// Wrong secrets per IP (security pass 6): after 20 wrong ones in
// 10 minutes that IP gets 429, even with the right secret, so guessing it is
// throttled. A right secret is never counted (Vercel's outbound IPs are
// shared, so counting every call could let other traffic starve this
// route). In-memory, per instance (rateLimit.js).
export const CRON_FAILURES = { limit: 20, windowMs: 10 * 60 * 1000 };

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    res.status(503).json({ error: 'CRON_SECRET is not set in Vercel, so the Mapr nightly job cannot run.' });
    return;
  }
  if (isBlocked(req, 'mapr-nightly', CRON_FAILURES)) {
    res.status(429).json({ error: 'Too many failed attempts -- wait a bit and try again.' });
    return;
  }
  if (!secretOk(req.headers?.authorization, secret)) {
    recordFailure(req, 'mapr-nightly', CRON_FAILURES);
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  try {
    const db = adminDb();
    const now = Date.now();
    const weekly = new Date(now).getUTCDay() === RETRAIN_WEEKDAY || String(req.query?.weekly || '') === '1';
    const ds = await loadStatsData(db);
    let models = null;
    let weeklyError = null;
    if (weekly) {
      // A failed weekly step (training, a similarity write) must not also
      // cost the night's daily report, Slack message and stagnation flags.
      try {
        await ensureServerPlacePacks();
        models = await runWeekly(db, { now, ds });
      } catch (e) {
        weeklyError = String(e?.message || e);
        if (weeklyError.includes(SERVICE_ACCOUNT_MISSING)) throw e;
        console.error('mapr-nightly weekly failed:', weeklyError);
      }
    }
    const daily = await runDaily(db, { now, ds });
    // Private fields still on old public profiles move to the private doc
    // (anti-farming item 7). Never fails the night's report.
    // A failed step logs its detail and answers only `failed: true`: error
    // text stays in the server logs, never in the HTTP response.
    const privacy = await backfillPrivateProfiles(db).catch((e) => {
      console.error('private profile backfill failed:', String(e?.message || e));
      return { failed: true };
    });
    if (privacy?.moved) console.log(JSON.stringify({ type: 'private_profile_backfill', ...privacy }));
    // Accounts deleted without the app (the Firebase console): their Mapr
    // chats and data go here (App Store rule 5.1.1(v)). Never fails the night.
    const deletedAccounts = await (async () => sweepDeletedAccounts(db, await adminAuth(), { bucket: await adminBucket() }))().catch((e) => {
      console.error('deleted account sweep failed:', String(e?.message || e));
      return { failed: true };
    });
    if (deletedAccounts?.wiped || deletedAccounts?.aborted || deletedAccounts?.failed) console.log(JSON.stringify({ type: 'deleted_account_sweep', ...deletedAccounts }));
    // Trial reminders and Pro that ran out (docs/storekit-server.md). Never
    // fails the night.
    const store = await runStoreUpkeep(db, { nowMs: now }).catch((e) => {
      console.error('store upkeep failed:', String(e?.message || e));
      return { failed: true };
    });
    if (store?.sent || store?.ended || store?.failed) console.log(JSON.stringify({ type: 'store_upkeep', ...store }));
    if (weeklyError) {
      res.status(500).json({ error: 'The Mapr weekly models failed; the daily report ran.', daily, truncated: ds.truncated });
      return;
    }
    res.status(200).json({ ok: true, daily, models, privacy, deletedAccounts, store, truncated: ds.truncated });
  } catch (e) {
    const msg = String(e?.message || e);
    if (msg.includes(SERVICE_ACCOUNT_MISSING)) {
      res.status(503).json({ error: 'FIREBASE_SERVICE_ACCOUNT is not set in Vercel, so the Mapr nightly job cannot run.' });
      return;
    }
    console.error('mapr-nightly failed:', msg);
    res.status(500).json({ error: 'The Mapr nightly job failed.' });
  }
}
