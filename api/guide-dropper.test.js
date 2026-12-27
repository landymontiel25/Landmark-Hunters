// PDF DROPPER's three routes (owner, 2026-12-25): api/guide-analyze.js,
// api/guide-publish.js and api/guide-remove.js, with Firestore, Storage and
// the model all faked (never production). Only the owner and the accounts in
// TEST_TAB_EMAILS get in; an unsure city comes back null with a question;
// duplicates are caught; publish, replace and remove move a guide between
// live and retired.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';
import { fakeBucket, tinyPdf } from './_lib/pdf.testutil.js';

const h = vi.hoisted(() => ({ account: null, db: null, bucket: null, aiReply: null, aiCalls: [], quota: [] }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminDb: () => h.db,
  adminBucket: async () => h.bucket,
  SERVICE_ACCOUNT_MISSING: 'FIREBASE_SERVICE_ACCOUNT is not set',
}));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => h.account }));
vi.mock('./_lib/usageQuota.js', async (orig) => ({ ...(await orig()), takeDailyQuota: async (scope, o) => (h.quota.push([scope, o?.burst?.key]), { ok: true }) }));
vi.mock('./_lib/spendCap.js', async (orig) => ({ ...(await orig()), recordAiSpend: () => {}, spendWritten: async () => {} }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (req) => {
        h.aiCalls.push(req);
        return { content: [{ type: 'text', text: JSON.stringify(h.aiReply) }], usage: { input_tokens: 10, output_tokens: 10 } };
      },
    };
  },
}));

const { default: analyze } = await import('./guide-analyze.js');
const { default: publish } = await import('./guide-publish.js');
const { default: remove } = await import('./guide-remove.js');
const { resetRateLimitsForTests } = await import('./_lib/rateLimit.js');
const { CITY_QUESTION, readPdf, suggestionOf, findDuplicates } = await import('./_lib/guideDropper.js');

const OWNER = { uid: 'own', email: 'landymontiel25@gmail.com', emailVerified: true };
const DAD = { uid: 'dad', email: 'Dad@Example.com', emailVerified: true };
const THIRD = { uid: 'zed', email: 'zed@example.com', emailVerified: true };
const PATH = 'guide_uploads/dad/up1.pdf';
const SURE = { cityId: 'miami', cityConfidence: 0.95, cityReason: 'The cover says Miami.', title: 'Miami City Guide', type: 'city', typeReason: 'A city guide.' };

async function call(handler, body) {
  const res = { code: null, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  await handler({ method: 'POST', headers: { authorization: 'Bearer t', 'x-forwarded-for': '10.0.0.9' }, body }, res);
  return res;
}
const liveDocs = () => Object.entries(h.db.docs).filter(([p, d]) => /^city_guides\/[^/]+$/.test(p) && d.status === 'live');

beforeEach(() => {
  resetRateLimitsForTests();
  process.env.ANTHROPIC_API_KEY = 'k';
  process.env.TEST_TAB_EMAILS = 'dad@example.com';
  h.account = DAD;
  h.db = fakeDb();
  h.bucket = fakeBucket({ [PATH]: tinyPdf(['Miami City Guide', 'Where to eat in Wynwood']) });
  h.aiReply = SURE;
  h.aiCalls = [];
  h.quota = [];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  delete process.env.TEST_TAB_EMAILS;
  vi.restoreAllMocks();
});

describe('who gets in', () => {
  it.each([
    ['analyze', analyze, { uploadPath: PATH }],
    ['publish', publish, { uploadPath: PATH, cityId: 'miami', title: 'Miami City Guide', type: 'city' }],
    ['remove', remove, { guideId: 'g_abcdef123456' }],
  ])('%s: a third account is refused with 403 and nothing is read or written', async (_n, handler, body) => {
    h.account = THIRD;
    const res = await call(handler, body);
    expect(res.code).toBe(403);
    expect(h.aiCalls).toHaveLength(0);
    expect(h.db.writes).toHaveLength(0);
    expect(h.bucket.files.has(PATH)).toBe(true);
  });

  it('guideGate itself: no token is 401, a third account 403, a GET 405, the owner gets the account back', async () => {
    const { guideGate } = await import('./_lib/guideDropper.js');
    const gate = async (method = 'POST') => {
      const res = { code: null, status(c) { this.code = c; return this; }, json() { return this; } };
      const out = await guideGate({ method, headers: { 'x-forwarded-for': '10.0.0.7' } }, res, 'guide-remove');
      return { out, code: res.code };
    };
    h.account = null;
    expect(await gate()).toEqual({ out: null, code: 401 });
    h.account = THIRD;
    expect(await gate()).toEqual({ out: null, code: 403 });
    h.account = OWNER;
    expect(await gate('GET')).toEqual({ out: null, code: 405 });
    expect(await gate()).toEqual({ out: OWNER, code: null });
  });

  it('a listed email that is not verified is refused, and so is a signed-out call', async () => {
    h.account = { ...DAD, emailVerified: false };
    expect((await call(analyze, { uploadPath: PATH })).code).toBe(403);
    h.account = null;
    expect((await call(analyze, { uploadPath: PATH })).code).toBe(401);
  });

  it('the owner gets in with TEST_TAB_EMAILS empty; dad only through it', async () => {
    delete process.env.TEST_TAB_EMAILS;
    h.account = OWNER;
    h.bucket = fakeBucket({ 'guide_uploads/own/a.pdf': tinyPdf(['Miami']) });
    expect((await call(analyze, { uploadPath: 'guide_uploads/own/a.pdf' })).code).toBe(200);
    h.account = DAD;
    expect((await call(analyze, { uploadPath: PATH })).code).toBe(403);
  });

  it("a file in someone else's folder is refused before anything counts toward the day's AI use", async () => {
    h.bucket = fakeBucket({ 'guide_uploads/own/a.pdf': tinyPdf(['x']) });
    const res = await call(analyze, { uploadPath: 'guide_uploads/own/a.pdf' });
    expect(res.code).toBe(400);
    expect(h.aiCalls).toHaveLength(0);
    expect(h.quota).toEqual([]);
  });

  it('analyze takes the burst limit once per call: 10 in 10 minutes go through, the 11th is refused', async () => {
    for (let i = 0; i < 10; i++) expect((await call(analyze, { uploadPath: PATH })).code, `call ${i + 1}`).toBe(200);
    expect((await call(analyze, { uploadPath: PATH })).code).toBe(429);
    expect(h.quota[0]).toEqual(['ai-guide', 'guide-analyze-ai']);
  });
});

describe('guide-analyze', () => {
  it("reads the PDF and returns the AI's sure city, title, type, page count, size and sha256", async () => {
    const res = await call(analyze, { uploadPath: PATH });
    expect(res.code).toBe(200);
    expect(res.body).toMatchObject({ cityId: 'miami', title: 'Miami City Guide', type: 'city', pageCount: 2, duplicates: [] });
    expect(res.body.question).toBeUndefined();
    expect(res.body.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.sizeBytes).toBe(h.bucket.files.get(PATH).bytes.length);
    // The AI saw the guide's text and the app's city list.
    expect(h.aiCalls[0].messages[0].content).toContain('Where to eat in Wynwood');
    expect(h.aiCalls[0].messages[0].content).toContain('miami | Miami');
  });

  it('a global guide is suggested as Global/World, and the AI list names it', async () => {
    h.aiReply = { ...SURE, cityId: 'global-world', cityReason: 'It covers the whole world.' };
    const res = await call(analyze, { uploadPath: PATH });
    expect(res.body).toMatchObject({ cityId: 'global-world' });
    expect(res.body.question).toBeUndefined();
    expect(h.aiCalls[0].messages[0].content).toContain('global-world | Global/World');
  });

  it('an unsure city comes back null with the question', async () => {
    h.aiReply = { ...SURE, cityConfidence: 0.6 };
    const res = await call(analyze, { uploadPath: PATH });
    expect(res.body).toMatchObject({ cityId: null, question: CITY_QUESTION, title: 'Miami City Guide' });
  });

  it("a city that isn't one of the app's comes back null with the question", async () => {
    h.aiReply = { ...SURE, cityId: 'atlantis', cityConfidence: 0.99 };
    expect((await call(analyze, { uploadPath: PATH })).body).toMatchObject({ cityId: null, question: CITY_QUESTION });
  });

  it('an unreadable AI answer leaves the city empty with the question, never a guess', () => {
    expect(suggestionOf(null)).toMatchObject({ cityId: null, question: CITY_QUESTION, title: '', type: 'other' });
  });

  it('not a PDF, a damaged PDF or an empty file: 400 in plain words, no AI call', async () => {
    for (const bytes of [new TextEncoder().encode('<html>hi</html>'), new TextEncoder().encode('%PDF-1.4 broken'), new Uint8Array(0)]) {
      h.bucket = fakeBucket({ [PATH]: bytes });
      const res = await call(analyze, { uploadPath: PATH });
      expect(res.code).toBe(400);
      expect(res.body.error).toMatch(/PDF|empty/);
    }
    expect(h.aiCalls).toHaveLength(0);
  });

  it('a locked PDF says so', async () => {
    const locked = await readPdf(tinyPdf(['x']), { load: async () => ({ getDocumentProxy: async () => { throw Object.assign(new Error('pw'), { name: 'PasswordException' }); } }) }).catch((e) => e);
    expect(locked.status).toBe(400);
    expect(locked.message).toMatch(/password/);
  });

  it('finds a live guide with the same file, or the same city and title, and skips retired ones', async () => {
    const first = await call(analyze, { uploadPath: PATH });
    h.db.docs['city_guides/g_same0file'] = { cityId: 'rome', title: 'Other', status: 'live', sha256: first.body.sha256 };
    h.db.docs['city_guides/g_sametitle'] = { cityId: 'miami', title: '  miami   CITY guide ', status: 'live', sha256: 'x' };
    h.db.docs['city_guides/g_retired00'] = { cityId: 'miami', title: 'Miami City Guide', status: 'retired', sha256: first.body.sha256 };
    const res = await call(analyze, { uploadPath: PATH });
    expect(res.body.duplicates.map((d) => [d.guideId, d.reason]).sort()).toEqual([
      ['g_same0file', 'same-file'],
      ['g_sametitle', 'same-title'],
    ]);
  });
});

describe('guide-publish, replace and remove', () => {
  const body = { uploadPath: PATH, cityId: 'miami', title: 'Miami City Guide', type: 'city' };

  it('publishes: the public copy, a live doc, its text for Mapr, and the upload deleted', async () => {
    const res = await call(publish, body);
    expect(res.code).toBe(200);
    const { guideId, url } = res.body;
    expect(guideId).toMatch(/^g_[0-9a-f]{24}$/);
    // The bucket enforces App Check, so the URL carries the file's own
    // download token (a plain ?alt=media GET answers 401).
    const meta = h.bucket.files.get(`guides/miami/${guideId}.pdf`).meta;
    const token = meta.metadata?.firebaseStorageDownloadTokens;
    expect(token).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(url).toBe(`https://firebasestorage.googleapis.com/v0/b/demo-bucket/o/${encodeURIComponent(`guides/miami/${guideId}.pdf`)}?alt=media&token=${token}`);
    expect(h.bucket.files.has(`guides/miami/${guideId}.pdf`)).toBe(true);
    expect(meta.contentDisposition).toBe('attachment; filename="Miami-City-Guide.pdf"');
    expect(h.bucket.files.has(PATH)).toBe(false);
    expect(h.db.docs[`city_guides/${guideId}`]).toMatchObject({ cityId: 'miami', title: 'Miami City Guide', type: 'city', status: 'live', pageCount: 2, createdBy: 'dad', url });
    expect(h.db.docs[`city_guide_text/${guideId}`]).toMatchObject({ cityId: 'miami', chunks: 1 });
    expect(h.db.docs[`city_guide_text/${guideId}/chunks/0`].text).toContain('Where to eat in Wynwood');
  });

  it('publishes to Global/World: the copy and doc carry global-world, so it lands on that tab', async () => {
    const res = await call(publish, { ...body, cityId: 'global-world', title: 'World Travel Guide', type: 'other' });
    expect(res.code).toBe(200);
    expect(h.bucket.files.has(`guides/global-world/${res.body.guideId}.pdf`)).toBe(true);
    expect(h.db.docs[`city_guides/${res.body.guideId}`]).toMatchObject({ cityId: 'global-world', title: 'World Travel Guide', status: 'live' });
  });

  it('a new token per publish: a replace stores a URL with a different token', async () => {
    const first = await call(publish, body);
    h.bucket.files.set(PATH, { bytes: Buffer.from(tinyPdf(['Miami City Guide 2'])), meta: { size: '1', contentType: 'application/pdf' } });
    const second = await call(publish, { ...body, replaceGuideId: first.body.guideId });
    expect(second.code).toBe(200);
    const tokenOf = (u) => new URL(u).searchParams.get('token');
    expect(tokenOf(second.body.url)).toBeTruthy();
    expect(tokenOf(second.body.url)).not.toBe(tokenOf(first.body.url));
    expect(h.bucket.files.has(`guides/miami/${first.body.guideId}.pdf`)).toBe(false);
  });

  it('no em or en dashes in a title: they become a colon (a comma when one is there), spaces collapsed', async () => {
    const res = await call(publish, { ...body, title: 'Park City,  Utah — Winter Edition' });
    expect(res.code).toBe(200);
    expect(res.body.title).toBe('Park City, Utah: Winter Edition');
    expect(h.db.docs[`city_guides/${res.body.guideId}`].title).toBe('Park City, Utah: Winter Edition');
    const { cleanTitle } = await import('./_lib/guideDropper.js');
    expect(cleanTitle('Miami: Food – Drinks—Bars')).toBe('Miami: Food, Drinks, Bars');
    expect(cleanTitle('— — ab —')).toBe('ab');
    expect((await call(publish, { ...body, title: ' — ab — ' })).code).toBe(400);
    expect(suggestionOf({ ...SURE, title: 'Park City, Utah — Winter Edition' }).title).toBe('Park City, Utah: Winter Edition');
  });

  it('re-checks everything: unknown city, short title, bad type, no city at all', async () => {
    for (const bad of [{ cityId: 'atlantis' }, { cityId: null }, { title: 'ab' }, { title: 'x'.repeat(81) }, { type: 'map' }]) {
      const res = await call(publish, { ...body, ...bad });
      expect(res.code, JSON.stringify(bad)).toBe(400);
    }
    expect(liveDocs()).toHaveLength(0);
    expect(h.bucket.files.has(PATH)).toBe(true);
  });

  it('refuses a duplicate unless confirmDuplicate, then publishes both', async () => {
    h.db.docs['city_guides/g_existing1'] = { cityId: 'miami', title: 'Miami City Guide', status: 'live', sha256: 'x' };
    const refused = await call(publish, body);
    expect(refused.code).toBe(409);
    expect(refused.body).toMatchObject({ code: 'duplicate', duplicates: [{ guideId: 'g_existing1', reason: 'same-title' }] });
    expect(h.bucket.files.has(PATH)).toBe(true);
    const ok = await call(publish, { ...body, confirmDuplicate: true });
    expect(ok.code).toBe(200);
    expect(liveDocs()).toHaveLength(2);
  });

  it('replace: the new one goes live and the old one is retired with replacedBy, its file deleted', async () => {
    h.db.docs['city_guides/g_old000001'] = { cityId: 'miami', title: 'Miami City Guide', status: 'live', sha256: 'x' };
    h.bucket.files.set('guides/miami/g_old000001.pdf', { bytes: Buffer.from('old'), meta: {} });
    const res = await call(publish, { ...body, replaceGuideId: 'g_old000001' });
    expect(res.code).toBe(200);
    expect(h.db.docs['city_guides/g_old000001']).toMatchObject({ status: 'retired', replacedBy: res.body.guideId, retiredBy: 'dad' });
    expect(h.db.docs[`city_guides/${res.body.guideId}`]).toMatchObject({ status: 'live', replaces: 'g_old000001' });
    expect(h.bucket.files.has('guides/miami/g_old000001.pdf')).toBe(false);
    expect(liveDocs().map(([p]) => p)).toEqual([`city_guides/${res.body.guideId}`]);
  });

  it('replace of a guide that is not live is refused', async () => {
    h.db.docs['city_guides/g_old000001'] = { cityId: 'miami', title: 'Old', status: 'retired' };
    expect((await call(publish, { ...body, replaceGuideId: 'g_old000001' })).code).toBe(409);
    expect((await call(publish, { ...body, replaceGuideId: '../x' })).code).toBe(400);
  });

  it('a failed batch takes the public copy back down', async () => {
    const realBatch = h.db.batch;
    h.db.batch = () => ({ ...realBatch(), commit: async () => { throw new Error('boom'); } });
    const res = await call(publish, body);
    expect(res.code).toBe(500);
    expect([...h.bucket.files.keys()].filter((p) => p.startsWith('guides/'))).toEqual([]);
    expect(h.bucket.files.has(PATH)).toBe(true);
  });

  it('remove: live -> retired, file deleted, doc kept; a second remove is refused', async () => {
    const { body: pub } = await call(publish, body);
    const res = await call(remove, { guideId: pub.guideId });
    expect(res.code).toBe(200);
    expect(h.db.docs[`city_guides/${pub.guideId}`]).toMatchObject({ status: 'retired', retiredBy: 'dad', title: 'Miami City Guide' });
    expect(h.bucket.files.has(`guides/miami/${pub.guideId}.pdf`)).toBe(false);
    expect((await call(remove, { guideId: pub.guideId })).code).toBe(409);
    expect((await call(remove, { guideId: 'g_nothere000' })).code).toBe(404);
  });

  it('findDuplicates leaves out the guide being replaced', async () => {
    h.db.docs['city_guides/g_old000001'] = { cityId: 'miami', title: 'Miami City Guide', status: 'live', sha256: 'abc' };
    expect(await findDuplicates(h.db, { sha256: 'abc', cityId: 'miami', title: 'Miami City Guide', except: 'g_old000001' })).toEqual([]);
  });
});
