import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Asks the server to mark your review of a place "Verified visit"
// (api/review-verified-visit.js) right after it saves. The server decides:
// only a check-in there that api/verify-checkin.js verified counts, and the
// rules stop the app from writing the flag itself. Fire-and-forget: never
// throws and never holds up the save; on any failure it resolves to null
// (a later verified check-in stamps the review from the server side too).
export const STAMP_TIMEOUT_MS = 10000;

export async function requestVerifiedVisitStamp(landmarkId, { fetchImpl = fetch, timeoutMs = STAMP_TIMEOUT_MS } = {}) {
  if (!landmarkId) return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), timeoutMs);
  try {
    const headers = await authHeaders();
    // Signed out: the server would only answer 401.
    if (!headers?.Authorization) return null;
    const r = await fetchImpl(`${API_BASE}/api/review-verified-visit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ landmarkId }),
      signal: controller?.signal,
    });
    if (!r.ok) return null;
    const body = await r.json().catch(() => null);
    return body && typeof body.verifiedVisit === 'boolean' ? body.verifiedVisit : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
