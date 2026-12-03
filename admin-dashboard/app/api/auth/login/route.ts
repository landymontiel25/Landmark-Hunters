import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, authConfigProblem, cookieOptions, loginBlocked, passwordMatches, recordLoginFailure, recordLoginSuccess, signSession } from '@/lib/auth';

// POST { token } -> sets the session cookie when it matches ADMIN_SECRET_TOKEN.
// Wrong passwords count per IP (lib/auth.ts, per server instance): 5 in 15
// minutes means a 15-minute wait, 10 in an hour locks the IP for an hour.
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const configProblem = authConfigProblem();
  if (configProblem) return NextResponse.json({ error: configProblem }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  // Check, compare and record with no await in between, so parallel requests
  // can't all pass the check before any failure is recorded.
  const block = loginBlocked(ip);
  if (block) {
    const error = block.reason === 'locked' ? 'Too many failed attempts. Try again in an hour.' : 'Too many failed attempts. Wait 15 minutes.';
    return NextResponse.json({ error }, { status: 429, headers: { 'Retry-After': String(Math.ceil(block.retryAfterMs / 1000)) } });
  }
  if (!passwordMatches(body?.token)) {
    recordLoginFailure(ip);
    return NextResponse.json({ error: 'Wrong password.' }, { status: 401 });
  }
  recordLoginSuccess(ip);
  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, await signSession(), cookieOptions());
  return res;
}
