// Firebase Auth's REST API (Identity Toolkit), server side only, for the
// dashboard's email-link sign-in. No Firebase client SDK runs in the
// browser: the server mails the link, then trades the link's one-time code
// for an ID token, which login verifies like any other
// (lib/firebaseIdToken.ts). Needs the project's Web API key
// (FIREBASE_WEB_API_KEY, the same public key the app ships as
// VITE_FIREBASE_API_KEY).

const BASE = 'https://identitytoolkit.googleapis.com';
type Fetch = typeof fetch;

export type LinkResult =
  | { kind: 'token'; idToken: string }
  | { kind: 'mfa'; mfaPendingCredential: string; enrollments: { id: string; totp: boolean; label: string }[] }
  | { kind: 'error'; code: string };

async function post(path: string, body: unknown, apiKey: string, fetchImpl: Fetch) {
  const r = await fetchImpl(`${BASE}${path}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, data };
}

const errorCode = (data: { error?: { message?: string } }) => String(data?.error?.message || 'UNKNOWN').split(' ')[0];

/** Mails a sign-in link that comes back to `continueUrl`. */
export async function sendSignInLink(email: string, continueUrl: string, { apiKey, fetchImpl = fetch }: { apiKey: string; fetchImpl?: Fetch }): Promise<boolean> {
  try {
    const { ok } = await post('/v1/accounts:sendOobCode', { requestType: 'EMAIL_SIGNIN', email, continueUrl, canHandleCodeInApp: true }, apiKey, fetchImpl);
    return ok;
  } catch {
    return false;
  }
}

/** Trades the link's oobCode for an ID token, or the second step when the account has MFA. */
export async function signInWithLink(email: string, oobCode: string, { apiKey, fetchImpl = fetch }: { apiKey: string; fetchImpl?: Fetch }): Promise<LinkResult> {
  try {
    const { ok, data } = await post('/v1/accounts:signInWithEmailLink', { email, oobCode }, apiKey, fetchImpl);
    if (!ok) return { kind: 'error', code: errorCode(data) };
    if (data.mfaPendingCredential) {
      const enrollments = (Array.isArray(data.mfaInfo) ? data.mfaInfo : []).map((m: { mfaEnrollmentId?: string; totpInfo?: unknown; displayName?: string }) => ({
        id: String(m.mfaEnrollmentId || ''),
        totp: !!m.totpInfo,
        label: String(m.displayName || ''),
      }));
      return { kind: 'mfa', mfaPendingCredential: String(data.mfaPendingCredential), enrollments };
    }
    if (typeof data.idToken === 'string') return { kind: 'token', idToken: data.idToken };
    return { kind: 'error', code: 'NO_TOKEN' };
  } catch {
    return { kind: 'error', code: 'NETWORK' };
  }
}

/** Finishes an MFA sign-in with a TOTP code from the authenticator app. */
export async function finishTotp(mfaPendingCredential: string, mfaEnrollmentId: string, code: string, { apiKey, fetchImpl = fetch }: { apiKey: string; fetchImpl?: Fetch }): Promise<LinkResult> {
  try {
    const { ok, data } = await post('/v2/accounts/mfaSignIn:finalize', { mfaPendingCredential, mfaEnrollmentId, totpVerificationInfo: { verificationCode: code } }, apiKey, fetchImpl);
    if (!ok) return { kind: 'error', code: errorCode(data) };
    if (typeof data.idToken === 'string') return { kind: 'token', idToken: data.idToken };
    return { kind: 'error', code: 'NO_TOKEN' };
  } catch {
    return { kind: 'error', code: 'NETWORK' };
  }
}
