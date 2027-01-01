// Ops alerts for API errors (not the app's own user alerts, which live in
// alerts.js). When ALERT_WEBHOOK_URL is set, a route's error posts one short
// line to that webhook: the route, the error class and how many errors that
// route has had since its last alert. Never the error message, request
// data, user ids or any secret, so nothing personal leaves the server.
// Slack and Discord both accept the body ({ text } for Slack, { content }
// for Discord). At most one post per route per 10 minutes, counted in this
// instance's memory, so a cold start can post again sooner. Inert when the
// env is unset. Never throws: a broken webhook must not break the route.
export const ALERT_WINDOW_MS = 10 * 60 * 1000;

// route -> { lastSentMs, count } (count: errors since the last post).
const byRoute = new Map();

// Only a plain path survives: no query string (it can carry ids or tokens).
const cleanRoute = (route) => String(route || 'unknown').split('?')[0].replace(/[^A-Za-z0-9/_.-]/g, '').slice(0, 80) || 'unknown';
// The class name only (TypeError, FirebaseError), never the message.
const errorClass = (err) => {
  const name = err?.name || err?.constructor?.name || 'Error';
  return /^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(name) ? name : 'Error';
};

/**
 * Report one API error. Returns true if a post went out, false if the env
 * is unset, the route is inside its 10-minute window, or the post failed.
 */
export async function reportApiError(route, err, { nowMs = Date.now(), env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const url = String(env.ALERT_WEBHOOK_URL || '').trim();
  if (!url || typeof fetchImpl !== 'function') return false;
  const key = cleanRoute(route);
  const entry = byRoute.get(key) || { lastSentMs: -Infinity, count: 0 };
  entry.count += 1;
  byRoute.set(key, entry);
  if (nowMs - entry.lastSentMs < ALERT_WINDOW_MS) return false;
  const count = entry.count;
  entry.lastSentMs = nowMs;
  entry.count = 0;
  const text = `Landmark Hunters API error: ${key} threw ${errorClass(err)} (${count} since the last alert for this route).`;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, content: text }),
      signal: AbortSignal.timeout(3000),
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

// Tests only: forget every route's window.
export function resetAlertState() {
  byRoute.clear();
}

// A message to the owner's alert channel (a Slack-style incoming webhook at
// ALERT_WEBHOOK_URL). Inert when the variable is unset: no request at all.
// Never throws and never holds a route up for long: an alert that fails is
// logged and dropped. Keep user text and account ids out of `text`; say what
// happened and where to look.
//   sendAlert({ route: 'safety', kind: 'report', text: 'New report on a tip.' })
//
// Throttled so one account, or many, can't flood the channel: at most one
// post per route and kind every ALERT_COALESCE_MS. Alerts inside the window
// are counted, and the next post says how many were held back ("+4 more
// since the last alert"). Counted in this instance's memory, so a cold
// start can post again sooner; the moderation queue itself loses nothing.
const TIMEOUT_MS = 3000;
export const ALERT_COALESCE_MS = 5 * 60 * 1000;

// `${route}:${kind}` -> { lastSentMs, suppressed, sending }. A window
// starts only when a post succeeds: a failed post keeps its count for the
// next one, and a post already on its way counts the ones behind it.
const windows = new Map();

export async function sendAlert({ route = 'app', kind = 'alert', text = '' } = {}, { fetchImpl = globalThis.fetch, env = process.env, nowMs = Date.now() } = {}) {
  const url = env.ALERT_WEBHOOK_URL;
  if (!url || typeof fetchImpl !== 'function') return false;
  const key = `${route}:${kind}`;
  const w = windows.get(key) || { lastSentMs: -Infinity, suppressed: 0, sending: false };
  windows.set(key, w);
  if (w.sending || nowMs - w.lastSentMs < ALERT_COALESCE_MS) {
    w.suppressed += 1;
    return false;
  }
  const held = w.suppressed;
  w.sending = true;
  w.suppressed = 0;
  let sent = false;
  const more = held ? ` (+${held} more since the last alert)` : '';
  const line = `[${route}] ${kind}: ${String(text).slice(0, 500)}${more}`;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const r = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'LandmarkHunters-facts/1.0' },
      body: JSON.stringify({ text: line }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    sent = !!r?.ok;
    return sent;
  } catch (e) {
    console.error('alert failed', e?.message || e);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
    w.sending = false;
    if (sent) w.lastSentMs = nowMs;
    // Not delivered: this one and the ones it carried wait for the next.
    else w.suppressed += held + 1;
  }
}

// Tests only: forget every window.
export function resetSendAlertState() {
  windows.clear();
}
