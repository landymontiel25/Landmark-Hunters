import { verifyIdToken } from './verifyAuth.js';
import { isRateLimited } from './rateLimit.js';
import { appCheckGate } from './appCheck.js';
import { quotaMessage, takeDailyQuota } from './usageQuota.js';
import { refuseWithoutAiConsent } from './aiConsent.js';

// Which daily quota (usageQuota.js DAILY_QUOTAS) each AI route counts against.
export const AI_QUOTA_SCOPES = {
  'plan-ai': 'ai-plan',
  'smart-search': 'ai-search',
  'pick-reasons': 'ai-picks',
  'why-go': 'ai-why',
  'classify-interest': 'ai-classify',
  'verify-landmark': 'ai-verify',
  'landmark-ratings': 'ai-ratings',
  // api/guide-analyze.js counts its model call under its own key (its
  // burst limit is taken once, by guideGate).
  'guide-analyze-ai': 'ai-guide',
};

/**
 * Shared gate for every endpoint that spends money on the Anthropic API:
 * App Check (per APP_CHECK_MODE), a verified Firebase sign-in, a
 * short-window per-account rate limit (in memory, then shared in
 * Firestore), the daily dollar breaker, and a daily per-account cap (lower
 * for guests) plus a daily cap across all accounts (usageQuota.js). Sends
 * the error response itself and returns null when the request should stop;
 * otherwise returns the account. `spentReply`: what to answer (200) instead
 * of the 429 while the dollar breaker is tripped (Mapr's plain-words reply).
 */
export async function guardAiRequest(req, res, { key, limit, windowMs, account: known, quota = takeDailyQuota, spentReply = null, consent }) {
  const account = await guardAiAccount(req, res, { key, account: known, consent });
  if (!account) return null;
  const call = await takeAiCall(req, account, { key, limit, windowMs, quota });
  if (!call.ok) {
    if (call.spend && spentReply) res.status(200).json(spentReply);
    else res.status(429).json(call.body);
    return null;
  }
  return account;
}

// Routes that send nothing of the person's own to an AI provider (Google's
// ratings for catalog places), so Mapr AI being off doesn't stop them.
const NO_PERSONAL_AI = new Set(['landmark-ratings']);

/**
 * The first half of guardAiRequest: App Check, a verified sign-in, and the
 * account's Mapr AI consent (403 ai-consent-required when it's off;
 * api/_lib/aiConsent.js). Sends the error response itself and returns
 * null, or returns the account. `consent`: the consent check, for tests.
 */
export async function guardAiAccount(req, res, { key, account: known, consent = refuseWithoutAiConsent }) {
  if (!(await appCheckGate(req, res, key))) return null;
  const account = known || (await verifyIdToken(req));
  if (!account) {
    res.status(401).json({ code: 'sign-in-required', error: 'Sign in to use the AI features.' });
    return null;
  }
  if (!NO_PERSONAL_AI.has(key) && (await consent(account, res))) return null;
  return account;
}

const BURST_BODY = { error: 'Too many requests in a row — take a short break and try again.' };

/**
 * The second half: counts one call against the burst limit and the daily
 * caps. { ok: true }, or { ok: false, kind: 'burst' | 'daily', reason?,
 * spend?, body } with the 429 body guardAiRequest sends (`spend`: the
 * dollar breaker, reason 'global'). A batch route
 * (api/landmark-ratings.js POST) calls it once per item, so each item
 * counts exactly as one single request does.
 */
export async function takeAiCall(req, account, { key, limit, windowMs, quota = takeDailyQuota }) {
  // In memory first: free, and stops a loop on this instance without a
  // Firestore round trip. The shared count (`burst`) holds across instances
  // and cold starts.
  if (isRateLimited(req, key, { limit, windowMs, id: account.uid })) {
    return { ok: false, kind: 'burst', body: BURST_BODY };
  }
  const scope = AI_QUOTA_SCOPES[key];
  if (scope) {
    const taken = await quota(scope, { uid: account.uid, ...(account.isAnonymous === true ? { guest: true } : {}), burst: { key, limit, windowMs } });
    if (!taken.ok && taken.reason === 'burst') return { ok: false, kind: 'burst', body: BURST_BODY };
    if (!taken.ok) return { ok: false, kind: 'daily', reason: taken.reason, ...(taken.spend ? { spend: true } : {}), body: { code: 'daily-limit', reason: taken.reason, error: quotaMessage(taken.reason, 'Mapr') } };
  }
  return { ok: true };
}
