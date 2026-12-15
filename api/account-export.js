import { verifyIdToken } from './_lib/verifyAuth.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { takeDailyQuota, quotaMessage } from './_lib/usageQuota.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { buildAccountExport, exportFileName } from './_lib/accountExport.js';

// "Export my data" (Settings, owner 2026-12-15): GET returns everything the
// signed-in account owns as a JSON file download (api/_lib/accountExport.js
// decides what's in it; only this account's data). The app fetches it with
// the ID token and saves or shares it (src/lib/exportData.js).
//
// Reads every doc the account owns, so 3 a day per account: the in-memory
// limiter for bursts on one instance, and the shared daily quota
// (usageQuota.js, 'account-export') across all of them.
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
  try {
    const db = adminDb();
    const quota = await takeDailyQuota('account-export', { uid: account.uid, db });
    if (!quota.ok) {
      if (quota.reason === 'user') return send(res, 429, { error: TOO_MANY });
      return send(res, quota.reason === 'unavailable' ? 503 : 429, { error: quotaMessage(quota.reason, 'Export') });
    }
    const now = new Date();
    const data = await buildAccountExport(db, account.uid, { now });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${exportFileName(now)}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('[account-export] failed', e?.message || e);
    return send(res, 500, { error: "Couldn't export your data. Try again." });
  }
}

export default withCors(handler);
