import { NextResponse } from 'next/server';
import { FALLBACK_COOKIE, SESSION_COOKIE, cookieOptions } from '@/lib/auth';

export async function POST() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(SESSION_COOKIE, '', cookieOptions(0));
  res.cookies.set(FALLBACK_COOKIE, '', { ...cookieOptions(0), httpOnly: false });
  return res;
}
