import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { isFictionalNumber } from './phoneNumbers.js';
import { INVALID, REFUSED, SIGN_IN, UNAVAILABLE, numberKey, numberProblem, phoneSendCheck, resetPhoneHashWarningForTests } from './phoneSendCheck.js';
import { resetRateLimitsForTests } from './rateLimit.js';

const ACCOUNT = { uid: 'u1', isAnonymous: false };
let n = 0;

function fakeRes() {
  return { code: null, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
async function check({ phone = '+13055551234', account = ACCOUNT, quota = vi.fn(async () => ({ ok: true })), env = {}, headers = {}, method = 'POST' } = {}) {
  n += 1;
  const res = fakeRes();
  await phoneSendCheck({ method, body: { phone }, headers: { 'x-forwarded-for': `10.6.0.${n % 250}`, ...headers } }, res, { verify: async () => account, quota, env });
  return { code: res.code, body: res.body, quota };
}

let warn;
beforeEach(() => {
  resetRateLimitsForTests();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('phone code send preflight', () => {
  it('signed in and under every count: ok, counted per IP, per account and per number (hashed)', async () => {
    const { code, body, quota } = await check();
    expect(code).toBe(200);
    expect(body).toEqual({ ok: true });
    expect(quota.mock.calls.map((c) => c[0])).toEqual(['sms-ip', 'sms-account', 'sms-number']);
    expect(quota.mock.calls[0][1]).toEqual({ ip: expect.stringMatching(/^10\.6\.0\./) });
    expect(quota.mock.calls[1][1]).toMatchObject({ uid: 'u1', burst: { key: 'phone-send' } });
    const numberWho = quota.mock.calls[2][1].uid;
    expect(numberWho).toBe(`num-${numberKey('+13055551234', {})}`);
    expect(numberWho).not.toContain('3055551234');
  });

  it('guests count against the lower guest cap', async () => {
    const { quota } = await check({ account: { uid: 'g', isAnonymous: true } });
    expect(quota.mock.calls[1][1]).toMatchObject({ uid: 'g', guest: true });
  });

  it('refuses signed out, wrong method and a bad Origin before counting', async () => {
    expect(await check({ account: null })).toMatchObject({ code: 401, body: SIGN_IN });
    expect((await check({ method: 'GET' })).code).toBe(405);
    const bad = await check({ headers: { origin: 'https://evil.example' } });
    expect(bad.code).toBe(403);
    expect(bad.quota).not.toHaveBeenCalled();
  });

  it('every count that is full gets the same refusal, so it never says which or whether a number exists', async () => {
    for (const at of [0, 1, 2]) {
      let i = 0;
      const quota = vi.fn(async () => (i++ === at ? { ok: false, reason: 'user' } : { ok: true }));
      expect(await check({ quota })).toMatchObject({ code: 429, body: REFUSED });
      expect(quota).toHaveBeenCalledTimes(at + 1);
    }
    expect((await check({ quota: vi.fn(async () => ({ ok: false, reason: 'global' })) })).body).toEqual(REFUSED);
  });

  it('fails closed when the counts cannot be read', async () => {
    expect(await check({ quota: vi.fn(async () => ({ ok: false, reason: 'unavailable' })) })).toMatchObject({ code: 503, body: UNAVAILABLE });
  });

  it('a burst from one account is cut off in memory after 3 in 10 minutes', async () => {
    const account = { uid: 'burst-user', isAnonymous: false };
    for (let i = 0; i < 3; i++) expect((await check({ account })).code).toBe(200);
    const fourth = await check({ account });
    expect(fourth).toMatchObject({ code: 429, body: REFUSED });
    expect(fourth.quota).not.toHaveBeenCalled();
  });

  it('refuses obvious abuse with the plain invalid-number message, before counting', async () => {
    for (const phone of ['', '3055551234', '+1305555', '+19005551234', '+14115551234', '+13050551234', '+11111111111', '+447777777777', 'call me']) {
      const out = await check({ phone });
      expect(out, phone).toMatchObject({ code: 400, body: INVALID });
      expect(out.quota).not.toHaveBeenCalled();
    }
  });

  it('logs the outcome without the number', async () => {
    await check({ phone: '+19005551234' });
    const line = JSON.parse(warn.mock.calls.map((c) => c[0]).find((l) => l.includes('phone_send_check')));
    expect(line).toMatchObject({ type: 'phone_send_check', outcome: 'refused', reason: 'premium' });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('9005551234');
  });

  it('PHONE_HASH_KEY unset: sends still go through, counted by an unkeyed hash, with one warning', async () => {
    resetPhoneHashWarningForTests();
    const first = await check({ env: {} });
    const second = await check({ env: {}, account: { uid: 'u2', isAnonymous: false } });
    expect([first.code, second.code]).toEqual([200, 200]);
    const warnings = warn.mock.calls.map((c) => c[0]).filter((l) => l.includes('phone_hash_key_missing'));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).not.toContain('3055551234');
  });

  it('keys the number hash with PHONE_HASH_KEY when set', () => {
    expect(numberKey('+13055551234', { PHONE_HASH_KEY: 'a' })).not.toBe(numberKey('+13055551234', {}));
    expect(numberKey('+13055551234', { PHONE_HASH_KEY: 'a' })).toBe(numberKey('+13055551234', { PHONE_HASH_KEY: 'a' }));
  });
});

describe('Firebase test numbers never work on production', () => {
  it('the fictional 555-0100..0199 range is a test number', () => {
    expect(isFictionalNumber('+13055550100')).toBe(true);
    expect(isFictionalNumber('+12155550199')).toBe(true);
    expect(isFictionalNumber('+13055550200')).toBe(false);
    expect(isFictionalNumber('+13055551234')).toBe(false);
  });

  it('refused on the production deployment only (previews and local keep them for testing)', async () => {
    expect(numberProblem('+13055550100', { VERCEL_ENV: 'production' })).toBe('test-number');
    expect(numberProblem('+13055550100', { VERCEL_ENV: 'preview' })).toBeNull();
    expect(numberProblem('+13055550100', {})).toBeNull();
    expect(await check({ phone: '+13055550100', env: { VERCEL_ENV: 'production' } })).toMatchObject({ code: 400, body: INVALID });
  });
});

// No app code turns phone verification into test mode: Firebase's
// appVerificationDisabledForTesting skips reCAPTCHA and lets console test
// numbers through, and the Auth emulator accepts any number. The emulator
// connects only behind VITE_USE_EMULATOR (src/lib/firebase.js), which no
// committed env file sets.
describe('no test-mode phone auth in the app', () => {
  const root = new URL('../../', import.meta.url);
  const files = (dir) =>
    readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? files(`${dir}${d.name}/`) : /\.(js|jsx|ts|tsx)$/.test(d.name) && !/\.test\./.test(d.name) ? [`${dir}${d.name}`] : []
    );

  it('nothing in src/ sets appVerificationDisabledForTesting', () => {
    const hits = files('src/').filter((f) => !f.startsWith('src/data/') && readFileSync(new URL(f, root), 'utf8').includes('appVerificationDisabledForTesting'));
    expect(hits).toEqual([]);
  });

  it('the Auth emulator connects only behind VITE_USE_EMULATOR, which no committed env file turns on', () => {
    const fb = readFileSync(new URL('src/lib/firebase.js', root), 'utf8');
    const at = fb.indexOf('connectAuthEmulator(auth');
    expect(at).toBeGreaterThan(-1);
    expect(fb.lastIndexOf('import.meta.env.VITE_USE_EMULATOR', at)).toBeGreaterThan(fb.lastIndexOf('\n}', at));
    const envFiles = readdirSync(root).filter((f) => f.startsWith('.env'));
    for (const f of envFiles) expect(readFileSync(new URL(f, root), 'utf8'), f).not.toMatch(/^\s*VITE_USE_EMULATOR\s*=\s*\S/m);
  });
});
