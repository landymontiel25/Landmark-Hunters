import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// The Test tab's "Mapr provider" card (owner, 2026-12-29;
// src/components/MaprHealthCard.jsx): the client half of
// api/mapr-health.js. Same shape as the PDF DROPPER's postGuide
// (src/lib/guideDropper.js): signed-in headers, a timeout that never hangs,
// and { ok, status, body } back, never a throw.
export const HEALTH_TIMEOUT_MS = 15_000;
// The server gives Spark 15 s; a little more for the round trip.
export const LIVE_TIMEOUT_MS = 25_000;

async function callHealth(method, payload, { fetchImpl = (...a) => fetch(...a), timeoutMs }) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchImpl(`${API_BASE}/api/mapr-health`, {
      method,
      headers: { ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) },
      ...(method === 'POST' ? { body: JSON.stringify(payload || {}) } : {}),
      ...(ctl ? { signal: ctl.signal } : {}),
    });
    const body = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, body };
  } catch (e) {
    return { ok: false, status: 0, body: { error: e?.name === 'AbortError' ? 'That took too long. Check your connection and try again.' : 'No connection. Check your connection and try again.' } };
  } finally {
    if (t) clearTimeout(t);
  }
}

export const fetchMaprHealth = (opts = {}) => callHealth('GET', null, { timeoutMs: HEALTH_TIMEOUT_MS, ...opts });
export const runLiveSparkTest = (opts = {}) => callHealth('POST', { live: true }, { timeoutMs: LIVE_TIMEOUT_MS, ...opts });
