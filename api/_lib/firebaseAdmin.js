import { accountIsAnonymous, realAccountFromLookup } from './verifyAuth.js';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

// The one place in this app that needs a real Firebase service-account
// secret. Everywhere else (verifyAuth.js) gets by on the public web API key
// plus the Identity Toolkit REST API, but Firebase Cloud Messaging's send
// API has no equivalent public-key path -- sending a push genuinely
// requires privileged server credentials.
//
// Set FIREBASE_SERVICE_ACCOUNT in Vercel to the full JSON of a service
// account key, as one line: Firebase Console -> Project Settings -> Service
// Accounts -> Generate new private key. Until that's set, every function in
// this file throws, and every caller (see push.js) treats that as "push
// isn't configured yet" rather than a hard failure.
function adminApp() {
  if (getApps().length) return getApps()[0];
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!json) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set.');
  return initializeApp({ credential: cert(JSON.parse(json)) });
}

// Messaging loads lazily so Firestore-only routes (the streak routes) never load it.
export async function adminMessaging() {
  const { getMessaging } = await import('firebase-admin/messaging');
  return getMessaging(adminApp());
}

// The app's Storage bucket (VITE_FIREBASE_STORAGE_BUCKET, the same value
// the client uses), for removing a tip's photo with its tip. Loads lazily,
// like messaging. Null when no bucket is configured.
export async function adminBucket() {
  const name = process.env.VITE_FIREBASE_STORAGE_BUCKET;
  if (!name) return null;
  const { getStorage } = await import('firebase-admin/storage');
  return getStorage(adminApp()).bucket(name);
}

export function adminDb() {
  return getFirestore(adminApp());
}

// An account record's customAttributes (a JSON string) as an object.
function parseClaims(raw) {
  try {
    const out = raw ? JSON.parse(raw) : {};
    return out && typeof out === 'object' && !Array.isArray(out) ? out : {};
  } catch {
    return {};
  }
}

// Account records (creation time) for the createdAt backfill. firebase-admin's
// own Auth module is not used: it loads jwks-rsa, which require()s an ESM-only
// jose and crashes on Vercel's Node. The Identity Toolkit REST API gives the
// same data with the service account's access token.
export async function adminAuth() {
  const app = adminApp();
  const projectId = app.options.projectId || JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT).project_id;
  return {
    async getUsers(identifiers) {
      const { access_token: token } = await app.options.credential.getAccessToken();
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ localId: identifiers.map((x) => x.uid) }),
        // The backfill runs under a 60 s function limit; a hung lookup fails
        // this chunk (retried next call) instead of the whole job.
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Auth lookup failed (${r.status}).`);
      const body = await r.json();
      return {
        users: (body.users || []).map((u) => ({
          uid: u.localId,
          metadata: { creationTime: u.createdAt ? new Date(Number(u.createdAt)).toISOString() : undefined },
          // The verified phone number linked to the account, if any (the
          // referral bonus needs one, api/_lib/referralBonus.js).
          phoneNumber: u.phoneNumber || null,
          // Still a guest (no real sign-in linked): referral counts leave
          // these out (api/_lib/referralBonus.js anonymousUids).
          isAnonymous: accountIsAnonymous(u),
          // Verified email, phone or Google/Apple (the itinerary bonus
          // pays only these, api/_lib/itineraryBonus.js).
          realAccount: realAccountFromLookup(u),
          // The account's custom claims (customAttributes, a JSON string on
          // the record), {} when none. The Test tab claim is one
          // (api/test-access.js, owner, 2026-12-25).
          customClaims: parseClaims(u.customAttributes),
        })),
      };
    },
    // One account: { uid, phoneNumber } or null.
    async getUser(uid) {
      const { users } = await this.getUsers([{ uid }]);
      return users[0] || null;
    },
    // Deletes one sign-in (a guest deleting itself, api/account.js). An
    // account that is already gone counts as deleted.
    async deleteUser(uid) {
      const { access_token: token } = await app.options.credential.getAccessToken();
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ localId: uid }),
        signal: AbortSignal.timeout(10000),
      });
      if (r.ok) return true;
      const body = await r.json().catch(() => ({}));
      if (String(body?.error?.message || '').includes('USER_NOT_FOUND')) return true;
      throw new Error(`Auth delete failed (${r.status}).`);
    },
    // Signs one account out everywhere (api/sign-out-everywhere.js): the
    // same call firebase-admin's revokeRefreshTokens makes. validSince moves
    // to now (seconds), so every refresh token stops working and our API
    // refuses ID tokens issued before it (verifyAuth.js tokenRevoked).
    // Firestore and Storage still accept an unexpired ID token for up to an
    // hour. Returns the validSince it set.
    async revokeRefreshTokens(uid, nowMs = Date.now()) {
      const validSince = Math.floor(nowMs / 1000);
      const { access_token: token } = await app.options.credential.getAccessToken();
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ localId: uid, validSince: String(validSince) }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Auth revoke failed (${r.status}).`);
      return validSince;
    },
    // Ejects one account (docs/moderation.md): disabled, so it can't sign
    // in or refresh, the same call firebase-admin's updateUser({ disabled })
    // makes. validSince moves to now too, so our API refuses its current ID
    // token; Firestore may accept that token until it expires (an hour).
    async disableUser(uid, nowMs = Date.now()) {
      const { access_token: token } = await app.options.credential.getAccessToken();
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ localId: uid, disableUser: true, validSince: String(Math.floor(nowMs / 1000)) }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Auth disable failed (${r.status}).`);
      return true;
    },
    // Replaces one account's custom claims, the same call firebase-admin's
    // setCustomUserClaims makes (callers merge first; {} clears them). They
    // reach the account's ID token on its next refresh (api/test-access.js,
    // owner, 2026-12-25).
    async setCustomUserClaims(uid, claims) {
      const { access_token: token } = await app.options.credential.getAccessToken();
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify(claims || {}) }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw new Error(`Auth claims update failed (${r.status}).`);
      return true;
    },
  };
}

// A message a route can hand back instead of crashing when the secret is
// missing (adminApp throws exactly this).
export const SERVICE_ACCOUNT_MISSING = 'FIREBASE_SERVICE_ACCOUNT is not set';
