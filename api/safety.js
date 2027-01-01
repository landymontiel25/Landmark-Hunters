import { verifyIdToken, refuseGuest } from './_lib/verifyAuth.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { blockedBetween, HOUR_MS, send } from './_lib/tipsServer.js';
import { holdReply, recordHeldReview, recordReport } from './_lib/moderationQueue.js';

// Report, hold and block (App Store guideline 1.2; docs/moderation.md).
//   POST { action: 'report', kind, targetId, reason?, photoURL? }
//          a report from this account: written to the server-only reports/
//          queue, and the owner is alerted (ALERT_WEBHOOK_URL). kind: review,
//          photo, reply, tip, landmark, profile, itinerary. A comment or an
//          added landmark is also hidden by the app's own reportedBy write
//          (two reports hide it); this is the record and the alert.
//   POST { action: 'held-review', reviewId }
//          your rating's comment was just saved held by the word filter:
//          queue it and tell the owner
//   POST { action: 'hold-reply', reviewId, text, userName? }
//          a reply the word filter holds: it waits in the queue and is
//          posted only if the owner approves it
//   GET  (or POST { action: 'hidden' })
//          { uids }: everyone on the other side of a block from you, either
//          direction, so the app can leave them out of every list (reviews,
//          replies, friends, leaderboards). It mixes your blocks with theirs.
// Reporting and replying need a signed-up account (a guest can do neither,
// as in firestore.rules).

const LIMITS = {
  report: { limit: 30, windowMs: HOUR_MS },
  'held-review': { limit: 60, windowMs: HOUR_MS },
  'hold-reply': { limit: 20, windowMs: HOUR_MS },
  hidden: { limit: 600, windowMs: HOUR_MS },
};

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  const body = (req.body && typeof req.body === 'object' ? req.body : null) || {};
  const action = req.method === 'GET' ? 'hidden' : body.action;
  if (!LIMITS[action]) return send(res, 400, { error: 'Unknown action.' });
  if (action !== 'hidden' && refuseGuest(account, res)) return undefined;
  if (isRateLimited(req, `safety-${action}`, { ...LIMITS[action], id: account.uid })) {
    return send(res, 429, { error: action === 'report' ? 'Too many reports. Try again later.' : 'Too many requests. Try again later.' });
  }
  try {
    const db = adminDb();
    if (action === 'hidden') {
      res.setHeader?.('Cache-Control', 'private, no-store');
      return send(res, 200, { uids: [...(await blockedBetween(db, account.uid))] });
    }
    if (action === 'report') {
      const [code, out] = await recordReport(db, {
        kind: body.kind,
        targetId: body.targetId,
        reporterUid: account.uid,
        reason: body.reason ?? 'other',
        photoURL: body.photoURL ?? null,
      });
      return send(res, code, out);
    }
    if (action === 'held-review') {
      const [code, out] = await recordHeldReview(db, account.uid, body.reviewId);
      return send(res, code, out);
    }
    const [code, out] = await holdReply(db, account, { reviewId: body.reviewId, text: body.text, userName: body.userName });
    return send(res, code, out);
  } catch (err) {
    console.error('safety failed', err?.message || err);
    return send(res, 500, { error: 'Something went wrong. Try again.' });
  }
}

export default withCors(handler);
