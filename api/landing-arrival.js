import { verifyIdToken } from './_lib/verifyAuth.js';
import { pointsAppCheckGate } from './_lib/appCheck.js';
import { isRateLimited } from './_lib/rateLimit.js';
import { adminDb } from './_lib/firebaseAdmin.js';
import { withCors } from './_lib/cors.js';
import { ensureServerPlacePacks } from './_lib/placePacks.js';
import { recordLanding } from './_lib/landingBonus.js';
import { canonicalLandmarkId, canonicalRegionId, getLandmark, getRegion } from '../src/data/regions.js';
import { fallbackAirport, isMajorAirportPlace } from '../src/lib/landing.js';

// A claimed landing at a major airport (owner, 2026-12-25). The phone
// detects the transition into an airport's radius (src/lib/landing.js,
// components/LandingPrompt.jsx) and reports it here with the current
// fix and its stored prior fix from before the trip. The server loads
// the airport itself (catalog, place packs, or the one SLC fallback
// until the catalog has it; never a user-added place), re-judges the
// evidence, and on a pass creates the one pending +10
// (api/_lib/landingBonus.js) and sends the notification: an inbox row
// and a push under the airportLanding switch. The +10 pays later, in
// the check-in payout transaction, once the airport check-in verifies.
//
// Nothing here can fire while the app is closed: no background location
// and no local notifications in the current build, so the phone only
// reports when it is open or returns to the foreground at the airport.
// Guests are allowed; their bonus is held with their check-in points
// until sign-up (extendLandingForHeld in api/verify-checkin.js).

export const LANDING_RATE_LIMIT = { limit: 20, windowMs: 60 * 60 * 1000 };

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!(await pointsAppCheckGate(req, res, 'landing-arrival'))) return;
  const account = await verifyIdToken(req);
  if (!account) {
    res.status(401).json({ error: 'Sign in first.' });
    return;
  }
  if (isRateLimited(req, 'landing-arrival', { ...LANDING_RATE_LIMIT, id: account.uid })) {
    res.status(429).json({ error: 'Too many requests. Wait a bit and try again.' });
    return;
  }
  const { region: rawRegion, landmarkId: rawId, fix, priorFix } = req.body || {};
  if (typeof rawRegion !== 'string' || !/^[a-z0-9-]{1,60}$/.test(rawRegion) || typeof rawId !== 'string' || !/^[\w.-]{1,300}$/.test(rawId)) {
    res.status(400).json({ error: 'region and landmarkId are required.' });
    return;
  }
  try {
    await ensureServerPlacePacks();
    const region = canonicalRegionId(rawRegion);
    const landmarkId = canonicalLandmarkId(rawId, region);
    const place = getLandmark(region, landmarkId) || fallbackAirport(region, landmarkId);
    if (!place || !isMajorAirportPlace(place)) {
      res.status(200).json({ ok: true, landing: false, reason: 'not-airport' });
      return;
    }
    const out = await recordLanding(adminDb(), account.uid, {
      place,
      region,
      regionInfo: getRegion(region),
      fix,
      priorFix,
    });
    res.status(200).json({ ok: true, ...out });
  } catch (err) {
    console.error('landing-arrival failed', err);
    res.status(500).json({ error: 'Could not check this landing.' });
  }
}

export default withCors(handler);
