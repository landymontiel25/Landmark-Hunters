import { NextResponse } from 'next/server';
import { passwordFallbackOn } from '@/lib/auth';

// GET -> which sign-in forms /login shows: the email link always, the
// emergency password only while DASHBOARD_PASSWORD_FALLBACK=1.
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ passwordFallback: passwordFallbackOn() });
}
