import { useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { auth } from './firebase';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';
import { isAdmin } from './admins';

// May this account open the Test tab? (owner, 2026-12-25: only the owner
// and his dad, decided on the server by api/test-access.js.) Asked once
// per session per signed-in account and kept in memory. The tab bar
// (BottomNav) and the /test route guard (TestTabGuard) both read it.
const answers = new Map();

// For tests: forget every cached answer.
export function resetTestAccessCache() {
  answers.clear();
}

// true or false from the server. A 403 is a firm no. When the server can't
// be reached (offline, a 5xx), the owner keeps the tab as before this check
// existed (verified admin email); everyone else is refused. That answer is
// not cached, so the next screen asks again. When the server just put the
// testTab claim on the account, the ID token is refreshed so Firestore and
// Storage rules see the claim right away.
export async function askTestAccess(user, { fetchImpl = fetch } = {}) {
  try {
    const r = await fetchImpl(`${API_BASE}/api/test-access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: '{}',
    });
    const out = await r.json().catch(() => ({}));
    if (r.status === 403) return { allowed: false, final: true };
    if (!r.ok) throw new Error(`test-access ${r.status}`);
    if (out.allowed === true && out.claimGranted === true) await auth?.currentUser?.getIdToken(true).catch(() => {});
    return { allowed: out.allowed === true, final: true };
  } catch {
    return { allowed: user?.emailVerified === true && isAdmin(user?.email), final: false };
  }
}

function lookup(user) {
  let p = answers.get(user.uid);
  if (!p) {
    p = askTestAccess(user).then((a) => {
      if (!a.final) answers.delete(user.uid);
      return a.allowed;
    });
    answers.set(user.uid, p);
  }
  return p;
}

// { checking, allowed }. Signed out (or no email to match): not allowed,
// nothing asked.
export default function useTestAccess() {
  const { user, loading } = useAuth();
  const uid = user?.email ? user.uid : null;
  const [state, setState] = useState({ uid: null, allowed: false });
  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    lookup(user).then((allowed) => !cancelled && setState({ uid, allowed }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);
  if (loading) return { checking: true, allowed: false };
  if (!uid) return { checking: false, allowed: false };
  if (state.uid !== uid) return { checking: true, allowed: false };
  return { checking: false, allowed: state.allowed };
}
