import { NextResponse, type NextRequest } from 'next/server';
import { FALLBACK_COOKIE, FALLBACK_UID, SESSION_COOKIE, authConfigProblem, cookieOptions, fallbackConfigProblem, loginBlocked, passwordFallbackOn, passwordMatches, recordLoginFailure, recordLoginSuccess, signSession } from '@/lib/auth';
import { dashboardAccess } from '@/lib/admins';
import { verifyFirebaseIdToken } from '@/lib/firebaseIdToken';
import { finishTotp, signInWithLink, type LinkResult } from '@/lib/identityToolkit';

// POST, one of:
//   { email, oobCode }                        the sign-in link came back
//   { mfaPendingCredential, mfaEnrollmentId, code }  the TOTP step after it
//   { idToken }                               a fresh Firebase ID token
//   { token }                                 the old shared password, only
//     while DASHBOARD_PASSWORD_FALLBACK=1 (emergency only, logged, bannered)
// The server gets or takes an ID token, verifies it (signature, project,
// fresh sign-in; lib/firebaseIdToken.ts), checks the allowlist and, with
// DASHBOARD_REQUIRE_MFA=1, the second factor (lib/admins.ts), then sets the
// session cookie for that account. Failures count per IP (lib/auth.ts): 5
// in 15 minutes means a 15-minute wait, 10 in an hour locks it for an hour.
// A refusal never says whether an address has an account.

const REFUSED = "That sign-in didn't work. Ask for a new link and try again.";
const MESSAGES: Record<string, string> = {
  'not-allowed': "This account can't open the dashboard.",
  'not-verified': "This account can't open the dashboard.",
  provider: "This account can't open the dashboard.",
  'mfa-required': 'This dashboard needs two-step verification. Turn it on for your account, then sign in again.',
};

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const configProblem = authConfigProblem();
  if (configProblem) return NextResponse.json({ error: configProblem }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  // Every try counts as a failure up front, with no await between the check
  // and the count, so parallel tries can't all pass the check while their
  // tokens are being verified; a successful sign-in clears the count.
  const block = loginBlocked(ip);
  if (block) {
    const error = block.reason === 'locked' ? 'Too many failed attempts. Try again in an hour.' : 'Too many failed attempts. Wait 15 minutes.';
    return NextResponse.json({ error }, { status: 429, headers: { 'Retry-After': String(Math.ceil(block.retryAfterMs / 1000)) } });
  }
  recordLoginFailure(ip);
  const fail = (error = REFUSED, status = 401) => NextResponse.json({ error }, { status });
  // The dashboard's own address, for a Web API key with website restrictions.
  const opts = { referer: `${req.nextUrl.origin}/` };
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

  if (typeof body?.token === 'string') {
    if (!passwordFallbackOn()) return fail();
    const problem = fallbackConfigProblem();
    if (problem) return NextResponse.json({ error: problem }, { status: 503 });
    if (!passwordMatches(body.token)) return fail('Wrong password.');
    recordLoginSuccess(ip);
    console.warn(JSON.stringify({ type: 'dashboard_password_fallback_login', ip, at: new Date().toISOString() }));
    const res = NextResponse.json({ success: true, fallback: true });
    res.cookies.set(SESSION_COOKIE, await signSession({ uid: FALLBACK_UID, email: '', fallback: true }), cookieOptions());
    // Not a secret: only tells the page to show the fallback banner.
    res.cookies.set(FALLBACK_COOKIE, '1', { ...cookieOptions(), httpOnly: false });
    return res;
  }

  let result: LinkResult;
  if (str(body?.idToken)) result = { kind: 'token', idToken: str(body.idToken) };
  else if (str(body?.email) && str(body?.oobCode)) result = await signInWithLink(str(body.email), str(body.oobCode), opts);
  else if (str(body?.mfaPendingCredential) && str(body?.mfaEnrollmentId) && /^\d{6}$/.test(str(body?.code))) result = await finishTotp(str(body.mfaPendingCredential), str(body.mfaEnrollmentId), str(body.code), opts);
  else return fail();

  if (result.kind === 'mfa') {
    const totp = result.enrollments.filter((e) => e.totp && e.id);
    if (!totp.length) return fail('This account uses a kind of two-step verification the dashboard does not support. Use an authenticator app (TOTP).');
    // The link worked; the code comes next (and counts as its own try).
    return NextResponse.json({ mfa: 'totp', mfaPendingCredential: result.mfaPendingCredential, mfaEnrollmentId: totp[0].id }, { status: 200 });
  }
  if (result.kind === 'error') {
    // The error code only (e.g. INVALID_OOB_CODE, or a key restriction
    // refusing this domain), never the email or code.
    console.warn(JSON.stringify({ type: 'dashboard_login_refused', code: result.code }));
  }
  if (result.kind === 'error') return fail(result.code === 'INVALID_MFA_PENDING_CREDENTIAL' || result.code.startsWith('INVALID_CODE') || result.code === 'INVALID_VERIFICATION_CODE' ? "That code didn't work. Check your authenticator app and try again." : REFUSED);

  const claims = await verifyFirebaseIdToken(result.idToken);
  if (!claims) return fail();
  const access = dashboardAccess(claims);
  if (!access.ok) return fail(MESSAGES[access.reason] || REFUSED, 403);
  recordLoginSuccess(ip);
  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, await signSession({ uid: access.uid, email: access.email }), cookieOptions());
  res.cookies.set(FALLBACK_COOKIE, '', { ...cookieOptions(0), httpOnly: false });
  return res;
}
