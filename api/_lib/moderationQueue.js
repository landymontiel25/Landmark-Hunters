import { FieldValue } from 'firebase-admin/firestore';
import { sendAlert } from './alert.js';
import { isFirestoreId, blockedEitherWay } from './tipsServer.js';
import { moderateTip } from './tipModeration.js';
import { moderateLandmark } from './landmarkModeration.js';
import { screenText } from '../../src/lib/textFilter.js';
import { isPlainText } from './userText.js';

// The moderation queue (docs/moderation.md). reports/{id} is server-only
// (firestore.rules denies every client): one doc per report, and one per
// review or reply the word filter held. The admin dashboard's Content page
// reads it through api/admin-jobs.js (reports-queue) and decides each
// target there (report-decide): remove the content, dismiss the reports,
// or eject (disable) the account behind it. Every new doc sends an alert
// (api/_lib/alert.js, ALERT_WEBHOOK_URL) so a person looks within 24 hours.
//
//   kind       what was reported, and targetId
//   review     a rating's comment              reviews/{id}
//   photo      a rating's photos               reviews/{id}
//   place-photo a place's shared picture       community_photos/{region}__{landmarkId}
//   reply      a reply under a rating          reviews/{reviewId}/replies/{id}, as "reviewId/replyId"
//   tip        a tip                           tips/{id}
//   landmark   an added landmark               custom_landmarks/{id}
//   profile    a profile (name, bio, picture)  users/{uid}
//   itinerary  a shared itinerary link         shared_itineraries/{id}
// Held by the word filter (source 'filter'):
//   review     held: true on the rating itself (firestore.rules)
//   reply      reply-held: the reply waits here, not under the rating

export const REPORT_KINDS = ['review', 'photo', 'place-photo', 'reply', 'tip', 'landmark', 'profile', 'itinerary'];
export const REPORT_REASONS = ['spam', 'offensive', 'false', 'private-info', 'other'];
export const REPORT_DECISIONS = ['remove', 'dismiss', 'eject'];
const QUEUE_LIMIT = 300;
const TEXT_MAX = 1000;

const KIND_LABEL = {
  review: 'a rating comment',
  photo: 'rating photos',
  'place-photo': "a place's shared picture",
  reply: 'a reply',
  'reply-held': 'a reply',
  tip: 'a tip',
  landmark: 'an added landmark',
  profile: 'a profile',
  itinerary: 'a shared itinerary',
};

const docKey = (s) => String(s).replace(/\//g, '~');
const clip = (s, n = TEXT_MAX) => String(s || '').slice(0, n);
const urls = (d) => (Array.isArray(d?.photoURLs) && d.photoURLs.length ? d.photoURLs : d?.photoURL ? [d.photoURL] : []).filter((u) => typeof u === 'string').slice(0, 5);

function replyParts(targetId) {
  const [reviewId, replyId, extra] = String(targetId || '').split('/');
  return extra === undefined && isFirestoreId(reviewId) && isFirestoreId(replyId) ? { reviewId, replyId } : null;
}

// The reported thing, as the owner will review it, or null when it's gone.
// { ownerUid, text, photoURLs, label, landmarkId, region }
export async function loadTarget(db, kind, targetId, { photoURL = null } = {}) {
  if (kind === 'reply') {
    const p = replyParts(targetId);
    if (!p) return null;
    const s = await db.collection('reviews').doc(p.reviewId).collection('replies').doc(p.replyId).get();
    if (!s.exists) return null;
    const r = s.data();
    return { ownerUid: r.uid || null, text: clip(r.text), photoURLs: [], label: r.userName || null };
  }
  if (!isFirestoreId(targetId)) return null;
  const col = { review: 'reviews', photo: 'reviews', 'place-photo': 'community_photos', tip: 'tips', landmark: 'custom_landmarks', profile: 'users', itinerary: 'shared_itineraries' }[kind];
  if (!col) return null;
  const s = await db.collection(col).doc(targetId).get();
  if (!s.exists) return null;
  const d = s.data();
  if (kind === 'review') return { ownerUid: d.userId, text: clip(d.comment), photoURLs: [], label: d.landmarkName || null, landmarkId: d.landmarkId || null, region: d.region || null };
  if (kind === 'photo') {
    const photos = urls(d);
    if (!photos.length || (photoURL && !photos.includes(photoURL))) return null;
    return { ownerUid: d.userId, text: '', photoURLs: photos, label: d.landmarkName || null, landmarkId: d.landmarkId || null, region: d.region || null };
  }
  if (kind === 'place-photo') return typeof d.url === 'string' ? { ownerUid: d.photoUid || null, text: '', photoURLs: [d.url], label: targetId.split('__')[1] || null, region: targetId.split('__')[0] || null } : null;
  if (kind === 'tip') return { ownerUid: d.authorUid, text: clip(d.text), photoURLs: urls(d), label: d.landmarkName || null, landmarkId: d.landmarkId || null, region: d.region || null };
  if (kind === 'landmark') return { ownerUid: d.createdBy || null, text: clip([d.name, d.summary].filter(Boolean).join('\n')), photoURLs: (d.images || []).slice(0, 5), label: d.name || null, landmarkId: d.id || targetId, region: d.region || null };
  if (kind === 'profile') {
    const text = [d.username ? `@${d.username}` : null, d.displayName, d.bio, d.link].filter(Boolean).join('\n');
    return { ownerUid: targetId, text: clip(text), photoURLs: d.avatarURL ? [d.avatarURL] : [], label: d.username || d.displayName || null };
  }
  if (kind === 'itinerary') {
    const text = [d.title, d.start?.name, Array.isArray(d.stopNames) ? d.stopNames.join(', ') : null].filter(Boolean).join('\n');
    return { ownerUid: d.ownerUid || null, text: clip(text), photoURLs: [], label: d.title || null, region: d.regionId || null };
  }
  return null;
}

async function alertNew(alert, kind, source, reason) {
  const what = KIND_LABEL[kind] || kind;
  const text =
    source === 'filter'
      ? `The word filter held ${what}. Review it on the admin dashboard's Content page (Reports) within 24 hours.`
      : `New report on ${what} (${reason}). Review it on the admin dashboard's Content page (Reports) within 24 hours.`;
  await alert({ route: 'safety', kind: source === 'filter' ? 'held' : 'report', text }).catch(() => false);
}

// One report from one person. A second report of the same thing by the same
// person changes nothing (and sends no second alert). [status, body]
export async function recordReport(db, { kind, targetId, reporterUid, reason = 'other', photoURL = null }, { nowMs = Date.now(), alert = sendAlert } = {}) {
  if (!REPORT_KINDS.includes(kind)) return [400, { error: 'Unknown kind.' }];
  if (typeof targetId !== 'string' || !targetId || targetId.length > 300) return [400, { error: 'targetId is required.' }];
  if (!REPORT_REASONS.includes(reason)) return [400, { error: 'Pick a reason.' }];
  if (photoURL != null && (typeof photoURL !== 'string' || photoURL.length > 1000)) return [400, { error: 'Bad photo.' }];
  const target = await loadTarget(db, kind, targetId, { photoURL });
  if (!target) return [404, { error: 'That is no longer there.' }];
  if (target.ownerUid && target.ownerUid === reporterUid) return [400, { error: "You can't report your own." }];
  const ref = db.collection('reports').doc(`${kind}_${docKey(targetId)}_${reporterUid}`);
  const fresh = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.exists && cur.data().status === 'open') return false;
    tx.set(ref, {
      kind,
      targetId,
      targetKey: `${kind}:${targetId}`,
      reporterUid,
      ownerUid: target.ownerUid || null,
      reason,
      source: 'report',
      status: 'open',
      text: target.text,
      photoURLs: target.photoURLs,
      label: target.label || null,
      landmarkId: target.landmarkId || null,
      region: target.region || null,
      createdAtMs: nowMs,
      createdAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
  if (fresh) await alertNew(alert, kind, 'report', reason);
  return [200, { ok: true }];
}

// Your rating's comment was held by the word filter (the app wrote it with
// held: true): it goes in the queue and the owner hears about it.
export async function recordHeldReview(db, uid, reviewId, { nowMs = Date.now(), alert = sendAlert } = {}) {
  if (!isFirestoreId(reviewId) || !reviewId.startsWith(`${uid}_`)) return [400, { error: 'reviewId is required.' }];
  const s = await db.collection('reviews').doc(reviewId).get();
  if (!s.exists || s.data().userId !== uid || s.data().held !== true) return [404, { error: 'No held rating of yours there.' }];
  const d = s.data();
  const ref = db.collection('reports').doc(`review_${reviewId}_filter`);
  const text = clip(d.comment);
  const fresh = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.exists && cur.data().status === 'open' && cur.data().text === text) return false;
    tx.set(ref, {
      kind: 'review',
      targetId: reviewId,
      targetKey: `review:${reviewId}`,
      reporterUid: null,
      ownerUid: uid,
      reason: 'filter',
      reasons: screenText(text, 'review').reasons,
      source: 'filter',
      status: 'open',
      text,
      photoURLs: [],
      label: d.landmarkName || null,
      landmarkId: d.landmarkId || null,
      region: d.region || null,
      createdAtMs: nowMs,
      createdAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
  if (fresh) await alertNew(alert, 'review', 'filter');
  return [200, { ok: true, held: true }];
}

// A reply the word filter would hold. Checked again here (the app's check
// is not trusted): a clean one is refused (post it normally), a blocked one
// is refused with the plain message, a held one waits in the queue and is
// written under the rating only if the owner dismisses (approves) it. The
// rating must be one the replier can reply to: there, not hidden from them,
// and no block either way with its author.
// The name a held reply posts under, checked as firestore.rules checks a
// reply's userName (nameFlagged): one the filter flags posts as "Explorer".
const replyName = (name) => {
  const n = clip(typeof name === 'string' ? name.trim() : '', 60);
  return n && screenText(n, 'displayName').verdict === 'ok' ? n : 'Explorer';
};

export async function holdReply(db, account, { reviewId, text, userName = null }, { nowMs = Date.now(), alert = sendAlert } = {}) {
  if (!isFirestoreId(reviewId) || typeof text !== 'string' || !text.trim() || text.length > 500) return [400, { error: 'reviewId and text are required.' }];
  if (!isPlainText(text)) return [400, { error: 'Replies are plain text: no HTML tags.', code: 'markup' }];
  const verdict = screenText(text, 'reply');
  if (verdict.verdict === 'block') return [400, { error: verdict.message, code: 'blocked' }];
  if (verdict.verdict !== 'hold') return [400, { error: 'Nothing to hold. Post it as usual.', code: 'clean' }];
  const s = await db.collection('reviews').doc(reviewId).get();
  if (!s.exists) return [404, { error: 'That rating is no longer there.' }];
  const r = s.data();
  if (r.held === true || (r.reportedBy || []).length >= 2) return [404, { error: 'That rating is no longer there.' }];
  if (r.userId && r.userId !== account.uid && (await blockedEitherWay(db, account.uid, r.userId))) return [404, { error: 'That rating is no longer there.' }];
  const replyId = db.collection('reviews').doc(reviewId).collection('replies').doc().id;
  const targetId = `${reviewId}/${replyId}`;
  await db.collection('reports').doc(`reply-held_${docKey(targetId)}`).set({
    kind: 'reply-held',
    targetId,
    targetKey: `reply-held:${targetId}`,
    reporterUid: null,
    ownerUid: account.uid,
    reason: 'filter',
    reasons: verdict.reasons,
    source: 'filter',
    status: 'open',
    text: clip(text.trim(), 500),
    reply: { uid: account.uid, userName: replyName(userName), text: clip(text.trim(), 500) },
    photoURLs: [],
    label: r.landmarkName || null,
    landmarkId: r.landmarkId || null,
    region: r.region || null,
    createdAtMs: nowMs,
    createdAt: FieldValue.serverTimestamp(),
  });
  await alertNew(alert, 'reply-held', 'filter');
  return [200, { ok: true, held: true, message: verdict.message }];
}

// The admin dashboard's list: open reports grouped by what they point at,
// most reported first, plus any rating hidden (held by the filter, or by 2+
// reports) that has no queue doc: a held save whose follow-up call never
// arrived, or reports from before this queue existed.
export async function reportsQueue(db) {
  const [open, hiddenReviews] = await Promise.all([
    db.collection('reports').where('status', '==', 'open').limit(QUEUE_LIMIT).get(),
    db.collection('reviews').where('hidden', '==', true).limit(100).get(),
  ]);
  const rows = new Map();
  for (const d of open.docs) {
    const r = d.data();
    const key = r.targetKey || `${r.kind}:${r.targetId}`;
    const row = rows.get(key) || {
      key,
      kind: r.kind,
      targetId: r.targetId,
      ownerUid: r.ownerUid || null,
      text: r.text || '',
      photoURLs: r.photoURLs || [],
      label: r.label || null,
      landmarkId: r.landmarkId || null,
      region: r.region || null,
      held: false,
      reasons: [],
      reportCount: 0,
      firstAt: r.createdAtMs || null,
      lastAt: r.createdAtMs || null,
    };
    if (r.source === 'filter') {
      row.held = true;
      row.reasons.push(...(r.reasons || ['filter']).map((x) => `filter: ${x}`));
    } else {
      row.reportCount += 1;
      row.reasons.push(r.reason || 'other');
    }
    row.firstAt = Math.min(row.firstAt ?? Infinity, r.createdAtMs ?? Infinity);
    row.lastAt = Math.max(row.lastAt ?? 0, r.createdAtMs ?? 0);
    rows.set(key, row);
  }
  for (const d of hiddenReviews.docs) {
    const key = `review:${d.id}`;
    const r = d.data();
    const held = r.held === true;
    const reported = (r.reportedBy || []).length;
    const row = rows.get(key);
    if (row) {
      row.held = row.held || held;
      row.reportCount = Math.max(row.reportCount, reported);
    } else {
      rows.set(key, { key, kind: 'review', targetId: d.id, ownerUid: r.userId || null, text: clip(r.comment), photoURLs: urls(r), label: r.landmarkName || null, landmarkId: r.landmarkId || null, region: r.region || null, held, reasons: held ? ['filter'] : [], reportCount: reported, firstAt: null, lastAt: null });
    }
  }
  const list = [...rows.values()].map((r) => ({ ...r, firstAt: Number.isFinite(r.firstAt) ? r.firstAt : null, lastAt: r.lastAt || null }));
  list.sort((a, b) => b.reportCount - a.reportCount || Number(b.held) - Number(a.held) || (a.firstAt || 0) - (b.firstAt || 0));
  return { rows: list };
}

async function closeReports(db, kind, targetId, status, nowMs) {
  const snap = await db.collection('reports').where('targetKey', '==', `${kind}:${targetId}`).get();
  const refs = snap.docs.filter((d) => d.data().status === 'open').map((d) => d.ref);
  for (let i = 0; i < refs.length; i += 400) {
    const b = db.batch();
    for (const r of refs.slice(i, i + 400)) b.update(r, { status, decidedAtMs: nowMs });
    await b.commit();
  }
  return refs.length;
}

// Takes the content down. Returns an error [status, body] or null.
async function removeContent(db, kind, targetId, nowMs) {
  if (kind === 'review' || kind === 'photo') {
    const ref = db.collection('reviews').doc(targetId);
    const s = await ref.get();
    if (!s.exists) return null;
    const d = s.data();
    const reported = (d.reportedBy || []).length >= 2;
    // The rating itself stays (it is counted in the place's score); what
    // was reported goes. firestore.rules: hidden == reported or held.
    const changes =
      kind === 'review'
        ? { comment: '', loveNotes: [], held: false, hidden: reported }
        : { photoURLs: [], photoURL: FieldValue.delete() };
    await ref.update({ ...changes, moderatedAt: nowMs });
    return null;
  }
  if (kind === 'reply') {
    const p = replyParts(targetId);
    if (p) await db.collection('reviews').doc(p.reviewId).collection('replies').doc(p.replyId).delete();
    return null;
  }
  // The place goes back to no shared picture; the next person may offer one.
  if (kind === 'place-photo') {
    await db.collection('community_photos').doc(targetId).delete();
    return null;
  }
  if (kind === 'reply-held') return null;
  if (kind === 'tip') {
    const out = await moderateTip(db, targetId, 'remove', { nowMs });
    return out.status === 200 || out.status === 404 ? null : [out.status, out.body];
  }
  if (kind === 'landmark') {
    const out = await moderateLandmark(db, targetId, 'reject');
    return out.status === 200 || out.status === 404 ? null : [out.status, out.body];
  }
  if (kind === 'profile') {
    const ref = db.collection('users').doc(targetId);
    if ((await ref.get()).exists) await ref.update({ bio: FieldValue.delete(), link: FieldValue.delete(), avatarURL: FieldValue.delete(), moderatedAt: nowMs });
    return null;
  }
  if (kind === 'itinerary') {
    await db.collection('shared_itineraries').doc(targetId).delete();
    return null;
  }
  return [400, { error: 'Unknown kind.' }];
}

// Nothing wrong: reports closed, and what they hid comes back. A held
// rating or reply is published.
async function keepContent(db, kind, targetId, nowMs) {
  if (kind === 'review') {
    const ref = db.collection('reviews').doc(targetId);
    const s = await ref.get();
    if (s.exists) await ref.update({ held: false, reportedBy: [], hidden: false, moderatedAt: nowMs });
    return null;
  }
  if (kind === 'reply-held') {
    const p = replyParts(targetId);
    const doc = p ? await db.collection('reports').doc(`reply-held_${docKey(targetId)}`).get() : null;
    const reply = doc?.exists ? doc.data().reply : null;
    if (!p || !reply) return [404, { error: 'That reply is gone.' }];
    const rating = await db.collection('reviews').doc(p.reviewId).get();
    if (!rating.exists) return null;
    await db.collection('reviews').doc(p.reviewId).collection('replies').doc(p.replyId).set({ ...reply, createdAt: FieldValue.serverTimestamp() });
    return null;
  }
  if (kind === 'tip') {
    const out = await moderateTip(db, targetId, 'approve', { nowMs });
    return out.status === 200 || out.status === 404 ? null : [out.status, out.body];
  }
  if (kind === 'landmark') {
    const ref = db.collection('custom_landmarks').doc(targetId);
    if ((await ref.get()).exists) await ref.update({ reportedBy: [] });
    return null;
  }
  return null;
}

// One decision on one reported thing (every open report on it closes):
//   remove   the content goes (a rating keeps its score, loses its comment
//            or photos; a tip or landmark goes the way its own queue takes
//            it down; a profile loses its bio, link and picture)
//   dismiss  nothing wrong: reports close, and anything they or the filter
//            hid comes back (a held reply is posted)
//   eject    the account behind it is disabled (can't sign in; our API
//            refuses its token at once). Its content stays until removed.
export async function decideReport(db, { kind, targetId, decision }, { nowMs = Date.now(), auth = null } = {}) {
  if (![...REPORT_KINDS, 'reply-held'].includes(kind) || typeof targetId !== 'string' || !targetId || targetId.length > 300) return { status: 400, body: { error: 'Bad request.' } };
  if (!REPORT_DECISIONS.includes(decision)) return { status: 400, body: { error: 'Unknown decision.' } };
  if (decision === 'eject') {
    const open = await db.collection('reports').where('targetKey', '==', `${kind}:${targetId}`).get();
    const owner = open.docs.map((d) => d.data().ownerUid).find(Boolean) || (await loadTarget(db, kind, targetId))?.ownerUid || (kind === 'review' ? targetId.split('_')[0] : null);
    if (!owner) return { status: 404, body: { error: 'No account to eject.' } };
    if (!auth) return { status: 503, body: { error: 'Auth is not available.' } };
    await auth.disableUser(owner, nowMs);
    const closed = await closeReports(db, kind, targetId, 'ejected', nowMs);
    return { status: 200, body: { ok: true, ejected: owner, closed } };
  }
  const err = decision === 'remove' ? await removeContent(db, kind, targetId, nowMs) : await keepContent(db, kind, targetId, nowMs);
  if (err) return { status: err[0], body: err[1] };
  const closed = await closeReports(db, kind, targetId, decision === 'remove' ? 'removed' : 'dismissed', nowMs);
  return { status: 200, body: { ok: true, closed } };
}

// After a tip decision on the tips queue, the same tip's reports here close.
export const closeTipReports = (db, tipId, decision, nowMs = Date.now()) => closeReports(db, 'tip', tipId, decision === 'approve' ? 'dismissed' : 'removed', nowMs);
