// Verifies a Firebase ID token server-side without needing the
// firebase-admin SDK (which would need its own service-account secret this
// project doesn't have set up). The Identity Toolkit REST API can validate
// a token and return its account record using the same public Web API key
// the client already uses -- that key identifies the Firebase project, it
// isn't a secret, so this needs no new env var.
//
// Returns { uid, email, emailVerified, createdAtMs, signInProvider,
// isAnonymous, realAccount } or null if the token is missing/invalid, or
// was revoked (tokenRevoked: issued before the account's validSince).
//
// Guest accounts (iPhone app, signed in anonymously until sign-up links
// them): `isAnonymous` comes from the account record this lookup returns,
// not the token, so it is the account's state right now -- a guest that
// just linked an email counts as linked even on a token minted before.
// `signInProvider` is the token's own firebase.sign_in_provider claim
// ('anonymous', 'password', 'google.com'), the same value firestore.rules
// reads. Decoding the claim without checking the signature is safe only
// because the lookup above already accepted the token.
function tokenClaims(idToken) {
  try {
    return JSON.parse(Buffer.from(String(idToken).split('.')[1] || '', 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function tokenSignInProvider(idToken) {
  const p = tokenClaims(idToken)?.firebase?.sign_in_provider;
  return typeof p === 'string' ? p : null;
}

// Revoked sessions (security audit attack 15, 2026-12-18). "Sign out of all
// devices" and a password change (api/sign-out-everywhere.js) move the
// account's validSince (seconds) to now, which stops every refresh token,
// but an ID token minted before keeps passing Identity Toolkit's lookup
// until it expires (up to an hour). Our API refuses it right away: a token
// issued (iat, seconds) before the account's validSince is revoked. With a
// validSince on the record and no readable iat, it's refused too. No
// validSince (never revoked): nothing to compare, as before.
export function tokenRevoked(idToken, account) {
  const validSince = Number(account?.validSince);
  if (account?.validSince == null || !Number.isFinite(validSince)) return false;
  const iat = Number(tokenClaims(idToken)?.iat);
  if (!Number.isFinite(iat)) return true;
  return iat < validSince;
}

// Linked to a real sign-in: a provider on the record (password, Google,
// phone) or a password. An email or phone number alone proves nothing: an
// anonymous account can set an email (verifyBeforeUpdateEmail) without
// linking anything.
export function accountIsAnonymous(account) {
  const linked = (Array.isArray(account?.providerUserInfo) && account.providerUserInfo.length > 0) || !!account?.passwordHash;
  return !linked;
}

// A real account (item 19, itinerary points, 2026-12-18): linked, and with
// something that costs a farmer more than a throwaway email: a verified
// email, a phone number, or a Google or Apple sign-in. From the Identity
// Toolkit account record (this lookup, or firebaseAdmin.js adminAuth).
const REAL_PROVIDERS = new Set(['phone', 'google.com', 'apple.com']);
export function realAccountFromLookup(account) {
  if (!account || accountIsAnonymous(account)) return false;
  if (account.emailVerified === true || !!account.phoneNumber) return true;
  return (Array.isArray(account.providerUserInfo) ? account.providerUserInfo : []).some((p) => REAL_PROVIDERS.has(p?.providerId));
}

// Why points are held (itinerary bonuses, the first itinerary bonus,
// check-ins): 'guest' (no sign-in linked) or 'unverified' (linked, but no
// verified email, phone or Google/Apple). null: paid.
export const holdReasonFor = ({ guest, real }) => (guest ? 'guest' : real ? null : 'unverified');

export async function verifyIdToken(req) {
  const auth = req.headers.authorization || '';
  const idToken = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const apiKey = process.env.VITE_FIREBASE_API_KEY;
  if (!idToken || !apiKey) return null;

  try {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
      method: 'POST',
      // A hung Identity Toolkit call would otherwise hold every signed-in
      // request until the function itself times out; a timeout reads as
      // signed out (null) like any other failure.
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!r.ok) return null;
    const data = await r.json();
    const account = data.users?.[0];
    if (!account) return null;
    if (tokenRevoked(idToken, account)) return null;
    const isAnonymous = accountIsAnonymous(account);
    return {
      uid: account.localId,
      email: account.email || '',
      emailVerified: !!account.emailVerified,
      // When the account was made (ms), for "new account" limits.
      createdAtMs: Number.isFinite(Number(account.createdAt)) ? Number(account.createdAt) : null,
      signInProvider: tokenSignInProvider(idToken) || (isAnonymous ? 'anonymous' : null),
      isAnonymous,
      // Verified email, phone or Google/Apple (realAccountFromLookup).
      realAccount: realAccountFromLookup(account),
    };
  } catch {
    return null;
  }
}

// Guests (owner, 2026-12-03): until sign-up links the account, a guest earns
// no points and is never on a leaderboard or in public content. Endpoints
// that pay points, write the boards or publish something call this right
// after the sign-in check; it sends the 403 itself and returns true.
// (A guest's verified check-in is the one exception: verify-checkin holds
// its points for api/release-guest-payouts.js instead.)
export const GUEST_REFUSED = { error: 'Sign up first.', code: 'guest' };
export function refuseGuest(account, res) {
  if (account?.isAnonymous !== true) return false;
  res.status(403).json(GUEST_REFUSED);
  return true;
}

// Real accounts only, on every point route (D6, 2026-12-31). A scripted
// account (any made-up email, never verified) earns nothing: no photo,
// community photo, mission, quiz or place bonus (refuseUnverified sends a
// 403 before any work), and trivia and streak days play and count but pay
// 0 (paysPoints). Check-ins and itinerary bonuses keep their own hold
// (holdReasonFor), paid once the email is verified. Real: a verified email,
// a phone number, or a Google or Apple sign-in (realAccountFromLookup).
export const paysPoints = (account) => !!account && account.isAnonymous !== true && account.realAccount === true;
export const UNVERIFIED_REFUSED = { error: 'Verify your email to earn points.', code: 'unverified' };
export function refuseUnverified(account, res) {
  if (paysPoints(account)) return false;
  res.status(403).json(UNVERIFIED_REFUSED);
  return true;
}
