import { verifyIdToken } from './_lib/verifyAuth.js';
import { isRateLimited, refundRateLimit } from './_lib/rateLimit.js';
import { takeDailyQuota, releaseDailyQuota, quotaMessage } from './_lib/usageQuota.js';
import { adminDb, adminBucket } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { buildAccountExport, exportFileName, saveLargeExport, MAX_INLINE_BYTES } from './_lib/accountExport.js';

// "Export my data" (Settings, owner 2026-12-15): GET returns everything the
// signed-in account owns as a JSON file download (api/_lib/accountExport.js
// decides what's in it; only this account's data). The app fetches it with
// the ID token and saves or shares it (src/lib/exportData.js).
//
// Reads every doc the account owns, so 3 a day per account: the in-memory
// limiter for bursts on one instance, and the shared daily quota
// (usageQuota.js, 'account-export') across all of them.
//
// An export that fails on our side gives both counts back, so a failure
// doesn't use up one of the day's 3.
//
// A file over MAX_INLINE_BYTES (Vercel caps a response at 4.5 MB) goes to
// Storage and the answer is a 15-minute signed link instead, typed
// EXPORT_LINK_TYPE so the app can tell (accountExport.js saveLargeExport).
export const EXPORT_LINK_TYPE = 'application/vnd.landmark-hunters.export-link+json';
export const EXPORTS_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const TOO_MANY = "You've exported your data 3 times today. Try again tomorrow.";

const send = (res, code, body) => {
  if (typeof res.setHeader === 'function') res.setHeader('Cache-Control', 'no-store');
  return res.status(code).json(body);
};

async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  if (isRateLimited(req, 'account-export', { limit: EXPORTS_PER_DAY, windowMs: DAY_MS, id: account.uid })) {
    return send(res, 429, { error: TOO_MANY });
  }
  let db = null;
  let counted = false;
  try {
    db = adminDb();
    const quota = await takeDailyQuota('account-export', { uid: account.uid, db });
    if (!quota.ok) {
      refundRateLimit(req, 'account-export', { id: account.uid });
      if (quota.reason === 'user') return send(res, 429, { error: TOO_MANY });
      return send(res, quota.reason === 'unavailable' ? 503 : 429, { error: quotaMessage(quota.reason, 'Export') });
    }
    counted = true;
    const now = new Date();
    const data = await buildAccountExport(db, account.uid, { now });
    const filename = exportFileName(now);
    // No indent: a big account's file is several MB, and indenting it
    // costs memory and bytes for nothing a JSON viewer can't redo.
    const json = JSON.stringify(data);
    res.setHeader('Cache-Control', 'no-store');
    if (Buffer.byteLength(json) > MAX_INLINE_BYTES) {
      const bucket = await adminBucket();
      if (!bucket) throw new Error('no storage bucket for a large export');
      const link = await saveLargeExport(bucket, account.uid, json, filename, { now: now.getTime() });
      res.setHeader('Content-Type', `${EXPORT_LINK_TYPE}; charset=utf-8`);
      return res.status(200).send(JSON.stringify(link));
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(json);
  } catch (e) {
    console.error('[account-export] failed', e?.message || e);
    refundRateLimit(req, 'account-export', { id: account.uid });
    if (counted) await releaseDailyQuota('account-export', { uid: account.uid, db });
    return send(res, 500, { error: "Couldn't export your data. Try again." });
  }
}

// The app reads the file name from Content-Disposition, cross-origin in
// the iPhone app.
export default withCors(handler, { exposeHeaders: ['Content-Disposition'] });
