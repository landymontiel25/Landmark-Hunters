import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Reports a detected landing to the server (api/landing-arrival.js),
// which re-judges the evidence, creates the one pending +10 and sends
// the notification. Resolves to the server's answer
// ({ landing, reason, bonusPoints, expiresAtMs, message }) or null when
// the report could not be made (offline, signed out, server error), so
// the prompt can retry while the player is still at the airport instead
// of promising a bonus the server never confirmed.
export async function reportLandingArrival({ region, landmarkId, fix, priorFix }, { fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);
  try {
    const r = await fetchImpl(`${API_BASE}/api/landing-arrival`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ region, landmarkId, fix, priorFix }),
      signal: controller?.signal,
    });
    if (!r.ok) return null;
    const body = await r.json().catch(() => null);
    return body && typeof body.landing === 'boolean' ? body : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
