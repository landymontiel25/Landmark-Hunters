import { readFileSync } from 'node:fs';
import { SignedDataVerifier, Environment, VerificationException, VerificationStatus } from '@apple/app-store-server-library';

// Checks App Store signed data (StoreKit 2 transactions from the phone, and
// App Store Server Notifications V2) with Apple's own library
// (@apple/app-store-server-library, SignedDataVerifier): the x5c chain in
// the JWS header must lead to one of Apple's root certificates committed in
// api/_lib/appleRoots/ (README there), the signature must check out, and the
// bundle id (and, in Production, the app's Apple id) must be ours.
//
// Env (docs/storekit-server.md):
//   APPLE_BUNDLE_ID  default com.landmarkhunters.app (capacitor.config.json appId)
//   APPLE_APP_ID     the app's numeric Apple ID from App Store Connect;
//                    required for Production data, not for Sandbox
//
// Online checks (OCSP revocation, dates checked against now) are off: the
// chain is checked as of the data's own signedDate, so an old transaction
// sent on a restore still verifies, and a check makes no outside call.

export const DEFAULT_BUNDLE_ID = 'com.landmarkhunters.app';
const ROOT_FILES = ['AppleRootCA-G3.cer', 'AppleRootCA-G2.cer'];

let rootsOverride = null;
const cache = new Map();

// Tests only: verify against a locally made test root instead of Apple's.
export function setAppleRootsForTests(roots) {
  rootsOverride = roots;
  cache.clear();
}

export function appleRoots() {
  if (rootsOverride) return rootsOverride;
  return ROOT_FILES.map((f) => readFileSync(new URL(`./appleRoots/${f}`, import.meta.url)));
}

export function storeConfig(env = process.env) {
  const bundleId = String(env.APPLE_BUNDLE_ID || '').trim() || DEFAULT_BUNDLE_ID;
  const n = Number(String(env.APPLE_APP_ID || '').trim());
  return { bundleId, appAppleId: Number.isInteger(n) && n > 0 ? n : undefined };
}

// The verifier for one environment. Only Sandbox and Production: Xcode and
// LocalTesting data isn't signed by Apple, and the library skips the
// signature check for them, so they are never accepted.
export class StoreConfigError extends Error {}
export function verifierFor(environment, env = process.env) {
  const { bundleId, appAppleId } = storeConfig(env);
  const key = `${environment}|${bundleId}|${appAppleId ?? ''}`;
  if (cache.has(key)) return cache.get(key);
  if (environment !== Environment.SANDBOX && environment !== Environment.PRODUCTION) {
    throw new VerificationException(VerificationStatus.INVALID_ENVIRONMENT);
  }
  if (environment === Environment.PRODUCTION && appAppleId === undefined) {
    throw new StoreConfigError('APPLE_APP_ID is not set, so App Store purchases cannot be checked.');
  }
  const verifier = new SignedDataVerifier(appleRoots(), false, environment, bundleId, appAppleId);
  cache.set(key, verifier);
  return verifier;
}

// The environment a JWS says it's from, read before it is verified only to
// pick the verifier; the verifier then checks it.
function unverifiedPayload(jws) {
  try {
    const p = String(jws).split('.')[1];
    return JSON.parse(Buffer.from(p || '', 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export const isJws = (s) => typeof s === 'string' && s.length > 0 && s.length <= 20000 && s.split('.').length === 3;

export async function verifyTransaction(jws, env = process.env) {
  if (!isJws(jws)) throw new VerificationException(VerificationStatus.VERIFICATION_FAILURE);
  const environment = unverifiedPayload(jws)?.environment;
  return verifierFor(environment, env).verifyAndDecodeTransaction(jws);
}

export async function verifyRenewalInfo(jws, env = process.env) {
  if (!isJws(jws)) throw new VerificationException(VerificationStatus.VERIFICATION_FAILURE);
  const environment = unverifiedPayload(jws)?.environment;
  return verifierFor(environment, env).verifyAndDecodeRenewalInfo(jws);
}

export async function verifyNotification(signedPayload, env = process.env) {
  if (typeof signedPayload !== 'string' || signedPayload.length > 200000 || signedPayload.split('.').length !== 3) {
    throw new VerificationException(VerificationStatus.VERIFICATION_FAILURE);
  }
  const p = unverifiedPayload(signedPayload);
  const environment = p?.data?.environment ?? p?.summary?.environment ?? p?.appData?.environment;
  return verifierFor(environment, env).verifyAndDecodeNotification(signedPayload);
}

export { VerificationException, VerificationStatus, Environment };
