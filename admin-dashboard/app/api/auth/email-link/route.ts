import { NextResponse, type NextRequest } from 'next/server';
import { authConfigProblem, loginBlocked, recordLoginFailure } from '@/lib/auth';
import { emailMayRequestLink } from '@/lib/admins';
import { sendSignInLink } from '@/lib/identityToolkit';

// POST { email } -> mails a sign-in link to a listed address (lib/admins.ts).
// The answer is the same whether or not the address is listed or has an
// account. Every request counts toward the per-IP limit (lib/auth.ts), so
// this can't be used to flood an inbox or probe the list.
export const SENT = { sent: true, message: 'If that address can open the dashboard, a sign-in link is on its way. It works once, for a short time.' };

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const configProblem = authConfigProblem();
  if (configProblem) return NextResponse.json({ error: configProblem }, { status: 503 });
  const block = loginBlocked(ip);
  if (block) {
    const error = block.reason === 'locked' ? 'Too many tries. Try again in an hour.' : 'Too many tries. Wait 15 minutes.';
    return NextResponse.json({ error }, { status: 429, headers: { 'Retry-After': String(Math.ceil(block.retryAfterMs / 1000)) } });
  }
  recordLoginFailure(ip);
  const body = await req.json().catch(() => ({}));
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Enter your email address.' }, { status: 400 });
  if (emailMayRequestLink(email)) {
    const continueUrl = new URL('/login/finish', req.nextUrl.origin).toString();
    const ok = await sendSignInLink(email, continueUrl, { apiKey: process.env.FIREBASE_WEB_API_KEY! });
    if (!ok) console.warn(JSON.stringify({ type: 'dashboard_link_send_failed' }));
  }
  return NextResponse.json(SENT);
}
