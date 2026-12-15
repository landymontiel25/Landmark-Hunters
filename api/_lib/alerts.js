import { FieldValue } from 'firebase-admin/firestore';
import { canonicalLandmarkId, canonicalRegionId, getLandmark, getRegion, REGION_ALIASES } from '../../src/data/regions.js';
import { ALERT_GROUPS, alertOn, FOLLOW_TIP_DAILY_MAX, FOLLOWER_PUSH_FIRST, NEARBY_FIND_MILES } from '../../src/lib/alerts.js';
import { rankPlaces } from '../../src/lib/maprRank/surfaces.js';
import { tallyPlaceAspects } from '../../src/lib/maprRank/aspectTally.js';
import { placeKey } from '../../src/lib/maprRank/placeKey.js';
import { haversineKm } from '../../src/lib/maprRank/distanceDecay.js';
import { LEVEL_RANK, reachesEveryone } from '../../src/lib/reputation.js';
import { sendPushToUser } from './push.js';
import { activeUsers } from '../../src/lib/community.js';

// Discovery alerts (docs/discovery-network-plan.md, Phase 5). All written
// by the server into notifications/ (the app's own inbox), with a push for
// the groups that push. Each group follows its switch in
// users/{uid}/private/main.notificationPrefs (all on by default): off stops
// the push (sendPushToUser's pref check) and the inbox row is still
// written, except tipHelpful, which never pushes, so off keeps its row out.
//   tipWent     people went because of your tip      push, once a day
//   tipHelpful  new Helpful marks on your tips        in-app only
//   levelUp     a new level in a city                 push
//   newFollower someone followed you                  in-app; push for your first 10
//   followTip   someone you follow posted near you    push, 2 a day at most
//   nearbyFind  a Trusted find within a mile, your    push, once a week
//               kind of place
// alert_log/{uid} (server only) keeps the per-day and per-week counts.

const DAY_MS = 86400000;
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
const weekKey = (ms) => {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  return dayKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
};
const placeName = (region, id) => getLandmark(canonicalRegionId(region || ''), canonicalLandmarkId(id, canonicalRegionId(region || '')))?.name || 'a place';
const cityName = (region) => getRegion(region)?.name || region;

async function prefsOf(db, uid) {
  const s = await db.doc(`users/${uid}/private/main`).get().catch(() => null);
  return s?.exists ? s.data()?.notificationPrefs || {} : {};
}

// One alert: the inbox row, then a push when asked (skipped by
// sendPushToUser when the group's switch is off). Returns true if the row
// was written.
export async function sendAlert(db, uid, group, { message, title = 'Landmark Hunters', push = false, landmarkId = null, region = null, nowMs = Date.now(), prefs = null }) {
  if (!ALERT_GROUPS[group]) return false;
  if (ALERT_GROUPS[group].inAppOnly && !alertOn(prefs || (await prefsOf(db, uid)), group)) return false;
  await db.collection('notifications').add({ uid, type: `discovery_${group}`, message, read: false, createdAt: FieldValue.serverTimestamp(), createdAtMs: nowMs, ...(landmarkId ? { landmarkId } : {}), ...(region ? { region } : {}) });
  if (push) await sendPushToUser(uid, { title, body: message, data: { type: `discovery_${group}`, ...(landmarkId ? { landmarkId } : {}) }, pref: group }).catch(() => null);
  return true;
}

// Nightly: went, helpful and level-up alerts from the reputation run's new
// events and level changes. events: new influence events; levelUps:
// [{ uid, region, level }].
export async function nightlyAlerts(db, { events = [], levelUps = [], nowMs = Date.now() } = {}) {
  let sent = 0;
  const byFinder = new Map();
  for (const e of events) {
    if (e.kind !== 'went' && e.kind !== 'helpful') continue;
    const k = `${e.finderUid}|${e.kind}`;
    if (!byFinder.has(k)) byFinder.set(k, []);
    byFinder.get(k).push(e);
  }
  for (const [k, list] of byFinder) {
    const [finderUid, kind] = k.split('|');
    const people = new Set(list.map((e) => e.actorUid)).size;
    const first = list[0];
    const where = placeName(first.region, first.landmarkId);
    const more = new Set(list.map((e) => e.tipId)).size > 1 ? ' and your other tips' : '';
    if (kind === 'went') {
      const log = db.collection('alert_log').doc(finderUid);
      const prev = (await log.get()).data() || {};
      if (prev.wentDay === dayKey(nowMs)) continue; // once a day
      const ok = await sendAlert(db, finderUid, 'tipWent', { message: `${people} ${people === 1 ? 'person' : 'people'} went to ${where} because of your tip${more}.`, push: true, landmarkId: first.landmarkId, region: first.region, nowMs });
      if (ok) {
        await log.set({ wentDay: dayKey(nowMs) }, { merge: true });
        sent++;
      }
    } else if (await sendAlert(db, finderUid, 'tipHelpful', { message: `${people} ${people === 1 ? 'person' : 'people'} found your tip at ${where}${more} helpful.`, landmarkId: first.landmarkId, region: first.region, nowMs })) sent++;
  }
  for (const { uid, region, level } of levelUps) {
    // Each level once per city: a level that fades and comes back is not
    // news again.
    const log = db.collection('alert_log').doc(uid);
    const told = ((await log.get()).data() || {}).levelsAnnounced || {};
    if ((LEVEL_RANK[told[region]] || 0) >= (LEVEL_RANK[level] || 0)) continue;
    await log.set({ levelsAnnounced: { ...told, [region]: level } }, { merge: true });
    if (await sendAlert(db, uid, 'levelUp', { message: `You're now ${level} in ${cityName(region)}. People are finding your tips useful.`, push: true, nowMs })) sent++;
  }
  return sent;
}

// Someone followed `followeeUid` (api/_lib/follows.js). Push only while
// they have 10 followers or fewer.
export async function followerAlert(db, { followerUid, followeeUid, followerCount, nowMs = Date.now() }) {
  // Once per pair, ever: unfollowing and following again sends nothing.
  const once = db.collection('follow_alerted').doc(`${followerUid}_${followeeUid}`);
  if ((await once.get()).exists) return false;
  await once.set({ at: nowMs });
  const who = (await db.collection('users').doc(followerUid).get()).data();
  const name = who?.username ? `@${who.username}` : 'Someone';
  return sendAlert(db, followeeUid, 'newFollower', { message: `${name} followed you.`, push: followerCount <= FOLLOWER_PUSH_FIRST, nowMs });
}

// A tip went live (api/post-tip.js): its author's followers who have been
// to that city hear about it, at most 2 a day each.
export const FOLLOW_TIP_MAX_FOLLOWERS = 500;
export async function followTipAlerts(db, { tip, nowMs = Date.now() }) {
  if (!tip?.authorUid || tip.status !== 'live') return 0;
  const region = canonicalRegionId(tip.region || '');
  const regionIds = [region, ...Object.keys(REGION_ALIASES).filter((a) => REGION_ALIASES[a] === region)];
  // A block removes follows both ways, so followers never include one.
  const followers = await db.collection('follows').where('followeeUid', '==', tip.authorUid).limit(FOLLOW_TIP_MAX_FOLLOWERS).get();
  const today = dayKey(nowMs);
  const one = async (uid) => {
    if (!uid) return false;
    // Near their cities: they checked in somewhere in this region before.
    const been = await db.collection('checkins').where('userId', '==', uid).where('region', 'in', regionIds).limit(1).get();
    if (been.empty) return false;
    const log = db.collection('alert_log').doc(uid);
    const prev = (await log.get()).data() || {};
    const count = prev.followTipDay === today ? prev.followTipCount || 0 : 0;
    if (count >= FOLLOW_TIP_DAILY_MAX) return false;
    const ok = await sendAlert(db, uid, 'followTip', { message: `${tip.authorName || 'Someone you follow'} shared a tip at ${placeName(tip.region, tip.landmarkId)}.`, push: true, landmarkId: tip.landmarkId, region, nowMs });
    if (ok) await log.set({ followTipDay: today, followTipCount: count + 1 }, { merge: true });
    return ok;
  };
  // Twenty at a time, so a big following doesn't hold the post up.
  const uids = followers.docs.map((d) => d.data().followerUid);
  let sent = 0;
  for (let i = 0; i < uids.length; i += 20) sent += (await Promise.all(uids.slice(i, i + 20).map((u) => one(u).catch(() => false)))).filter(Boolean).length;
  return sent;
}

// Weekly per person: one Trusted or Insider find within a mile of where
// they last were, of a kind they like, that they haven't rated.
export async function nearbyFindAlerts(db, ds, { nowMs = Date.now(), reputation = new Map() } = {}) {
  const week = weekKey(nowMs);
  const finds = [];
  for (const t of ds.tips || []) {
    if (t.status !== 'live' || t.hidden || t.verified === false) continue;
    const region = canonicalRegionId(t.region || '');
    const level = reputation.get(t.authorUid)?.[region];
    if (!reachesEveryone(level)) continue;
    const l = getLandmark(region, canonicalLandmarkId(t.landmarkId, region));
    if (l && Number.isFinite(l.lat)) finds.push({ t, l, region, level });
  }
  if (!finds.length) return 0;
  const rated = new Set((ds.reviews || []).map((r) => `${r.userId}|${canonicalLandmarkId(r.landmarkId, r.region ? canonicalRegionId(r.region) : undefined)}`));
  // Each person's reviews (their rating aspects and kinds of place) and the
  // rating aspects per place, from the same reviews the nightly job tallies
  // into mapr_models/aspects, so the ranking below matches every other surface.
  const reviewsBy = new Map();
  for (const r of ds.reviews || []) {
    if (!r?.userId || !r.landmarkId) continue;
    if (!reviewsBy.has(r.userId)) reviewsBy.set(r.userId, {});
    reviewsBy.get(r.userId)[r.landmarkId] = r;
  }
  const models = { aspects: tallyPlaceAspects(ds.reviews || [], (r) => placeKey(r.region, r.landmarkId)) };
  // People active in the last 30 days whose phone shared a location this
  // week (users/{uid}/private/main, owner-only; read here by the server).
  const uids = [...activeUsers(ds, { nowMs })];
  // A block either way keeps a finder's name out of someone's alerts.
  const blocked = new Set();
  for (const d of (await db.collection('blocks').get()).docs) {
    const { blockerUid: a, blockedUid: b } = d.data() || {};
    if (a && b) blocked.add(`${a}_${b}`).add(`${b}_${a}`);
  }
  let sent = 0;
  for (let i = 0; i < uids.length; i += 200) {
    const part = uids.slice(i, i + 200);
    const [privs, logs, users] = await Promise.all([
      db.getAll(...part.map((u) => db.doc(`users/${u}/private/main`))),
      db.getAll(...part.map((u) => db.collection('alert_log').doc(u))),
      db.getAll(...part.map((u) => db.collection('users').doc(u))),
    ]);
    for (const [j, p] of privs.entries()) {
      const uid = part[j];
      const loc = p.exists ? p.data().lastKnownLocation : null;
      if (!loc || !Number.isFinite(loc.lat) || !(Number(loc.at) > nowMs - 7 * DAY_MS)) continue;
      if ((logs[j]?.data() || {}).nearbyWeek === week) continue;
      if (await nearbyFor(db, { uid, p, loc, finds, rated, blocked, week, nowMs, profile: users[j]?.exists ? users[j].data() : null, myReviews: reviewsBy.get(uid) || {}, models })) sent++;
    }
  }
  return sent;
}

// One person's weekly nearby find, if any: the finds within a mile, ranked
// by Mapr's shared pipeline (maprRank/surfaces.js rankPlaces: taste, kind
// of place, rating aspects, distance), the best one that fits their taste.
async function nearbyFor(db, { uid, p, loc, finds, rated, blocked = new Set(), week, nowMs, profile, myReviews = {}, models = null }) {
  const near = finds.filter((f) => f.t.authorUid !== uid && !blocked.has(`${uid}_${f.t.authorUid}`) && !rated.has(`${uid}|${f.l.id}`) && haversineKm(loc.lat, loc.lng, f.l.lat, f.l.lng) <= NEARBY_FIND_MILES * 1.609);
  if (!near.length || !profile) return false;
  const byKey = new Map(near.map((f) => [`${f.region}/${f.l.id}`, f]));
  const { ranked } = rankPlaces({ places: near.map((f) => ({ ...f.l, regionId: f.region })), uid, profile, myReviews, models, origin: { lat: loc.lat, lng: loc.lng }, now: nowMs });
  const top = ranked.find((r) => r.finalScore > 0);
  const liked = top ? byKey.get(`${top.regionId}/${top.id}`) : null;
  if (!liked) return false;
  const level = liked.level === 'Insider' ? 'An Insider' : 'A Trusted';
  const ok = await sendAlert(db, uid, 'nearbyFind', { message: `${level} find near you: ${liked.l.name}. ${liked.t.authorName || 'A discoverer'} shared a tip after a verified visit.`, push: true, landmarkId: liked.l.id, region: liked.region, nowMs });
  if (ok) await db.collection('alert_log').doc(uid).set({ nearbyWeek: week }, { merge: true });
  return ok;
}

// Level changes between last night's public reputation and tonight's:
// only a rise counts.
export function levelUpsOf(prevLevels, nextLevels) {
  const out = [];
  for (const [uid, byRegion] of nextLevels) {
    for (const [region, level] of Object.entries(byRegion || {})) {
      const before = prevLevels.get(uid)?.[region];
      if ((LEVEL_RANK[level] || 0) > (LEVEL_RANK[before] || 0)) out.push({ uid, region, level });
    }
  }
  return out;
}
