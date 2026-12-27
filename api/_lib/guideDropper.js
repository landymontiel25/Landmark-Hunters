import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { PICKABLE_REGIONS } from '../../src/data/regions.js';
import { GLOBAL_GUIDE_ID, GLOBAL_GUIDE_NAME, isGlobalGuideId } from '../../src/data/cityGuides.js';
import { verifyIdToken } from './verifyAuth.js';
import { isRateLimited } from './rateLimit.js';
import { appCheckGate } from './appCheck.js';
import { testAccessAllowed } from './testAccess.js';
import { PLAN_AI_MODEL } from './aiModels.js';
import { GUIDE_TEXT_RULE, neutralizeGuideText } from './guideTextSafety.js';

// PDF DROPPER (owner, 2026-12-25): the owner and his dad drop a PDF guide in
// the Test tab, Mapr reads it and suggests its city, title and type, they
// confirm, and it goes live under that city in the app's Guides and in
// Mapr's knowledge. docs/guides.md has the whole flow. The three routes
// (api/guide-analyze.js, api/guide-publish.js, api/guide-remove.js) share
// everything here, with Firestore, Storage and the model passed in so tests
// never reach production.
//
//   guide_uploads/{uid}/{uploadId}.pdf  the dropped file (storage.rules: the
//                                       uploader's own folder, testTab claim)
//   guides/{cityId}/{guideId}.pdf       the published copy, written here only
//   city_guides/{guideId}               the live list everyone reads
//   city_guide_text/{guideId}           its text for Mapr, server only, with
//                                       the text in chunks/{n}

export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const GUIDE_TYPES = ['city', 'ski', 'other'];
export const CITY_QUESTION = 'Which city is this guide for, or is it Global/World?';
// Below this the AI's city is not used: the city is left empty with
// CITY_QUESTION, and the dropper won't publish until one is picked.
export const CITY_CONFIDENCE_MIN = 0.8;
// What the AI reads: the first pages, capped in characters.
export const AI_PAGES = 15;
export const AI_CHARS = 40_000;
// Text kept for Mapr: chunks under Firestore's 1 MB doc limit (multi-byte
// text included), at most TEXT_CHUNKS of them.
export const TEXT_CHUNK_CHARS = 150_000;
export const TEXT_CHUNKS = 4;

// Each route's burst limit, per account (docs/rate-limits.md).
export const GUIDE_LIMITS = {
  'guide-analyze': { limit: 10, windowMs: 10 * 60 * 1000 },
  'guide-publish': { limit: 10, windowMs: 10 * 60 * 1000 },
  'guide-remove': { limit: 20, windowMs: 10 * 60 * 1000 },
};

export class GuideError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// The places a guide can belong to: the app's cities (src/data/regions.js)
// plus Global/World for a guide that is not for one city (owner,
// 2026-12-26). Global/World rides the same cityId field and storage folder
// (guides/global-world/), and the Guides section shows it on its
// Global/World tab.
export const guideCities = () => [
  { id: GLOBAL_GUIDE_ID, name: GLOBAL_GUIDE_NAME, state: '', country: '' },
  ...PICKABLE_REGIONS.map((r) => ({ id: r.id, name: r.name, state: r.state || '', country: r.country || '' })),
];
const cityIds = () => new Set([GLOBAL_GUIDE_ID, ...PICKABLE_REGIONS.map((r) => r.id)]);
export const isKnownCity = (id) => typeof id === 'string' && cityIds().has(id);
export const cityNameOf = (id) => (isGlobalGuideId(id) ? GLOBAL_GUIDE_NAME : PICKABLE_REGIONS.find((r) => r.id === id)?.name || '');

// Only a file in the caller's own upload folder, named the way the dropper
// names it (src/components/PdfDropper.jsx).
const UPLOAD_PATH = /^guide_uploads\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,64})\.pdf$/;
export function uploadPathOk(uid, path) {
  const m = typeof path === 'string' ? path.match(UPLOAD_PATH) : null;
  return !!m && !!uid && m[1] === uid;
}
export const GUIDE_ID = /^g_[a-z0-9]{8,40}$/;
export const newGuideId = () => `g_${randomBytes(12).toString('hex')}`;

// "  The   City Guide " -> "the city guide", for spotting the same title twice.
export const normTitle = (t) =>
  String(t || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
// No em or en dashes in a title the app shows (owner rule): "Park City,
// Utah — Winter Edition" -> "Park City, Utah: Winter Edition", a ", " when
// the title already has a colon. Spaces collapsed; titleOk checks the result.
export const cleanTitle = (t) =>
  String(t || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[—–\s]+|[—–\s]+$/g, '')
    .replace(/\s*[—–]\s*/g, (_m, at, s) => (s.slice(0, at).includes(':') ? ', ' : ': '))
    .replace(/\s+/g, ' ')
    .trim();
export const titleOk = (t) => cleanTitle(t).length >= 3 && cleanTitle(t).length <= 80;

export const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');

// The PDF's pages as text, or a GuideError(400) in plain words: not a PDF,
// locked with a password, or unreadable. Loads unpdf (a serverless build of
// pdf.js) only when a PDF is read.
export async function readPdf(bytes, { load = () => import('unpdf') } = {}) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (buf.length === 0) throw new GuideError(400, 'That file is empty.');
  if (buf.length > MAX_PDF_BYTES) throw new GuideError(400, 'That PDF is over 25 MB.');
  if (Buffer.from(buf.subarray(0, 5)).toString('latin1') !== '%PDF-') throw new GuideError(400, "That file isn't a PDF.");
  const sizeBytes = buf.length;
  const sha256 = sha256Of(buf);
  let pages;
  try {
    const { getDocumentProxy, extractText } = await load();
    // pdf.js takes the buffer over, so it gets its own copy.
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const out = await extractText(pdf, { mergePages: false });
    pages = (Array.isArray(out.text) ? out.text : [String(out.text || '')]).map((p) => String(p || ''));
  } catch (e) {
    if (e?.name === 'PasswordException') throw new GuideError(400, 'That PDF is locked with a password. Save an unlocked copy and try again.');
    throw new GuideError(400, "That PDF couldn't be read. It may be damaged. Try saving it again.");
  }
  if (!pages.length) throw new GuideError(400, "That PDF couldn't be read. It has no pages.");
  return { pageCount: pages.length, pages, sizeBytes, sha256 };
}

// Mapr's text of the guide: every page under its number, capped.
export function guideTextOf(pages) {
  const text = pages
    .map((p, i) => `--- Page ${i + 1} ---\n${p.replace(/[ \t]+/g, ' ').trim()}`)
    .join('\n\n');
  return text.slice(0, TEXT_CHUNK_CHARS * TEXT_CHUNKS);
}
export function chunksOf(text) {
  const out = [];
  for (let i = 0; i < text.length; i += TEXT_CHUNK_CHARS) out.push(text.slice(i, i + TEXT_CHUNK_CHARS));
  return out.length ? out : [''];
}

// The download URL of a published file. guides/ is public in storage.rules,
// but the bucket enforces App Check, so a plain ?alt=media GET (a browser
// navigation, the iPhone's native GET) answers 401 "Firebase App Check token
// is invalid." A download token skips App Check: publishGuide gives each copy
// a fresh one (firebaseStorageDownloadTokens) and stores the URL with
// &token=. It dies with the file (Replace writes a new file with a new token;
// Remove deletes the file).
export const publicUrlOf = (bucketName, path, token) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(path)}?alt=media${token ? `&token=${encodeURIComponent(token)}` : ''}`;

// "Miami City Guide" -> "Miami-City-Guide.pdf", the name a download saves as.
export const fileNameOf = (title) => `${cleanTitle(title).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'Guide'}.pdf`;

// Live guides that look like this one: the same file anywhere, or the same
// city with the same title. `except`: the guide being replaced.
export async function findDuplicates(db, { sha256, cityId, title, except = null }) {
  const col = db.collection('city_guides');
  const [bySha, byCity] = await Promise.all([
    sha256 ? col.where('sha256', '==', sha256).get() : null,
    cityId ? col.where('cityId', '==', cityId).get() : null,
  ]);
  const seen = new Map();
  const add = (snap, reason, keep) => {
    for (const d of snap?.docs || []) {
      const g = d.data() || {};
      if (g.status !== 'live' || d.id === except || seen.has(d.id) || !keep(g)) continue;
      seen.set(d.id, { guideId: d.id, cityId: g.cityId, title: g.title, type: g.type, url: g.url, reason });
    }
  };
  add(bySha, 'same-file', () => true);
  const t = normTitle(title);
  add(byCity, 'same-title', (g) => !!t && normTitle(g.title) === t);
  return [...seen.values()];
}

// The model's JSON from its reply, or null.
export function parseAiJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const out = JSON.parse(s.slice(a, b + 1));
    return out && typeof out === 'object' ? out : null;
  } catch {
    return null;
  }
}

export function aiPrompt(pages) {
  let text = '';
  for (let i = 0; i < Math.min(pages.length, AI_PAGES) && text.length < AI_CHARS; i++) text += `--- Page ${i + 1} ---\n${neutralizeGuideText(pages[i]).trim()}\n\n`;
  const cities = guideCities()
    .map((c) => `${c.id} | ${c.name}${c.state ? `, ${c.state}` : ''}${c.country ? `, ${c.country}` : ''}`)
    .join('\n');
  return (
    "You sort PDF travel guides for the Landmark Hunters app. Read the guide's first pages below and answer with ONLY one JSON object, no other text:\n" +
    '{"cityId": "<an id from the city list, or null>", "cityConfidence": <0 to 1>, "cityReason": "<one short sentence>", "title": "<the guide\'s title, 3 to 80 characters>", "type": "city" | "ski" | "other", "typeReason": "<one short sentence>"}\n' +
    'Rules: cityId must be exactly one id from the list, or null when the guide is about a place not in the list or you cannot tell. Use "global-world" when the guide is global or world wide, or covers several cities or countries instead of one city in the list. cityConfidence is how sure you are of that city. type: "ski" for a ski resort or mountain guide, "city" for a guide to a city or town, "other" for anything else. Take the title from the cover when it has one.\n' +
    `${GUIDE_TEXT_RULE} It sits between <guide_text> and </guide_text>; only the JSON above is your answer.\n\n` +
    `CITY LIST (id | name):\n${cities}\n\nGUIDE (first ${Math.min(pages.length, AI_PAGES)} of ${pages.length} pages):\n<guide_text>\n${text.slice(0, AI_CHARS)}\n</guide_text>\nAnswer with the JSON object only.`
  );
}

// The AI's suggestion, checked: an unknown city or one below
// CITY_CONFIDENCE_MIN comes back as cityId null with CITY_QUESTION. Nothing
// is published from this; the dropper shows it for the person to confirm.
export function suggestionOf(raw) {
  const j = raw || {};
  const conf = Math.max(0, Math.min(1, Number(j.cityConfidence) || 0));
  const sure = isKnownCity(j.cityId) && conf >= CITY_CONFIDENCE_MIN;
  const type = GUIDE_TYPES.includes(j.type) ? j.type : 'other';
  const title = titleOk(j.title) ? cleanTitle(j.title) : '';
  return {
    cityId: sure ? j.cityId : null,
    cityConfidence: conf,
    cityReason: String(j.cityReason || '').slice(0, 300),
    ...(sure ? {} : { question: CITY_QUESTION }),
    title,
    type,
    typeReason: String(j.typeReason || '').slice(0, 300),
  };
}

// Asks the model. `create` is client.messages.create (tests pass a fake).
// Returns { suggestion, usage }. A failed or unreadable answer is not an
// error: the city stays empty with the question and the title blank.
export async function askAi(create, pages) {
  try {
    const msg = await create({
      model: PLAN_AI_MODEL,
      max_tokens: 400,
      thinking: { type: 'disabled' },
      messages: [{ role: 'user', content: aiPrompt(pages) }],
    });
    const text = (msg?.content || []).filter((b) => b?.type === 'text').map((b) => b.text).join('');
    return { suggestion: suggestionOf(parseAiJson(text)), usage: msg?.usage || null };
  } catch (e) {
    console.warn('[guide-analyze] AI suggestion failed', String(e?.message || e));
    return { suggestion: suggestionOf(null), usage: null };
  }
}

// The uploaded file's bytes, or a GuideError.
async function uploadBytes(bucket, path) {
  const file = bucket.file(path);
  const [exists] = await file.exists();
  if (!exists) throw new GuideError(404, "That upload wasn't found. Upload the PDF again.");
  const [meta] = await file.getMetadata().catch(() => [{}]);
  if (Number(meta?.size) > MAX_PDF_BYTES) throw new GuideError(400, 'That PDF is over 25 MB.');
  const [bytes] = await file.download();
  return new Uint8Array(bytes);
}

// POST /api/guide-analyze.
export async function analyzeGuide({ uid, body, db, bucket, create }) {
  const uploadPath = body?.uploadPath;
  if (!uploadPathOk(uid, uploadPath)) throw new GuideError(400, 'That upload is not yours or has a bad name.');
  const pdf = await readPdf(await uploadBytes(bucket, uploadPath));
  const { suggestion, usage } = await askAi(create, pdf.pages);
  const duplicates = await findDuplicates(db, { sha256: pdf.sha256, cityId: suggestion.cityId, title: suggestion.title });
  return {
    body: { ...suggestion, pageCount: pdf.pageCount, sizeBytes: pdf.sizeBytes, sha256: pdf.sha256, duplicates },
    usage,
  };
}

// POST /api/guide-publish. Everything is checked again here; the AI's guess
// is never enough on its own (the city comes from the request, which the
// person confirmed).
export async function publishGuide({ uid, body, db, bucket, now = FieldValue.serverTimestamp() }) {
  const { uploadPath, cityId, replaceGuideId, confirmDuplicate } = body || {};
  if (!uploadPathOk(uid, uploadPath)) throw new GuideError(400, 'That upload is not yours or has a bad name.');
  if (!isKnownCity(cityId)) throw new GuideError(400, 'Pick one of the app\'s cities, or Global/World.');
  if (!titleOk(body?.title)) throw new GuideError(400, 'The title needs 3 to 80 characters.');
  if (!GUIDE_TYPES.includes(body?.type)) throw new GuideError(400, 'Pick a guide type.');
  const title = cleanTitle(body.title);
  const type = body.type;
  let oldRef = null;
  let old = null;
  if (replaceGuideId != null) {
    if (typeof replaceGuideId !== 'string' || !GUIDE_ID.test(replaceGuideId)) throw new GuideError(400, 'That guide to replace is not valid.');
    oldRef = db.collection('city_guides').doc(replaceGuideId);
    const snap = await oldRef.get();
    old = snap.exists ? snap.data() : null;
    if (old?.status !== 'live') throw new GuideError(409, 'The guide to replace is not live anymore.');
  }
  const bytes = await uploadBytes(bucket, uploadPath);
  const pdf = await readPdf(bytes);
  const duplicates = await findDuplicates(db, { sha256: pdf.sha256, cityId, title, except: replaceGuideId || null });
  if (duplicates.length && confirmDuplicate !== true) {
    throw new GuideError(409, 'A live guide looks the same. Publish anyway to keep both.', { code: 'duplicate', duplicates });
  }

  const guideId = newGuideId();
  const dest = `guides/${cityId}/${guideId}.pdf`;
  const fileName = fileNameOf(title);
  // The download token the stored URL carries (see publicUrlOf).
  const downloadToken = randomUUID();
  await bucket.file(dest).save(Buffer.from(bytes), {
    resumable: false,
    contentType: 'application/pdf',
    metadata: {
      contentType: 'application/pdf',
      contentDisposition: `attachment; filename="${fileName}"`,
      cacheControl: 'public, max-age=3600',
      metadata: { firebaseStorageDownloadTokens: downloadToken },
    },
  });
  const url = publicUrlOf(bucket.name, dest, downloadToken);
  const chunks = chunksOf(guideTextOf(pdf.pages));
  const guideRef = db.collection('city_guides').doc(guideId);
  const textRef = db.collection('city_guide_text').doc(guideId);
  const b = db.batch();
  b.set(guideRef, {
    cityId,
    title,
    type,
    url,
    fileName,
    pageCount: pdf.pageCount,
    sizeBytes: pdf.sizeBytes,
    sha256: pdf.sha256,
    status: 'live',
    createdAt: now,
    updatedAt: now,
    createdBy: uid,
    ...(oldRef ? { replaces: replaceGuideId } : {}),
  });
  b.set(textRef, { cityId, title, type, pageCount: pdf.pageCount, chunks: chunks.length, updatedAt: now });
  chunks.forEach((text, i) => b.set(textRef.collection('chunks').doc(String(i)), { text }));
  if (oldRef) b.update(oldRef, { status: 'retired', replacedBy: guideId, updatedAt: now, retiredBy: uid });
  try {
    await b.commit();
  } catch (e) {
    // Nothing went live: the copy goes too, so no orphan stays public.
    await bucket.file(dest).delete().catch(() => {});
    throw e;
  }
  // The dropped file, and the replaced guide's public copy (its doc stays,
  // retired, as the record), best effort.
  await bucket.file(uploadPath).delete().catch(() => {});
  if (old) await deletePublished(bucket, old, replaceGuideId);
  return { guideId, cityId, title, type, url, fileName, pageCount: pdf.pageCount, sizeBytes: pdf.sizeBytes, status: 'live', ...(oldRef ? { replaced: replaceGuideId } : {}) };
}

async function deletePublished(bucket, guide, guideId) {
  if (!isKnownCity(guide?.cityId)) return;
  await bucket
    .file(`guides/${guide.cityId}/${guideId}.pdf`)
    .delete()
    .catch(() => {});
}

// POST /api/guide-remove: the guide leaves the app (status retired) and its
// public file is deleted, so a PDF published by mistake stops downloading.
// The doc stays as the record (title, city, sha256, who, when).
export async function removeGuide({ uid, body, db, bucket, now = FieldValue.serverTimestamp() }) {
  const guideId = body?.guideId;
  if (typeof guideId !== 'string' || !GUIDE_ID.test(guideId)) throw new GuideError(400, 'That guide is not valid.');
  const ref = db.collection('city_guides').doc(guideId);
  const snap = await ref.get();
  const g = snap.exists ? snap.data() : null;
  if (!g) throw new GuideError(404, 'That guide was not found.');
  if (g.status !== 'live') throw new GuideError(409, 'That guide is already removed.');
  await ref.update({ status: 'retired', updatedAt: now, retiredBy: uid });
  await deletePublished(bucket, g, guideId);
  return { guideId, status: 'retired' };
}

// The shared front door for the three routes: POST only, App Check (per
// APP_CHECK_MODE, like test-access and the AI routes, so the iPhone app
// isn't refused before App Attest), a verified sign-in, the burst limit,
// then the Test tab list checked on the server (api/_lib/testAccess.js),
// never the testTab claim alone. Sends the refusal itself and returns null,
// or returns the account.
export async function guideGate(req, res, key) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return null;
  }
  if (!(await appCheckGate(req, res, key))) return null;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return null;
  }
  if (isRateLimited(req, key, { ...GUIDE_LIMITS[key], id: account.uid })) {
    res.status(429).json({ error: 'Too many tries. Wait a bit, then try again.' });
    return null;
  }
  if (!testAccessAllowed(account)) {
    res.status(403).json({ error: 'Only the Test tab accounts can do this.' });
    return null;
  }
  return account;
}

export function bodyOf(req) {
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    return b && typeof b === 'object' ? b : {};
  } catch {
    throw new GuideError(400, 'Body must be JSON.');
  }
}

// A thrown error as the route's answer: a GuideError's own status and plain
// message; anything else 500 (or 503 without the service account), with the
// detail in the server logs only.
export function sendGuideError(res, e, key, missingMarker) {
  if (e instanceof GuideError) {
    res.status(e.status).json({ error: e.message, ...e.extra });
    return;
  }
  const msg = String(e?.message || e);
  if (missingMarker && msg.includes(missingMarker)) {
    res.status(503).json({ error: 'FIREBASE_SERVICE_ACCOUNT is not set in Vercel.' });
    return;
  }
  console.error(`[${key}] failed:`, msg);
  res.status(500).json({ error: 'Something went wrong. Try again.' });
}
