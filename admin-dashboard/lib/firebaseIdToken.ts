import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

// Checks a Firebase Auth ID token on the server the way the Admin SDK's
// verifyIdToken does: RS256, signed by one of Google's published
// securetoken keys, issuer https://securetoken.google.com/<project>,
// audience <project>, not expired, issued and signed in in the past, a
// non-empty uid. Done with jose (already a dependency) rather than
// firebase-admin, the same choice as the app's api/_lib/verifyAuth.js.
//
// Login also asks for a fresh sign-in: the token's auth_time must be at
// most MAX_AUTH_AGE_SECONDS old, so an ID token copied from somewhere
// (they live an hour, and refresh keeps auth_time) can't be swapped for a
// dashboard session later.

export const SECURETOKEN_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
export const DEFAULT_PROJECT_ID = 'landmark-hunters-284ab';
export const MAX_AUTH_AGE_SECONDS = 10 * 60;

let remoteKeys: JWTVerifyGetKey | null = null;
const googleKeys = () => (remoteKeys ||= createRemoteJWKSet(new URL(SECURETOKEN_JWKS_URL)));

export const projectId = (env: Record<string, string | undefined> = process.env) => (env.FIREBASE_PROJECT_ID || '').trim() || DEFAULT_PROJECT_ID;

export type IdTokenClaims = JWTPayload & {
  email?: string;
  email_verified?: boolean;
  auth_time?: number;
  dashboardAdmin?: boolean;
  firebase?: { sign_in_provider?: string; sign_in_second_factor?: string };
};

/** The token's claims when it is a valid, freshly signed-in Firebase ID token for this project, else null. */
export async function verifyFirebaseIdToken(
  token: unknown,
  { project = projectId(), keys = googleKeys(), now = Date.now(), maxAuthAgeSeconds = MAX_AUTH_AGE_SECONDS }: { project?: string; keys?: JWTVerifyGetKey; now?: number; maxAuthAgeSeconds?: number } = {}
): Promise<IdTokenClaims | null> {
  if (typeof token !== 'string' || !token) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ['RS256'],
      issuer: `https://securetoken.google.com/${project}`,
      audience: project,
      currentDate: new Date(now),
    });
    const claims = payload as IdTokenClaims;
    const nowSec = Math.floor(now / 1000);
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) return null;
    if (typeof claims.iat !== 'number' || claims.iat > nowSec + 60) return null;
    if (typeof claims.auth_time !== 'number' || claims.auth_time > nowSec + 60) return null;
    if (nowSec - claims.auth_time > maxAuthAgeSeconds) return null;
    return claims;
  } catch {
    return null;
  }
}
