import { FieldValue } from 'firebase-admin/firestore';
import { PICKABLE_REGIONS } from '../../src/data/regions.js';
import { CITY_ARRIVED_MESSAGE, regionForCityRequest } from '../../src/lib/cityArrival.js';
import { sendPushToUser } from './push.js';
import { notificationOn } from './notificationPrefs.js';

// "Your city has been added" (onboarding's hometown step, 2026-12-07). A
// person whose hometown isn't in the app leaves a request at
// city_requests/{uid} (src/lib/cityRequests.js). Each night (runDaily in
// maprNightly.js) and on demand (admin-jobs { action: 'city-arrivals' }),
// every open request (no notifiedAt) is checked against the cities a user
// can pick; one that now matches gets an inbox row and a push with
// CITY_ARRIVED_MESSAGE, and the request is marked notifiedAt in the same
// transaction as the row, so it never sends twice.
//
// Follows the cityArrived switch in notificationPrefs (owner, 2026-12-15:
// every notification type can be turned off; before that this one had no
// switch because the person asked for it). Off: no inbox row and no push,
// and the request is still marked notifiedAt so it's settled. The push
// also follows their device-wide push setting (sendPushToUser).
//
// Matching is regionForCityRequest (src/lib/cityArrival.js), the same
// function the hometown step uses, so the two never disagree.

export async function runCityArrivals(db, { nowMs = Date.now(), regions = PICKABLE_REGIONS, push = sendPushToUser } = {}) {
  const snap = await db.collection('city_requests').get();
  const out = { open: 0, matched: 0, notified: 0, pushed: 0 };
  for (const d of snap.docs) {
    const req = d.data() || {};
    if (req.notifiedAt) continue;
    out.open++;
    const region = regionForCityRequest(req, regions);
    if (!region) continue;
    out.matched++;
    // The doc id is the uid (firestore.rules makes req.uid equal it).
    const uid = d.id;
    try {
      const on = await notificationOn(db, uid, 'cityArrived');
      // Re-read inside the transaction: another run may have told them,
      // or they may have asked for a different city since.
      const told = await db.runTransaction(async (tx) => {
        const cur = await tx.get(d.ref);
        const now = cur.exists ? cur.data() || {} : null;
        if (!now || now.notifiedAt || now.cityKey !== req.cityKey || now.cityLabel !== req.cityLabel) return false;
        if (on) tx.set(db.collection('notifications').doc(), { uid, type: 'city_arrived', message: CITY_ARRIVED_MESSAGE, read: false, createdAt: FieldValue.serverTimestamp(), createdAtMs: nowMs, region: region.id });
        tx.update(d.ref, { notifiedAt: FieldValue.serverTimestamp(), notifiedAtMs: nowMs, region: region.id });
        return true;
      });
      if (!told || !on) continue;
      out.notified++;
      const sent = await push(uid, { title: 'Landmark Hunters', body: CITY_ARRIVED_MESSAGE, data: { type: 'city_arrived', region: region.id }, pref: 'cityArrived' }).catch(() => null);
      if (sent?.sent > 0) out.pushed++;
    } catch (e) {
      console.error('city arrival failed:', e?.message || e);
    }
  }
  return out;
}
