// A message to the owner's alert channel (a Slack-style incoming webhook at
// ALERT_WEBHOOK_URL). Inert when the variable is unset: no request at all.
// Never throws and never holds a route up for long: an alert that fails is
// logged and dropped. Keep user text and account ids out of `text`; say what
// happened and where to look.
//   sendAlert({ route: 'safety', kind: 'report', text: 'New report: review' })
const TIMEOUT_MS = 3000;

export async function sendAlert({ route = 'app', kind = 'alert', text = '' } = {}, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
  const url = env.ALERT_WEBHOOK_URL;
  if (!url || typeof fetchImpl !== 'function') return false;
  const line = `[${route}] ${kind}: ${String(text).slice(0, 500)}`;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
  try {
    const r = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'LandmarkHunters-facts/1.0' },
      body: JSON.stringify({ text: line }),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
    return !!r?.ok;
  } catch (e) {
    console.error('alert failed', e?.message || e);
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
