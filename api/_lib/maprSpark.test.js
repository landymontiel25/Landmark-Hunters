import { describe, it, expect, vi, beforeEach } from 'vitest';

// Muse Spark visibility (owner, 2026-12-29): the provider line, the
// redaction, and the diagnostics doc. Firestore is faked.
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'ts' } }));
vi.mock('./firebaseAdmin.js', () => ({ adminDb: () => { throw new Error('no service account'); } }));

const m = await import('./maprSpark.js');
const ENV = { MAPR_PROVIDER: 'spark', MODEL_API_KEY: 'sk-test-secret', ANTHROPIC_API_KEY: 'anth-secret-123' };

const fakeDb = (data) => {
  const sets = [];
  return {
    sets,
    collection: (c) => ({
      doc: (id) => ({
        set: async (v, o) => sets.push({ path: `${c}/${id}`, v, o }),
        get: async () => ({ exists: !!data, data: () => data }),
      }),
    }),
  };
};

beforeEach(() => m.resetSparkSuccessThrottle());

describe('redactSecrets', () => {
  it('strips both keys, bearer tokens and sk- keys', () => {
    const out = m.redactSecrets('bad key sk-test-secret, anth-secret-123, Authorization: Bearer abcdefghijkl123 and sk-other_key_99 x-api-key: zzzzzzzzzz', ENV);
    for (const s of ['sk-test-secret', 'anth-secret-123', 'abcdefghijkl123', 'sk-other_key_99', 'zzzzzzzzzz']) expect(out).not.toContain(s);
    expect(out).toContain('[redacted]');
    expect(m.redactSecrets('model not found', ENV)).toBe('model not found');
  });

  it('caps the stored message at 300 characters', () => {
    const { status, message } = m.sparkErrorFields(Object.assign(new Error(`${'x'.repeat(400)} sk-test-secret`), { status: 429 }), ENV);
    expect(status).toBe(429);
    expect(message).toHaveLength(300);
    expect(m.sparkErrorFields({ error: { error: { message: 'Bearer sk-test-secret' } } }, ENV)).toEqual({ status: 0, message: 'Bearer [redacted]' });
  });
});

describe('provider line', () => {
  it('names provider, model, the cleaned switch and whether a key is set, never the key', () => {
    expect(m.maprProviderLine({ provider: 'spark', model: 'muse-spark-1.3' }, ENV)).toBe('mapr provider=spark model=muse-spark-1.3 raw=spark keyPresent=true');
    expect(m.maprProviderLine({ provider: 'claude', model: 'claude-haiku-4-5' }, {})).toBe('mapr provider=claude model=claude-haiku-4-5 raw=unset keyPresent=false');
    expect(m.fallbackLine(500)).toBe('mapr provider=claude reason=spark-fallback status=500');
  });

  it('never logs a key pasted into MAPR_PROVIDER', () => {
    expect(m.sanitizedProviderRaw({ MAPR_PROVIDER: ' Spark ' })).toBe('spark');
    expect(m.sanitizedProviderRaw({ MAPR_PROVIDER: 'sk-test-secret-long-value' })).toBe('other');
    expect(m.sanitizedProviderRaw({ MAPR_PROVIDER: 'a b' })).toBe('other');
  });
});

describe('diagnostics/mapr_spark', () => {
  it('records the last error redacted, and never throws without Firestore', async () => {
    const db = fakeDb();
    await m.recordSparkError(Object.assign(new Error('denied for sk-test-secret'), { status: 401 }), { env: ENV, db: () => db });
    expect(db.sets).toEqual([{ path: 'diagnostics/mapr_spark', v: { lastError: { status: 401, message: 'denied for [redacted]', at: 'ts', model: 'muse-spark-1.3' } }, o: { merge: true } }]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(m.recordSparkError(new Error('x'), { env: ENV })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('writes the last success at most once per 10 minutes per instance', async () => {
    const db = fakeDb();
    expect(await m.noteSparkSuccess({ db: () => db, now: 1_000_000 })).toBe(true);
    expect(await m.noteSparkSuccess({ db: () => db, now: 1_000_000 + 60_000 })).toBe(false);
    expect(await m.noteSparkSuccess({ db: () => db, now: 1_000_000 + m.SUCCESS_EVERY_MS })).toBe(true);
    expect(db.sets).toHaveLength(2);
    expect(db.sets[0].v).toEqual({ lastSuccess: { at: 'ts', model: 'muse-spark-1.3' } });
  });

  it('reads the doc back with ISO times, or nulls when empty', async () => {
    const at = { toDate: () => new Date('2026-12-29T10:00:00Z') };
    const db = fakeDb({ lastError: { status: 500, message: 'upstream sk-test-secret', at, model: 'muse-spark-1.3' }, lastSuccess: { at } });
    expect(await m.readSparkDiagnostics({ db: () => db, env: ENV })).toEqual({
      lastSparkError: { status: 500, message: 'upstream [redacted]', at: '2026-12-29T10:00:00.000Z', model: 'muse-spark-1.3' },
      lastSparkSuccessAt: '2026-12-29T10:00:00.000Z',
    });
    expect(await m.readSparkDiagnostics({ db: () => fakeDb(null), env: ENV })).toEqual({ lastSparkError: null, lastSparkSuccessAt: null });
  });

  it('reports the switch and key presence without the key', () => {
    expect(m.providerStatus('claude-sonnet-5', ENV)).toEqual({ provider: 'spark', model: 'muse-spark-1.3', rawProviderSet: true, keyPresent: true });
    expect(m.providerStatus('claude-sonnet-5', { MAPR_PROVIDER: ' ' })).toEqual({ provider: 'claude', model: 'claude-sonnet-5', rawProviderSet: false, keyPresent: false });
    expect(m.sparkClientOptions({ MODEL_API_KEY: ' k ' })).toEqual({ baseURL: 'https://api.meta.ai', authToken: 'k' });
  });
});
