import type { IdTokenClaims } from './firebaseIdToken';

// Who may open the dashboard, checked on the server at every sign-in
// (app/api/auth/login/route.ts). The same owner list as the app's
// ADMIN_EMAILS (src/lib/admins.js; api/dashboardAdmins.test.js in the app
// fails if the two drift). Anyone else is added one of two ways, never by
// committing an address:
//   - DASHBOARD_ADMIN_EMAILS in this Vercel project (comma-separated), or
//   - the custom claim dashboardAdmin: true on their Firebase account
//     (Admin SDK setCustomUserClaims; only the service-account key can set it).
// Either way the account's email must be verified, and it must be a real
// sign-in (not anonymous, not a server-minted custom token).
export const DASHBOARD_OWNER_EMAILS = ['landymontiel25@gmail.com'];
export const DASHBOARD_ADMINS_ENV = 'DASHBOARD_ADMIN_EMAILS';
export const DASHBOARD_CLAIM = 'dashboardAdmin';

const clean = (email: unknown) => String(email || '').trim().toLowerCase();

export function dashboardEmails(env: Record<string, string | undefined> = process.env): string[] {
  const extra = String(env[DASHBOARD_ADMINS_ENV] || '')
    .split(',')
    .map(clean)
    .filter(Boolean);
  return [...new Set([...DASHBOARD_OWNER_EMAILS.map(clean), ...extra])];
}

/** May this email ask for a sign-in link? (A link is only ever mailed to a listed address.) */
export function emailMayRequestLink(email: unknown, env: Record<string, string | undefined> = process.env): boolean {
  const e = clean(email);
  return !!e && dashboardEmails(env).includes(e);
}

export type AccessDecision = { ok: true; uid: string; email: string; mfa: boolean } | { ok: false; reason: 'not-verified' | 'not-allowed' | 'provider' | 'mfa-required' };

/**
 * Decides from a verified ID token's claims (verifyFirebaseIdToken) whether
 * this person gets a dashboard session. `DASHBOARD_REQUIRE_MFA=1` also
 * demands a second factor on this sign-in (Firebase MFA, e.g. TOTP).
 */
export function dashboardAccess(claims: IdTokenClaims, env: Record<string, string | undefined> = process.env): AccessDecision {
  const provider = claims.firebase?.sign_in_provider || '';
  if (!provider || provider === 'anonymous' || provider === 'custom') return { ok: false, reason: 'provider' };
  if (claims.email_verified !== true || !claims.email) return { ok: false, reason: 'not-verified' };
  const email = clean(claims.email);
  if (!(dashboardEmails(env).includes(email) || claims[DASHBOARD_CLAIM] === true)) return { ok: false, reason: 'not-allowed' };
  const mfa = !!claims.firebase?.sign_in_second_factor;
  if (env.DASHBOARD_REQUIRE_MFA === '1' && !mfa) return { ok: false, reason: 'mfa-required' };
  return { ok: true, uid: String(claims.sub), email, mfa };
}
