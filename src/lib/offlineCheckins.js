import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';
import { putJob, listJobs, registerOutboxHandler, updateJob } from './outbox';
import { uploadCheckinPhotoFile, addCheckinPhotoURL } from './leaderboard';
import { OFFLINE_FREE_PER_DAY, presenceLabel, offlineCheckinDecision } from './presence';
import { CHECKIN_RADIUS_ON } from './maprConstants.js';
import { PHOTO_IN_PROGRESS_MESSAGE } from './photoCheckMessages';
import { PAYWALL_ON } from './featureFlags';
import { hasProFeature } from './proFeatures';
import { ENDED_STATES, normalizeEntitlement } from './entitlement';
import { aiAllowed } from './aiConsent';
import { VISITS_PROVEN } from './visitProof.js';

// Check-ins made with no internet (owner, 2026-11-24). GPS works offline, so
// the phone keeps the fix, the moment, the photo and the rating in its
// outbox (outbox.js) and syncs them when it's back online: the server
// (api/offline-checkin.js) creates the check-in, checks the fix (and the
// photo when the fix was close but not inside the radius) and pays only
// then. Free accounts: OFFLINE_FREE_PER_DAY a day; Pro: no limit.

// What counts is where they were when they checked in, never where they are
// when the phone gets signal back (owner, 2026-11-24). The phone knows the
// fix it just saved, so the message says how this one will go.
export const OFFLINE_HINT_RADIUS =
  "You're offline. Check in anyway: it counts from where you are right now, so if you're within 30 meters of the place you'll get the points once you're back online, wherever you are then.";
// With the radius off for everyone (maprConstants CHECKIN_RADIUS_ON) there's
// no distance to mention.
export const OFFLINE_HINT_ANYWHERE = "You're offline. Check in anyway: you'll get the points once you're back online, wherever you are then.";
export const offlineHint = (radiusOn = CHECKIN_RADIUS_ON) => (radiusOn ? OFFLINE_HINT_RADIUS : OFFLINE_HINT_ANYWHERE);
export const OFFLINE_HINT = offlineHint();
export const OFFLINE_SAVED_MESSAGE =
  "You're offline, so this check-in is saved on your phone. It counts from where you were when you checked in, so you'll get the points once you're back online, wherever you are then.";

// The "Saved on your phone" line for the fix this check-in was saved with.
export function offlineSavedMessage(landmark, fix, nowMs = Date.now(), { radiusOn = CHECKIN_RADIUS_ON } = {}) {
  const lead = "You're offline, so this check-in is saved on your phone.";
  const anywhere = "no matter where you are then";
  if (!radiusOn) return `${lead} You'll get the points when you're back online, ${anywhere}.`;
  const d = offlineCheckinDecision({ place: landmark, fix, capturedAtMs: nowMs, nowMs });
  if (d.tier === 'gps') return `${lead} You were within ${d.radiusMeters} meters when you checked in, so you'll get the points when you're back online, ${anywhere}.`;
  if (d.tier === 'photo') {
    return `${lead} You were about ${Math.round(d.distanceMeters)} meters away when you checked in, outside its ${d.radiusMeters}-meter check-in area, so it earns points when you're back online only if your photo shows the place, ${anywhere}.`;
  }
  if (d.reason === 'too-far') return `${lead} You were too far from the place when you checked in, so it'll be saved but won't earn points.`;
  return OFFLINE_SAVED_MESSAGE;
}
// With the paywall off (featureFlags PAYWALL_ON) nothing mentions Pro.
export const offlineLimitMessage = (paywallOn = PAYWALL_ON) =>
  `You've used today's ${OFFLINE_FREE_PER_DAY} offline check-ins.${paywallOn ? ' Pro has no limit.' : ''} Check in here again when you're back online.`;
export const OFFLINE_LIMIT_MESSAGE = offlineLimitMessage();
// Shown before Post, offline, once today's offline allowance is used: the
// check-in needs a connection to check where you are, so it says so up
// front instead of failing after the rating is filled in (pre-launch,
// 2026-12-31).
export const offlineCantCheckinMessage = (paywallOn = PAYWALL_ON) =>
  `You can't check in offline right now. You've used today's ${OFFLINE_FREE_PER_DAY} offline check-ins, so this one needs a connection to check where you are.${paywallOn ? ' Pro has no limit.' : ''} Keep this open and post when you're back online.`;
export const OFFLINE_CANT_CHECKIN_MESSAGE = offlineCantCheckinMessage();
export const offlineCheckinBlocked = (uid, { online = true, nowMs = Date.now() } = {}) => !online && !!uid && !canCheckInOffline(uid, nowMs);
export const OFFLINE_CHECKIN_SYNCED_EVENT = 'lh:offline-checkin-synced';
export const OFFLINE_NEEDS_GPS_MESSAGE = "I couldn't get your GPS position, so this check-in can't be saved offline. Try again in the open.";

const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const COUNT_KEY = (uid) => `lh.offlineCheckins.${uid}`;
const PRO_KEY = (uid) => `lh.pro.${uid}`;
const readJson = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or blocked: the server still enforces the limit */
  }
};

// The server's entitlement (entitlements/{uid}, server-written; the same
// shape /api/store-verify answers with, entitlement.js), as last seen
// online: lh.entitlement.{uid}. It's only a hint for offline; the server
// decides for real on sync. Applying it also sets the server Pro flag
// (lh.pro.{uid}), replaces this phone's Trip Passes with the server's (so a
// reinstall gets them back; refunded or revoked ones are left out), and
// clears the App Store flag when the server says the subscription ended
// (expired, refunded, revoked, or moved to another account).
const ENTITLEMENT_KEY = (uid) => `lh.entitlement.${uid}`;
export const serverEntitlementCached = (uid) => (uid ? normalizeEntitlement(readJson(ENTITLEMENT_KEY(uid), null)) : null);
export function setServerEntitlementCached(uid, raw) {
  const ent = normalizeEntitlement(raw);
  if (!uid || !ent) return null;
  writeJson(ENTITLEMENT_KEY(uid), ent);
  writeJson(PRO_KEY(uid), ent.pro);
  // A pass bought here that the server hasn't verified yet (pending: true,
  // purchases.js retries it) stays until the server has it.
  // Only passes the server still counts (never a refunded or revoked one).
  const fromServer = ent.tripPasses.filter((p) => p.revoked !== true && p.active !== false).map((p) => ({ id: p.tripId, until: Number(p.expiresAt) || 0 }));
  const waiting = tripPassesCached(uid).filter((p) => p.pending === true && !fromServer.some((x) => x.id === p.id));
  writeJson(TRIP_PASS_KEY(uid), [...fromServer, ...waiting]);
  if (ENDED_STATES.includes(ent.state)) setStoreProCached(uid, false);
  return ent;
}
const serverSaysEnded = (uid) => ENDED_STATES.includes(serverEntitlementCached(uid)?.state);

// Reads entitlements/{uid} and applies it: { ok: true, entitlement } (a
// missing doc is state 'none' and changes nothing on the phone), or
// { ok: false, entitlement: <the cached copy> } when it can't be read.
export async function refreshServerEntitlement(uid, { getDocFn = getDoc } = {}) {
  if (!db || !uid) return { ok: false, entitlement: serverEntitlementCached(uid) };
  try {
    const snap = await getDocFn(doc(db, 'entitlements', uid));
    if (!snap.exists()) {
      writeJson(PRO_KEY(uid), false);
      return { ok: true, entitlement: normalizeEntitlement({}) };
    }
    return { ok: true, entitlement: setServerEntitlementCached(uid, snap.data() || {}) };
  } catch {
    return { ok: false, entitlement: serverEntitlementCached(uid) };
  }
}

// Pro, as last seen online. Offline the phone goes by that.
export async function refreshPro(uid) {
  if (!db || !uid) return false;
  const r = await refreshServerEntitlement(uid);
  return r.ok ? r.entitlement?.pro === true : readJson(PRO_KEY(uid), false);
}
// Pro bought in the App Store (purchases.js), kept apart from the server's
// answer so refreshPro can't wipe it and a lapsed subscription can't wipe a
// server-granted Pro. Either one unlocks Pro on the phone.
const STORE_PRO_KEY = (uid) => `lh.storePro.${uid}`;
export function setStoreProCached(uid, pro) {
  if (!uid) return;
  if (pro === true) writeJson(STORE_PRO_KEY(uid), true);
  else {
    try {
      localStorage.removeItem(STORE_PRO_KEY(uid));
    } catch {
      /* storage blocked: nothing was saved either */
    }
  }
}
export const isStoreProCached = (uid) => readJson(STORE_PRO_KEY(uid), false) === true;
export const isServerProCached = (uid) => readJson(PRO_KEY(uid), false) === true;

// Trip passes bought on this phone (purchases.js): lh.tripPass.{uid} holds
// [{ id, until }]. The app has no "active trip" to check a check-in against,
// so a pass is Pro until `until` (the trip's last scheduled stop ends, or
// the end of the day it was bought, whichever is later).
const TRIP_PASS_KEY = (uid) => `lh.tripPass.${uid}`;
export function tripPassesCached(uid) {
  const list = readJson(TRIP_PASS_KEY(uid), []);
  return Array.isArray(list) ? list.filter((p) => p && typeof p.id === 'string') : [];
}
// pending: bought here but not verified by the server yet.
export function setTripPassCached(uid, tripId, untilMs, { pending = false } = {}) {
  if (!uid || !tripId) return;
  const rest = tripPassesCached(uid).filter((p) => p.id !== tripId);
  writeJson(TRIP_PASS_KEY(uid), [...rest, { id: tripId, until: Number(untilMs) || 0, ...(pending ? { pending: true } : {}) }]);
}
export const hasActiveTripPass = (uid, nowMs = Date.now()) => !!uid && tripPassesCached(uid).some((p) => p.until > nowMs);

// The App Store flag is only a hint: it never counts once the server says
// the subscription ended or was refunded.
export const isProCached = (uid, nowMs = Date.now()) =>
  isServerProCached(uid) || (isStoreProCached(uid) && !serverSaysEnded(uid)) || hasActiveTripPass(uid, nowMs);

// Offline check-ins made today on this phone, waiting or already synced.
export function offlineCheckinsToday(uid, nowMs = Date.now()) {
  const c = readJson(COUNT_KEY(uid), {});
  return c.day === dayOf(nowMs) ? c.count || 0 : 0;
}
function countOne(uid, nowMs) {
  writeJson(COUNT_KEY(uid), { day: dayOf(nowMs), count: offlineCheckinsToday(uid, nowMs) + 1 });
}
// The one Pro gate (proFeatures.js): more than OFFLINE_FREE_PER_DAY a day.
export const canCheckInOffline = (uid, nowMs = Date.now()) =>
  hasProFeature('unlimitedOfflineCheckins', isProCached(uid, nowMs)) || offlineCheckinsToday(uid, nowMs) < OFFLINE_FREE_PER_DAY;

/**
 * Saves a check-in on the phone. fix: { lat, lng, accuracy, timestamp }.
 * review: the rating to save once it syncs (submitReview args, no photos),
 * photos: the picked photo Files. Returns the job.
 */
export async function queueOfflineCheckin({ uid, landmark, fix, review = null, photos = [], nowMs = Date.now() }) {
  const job = await putJob({
    uid,
    kind: 'checkin',
    payload: {
      region: landmark.regionId ?? landmark.region,
      landmarkId: landmark.id,
      landmarkName: landmark.name,
      fix: { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, timestamp: fix.timestamp, ...(typeof fix.mocked === 'boolean' ? { mocked: fix.mocked } : {}) },
      capturedAtMs: nowMs,
      review,
    },
    files: photos.slice(0, 3),
    giveUpNotice: `Your offline check-in at ${landmark.name} couldn't be sent.`,
  });
  countOne(uid, nowMs);
  return job;
}

export const pendingOfflineCheckins = (uid) => listJobs(uid, 'checkin');

// What the traveler hears once it synced.
export function syncedNotice(name, out, { proven = VISITS_PROVEN } = {}) {
  if (out.reason === 'offline-limit') return `Your offline check-in at ${name} was over today's ${out.limit || OFFLINE_FREE_PER_DAY} offline check-ins, so it wasn't saved.`;
  if (!out.saved) return `Your offline check-in at ${name} couldn't be saved.`;
  if (out.sameDay) return `Your offline check-in at ${name} synced. You'd already checked in there that day.`;
  if (out.verified) {
    // With the check-in radius off nothing was checked: it only synced (visitProof.js).
    const head = `Your offline check-in at ${name} synced${proven ? " and it's verified" : ''}.`;
    return out.awarded > 0 ? `${head} +${out.awarded} points.` : head;
  }
  const why = presenceLabel({ verified: false, reason: out.reason }) || 'Not verified';
  if (out.reason === 'ai-off') return `Your offline check-in at ${name} synced. It wasn't verified by photo because Mapr AI is off (the photo check uses AI), so it didn't earn points. Turn on Mapr AI in Settings to have photos checked.`;
  const extra = out.reason === 'photo-not-of-place' ? 'the photo doesn\'t show the place' : out.reason === 'duplicate-photo' ? 'the photo was already used by another account or at another place' : out.reason === 'needs-photo' ? 'you weren\'t close enough and there was no photo' : why.replace(/^Not verified: /, '').toLowerCase();
  return `Your offline check-in at ${name} synced, but it couldn't be verified (${extra}), so it didn't earn points.`;
}

// Sends one waiting check-in. Hooks are passed in so this file needs no
// rating code (CheckInContext wires saveReview).
export function makeCheckinHandler({ fetchImpl = (...a) => fetch(...a), upload = uploadCheckinPhotoFile, addPhoto = addCheckinPhotoURL, saveReview = null, onSynced = null } = {}) {
  return async (job) => {
    const p = job.payload;
    // The first photo goes up first: the server may need it to verify.
    let photoURLs = p.photoURLs || [];
    if (job.files?.length && photoURLs.length < job.files.length) {
      try {
        for (const f of job.files.slice(photoURLs.length)) {
          photoURLs = [...photoURLs, await upload(job.uid, p.landmarkId, f)];
          // Kept on the job, so a retry never uploads it twice.
          await updateJob(job.id, { payload: { ...p, photoURLs } });
        }
      } catch {
        return { retry: true, error: 'photo upload' };
      }
    }
    let r;
    try {
      r = await fetchImpl(`${API_BASE}/api/offline-checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        // Mapr AI off (aiConsent.js): the server skips the AI photo check,
        // and the photo URL isn't sent for one.
        body: JSON.stringify({ clientId: job.id, region: p.region, landmarkId: p.landmarkId, fix: p.fix, capturedAtMs: p.capturedAtMs, ...(aiAllowed() ? { photoURL: photoURLs[0] || null } : { photoURL: null, aiOff: true }) }),
      });
    } catch {
      return { retry: true, error: 'network' };
    }
    const out = await r.json().catch(() => ({}));
    // Another sync of this place's visit is still running its photo
    // check: say so, and try again later on its own.
    if (r.status === 409 && out.inProgress) return { retry: true, error: 'in-progress', notice: PHOTO_IN_PROGRESS_MESSAGE, tone: 'info' };
    if (!r.ok) {
      // A request the server will never take (400, 403): tell them and stop.
      if (r.status === 400 || r.status === 403) return { drop: true, notice: `Your offline check-in at ${p.landmarkName} couldn't be sent.` };
      return { retry: true, error: out.error || `HTTP ${r.status}` };
    }
    // Saved: the photos go on the check-in's gallery, then the rating.
    if (out.saved) {
      for (const url of photoURLs) await addPhoto(job.uid, p.landmarkId, url).catch(() => {});
      if (p.review && saveReview) await saveReview(p.review).catch(() => {});
    }
    onSynced?.(job, out);
    return { done: true, notice: syncedNotice(p.landmarkName, out), tone: out.verified ? 'success' : 'info' };
  };
}

export function registerOfflineCheckins(hooks) {
  registerOutboxHandler('checkin', makeCheckinHandler(hooks));
}
