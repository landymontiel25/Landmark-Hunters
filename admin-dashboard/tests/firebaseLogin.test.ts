import { describe, it, expect } from 'vitest';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { verifyFirebaseIdToken } from '@/lib/firebaseIdToken';
import { dashboardAccess, dashboardEmails, emailMayRequestLink } from '@/lib/admins';

const PROJECT = 'lh-test';
const NOW = 1_800_000_000_000;
const nowSec = NOW / 1000;

const { privateKey, publicKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const keys = createLocalJWKSet({ keys: [jwk] });
const other = await generateKeyPair('RS256');

async function idToken(claims: Record<string, unknown> = {}, { key = privateKey, iss = `https://securetoken.google.com/${PROJECT}`, aud = PROJECT, iat = nowSec - 60, exp = nowSec + 3000 } = {}) {
  return new SignJWT({ email: 'owner@example.com', email_verified: true, auth_time: nowSec - 60, firebase: { sign_in_provider: 'password' }, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(iss)
    .setAudience(aud)
    .setSubject('uid-1')
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(key);
}
const verify = (t: unknown) => verifyFirebaseIdToken(t, { project: PROJECT, keys, now: NOW });

describe('Firebase ID token check (as the Admin SDK verifyIdToken does)', () => {
  it('accepts a token Google signed for this project, freshly signed in', async () => {
    expect(await verify(await idToken())).toMatchObject({ sub: 'uid-1', email: 'owner@example.com' });
  });

  it('refuses another key, project or issuer, an expired token, and junk', async () => {
    expect(await verify(await idToken({}, { key: other.privateKey }))).toBeNull();
    expect(await verify(await idToken({}, { aud: 'someone-else' }))).toBeNull();
    expect(await verify(await idToken({}, { iss: 'https://securetoken.google.com/someone-else' }))).toBeNull();
    expect(await verify(await idToken({}, { iat: nowSec - 7200, exp: nowSec - 3600 }))).toBeNull();
    for (const junk of ['', 'a.b.c', null, 42]) expect(await verify(junk)).toBeNull();
  });

  it('refuses a sign-in older than 10 minutes (a copied ID token is no good later)', async () => {
    expect(await verify(await idToken({ auth_time: nowSec - 11 * 60 }))).toBeNull();
    expect(await verify(await idToken({ auth_time: undefined }))).toBeNull();
  });
});

describe('who may open the dashboard (server allowlist)', () => {
  const claims = (over: Record<string, unknown> = {}) => ({ sub: 'uid-1', email: 'landymontiel25@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...over });

  it('the owner list is the app admin list, plus DASHBOARD_ADMIN_EMAILS', () => {
    expect(dashboardEmails({})).toEqual(['landymontiel25@gmail.com']);
    expect(dashboardEmails({ DASHBOARD_ADMIN_EMAILS: ' Helper@Example.com ,' })).toEqual(['landymontiel25@gmail.com', 'helper@example.com']);
    expect(emailMayRequestLink('LandyMontiel25@gmail.com', {})).toBe(true);
    expect(emailMayRequestLink('someone@example.com', {})).toBe(false);
  });

  it('a listed, verified, real sign-in gets in', () => {
    expect(dashboardAccess(claims(), {})).toEqual({ ok: true, uid: 'uid-1', email: 'landymontiel25@gmail.com', mfa: false });
  });

  it('the dashboardAdmin claim also lets a verified account in', () => {
    expect(dashboardAccess(claims({ email: 'helper@example.com', dashboardAdmin: true }), {}).ok).toBe(true);
  });

  it('refuses anyone else, an unverified email, a guest and a server-minted custom token', () => {
    expect(dashboardAccess(claims({ email: 'someone@example.com' }), {})).toEqual({ ok: false, reason: 'not-allowed' });
    expect(dashboardAccess(claims({ email_verified: false }), {})).toEqual({ ok: false, reason: 'not-verified' });
    expect(dashboardAccess(claims({ firebase: { sign_in_provider: 'anonymous' } }), {})).toEqual({ ok: false, reason: 'provider' });
    expect(dashboardAccess(claims({ firebase: { sign_in_provider: 'custom' }, dashboardAdmin: true }), {})).toEqual({ ok: false, reason: 'provider' });
  });

  it('DASHBOARD_REQUIRE_MFA=1 demands a second factor on the sign-in', () => {
    const env = { DASHBOARD_REQUIRE_MFA: '1' };
    expect(dashboardAccess(claims(), env)).toEqual({ ok: false, reason: 'mfa-required' });
    expect(dashboardAccess(claims({ firebase: { sign_in_provider: 'emailLink', sign_in_second_factor: 'totp' } }), env)).toMatchObject({ ok: true, mfa: true });
  });
});
