import { verifyIdToken } from './verifyAuth.js';
import { isRateLimited } from './rateLimit.js';
import { appCheckGate } from './appCheck.js';
import { quotaMessage, takeDailyQuota } from './usageQuota.js';

// Which daily quota (usageQuota.js DAILY_QUOTAS) each AI route counts against.
export const AI_QUOTA_SCOPES = {
  'plan-ai': 'ai-plan',
  'smart-search': 'ai-search',
  'pick-reasons': 'ai-picks',
  'why-go': 'ai-why',
  'classify-interest': 'ai-classify',
  'verify-landmark': 'ai-verify',
  'landmark-ratings': 'ai-ratings',
};

/**
 * Shared gate for every endpoint that spends money on the Anthropic API:
 * App Check (per APP_CHECK_MODE), a verified Firebase sign-in, a
 * short-window per-account rate limit, and a daily per-account cap plus a
 * daily cap across all accounts (usageQuota.js). Sends the error response
 * itself and returns null when the request should stop; otherwise returns
 * the account.
 */
export async function guardAiRequest(req, res, { key, limit, windowMs, account: known, quota = takeDailyQuota }) {
  const account = await guardAiAccount(req, res, { key, account: known });
  if (!account) return null;
  const call = await takeAiCall(req, account, { key, limit, windowMs, quota });
  if (!call.ok) {
    res.status(429).json(call.body);
    return null;
  }
  return account;
}

/**
 * The first half of guardAiRequest: App Check and a verified sign-in. Sends
 * the error response itself and returns null, or returns the account.
 */
export async function guardAiAccount(req, res, { key, account: known }) {
  if (!(await appCheckGate(req, res, key))) return null;
  const account = known || (await verifyIdToken(req));
  if (!account) {
    res.status(401).json({ code: 'sign-in-required', error: 'Sign in to use the AI features.' });
    return null;
  }
  return account;
}

/**
 * The second half: counts one call against the burst limit and the daily
 * caps. { ok: true }, or { ok: false, kind: 'burst' | 'daily', reason?,
 * body } with the 429 body guardAiRequest sends. A batch route
 * (api/landmark-ratings.js POST) calls it once per item, so each item
 * counts exactly as one single request does.
 */
export async function takeAiCall(req, account, { key, limit, windowMs, quota = takeDailyQuota }) {
  if (isRateLimited(req, key, { limit, windowMs, id: account.uid })) {
    return { ok: false, kind: 'burst', body: { error: 'Too many requests in a row — take a short break and try again.' } };
  }
  const scope = AI_QUOTA_SCOPES[key];
  if (scope) {
    const taken = await quota(scope, { uid: account.uid });
    if (!taken.ok) return { ok: false, kind: 'daily', reason: taken.reason, body: { code: 'daily-limit', reason: taken.reason, error: quotaMessage(taken.reason, 'Mapr') } };
  }
  return { ok: true };
}
