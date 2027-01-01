import Anthropic from '@anthropic-ai/sdk';
import { adminBucket, adminDb, SERVICE_ACCOUNT_MISSING } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { takeAiCall } from './_lib/aiGuard.js';
import { refuseWithoutAiConsent } from './_lib/aiConsent.js';
import { recordAiSpend, spendWritten } from './_lib/spendCap.js';
import { PLAN_AI_MODEL } from './_lib/aiModels.js';
import { AI_LONG_TIMEOUT_MS } from './_lib/upstream.js';
import { analyzeGuide, bodyOf, GUIDE_LIMITS, guideGate, sendGuideError, uploadPathOk } from './_lib/guideDropper.js';

// PDF DROPPER (owner, 2026-12-25), step 2: Mapr reads a dropped PDF.
// POST { uploadPath } (guide_uploads/<caller uid>/<id>.pdf). Test tab
// accounts only (api/_lib/guideDropper.js guideGate). Checks it's a real,
// readable PDF, then asks the model for its city, title and type from the
// first 15 pages and the app's city list. Answers { cityId | null,
// cityConfidence, cityReason, question?, title, type, typeReason, pageCount,
// sizeBytes, sha256, duplicates }. An unsure city comes back null with the
// question; nothing is published here. Not a PDF, locked or unreadable: 400
// in plain words. Counts against the ai-guide daily quota and the AI dollar
// breaker like every model route.
const KEY = 'guide-analyze';
// The model call's own count (daily quota, dollar breaker), under its own
// key so the burst limit guideGate already took isn't counted twice.
export const AI_KEY = 'guide-analyze-ai';

async function handler(req, res) {
  const account = await guideGate(req, res, KEY);
  if (!account) return;
  // Mapr AI turned off on this account: the PDF never goes to the model.
  if (await refuseWithoutAiConsent(account, res)) return;
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: 'AI is not set up yet. Add ANTHROPIC_API_KEY in Vercel.' });
  try {
    const body = bodyOf(req);
    // A bad path is refused before anything counts toward the day's AI use.
    if (!uploadPathOk(account.uid, body.uploadPath)) return res.status(400).json({ error: 'That upload is not yours or has a bad name.' });
    const call = await takeAiCall(req, account, { key: AI_KEY, ...GUIDE_LIMITS[KEY] });
    if (!call.ok) return res.status(429).json(call.body);
    const bucket = await adminBucket();
    if (!bucket) return res.status(503).json({ error: 'VITE_FIREBASE_STORAGE_BUCKET is not set in Vercel.' });
    const client = new Anthropic({ timeout: AI_LONG_TIMEOUT_MS, maxRetries: 0 });
    const out = await analyzeGuide({ uid: account.uid, body, db: adminDb(), bucket, create: (r) => client.messages.create(r) });
    if (out.usage) {
      recordAiSpend(PLAN_AI_MODEL, out.usage);
      await spendWritten();
    }
    return res.status(200).json(out.body);
  } catch (e) {
    return sendGuideError(res, e, KEY, SERVICE_ACCOUNT_MISSING);
  }
}

export default withCors(handler);
