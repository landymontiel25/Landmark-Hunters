import { adminBucket, adminDb, SERVICE_ACCOUNT_MISSING } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { bodyOf, guideGate, removeGuide, sendGuideError } from './_lib/guideDropper.js';

// PDF DROPPER (owner, 2026-12-25): Remove on a live guide. POST { guideId }.
// Test tab accounts only (guideGate). The guide is marked retired, so it
// leaves the app's Guides at once (the live listener) and Mapr within its
// 5-minute cache (api/_lib/cityGuideText.js), and its public PDF is deleted,
// so a file published by mistake stops downloading. The city_guides doc
// stays as the record (title, city, sha256, who and when).
const KEY = 'guide-remove';

async function handler(req, res) {
  const account = await guideGate(req, res, KEY);
  if (!account) return;
  try {
    const body = bodyOf(req);
    const bucket = await adminBucket();
    if (!bucket) return res.status(503).json({ error: 'VITE_FIREBASE_STORAGE_BUCKET is not set in Vercel.' });
    return res.status(200).json(await removeGuide({ uid: account.uid, body, db: adminDb(), bucket }));
  } catch (e) {
    return sendGuideError(res, e, KEY, SERVICE_ACCOUNT_MISSING);
  }
}

export default withCors(handler);
