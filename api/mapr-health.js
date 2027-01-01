import Anthropic from '@anthropic-ai/sdk';
import { verifyIdToken } from './_lib/verifyAuth.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { withCors } from './_lib/cors.js';
import { testAccessAllowed } from './_lib/testAccess.js';
import { appCheckGate } from './_lib/appCheck.js';
import { MAPR_SPARK_MODEL, PLAN_AI_FAST_MODEL, PLAN_AI_MODEL } from './_lib/aiModels.js';
import { providerStatus, readSparkDiagnostics, redactSecrets, sparkClientOptions, sparkErrorFields } from './_lib/maprSpark.js';

// The Test tab's "Mapr provider" card (owner, 2026-12-29;
// src/components/MaprHealthCard.jsx). Test tab accounts only, checked here
// on every call (api/_lib/testAccess.js), like api/test-access.js.
//   GET: which provider Mapr chat runs on now, its models (Spark's one,
//     or Claude's fast and strong models, picked per message by
//     api/plan-ai.js maprModelFor), whether
//     MAPR_PROVIDER and MODEL_API_KEY are set (never their values), and
//     Spark's last recorded failure and success (diagnostics/mapr_spark,
//     api/_lib/maprSpark.js).
//   POST { live: true }: one tiny live Muse Spark call ("Reply with OK")
//     with Mapr chat's client settings and a short timeout, answering
//     { ok, status, latencyMs, model, text } or { ok: false, ..., error }
//     with the error redacted. Runs whether or not the switch is on, so
//     Spark can be checked before it is switched on. 5 per 10 minutes.
export const MAPR_HEALTH_LIMIT = { limit: 30, windowMs: 10 * 60 * 1000 };
export const MAPR_LIVE_LIMIT = { limit: 5, windowMs: 10 * 60 * 1000 };
export const LIVE_TIMEOUT_MS = 15000;
export const LIVE_MAX_TOKENS = 256;

const send = (res, code, body) => res.status(code).json(body);

async function liveSpark() {
  const opts = sparkClientOptions();
  if (!opts.authToken) return { ok: false, status: 0, latencyMs: 0, model: MAPR_SPARK_MODEL, error: 'MODEL_API_KEY is not set.' };
  const client = new Anthropic({ ...opts, timeout: LIVE_TIMEOUT_MS, maxRetries: 0 });
  const started = Date.now();
  try {
    const reply = await client.messages.create({
      model: MAPR_SPARK_MODEL,
      // Spark always reasons and reasoning counts against max_tokens, so a
      // little room above the two letters asked for, at low effort.
      max_tokens: LIVE_MAX_TOKENS,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'Reply with OK' }],
    });
    const text = (Array.isArray(reply?.content) ? reply.content : [])
      .filter((b) => b?.type === 'text')
      .map((b) => b.text)
      .join(' ')
      .trim();
    return { ok: true, status: 200, latencyMs: Date.now() - started, model: reply?.model || MAPR_SPARK_MODEL, text: redactSecrets(text).slice(0, 100) };
  } catch (err) {
    const { status, message } = sparkErrorFields(err);
    console.warn('mapr-health live spark failed:', status || '', message);
    return { ok: false, status, latencyMs: Date.now() - started, model: MAPR_SPARK_MODEL, error: message || 'Spark did not answer.' };
  }
}

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const account = await verifyIdToken(req);
  if (!account) return send(res, 401, { error: 'Sign in first.' });
  const live = req.method === 'POST';
  if (isRateLimited(req, live ? 'mapr-health-live' : 'mapr-health', { ...(live ? MAPR_LIVE_LIMIT : MAPR_HEALTH_LIMIT), id: account.uid })) {
    return send(res, 429, { error: 'Too many tries. Wait a bit, then try again.' });
  }
  if (!testAccessAllowed(account)) return send(res, 403, { error: 'Not allowed.' });

  if (live) {
    // The live check spends a model call: App Check per APP_CHECK_MODE,
    // like every other AI route (docs/app-check.md).
    if (!(await appCheckGate(req, res, 'mapr-health-live'))) return undefined;
    if (req.body?.live !== true) return send(res, 400, { error: 'Send { live: true }.' });
    return send(res, 200, await liveSpark());
  }

  let diag = { lastSparkError: null, lastSparkSuccessAt: null };
  let diagnosticsRead = true;
  try {
    diag = await readSparkDiagnostics();
  } catch (e) {
    diagnosticsRead = false;
    console.warn('mapr-health diagnostics read failed:', redactSecrets(e?.message || e).slice(0, 120));
  }
  const { provider, rawProviderSet, keyPresent } = providerStatus(PLAN_AI_MODEL);
  const models = provider === 'spark' ? [MAPR_SPARK_MODEL] : [PLAN_AI_FAST_MODEL, PLAN_AI_MODEL];
  return send(res, 200, { provider, models, rawProviderSet, keyPresent, ...diag, diagnosticsRead });
}

export default withCors(handler);
