import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./verifyAuth.js', () => ({ verifyIdToken: async (req) => (req.headers.authorization ? { uid: req.headers.uid || 'u1' } : null) }));
vi.mock('./appCheck.js', () => ({ appCheckGate: async () => true }));
const { aiConsentRefused, refuseWithoutAiConsent, _resetAiConsentCache, AI_CONSENT_REQUIRED } = await import('./aiConsent.js');
const { guardAiRequest, guardAiAccount } = await import('./aiGuard.js');

function fakeRes() {
  return { code: null, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
// users/{uid}/private/main as a tiny fake Firestore.
function fakeDb(docs, reads = { n: 0 }) {
  return {
    reads,
    collection: (c) => ({
      doc: (uid) => ({
        collection: (sub) => ({
          doc: (id) => ({
            get: async () => {
              reads.n += 1;
              const d = docs[`${c}/${uid}/${sub}/${id}`];
              return { exists: !!d, data: () => d };
            },
          }),
        }),
      }),
    }),
  };
}
const signedIn = (uid = 'u1') => ({ headers: { authorization: 'Bearer t', uid } });

beforeEach(() => _resetAiConsentCache());

describe('server Mapr AI consent', () => {
  it('refuses only an explicit false', async () => {
    const db = fakeDb({ 'users/off/private/main': { aiConsent: false }, 'users/on/private/main': { aiConsent: true }, 'users/old/private/main': { email: 'x' } });
    expect(await aiConsentRefused('off', { db })).toBe(true);
    expect(await aiConsentRefused('on', { db })).toBe(false);
    expect(await aiConsentRefused('old', { db })).toBe(false);
    expect(await aiConsentRefused('none', { db })).toBe(false);
  });

  it('lets the call through when the read fails (the app already asked)', async () => {
    const db = { collection: () => { throw new Error('down'); } };
    expect(await aiConsentRefused('u1', { db })).toBe(false);
  });

  it('remembers an answer for a short while', async () => {
    const db = fakeDb({ 'users/off/private/main': { aiConsent: false } });
    await aiConsentRefused('off', { db, now: 1000 });
    await aiConsentRefused('off', { db, now: 2000 });
    expect(db.reads.n).toBe(1);
    await aiConsentRefused('off', { db, now: 1000 + 31_000 });
    expect(db.reads.n).toBe(2);
  });

  it('sends 403 ai-consent-required when the account turned Mapr AI off', async () => {
    const db = fakeDb({ 'users/off/private/main': { aiConsent: false } });
    const res = fakeRes();
    expect(await refuseWithoutAiConsent({ uid: 'off' }, res, { db })).toBe(true);
    expect(res.code).toBe(403);
    expect(res.body).toEqual(AI_CONSENT_REQUIRED);
    expect(res.body.code).toBe('ai-consent-required');
  });

  it('the AI guard answers 403 before any quota is spent', async () => {
    const db = fakeDb({ 'users/off/private/main': { aiConsent: false } });
    const quota = vi.fn(async () => ({ ok: true }));
    const consent = (account, res) => refuseWithoutAiConsent(account, res, { db });
    for (const key of ['plan-ai', 'smart-search', 'pick-reasons', 'why-go', 'classify-interest', 'verify-landmark']) {
      const res = fakeRes();
      expect(await guardAiRequest(signedIn('off'), res, { key, limit: 5, windowMs: 1000, quota, consent })).toBeNull();
      expect(res.code).toBe(403);
      expect(res.body.code).toBe('ai-consent-required');
    }
    expect(quota).not.toHaveBeenCalled();
    // An account that said yes (or never answered) goes through.
    expect(await guardAiRequest(signedIn('u1'), fakeRes(), { key: 'plan-ai', limit: 5, windowMs: 1000, quota, consent })).toEqual({ uid: 'u1' });
  });

  it("doesn't stop Google ratings, which send nothing of the person's own to AI", async () => {
    const consent = vi.fn(async () => true);
    expect(await guardAiAccount(signedIn('off'), fakeRes(), { key: 'landmark-ratings', consent })).toEqual({ uid: 'off' });
    expect(consent).not.toHaveBeenCalled();
  });
});
