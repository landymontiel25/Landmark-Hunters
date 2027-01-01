import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from './firebaseAdmin.js';
import { MAPR_SPARK_MODEL, maprProvider } from './aiModels.js';

// Muse Spark visibility (owner, 2026-12-29): which provider each Mapr reply
// ran on, and Spark's last failure, without ever showing the key.
//   - maprProviderLine: the one console.info line per Mapr request
//     (api/plan-ai.js), "mapr provider=spark model=muse-spark-1.3
//     raw=spark keyPresent=true". raw is MAPR_PROVIDER cleaned to a short
//     word, never the key.
//   - redactSecrets: strips MODEL_API_KEY and ANTHROPIC_API_KEY values, and
//     anything shaped like a bearer token or an sk- key, from an error
//     message before it is logged or stored.
//   - recordSparkError: fire-and-forget write of Spark's last failure to
//     diagnostics/mapr_spark, so it survives serverless instances. Read only
//     by the Admin SDK (api/mapr-health.js); firestore.rules denies clients.
//   - noteSparkSuccess: the last good Spark reply, written at most once per
//     SUCCESS_EVERY_MS per warm instance, never a write per request.
//   - sparkClientOptions: the Anthropic SDK settings for Meta's Model API,
//     shared by Mapr chat and the Test tab's live check.

export const SPARK_DIAG_COLLECTION = 'diagnostics';
export const SPARK_DIAG_DOC = 'mapr_spark';
export const SPARK_BASE_URL = 'https://api.meta.ai';
export const SPARK_MESSAGE_MAX = 300;
export const SUCCESS_EVERY_MS = 10 * 60 * 1000;

const keyOf = (env, name) => String(env?.[name] || '').trim();

export function sparkClientOptions(env = process.env) {
  return { baseURL: SPARK_BASE_URL, authToken: keyOf(env, 'MODEL_API_KEY') };
}

// MAPR_PROVIDER as a short safe word for the log ("spark", "claude",
// "unset"), so a key pasted into the wrong variable is never logged.
export function sanitizedProviderRaw(env = process.env) {
  const raw = String(env?.MAPR_PROVIDER ?? '').trim().toLowerCase();
  if (!raw) return 'unset';
  if (raw.length > 16 || !/^[a-z0-9_-]+$/.test(raw)) return 'other';
  return raw;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function redactSecrets(text, env = process.env) {
  let out = String(text ?? '');
  for (const name of ['MODEL_API_KEY', 'ANTHROPIC_API_KEY']) {
    const key = keyOf(env, name);
    if (key.length >= 4) out = out.replace(new RegExp(escapeRe(key), 'g'), '[redacted]');
  }
  return out
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\bsk-[A-Za-z0-9_-]{6,}/g, '[redacted]')
    .replace(/\b(x-api-key|api[_-]?key|authorization)(["']?\s*[:=]\s*["']?)[^\s"',}]{6,}/gi, '$1$2[redacted]');
}

// An SDK error's status and its message, redacted and capped.
export function sparkErrorFields(err, env = process.env) {
  const status = Number.isFinite(Number(err?.status)) ? Number(err.status) : 0;
  const message = redactSecrets(err?.error?.error?.message || err?.error?.message || err?.message || err, env).slice(0, SPARK_MESSAGE_MAX);
  return { status, message };
}

export function maprProviderLine({ provider, model }, env = process.env) {
  return `mapr provider=${provider} model=${model} raw=${sanitizedProviderRaw(env)} keyPresent=${!!keyOf(env, 'MODEL_API_KEY')}`;
}

export function fallbackLine(status) {
  return `mapr provider=claude reason=spark-fallback status=${status || 0}`;
}

// Spark's web_search cap (owner, 2026-12-31). Claude's search tool takes
// max_uses 3. Meta's Messages API notes this repo has (plan-ai.js, from
// dev.meta.ai/docs/protocols/messages) only say its web_search takes no name
// field; nothing in the repo shows whether it accepts max_uses, so the cap
// is sent unproven. A 400 on a request that carried it gets one retry
// without it (plan-ai.js), and once that retry works this instance stops
// sending it. 0 turns the cap off.
export const SPARK_SEARCH_MAX_USES = 3;
let searchCapRejected = false;
export function sparkSearchTool() {
  return SPARK_SEARCH_MAX_USES > 0 && !searchCapRejected ? { type: 'web_search', max_uses: SPARK_SEARCH_MAX_USES } : { type: 'web_search' };
}
export const sparkSearchCapped = (tool) => !!tool?.max_uses;
export const noteSparkSearchCapRejected = () => {
  searchCapRejected = true;
};
export const resetSparkSearchCapForTests = () => {
  searchCapRejected = false;
};

const diagRef = (db) => db.collection(SPARK_DIAG_COLLECTION).doc(SPARK_DIAG_DOC);

// Never throws and never holds the reply up: returns a promise the caller
// does not await (tests await it).
export function recordSparkError(err, { model = MAPR_SPARK_MODEL, env = process.env, db = adminDb } = {}) {
  const { status, message } = sparkErrorFields(err, env);
  return Promise.resolve()
    .then(() => diagRef(db()).set({ lastError: { status, message, at: FieldValue.serverTimestamp(), model } }, { merge: true }))
    .catch((e) => console.warn('mapr spark error not recorded:', redactSecrets(e?.message || e, env).slice(0, 120)));
}

let lastSuccessWrite = 0;
export function noteSparkSuccess({ model = MAPR_SPARK_MODEL, db = adminDb, now = Date.now() } = {}) {
  if (now - lastSuccessWrite < SUCCESS_EVERY_MS) return Promise.resolve(false);
  lastSuccessWrite = now;
  return Promise.resolve()
    .then(() => diagRef(db()).set({ lastSuccess: { at: FieldValue.serverTimestamp(), model } }, { merge: true }))
    .then(() => true)
    .catch(() => false);
}
export const resetSparkSuccessThrottle = () => {
  lastSuccessWrite = 0;
};

const isoOf = (at) => {
  try {
    if (at?.toDate) return at.toDate().toISOString();
    if (at?.toMillis) return new Date(at.toMillis()).toISOString();
    if (at) return new Date(at).toISOString();
  } catch {
    /* unreadable time */
  }
  return null;
};

// { lastSparkError, lastSparkSuccessAt } from diagnostics/mapr_spark.
export async function readSparkDiagnostics({ db = adminDb, env = process.env } = {}) {
  const snap = await diagRef(db()).get();
  const data = snap.exists ? snap.data() || {} : {};
  const e = data.lastError;
  return {
    lastSparkError: e ? { status: Number(e.status) || 0, message: redactSecrets(e.message, env).slice(0, SPARK_MESSAGE_MAX), at: isoOf(e.at), model: e.model || null } : null,
    lastSparkSuccessAt: isoOf(data.lastSuccess?.at),
  };
}

// What GET /api/mapr-health reports about the switch, never the key.
export function providerStatus(claudeModel, env = process.env) {
  const provider = maprProvider(env);
  return {
    provider,
    model: provider === 'spark' ? MAPR_SPARK_MODEL : claudeModel,
    rawProviderSet: !!String(env?.MAPR_PROVIDER ?? '').trim(),
    keyPresent: !!keyOf(env, 'MODEL_API_KEY'),
  };
}
