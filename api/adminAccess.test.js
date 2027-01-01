import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Security pass item 1 (2026-12-02): admin tools are checked on the server,
// never only in the browser.

let caller = null;
let docs = {};
const pushes = [];
vi.mock('./_lib/verifyAuth.js', () => ({ verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false }));
vi.mock('./_lib/push.js', () => ({ sendPushToUser: async (uid) => (pushes.push(uid), { sent: 1 }) }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'ts' } }));
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminDb: () => ({
    collection: (c) => ({
      doc: (id) => ({ get: async () => ({ exists: `${c}/${id}` in docs, data: () => docs[`${c}/${id}`] }) }),
      add: async () => ({}),
    }),
  }),
}));
const { default: testPush } = await import('./admin-test-push.js');

const call = async (handler) => {
  const res = { status: vi.fn(() => res), json: vi.fn(() => res), setHeader: vi.fn(), end: vi.fn() };
  await handler({ method: 'POST', headers: {}, body: {} }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};
const ADMIN = { uid: 'adm', email: 'landymontiel25@gmail.com', emailVerified: true };

describe('admin test push (the admin panel)', () => {
  beforeEach(() => {
    caller = null;
    docs = {};
    pushes.length = 0;
  });

  it('refuses no sign-in, a normal account, and an unverified admin email', async () => {
    expect((await call(testPush)).code).toBe(401);
    for (const who of [{ uid: 'hal', email: 'hal@example.com', emailVerified: true }, { ...ADMIN, uid: 'fake', emailVerified: false }]) {
      caller = who;
      docs[`admin_settings/${who.uid}`] = { adminMode: true, checkinAnywhere: true };
      expect((await call(testPush)).code).toBe(403);
    }
    expect(pushes).toEqual([]);
  });

  it('refuses the admin with Admin Mode off (the master switch), sends with it on', async () => {
    caller = ADMIN;
    expect((await call(testPush)).code).toBe(403);
    docs['admin_settings/adm'] = { adminMode: false };
    expect((await call(testPush)).code).toBe(403);
    docs['admin_settings/adm'] = { adminMode: true };
    expect(await call(testPush)).toMatchObject({ code: 200, body: { ok: true, sent: 1 } });
    expect(pushes).toEqual(['adm']);
  });
});

// Every route in api/ checks who is calling on the server: a signed-in
// Firebase token (directly or through the AI / Google-billed guards, which
// also apply App Check and rate limits) or a server-only secret. A thin
// entry point that loads its logic from api/_lib is checked through to that
// file. A new route without one of these fails here.
// guideGate( is the PDF DROPPER routes' gate (api/_lib/guideDropper.js,
// owner, 2026-12-25): it calls verifyIdToken, then testAccessAllowed. The
// test below holds it to that, and api/guide-dropper.test.js proves it
// refuses a call with no token or a third account.
const AUTH = /verifyIdToken|guardAiRequest|guardBilledRequest|guideGate\(|secretOk\(|process\.env\.CRON_SECRET/;
// Routes called by someone other than the app, each authenticated by that
// caller's signature instead, held to the exact check. Only these files.
// app-store-notifications.js: Apple calls it with no Firebase token; its
// auth is Apple's JWS signature on the body (api/_lib/appStoreVerify.js
// verifyNotification, Apple's SignedDataVerifier), refused with 400 before
// anything is handled (docs/storekit-server.md; tests in
// api/store-verify.test.js and api/_lib/appStore.test.js).
const SIGNED_BY_CALLER = {
  'app-store-notifications.js': /decoded = await verifyNotification\(signedPayload\);\n\s*\} catch \(e\) \{[\s\S]*?return res\.status\(400\)[\s\S]*?handleNotification\(adminDb\(\), decoded\)/,
};
describe('every API route authenticates on the server', () => {
  const routes = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.js') && !f.includes('.test.'));
  it.each(routes)('%s', (file) => {
    let src = readFileSync(new URL(file, import.meta.url), 'utf8');
    if (SIGNED_BY_CALLER[file]) {
      expect(src).toMatch(SIGNED_BY_CALLER[file]);
      return;
    }
    const lib = src.match(/import\('\.\/_lib\/([\w.]+\.js)'\)/);
    if (lib) src += readFileSync(new URL(`./_lib/${lib[1]}`, import.meta.url), 'utf8');
    expect(src).toMatch(AUTH);
  });

  it('guideGate, which the PDF DROPPER routes call, verifies the token and the Test tab list itself', () => {
    const lib = readFileSync(new URL('./_lib/guideDropper.js', import.meta.url), 'utf8');
    const gate = lib.slice(lib.indexOf('export async function guideGate('));
    const body = gate.slice(0, gate.indexOf('\n}\n'));
    expect(body).toMatch(/await verifyIdToken\(req\)/);
    expect(body).toMatch(/testAccessAllowed\(account\)/);
    for (const f of ['guide-analyze.js', 'guide-publish.js', 'guide-remove.js']) {
      expect(readFileSync(new URL(f, import.meta.url), 'utf8')).toMatch(/const account = await guideGate\(req, res, KEY\);\n\s*if \(!account\) return;/);
    }
  });

  it('admin-only routes check the verified admin email or the admin secret, never the browser alone', () => {
    const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
    expect(src('admin-test-push.js')).toMatch(/account\.emailVerified \|\| !isAdmin\(account\.email\)/);
    expect(src('admin-jobs.js')).toMatch(/secretOk\(req\.headers\?\.authorization, secret\)/);
    expect(src('verify-checkin.js')).toMatch(/account\.emailVerified && isAdmin\(account\.email\)/);
  });

  // Test tab routes check the Test tab list on the server
  // (api/_lib/testAccess.js), never the testTab claim or the browser alone.
  it.each(['test-access.js', 'mapr-health.js'])('%s checks the Test tab list on the server', (file) => {
    const src = readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(src).toMatch(/const account = await verifyIdToken\(req\);\n\s*if \(!account\) return send\(res, 401/);
    expect(src).toMatch(/testAccessAllowed\(account\)/);
  });
});
