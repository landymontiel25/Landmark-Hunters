import { adminBucket, adminDb, SERVICE_ACCOUNT_MISSING } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { bodyOf, guideGate, publishGuide, sendGuideError } from './_lib/guideDropper.js';

// PDF DROPPER (owner, 2026-12-25), step 3: the person pressed Publish.
// POST { uploadPath, cityId, title, type, replaceGuideId?, confirmDuplicate? }.
// Test tab accounts only (guideGate). Re-checks everything here: the upload
// is the caller's and a readable PDF, cityId is one of the app's cities,
// the title is 3-80 characters, the type is city, ski or other. A live guide
// with the same file, or the same city and title, answers 409 { code:
// 'duplicate', duplicates } unless confirmDuplicate is true. Then the PDF is
// copied to guides/{cityId}/{guideId}.pdf, and city_guides/{guideId} (live),
// its text for Mapr (city_guide_text) and, with replaceGuideId, the old guide
// marked retired (replacedBy) go in one batch. The upload is deleted.
const KEY = 'guide-publish';

async function handler(req, res) {
  const account = await guideGate(req, res, KEY);
  if (!account) return;
  try {
    const body = bodyOf(req);
    const bucket = await adminBucket();
    if (!bucket) return res.status(503).json({ error: 'VITE_FIREBASE_STORAGE_BUCKET is not set in Vercel.' });
    return res.status(200).json(await publishGuide({ uid: account.uid, body, db: adminDb(), bucket }));
  } catch (e) {
    return sendGuideError(res, e, KEY, SERVICE_ACCOUNT_MISSING);
  }
}

export default withCors(handler);
