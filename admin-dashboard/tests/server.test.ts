import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { _resetLoginLimits, SESSION_COOKIE, signSession } from '@/lib/auth';
import { forwardJob } from '@/lib/jobs';
import { importSPKI, jwtVerify } from 'jose';
import { createPublicKey, generateKeyPairSync } from 'node:crypto';
import { deadKeyProblem, keyFromEnv, parseServiceAccount } from '@/lib/firebaseAdmin';
import { _resetTokenCache, accessToken, decodeValue, readDoc, readLatest, saveReview } from '@/lib/firestoreServer';

// The ID token check itself is tested in tests/firebaseLogin.test.ts; here
// a token string stands for the claims it carries.
const TOKENS: Record<string, Record<string, unknown>> = {
  owner: { sub: 'owner-uid', email: 'landymontiel25@gmail.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } },
  stranger: { sub: 'x-uid', email: 'someone@example.com', email_verified: true, firebase: { sign_in_provider: 'google.com' } },
  unverified: { sub: 'u-uid', email: 'landymontiel25@gmail.com', email_verified: false, firebase: { sign_in_provider: 'password' } },
};
vi.mock('@/lib/firebaseIdToken', async (orig) => ({
  ...(await orig<typeof import('@/lib/firebaseIdToken')>()),
  verifyFirebaseIdToken: async (t: unknown) => (typeof t === 'string' && TOKENS[t]) || null,
}));
const WHO = { uid: 'owner-uid', email: 'landymontiel25@gmail.com' };

const realFetch = globalThis.fetch;
beforeEach(() => {
  delete process.env.ADMIN_SECRET_TOKEN;
  delete process.env.DASHBOARD_REQUIRE_MFA;
  delete process.env.DASHBOARD_PASSWORD_FALLBACK;
  process.env.JWT_SECRET = 'j'.repeat(40);
  process.env.FIREBASE_WEB_API_KEY = 'web-key';
  globalThis.fetch = realFetch;
  _resetLoginLimits();
});
const req = (path: string, body?: unknown, cookie?: string, ip = '9.9.9.9') =>
  new NextRequest(`http://localhost${path}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {}) } });
// Identity Toolkit (Firebase Auth REST), answered per path.
function identityToolkit(answers: Record<string, unknown>) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, body: JSON.parse(String(init?.body || '{}')) });
    const hit = Object.entries(answers).find(([path]) => u.includes(path));
    const out = hit ? hit[1] : { error: { message: 'NOT_FOUND' } };
    return new Response(JSON.stringify(out), { status: (out as { error?: unknown }).error ? 400 : 200 });
  }) as never;
  return calls;
}

describe('POST /api/auth/login (individual Firebase sign-in, no shared password)', () => {
  it('a listed, verified account gets an httpOnly, strict session cookie naming it', async () => {
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { idToken: 'owner' }));
    expect(res.status).toBe(200);
    const set = res.headers.get('set-cookie') || '';
    expect(set).toContain(`${SESSION_COOKIE}=`);
    expect(set.toLowerCase()).toContain('httponly');
    expect(set.toLowerCase()).toContain('samesite=strict');
    const jwt = set.split(`${SESSION_COOKIE}=`)[1].split(';')[0];
    expect(JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())).toMatchObject({ sub: 'owner-uid', email: 'landymontiel25@gmail.com' });
  });

  it('fallback off (the default): the old shared password signs nobody in, even when ADMIN_SECRET_TOKEN is set', async () => {
    process.env.ADMIN_SECRET_TOKEN = 'p'.repeat(32);
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { token: 'p'.repeat(32) }, undefined, '8.1.1.1'));
    expect(res.status).toBe(401);
    expect(res.headers.get('set-cookie')).toBeNull();
    const { GET } = await import('@/app/api/auth/options/route');
    expect(await (await GET()).json()).toEqual({ passwordFallback: false });
  });

  it('fallback on: the password signs in, logged, with a fallback-marked session and the banner cookie; turning it off ends that session', async () => {
    process.env.DASHBOARD_PASSWORD_FALLBACK = '1';
    process.env.ADMIN_SECRET_TOKEN = 'p'.repeat(32);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { POST } = await import('@/app/api/auth/login/route');
    const { GET } = await import('@/app/api/auth/options/route');
    expect(await (await GET()).json()).toEqual({ passwordFallback: true });
    expect((await POST(req('/api/auth/login', { token: 'wrong-password-xx' }, undefined, '8.1.2.1'))).status).toBe(401);
    const res = await POST(req('/api/auth/login', { token: 'p'.repeat(32) }, undefined, '8.1.2.2'));
    expect(res.status).toBe(200);
    const cookies = res.headers.getSetCookie();
    const session = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))!.split(';')[0].split('=')[1];
    expect(JSON.parse(Buffer.from(session.split('.')[1], 'base64url').toString())).toMatchObject({ fallback: true, sub: 'password-fallback' });
    const banner = cookies.find((c) => c.startsWith('lh_admin_fallback=1'))!;
    expect(banner.toLowerCase()).not.toContain('httponly');
    expect(warn.mock.calls.some((c) => String(c[0]).includes('dashboard_password_fallback_login'))).toBe(true);
    const { verifySession } = await import('@/lib/auth');
    expect(await verifySession(session)).toBe(true);
    delete process.env.DASHBOARD_PASSWORD_FALLBACK;
    expect(await verifySession(session)).toBe(false);
    warn.mockRestore();
  });

  it('fallback on but the password is unset or short: 503 with the reason', async () => {
    process.env.DASHBOARD_PASSWORD_FALLBACK = '1';
    process.env.ADMIN_SECRET_TOKEN = 'short';
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { token: 'short' }, undefined, '8.1.3.1'));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/ADMIN_SECRET_TOKEN must be at least 16/);
  });

  it('refuses a bad token, an account not on the list and an unverified email, with no cookie', async () => {
    const { POST } = await import('@/app/api/auth/login/route');
    for (const [idToken, code] of [['forged', 401], ['stranger', 403], ['unverified', 403]] as const) {
      const res = await POST(req('/api/auth/login', { idToken }, undefined, `8.2.0.${code}`));
      expect(res.status, idToken).toBe(code);
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  it('email link: trades the one-time code for an ID token on the server, then checks it', async () => {
    const calls = identityToolkit({ 'accounts:signInWithEmailLink': { idToken: 'owner' } });
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { email: 'landymontiel25@gmail.com', oobCode: 'oob-1' }, undefined, '8.3.1.1'));
    expect(res.status).toBe(200);
    expect(calls[0].url).toContain('key=web-key');
    expect(calls[0].body).toEqual({ email: 'landymontiel25@gmail.com', oobCode: 'oob-1' });
  });

  it('a used or expired link is refused', async () => {
    identityToolkit({ 'accounts:signInWithEmailLink': { error: { message: 'INVALID_OOB_CODE' } } });
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { email: 'landymontiel25@gmail.com', oobCode: 'old' }, undefined, '8.4.1.1'));
    expect(res.status).toBe(401);
  });

  it('two-step verification: the link answers with a TOTP step, the code finishes it', async () => {
    const calls = identityToolkit({
      'accounts:signInWithEmailLink': { mfaPendingCredential: 'pending', mfaInfo: [{ mfaEnrollmentId: 'enr-1', totpInfo: {} }] },
      'mfaSignIn:finalize': { idToken: 'owner' },
    });
    const { POST } = await import('@/app/api/auth/login/route');
    let res = await POST(req('/api/auth/login', { email: 'landymontiel25@gmail.com', oobCode: 'oob' }, undefined, '8.5.1.1'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ mfa: 'totp', mfaPendingCredential: 'pending', mfaEnrollmentId: 'enr-1' });
    expect(res.headers.get('set-cookie')).toBeNull();
    res = await POST(req('/api/auth/login', { mfaPendingCredential: 'pending', mfaEnrollmentId: 'enr-1', code: '123456' }, undefined, '8.5.1.1'));
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain(`${SESSION_COOKIE}=`);
    expect(calls[1].url).toContain('/v2/accounts/mfaSignIn:finalize');
    expect(calls[1].body).toEqual({ mfaPendingCredential: 'pending', mfaEnrollmentId: 'enr-1', totpVerificationInfo: { verificationCode: '123456' } });
  });

  it('DASHBOARD_REQUIRE_MFA=1 refuses a sign-in without a second factor', async () => {
    process.env.DASHBOARD_REQUIRE_MFA = '1';
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { idToken: 'owner' }, undefined, '8.6.1.1'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/two-step verification/);
  });

  it('429 after 5 failures from one IP, an hour lock after 10, 503 when unconfigured', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
      const { POST } = await import('@/app/api/auth/login/route');
      const wrong = () => POST(req('/api/auth/login', { idToken: 'forged' }, undefined, '6.6.6.6'));
      for (let i = 0; i < 5; i++) expect((await wrong()).status).toBe(401);
      let res = await wrong();
      expect(res.status).toBe(429);
      expect((await res.json()).error).toMatch(/wait 15 minutes/i);
      vi.setSystemTime(new Date('2026-12-03T10:15:00Z'));
      for (let i = 0; i < 5; i++) expect((await wrong()).status).toBe(401);
      res = await POST(req('/api/auth/login', { idToken: 'owner' }, undefined, '6.6.6.6'));
      expect(res.status).toBe(429);
      expect(res.headers.get('retry-after')).toBe('3600');
      vi.setSystemTime(new Date('2026-12-03T11:15:00Z'));
      expect((await POST(req('/api/auth/login', { idToken: 'owner' }, undefined, '6.6.6.6'))).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    delete process.env.JWT_SECRET;
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { idToken: 'owner' }, undefined, '2.2.2.2'));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/JWT_SECRET/);
  });

  it('a burst of parallel bad tries gets at most 5 (the rest 429)', async () => {
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await Promise.all(Array.from({ length: 30 }, () => POST(req('/api/auth/login', { idToken: 'forged' }, undefined, '7.7.7.7'))));
    const codes = res.map((r) => r.status);
    expect(codes.filter((c) => c === 401).length).toBeLessThanOrEqual(5);
    expect(codes.filter((c) => c !== 401).every((c) => c === 429)).toBe(true);
  });
});

describe('the Web API key', () => {
  it('without FIREBASE_WEB_API_KEY the committed public key is used, with the dashboard as Referer', async () => {
    delete process.env.FIREBASE_WEB_API_KEY;
    const { PUBLIC_WEB_API_KEY } = await import('@/lib/identityToolkit');
    expect(PUBLIC_WEB_API_KEY).toMatch(/^AIza[0-9A-Za-z_-]{35}$/);
    const calls = identityToolkit({ 'accounts:signInWithEmailLink': { idToken: 'owner' } });
    const seen: RequestInit[] = [];
    const wrapped = globalThis.fetch;
    globalThis.fetch = (async (u: string, init: RequestInit) => (seen.push(init), wrapped(u, init))) as never;
    const { POST } = await import('@/app/api/auth/login/route');
    const res = await POST(req('/api/auth/login', { email: 'landymontiel25@gmail.com', oobCode: 'oob' }, undefined, '8.7.1.1'));
    expect(res.status).toBe(200);
    expect(calls[0].url).toContain(`key=${PUBLIC_WEB_API_KEY}`);
    expect((seen[0].headers as Record<string, string>).Referer).toBe('http://localhost/');
  });
});

describe('POST /api/auth/email-link', () => {
  it('mails a link only to a listed address, and answers the same either way', async () => {
    const calls = identityToolkit({ 'accounts:sendOobCode': { email: 'x' } });
    const { POST, SENT } = await import('@/app/api/auth/email-link/route');
    const listed = await POST(req('/api/auth/email-link', { email: 'LandyMontiel25@gmail.com' }, undefined, '5.1.1.1'));
    const stranger = await POST(req('/api/auth/email-link', { email: 'someone@example.com' }, undefined, '5.1.1.2'));
    expect(await listed.json()).toEqual(SENT);
    expect(await stranger.json()).toEqual(SENT);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ requestType: 'EMAIL_SIGNIN', email: 'landymontiel25@gmail.com', continueUrl: 'http://localhost/login/finish', canHandleCodeInApp: true });
  });

  it('counts every request per IP, so it cannot flood an inbox', async () => {
    identityToolkit({ 'accounts:sendOobCode': { email: 'x' } });
    const { POST } = await import('@/app/api/auth/email-link/route');
    for (let i = 0; i < 5; i++) expect((await POST(req('/api/auth/email-link', { email: 'landymontiel25@gmail.com' }, undefined, '5.2.2.2'))).status).toBe(200);
    expect((await POST(req('/api/auth/email-link', { email: 'landymontiel25@gmail.com' }, undefined, '5.2.2.2'))).status).toBe(429);
  });
});

describe('POST /api/firestore-read', () => {
  const post = async (body: unknown, cookie?: string) => {
    const { POST } = await import('@/app/api/firestore-read/route');
    return POST(req('/api/firestore-read', body, cookie));
  };
  it('needs a session', async () => {
    expect((await post({ kind: 'ping' })).status).toBe(401);
  });
  it('rejects unknown collections and bad input before touching Firestore', async () => {
    process.env.FIRESTORE_ADMIN_KEY = JSON.stringify(TEST_ACCOUNT);
    const c = await signSession(WHO);
    expect((await post({ kind: 'latest', col: 'users', field: 'date', n: 5 }, c)).status).toBe(400);
    expect((await post({ kind: 'latest', col: 'growth_metrics', field: 'a/b', n: 5 }, c)).status).toBe(400);
    expect((await post({ kind: 'doc', col: 'app_metrics', id: '../x' }, c)).status).toBe(400);
    expect((await post({ kind: 'review', id: 'a', status: 'deleted' }, c)).status).toBe(400);
    expect((await post({ nope: 1 }, c)).status).toBe(400);
  });
  it('answers 503 and says what is missing when no key is configured', async () => {
    delete process.env.FIRESTORE_ADMIN_KEY;
    const res = await post({ kind: 'ping' }, await signSession(WHO));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toContain('No service-account key found');
  });
});

describe('Firestore over REST with the service account', () => {
  const doc = (id: string, fields: Record<string, unknown>) => ({ name: `projects/p/databases/(default)/documents/growth_metrics/${id}`, fields });
  const router = (calls: { url: string; init?: RequestInit }[] = []) =>
    (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url === 'https://oauth2.googleapis.com/token') return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
      if (url.endsWith(':runQuery')) return new Response(JSON.stringify([{ document: doc('2026-10-02', { active_users: { integerValue: '2' } }) }, { document: doc('2026-10-01', { active_users: { integerValue: '1' }, at: { timestampValue: '2026-10-01T00:00:00Z' } }) }]), { status: 200 });
      if (url.includes('/app_metrics/missing')) return new Response('{}', { status: 404 });
      if (init?.method === 'PATCH') return new Response('{}', { status: 200 });
      return new Response(JSON.stringify(doc('latest', { users: { integerValue: '7' } })), { status: 200 });
    }) as never;
  beforeEach(() => _resetTokenCache());

  it('exchanges a signed JWT for an access token (verifiable with the key) and caches it', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const f = router(calls);
    expect(await accessToken(TEST_ACCOUNT, f)).toBe('tok');
    await accessToken(TEST_ACCOUNT, f);
    expect(calls.filter((c) => c.url.includes('oauth2')).length).toBe(1);
    const form = new URLSearchParams(String((calls[0].init as RequestInit).body));
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    const pub = await importSPKI(createPublicKey(TEST_PEM).export({ type: 'spki', format: 'pem' }) as string, 'RS256');
    const { payload } = await jwtVerify(form.get('assertion')!, pub, { audience: 'https://oauth2.googleapis.com/token', issuer: TEST_ACCOUNT.client_email });
    expect(payload.scope).toBe('https://www.googleapis.com/auth/datastore');
  });
  it('explains a refused key', async () => {
    const f = (async () => new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }), { status: 400 })) as never;
    await expect(accessToken(TEST_ACCOUNT, f)).rejects.toThrow(/Google refused the service-account key \(invalid_grant: Invalid JWT Signature/);
  });
  it('reads the latest docs oldest first, decodes types, and handles missing docs', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const f = router(calls);
    const rows = await readLatest('growth_metrics', 'date', 2, TEST_ACCOUNT, f);
    expect(rows.map((r) => r.id)).toEqual(['2026-10-01', '2026-10-02']);
    expect(rows[0]).toMatchObject({ active_users: 1, at: { _ms: Date.parse('2026-10-01T00:00:00Z') } });
    const q = JSON.parse(String(calls.find((c) => c.url.endsWith(':runQuery'))!.init!.body));
    expect(q.structuredQuery).toMatchObject({ from: [{ collectionId: 'growth_metrics' }], limit: 2, orderBy: [{ field: { fieldPath: 'date' }, direction: 'DESCENDING' }] });
    expect(await readDoc('app_metrics', 'latest', TEST_ACCOUNT, f)).toMatchObject({ id: 'latest', users: 7 });
    expect(await readDoc('app_metrics', 'missing', TEST_ACCOUNT, f)).toBeNull();
  });
  it('decodes nested maps and arrays', () => {
    expect(decodeValue({ mapValue: { fields: { a: { arrayValue: { values: [{ doubleValue: 1.5 }, { nullValue: null }] } } } } })).toEqual({ a: [1.5, null] });
  });
  it('saves a review with only the four allowed fields, on an existing doc', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    await saveReview('abc', 'resolved', 'fixed', TEST_ACCOUNT, router(calls));
    const patch = calls.find((c) => c.init?.method === 'PATCH')!;
    expect(patch.url).toContain('/big_misses/abc?');
    expect(patch.url).toContain('currentDocument.exists=true');
    expect(Object.keys(JSON.parse(String(patch.init!.body)).fields).sort()).toEqual(['resolution', 'reviewed', 'reviewedAt', 'status']);
  });
});

describe('jobs proxy errors', () => {
  it('names the host and what a non-JSON answer said', async () => {
    const f = (async () => new Response('<html><title>Authentication Required</title><body>Log in to Vercel</body></html>', { status: 403 })) as never;
    const out = await forwardJob('mapr-run', { appUrl: 'https://my-app-abc.vercel.app/', secret: 's', fetchImpl: f });
    // 502, not 403/401: the dashboard session is fine, so the page must not
    // treat it as signed out and loop back to /login.
    expect(out.status).toBe(502);
    expect((out.body as { error: string }).error).toMatch(/my-app-abc\.vercel\.app answered 403 .*Authentication Required.*Deployment Protection/);
  });
  it('turns the app refusing the secret (401 JSON) into 502 with its message', async () => {
    const f = (async () => new Response(JSON.stringify({ error: 'Unauthorized.' }), { status: 401 })) as never;
    const out = await forwardJob('refresh', { appUrl: 'https://app.example/', secret: 'wrong', fetchImpl: f });
    expect(out.status).toBe(502);
    expect(out.body).toEqual({ error: 'Unauthorized.' });
  });
});

describe('proxy (route guard)', () => {
  it('redirects pages to /login and answers 401 to APIs without a session', async () => {
    const { proxy } = await import('@/proxy');
    const page = await proxy(new NextRequest('http://localhost/dashboard/growth'));
    expect(page.status).toBe(307);
    expect(page.headers.get('location')).toBe('http://localhost/login');
    const api = await proxy(new NextRequest('http://localhost/api/jobs', { method: 'POST' }));
    expect(api.status).toBe(401);
  });
  it('lets a valid session through', async () => {
    const { proxy } = await import('@/proxy');
    const res = await proxy(new NextRequest('http://localhost/dashboard', { headers: { cookie: `${SESSION_COOKIE}=${await signSession(WHO)}` } }));
    expect(res.headers.get('x-middleware-next')).toBe('1');
  });
});

describe('jobs proxy', () => {
  it('forwards only known actions, with the secret, server to server', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const out = await forwardJob('mapr-run', { appUrl: 'https://app.example/', secret: 's', fetchImpl: fetchImpl as never });
    expect(out).toEqual({ status: 200, body: { ok: true } });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://app.example/api/admin-jobs');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer s');
    expect((await forwardJob('rm -rf', { appUrl: 'x', secret: 's', fetchImpl: fetchImpl as never })).status).toBe(400);
    expect((await forwardJob('refresh', { appUrl: '', secret: '', fetchImpl: fetchImpl as never })).status).toBe(503);
    expect((await forwardJob('refresh', { appUrl: 'x', secret: 's', fetchImpl: (async () => { throw new Error('down'); }) as never })).status).toBe(502);
  });
  it('passes a tip decision through only with a valid tip id and decision, and nothing else', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const out = await forwardJob('tip-moderate', { appUrl: 'https://app.example', secret: 's', fetchImpl: fetchImpl as never, params: { tipId: 'u1_bell', decision: 'remove', gen: 'a1b2-c3', action: 'mapr-run', extra: 'x' } });
    expect(out.status).toBe(200);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ action: 'tip-moderate', tipId: 'u1_bell', decision: 'remove', gen: 'a1b2-c3' });
    for (const params of [{ tipId: 'u1/../x', decision: 'remove' }, { tipId: '..', decision: 'remove' }, { tipId: 'u1_bell', decision: 'nuke' }, { tipId: 'u1_bell', decision: 'remove', gen: 'x/y' }, { tipId: 'u1_bell', decision: 'remove' }, {}]) {
      expect((await forwardJob('tip-moderate', { appUrl: 'https://app.example', secret: 's', fetchImpl: fetchImpl as never, params })).status).toBe(400);
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    // Other actions never carry fields.
    await forwardJob('tips-queue', { appUrl: 'https://app.example', secret: 's', fetchImpl: fetchImpl as never, params: { tipId: 'x', decision: 'remove' } });
    expect(JSON.parse(String((fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].body))).toEqual({ action: 'tips-queue' });
    // A tip from before gens existed sends gen null, which still checks.
    await forwardJob('tip-moderate', { appUrl: 'https://app.example', secret: 's', fetchImpl: fetchImpl as never, params: { tipId: 'u1_bell', decision: 'approve', gen: null } });
    expect(JSON.parse(String((fetchImpl.mock.calls[2] as unknown as [string, RequestInit])[1].body))).toEqual({ action: 'tip-moderate', tipId: 'u1_bell', decision: 'approve', gen: null });
  });
  it('passes an account deletion request through only with target, confirm and reason, and nothing else', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true, failed: 0, authDeleted: true }), { status: 200 }));
    const params = { target: 'sam@example.com', confirm: 'sam@example.com', reason: 'Email request', action: 'mapr-run', extra: 'x' };
    expect((await forwardJob('delete-account-on-request', { appUrl: 'https://app.example', secret: 's', fetchImpl: fetchImpl as never, params })).status).toBe(200);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ action: 'delete-account-on-request', target: 'sam@example.com', confirm: 'sam@example.com', reason: 'Email request' });
    for (const bad of [{}, { target: 'u1', confirm: 'u1' }, { target: 'u1', reason: 'r' }, { target: ' ', confirm: ' ', reason: 'r' }, { target: 'u1', confirm: 'u1', reason: 'x'.repeat(501) }, { target: 7, confirm: 7, reason: 'r' }]) {
      expect((await forwardJob('delete-account-on-request', { appUrl: 'https://app.example', secret: 's', fetchImpl: fetchImpl as never, params: bad })).status).toBe(400);
    }
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('moderation queue decisions', () => {
  it('pass through only with a known kind, a clean target id and a known decision', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const opts = (params: unknown) => ({ appUrl: 'https://app.example', secret: 's', fetchImpl: fetchImpl as never, params });
    expect((await forwardJob('report-decide', opts({ kind: 'review', targetId: 'u1_bell', decision: 'remove', extra: 'x' }))).status).toBe(200);
    expect(JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ action: 'report-decide', kind: 'review', targetId: 'u1_bell', decision: 'remove' });
    expect((await forwardJob('report-decide', opts({ kind: 'reply-held', targetId: 'u1_bell/r9', decision: 'dismiss' }))).status).toBe(200);
    for (const params of [
      { kind: 'review', targetId: 'u1_bell', decision: 'nuke' },
      { kind: 'nope', targetId: 'u1_bell', decision: 'remove' },
      { kind: 'review', targetId: 'u1/../x', decision: 'remove' },
      { kind: 'review', targetId: 'u1_bell/r1', decision: 'remove' },
      { kind: 'reply', targetId: 'u1_bell', decision: 'remove' },
      { kind: 'reply', targetId: 'u1_bell/..', decision: 'remove' },
      {},
    ]) {
      expect((await forwardJob('report-decide', opts(params))).status).toBe(400);
    }
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await forwardJob('reports-queue', opts({ kind: 'review' }));
    expect(JSON.parse(String((fetchImpl.mock.calls[2] as unknown as [string, RequestInit])[1].body))).toEqual({ action: 'reports-queue' });
  });
});

const { privateKey: TEST_PEM } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const TEST_ACCOUNT = { type: 'service_account', project_id: 'landmark-hunters-284ab', private_key_id: 'kid1', private_key: TEST_PEM, client_email: 'svc@landmark-hunters-284ab.iam.gserviceaccount.com' };

describe('service account key', () => {
  it('parses raw JSON or base64 from FIRESTORE_ADMIN_KEY and rejects a missing or bad key', () => {
    const json = JSON.stringify(TEST_ACCOUNT);
    expect(parseServiceAccount(json).project_id).toBe('landmark-hunters-284ab');
    expect(parseServiceAccount(Buffer.from(json).toString('base64')).client_email).toBe(TEST_ACCOUNT.client_email);
    expect(() => parseServiceAccount('')).toThrow(/No service-account key found/);
    expect(() => parseServiceAccount(JSON.stringify({ a: 1 }))).toThrow(/missing client_email or private_key/);
  });
});

describe('key lookup and revoked-key detection', () => {
  it('finds the key under the alternate variable names', () => {
    expect(keyFromEnv({ FIREBASE_ADMIN_KEY: '{"a":1}' })).toBe('{"a":1}');
    expect(keyFromEnv({ FIREBASE_SERVICE_ACCOUNT: 'x' })).toBe('x');
    expect(keyFromEnv({})).toBe('');
  });
  it('flags a key whose id Google no longer publishes, and passes a live one', async () => {
    const live = (async () => new Response(JSON.stringify({ kid1: 'cert' }), { status: 200 })) as never;
    expect(await deadKeyProblem(TEST_ACCOUNT, live)).toBeNull();
    const gone = (async () => new Response(JSON.stringify({ other: 'cert' }), { status: 200 })) as never;
    expect(await deadKeyProblem(TEST_ACCOUNT, gone)).toMatch(/deleted or revoked/);
    expect(await deadKeyProblem(TEST_ACCOUNT, (async () => { throw new Error('offline'); }) as never)).toBeNull();
  });
});
