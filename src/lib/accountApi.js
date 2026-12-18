import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Delete Account's server step (api/account.js): removes everything the
// account owns, Mapr chats included, which no client may delete. Throws on
// any failure, so the caller can fall back to its own best-effort wipe.
export async function wipeAccountOnServer({ fetchImpl = fetch } = {}) {
  const r = await fetchImpl(`${API_BASE}/api/account`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: JSON.stringify({ action: 'wipe' }),
  });
  const out = await r.json().catch(() => ({}));
  // The server's own error text is written for people (the dialog shows it).
  if (!r.ok || !out.ok) throw Object.assign(new Error(out.error || 'wipe failed'), { status: r.status, ...(out.error ? { userMessage: out.error } : {}) });
  return out;
}

// "Sign out of all devices" (api/sign-out-everywhere.js, security audit
// attack 15): every device's sign-in stops working, this one's too, so the
// caller signs this device out (or back in) next. Throws on any failure,
// with the server's plain-words message as userMessage.
export async function signOutEverywhereOnServer({ fetchImpl = fetch } = {}) {
  const r = await fetchImpl(`${API_BASE}/api/sign-out-everywhere`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
    body: '{}',
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || !out.ok) throw Object.assign(new Error(out.error || 'sign out everywhere failed'), { status: r.status, ...(out.error ? { userMessage: out.error } : {}) });
  return out;
}
