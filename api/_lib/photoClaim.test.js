import { describe, it, expect, vi } from 'vitest';
import { fakeDb } from './fakeDb.testutil.js';

// 100 calls at once (security pass, attack 6): each photo route reserves its
// payout before the AI photo check, so exactly one AI check runs and exactly
// one payout lands. The AI is always a mock here.
vi.mock('firebase-admin/firestore', async () => {
  const m = await import('./fakeDb.testutil.js');
  return { FieldValue: m.fakeFieldValue, FieldPath: m.fakeFieldPath };
});
vi.mock('./usageQuota.js', async (orig) => ({ ...(await orig()), takeDailyQuota: async () => ({ ok: true }) }));
vi.mock('./leaderboardPoints.js', () => ({ cleanUserName: (n) => n || 'Explorer', leaderboardPointWrites: () => [], awardLeaderboardPointsServer: async () => {} }));

const { reservePhotoCheck, releasePhotoCheck, holdsClaim, finishClaim, PHOTO_CLAIM_STALE_MS, IN_PROGRESS_WHY } = await import('./photoClaim.js');
const { awardPhotoBonus, PHOTO_BONUS_POINTS, PHOTO_BONUSES_PER_DAY } = await import('./photoBonus.js');
const { awardCommunityPhotoBonus, COMMUNITY_PHOTO_POINTS } = await import('./communityPhotoBonus.js');
const { checkMissionPhoto } = await import('./missionPhoto.js');
const { MISSION_POINTS } = await import('./missionAnswer.js');

// Firestore runs transactions as if one after another (it retries the ones
// that collide); the shared fake doesn't, so these tests queue them.
function serialized(db) {
  const run = db.runTransaction;
  let chain = Promise.resolve();
  db.runTransaction = (fn) => {
    const next = chain.then(() => run(fn));
    chain = next.catch(() => {});
    return next;
  };
  return db;
}

// The AI mock: slow enough that 100 callers overlap.
const slowAi = (answer) => vi.fn(async () => {
  await new Promise((r) => setTimeout(r, 5));
  return answer;
});
const okGuard = async () => ({ ok: true });
const noPlace = async () => null;
const photoOf = (landmarkId, uid = 'u') => `https://firebasestorage.googleapis.com/v0/b/landmark-hunters-284ab.firebasestorage.app/o/checkin_photos%2F${landmarkId}%2F${uid}_1.jpg?alt=media`;
const visitAt = (landmarkId) => ({ userId: 'u', userName: 'Alex', landmarkId, region: 'miami', visited: true, ratingOnly: false, presence: { verified: true }, photoURLs: [photoOf(landmarkId)] });
const DAY = '2026-12-18';
const count = (results, key, value) => results.filter((r) => r[key] === value).length;

describe('reservePhotoCheck', () => {
  const slotFor = (db, limit = 2) => ({ ref: db.collection('photo_bonus_days').doc(`u_${DAY}`), limit, data: { userId: 'u', dayId: DAY } });

  it('one caller holds it; the rest hear in-progress until it is released or done', async () => {
    const db = serialized(fakeDb());
    const a = await reservePhotoCheck(db, { kind: 'k', id: 'u_x', uid: 'u', slot: slotFor(db) });
    expect(a.ok).toBe(true);
    expect(await reservePhotoCheck(db, { kind: 'k', id: 'u_x', uid: 'u', slot: slotFor(db) })).toEqual({ ok: false, reason: 'in-progress' });
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(1);

    // Turned down: the slot goes back and the next try can take it.
    await releasePhotoCheck(db, a);
    expect(db.docs['photo_check_claims/k_u_x'].status).toBe('failed');
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(0);
    const b = await reservePhotoCheck(db, { kind: 'k', id: 'u_x', uid: 'u', slot: slotFor(db) });
    expect(b.ok).toBe(true);
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(1);

    // The old holder can't release the new one's claim.
    await releasePhotoCheck(db, a);
    expect(db.docs['photo_check_claims/k_u_x'].status).toBe('pending');

    // Paid: never again, and the slot stays counted.
    await db.runTransaction(async (t) => {
      const snap = await t.get(b.ref);
      expect(holdsClaim(snap, b)).toBe(true);
      finishClaim(t, b, snap);
    });
    expect(await reservePhotoCheck(db, { kind: 'k', id: 'u_x', uid: 'u', slot: slotFor(db) })).toEqual({ ok: false, reason: 'already' });
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(1);
  });

  it('a pending claim older than 2 minutes can be taken over, carrying its slot', async () => {
    const db = serialized(fakeDb());
    const t0 = 1_000_000;
    const a = await reservePhotoCheck(db, { kind: 'k', id: 'u_x', uid: 'u', slot: slotFor(db), nowMs: t0 });
    expect((await reservePhotoCheck(db, { kind: 'k', id: 'u_x', uid: 'u', slot: slotFor(db), nowMs: t0 + PHOTO_CLAIM_STALE_MS - 1 })).reason).toBe('in-progress');
    const b = await reservePhotoCheck(db, { kind: 'k', id: 'u_x', uid: 'u', slot: slotFor(db), nowMs: t0 + PHOTO_CLAIM_STALE_MS });
    expect(b.ok).toBe(true);
    expect(b.token).not.toBe(a.token);
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(1);
    // The crashed caller coming back can't pay or release.
    const snap = await b.ref.get();
    expect(holdsClaim(snap, a)).toBe(false);
  });

  it('refuses at the daily limit, counting claims still checking', async () => {
    const db = serialized(fakeDb());
    expect((await reservePhotoCheck(db, { kind: 'k', id: 'u_a', uid: 'u', slot: slotFor(db, 2) })).ok).toBe(true);
    expect((await reservePhotoCheck(db, { kind: 'k', id: 'u_b', uid: 'u', slot: slotFor(db, 2) })).ok).toBe(true);
    expect(await reservePhotoCheck(db, { kind: 'k', id: 'u_c', uid: 'u', slot: slotFor(db, 2) })).toEqual({ ok: false, reason: 'limit' });
  });
});

describe('photo bonus, 100 calls at once', () => {
  it('the same place: exactly 1 AI check and exactly 1 payout', async () => {
    const db = serialized(fakeDb({ 'checkins/u_x': visitAt('x') }));
    const check = slowAi({ ok: true, reason: 'the place' });
    const results = await Promise.all(Array.from({ length: 100 }, () => awardPhotoBonus(db, 'u', 'x', { dayId: DAY, boards: false, check, guard: okGuard, load: noPlace })));
    expect(check).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r.awarded > 0)).toHaveLength(1);
    expect(count(results, 'reason', 'in-progress') + count(results, 'reason', 'already')).toBe(99);
    expect(results.find((r) => r.reason === 'in-progress').why).toBe(IN_PROGRESS_WHY);
    expect(db.docs['users/u'].bonusPoints).toBe(PHOTO_BONUS_POINTS);
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(1);
  });

  it(`${PHOTO_BONUSES_PER_DAY + 50} different places: exactly ${PHOTO_BONUSES_PER_DAY} AI checks and ${PHOTO_BONUSES_PER_DAY} payouts`, async () => {
    const ids = Array.from({ length: PHOTO_BONUSES_PER_DAY + 50 }, (_, i) => `p${i}`);
    const db = serialized(fakeDb(Object.fromEntries(ids.map((id) => [`checkins/u_${id}`, visitAt(id)]))));
    const check = slowAi({ ok: true, reason: 'the place' });
    const results = await Promise.all(ids.map((id) => awardPhotoBonus(db, 'u', id, { dayId: DAY, boards: false, check, guard: okGuard, load: noPlace })));
    expect(check).toHaveBeenCalledTimes(PHOTO_BONUSES_PER_DAY);
    expect(results.filter((r) => r.awarded > 0)).toHaveLength(PHOTO_BONUSES_PER_DAY);
    expect(count(results, 'reason', 'daily-limit')).toBe(50);
    expect(db.docs['users/u'].bonusPoints).toBe(PHOTO_BONUS_POINTS * PHOTO_BONUSES_PER_DAY);
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(PHOTO_BONUSES_PER_DAY);
  });

  it('a turned-down photo gives the daily slot back and can be tried again', async () => {
    const db = serialized(fakeDb({ 'checkins/u_x': visitAt('x') }));
    const no = await awardPhotoBonus(db, 'u', 'x', { dayId: DAY, boards: false, check: slowAi({ ok: false, reason: 'A black image.' }), guard: okGuard, load: noPlace });
    expect(no.reason).toBe('photo-not-of-place');
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(0);
    const failed = await awardPhotoBonus(db, 'u', 'x', { dayId: DAY, boards: false, retry: true, check: slowAi({ ok: false, failed: true }), guard: okGuard, load: noPlace });
    expect(failed.reason).toBe('check-failed');
    const yes = await awardPhotoBonus(db, 'u', 'x', { dayId: DAY, boards: false, retry: true, check: slowAi({ ok: true, reason: 'the place' }), guard: okGuard, load: noPlace });
    expect(yes.awarded).toBe(PHOTO_BONUS_POINTS);
    expect(db.docs[`photo_bonus_days/u_${DAY}`].count).toBe(1);
  });
});

describe('community photo bonus, 100 calls at once', () => {
  it('the same photo: exactly 1 AI check and exactly 1 payout', async () => {
    const url = photoOf('x');
    const db = serialized(fakeDb({ 'checkins/u_x': visitAt('x'), 'community_photos/miami__x': { url, photoUid: 'u' } }));
    const check = slowAi({ ok: true, reason: 'the terminal' });
    const results = await Promise.all(Array.from({ length: 100 }, () => awardCommunityPhotoBonus(db, 'u', { regionId: 'miami', landmarkId: 'x', photoUrl: url }, { dayId: DAY, boards: false, check, guard: okGuard, load: noPlace })));
    expect(check).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r.awarded > 0)).toHaveLength(1);
    expect(count(results, 'reason', 'in-progress') + count(results, 'reason', 'already')).toBe(99);
    expect(db.docs['users/u'].bonusPoints).toBe(COMMUNITY_PHOTO_POINTS);
  });

  it('a turned-down photo opens the claim again', async () => {
    const url = photoOf('x');
    const db = serialized(fakeDb({ 'checkins/u_x': visitAt('x'), 'community_photos/miami__x': { url, photoUid: 'u' } }));
    const args = { regionId: 'miami', landmarkId: 'x', photoUrl: url };
    expect((await awardCommunityPhotoBonus(db, 'u', args, { check: slowAi({ ok: false, reason: 'a selfie' }), guard: okGuard, load: noPlace })).reason).toBe('photo-not-of-place');
    expect((await awardCommunityPhotoBonus(db, 'u', args, { check: slowAi({ ok: true, reason: 'the place' }), guard: okGuard, load: noPlace })).awarded).toBe(COMMUNITY_PHOTO_POINTS);
  });
});

describe('photo mission, 100 calls at once', () => {
  const LM = 'abaco-beach-resort';
  const missionVisit = { ...visitAt(LM), region: 'abacos' };

  it('the same mission: exactly 1 AI check and exactly 1 payout', async () => {
    const db = serialized(fakeDb({ [`checkins/u_${LM}`]: missionVisit }));
    const check = slowAi({ ok: true, reason: 'The marina.' });
    const results = await Promise.all(Array.from({ length: 100 }, () => checkMissionPhoto(db, 'u', 'abacos', LM, photoOf(LM), DAY, { check, guard: okGuard })));
    expect(check).toHaveBeenCalledTimes(1);
    expect(results.filter((r) => r.awarded > 0)).toHaveLength(1);
    expect(count(results, 'reason', 'in-progress') + count(results, 'reason', 'already')).toBe(99);
    expect(db.docs['users/u'].bonusPoints).toBe(MISSION_POINTS);
  });

  it('a turned-down photo can be retaken', async () => {
    const db = serialized(fakeDb({ [`checkins/u_${LM}`]: missionVisit }));
    expect((await checkMissionPhoto(db, 'u', 'abacos', LM, photoOf(LM), DAY, { check: slowAi({ ok: false, reason: 'a floor' }), guard: okGuard })).reason).toBe('photo-not-mission');
    expect((await checkMissionPhoto(db, 'u', 'abacos', LM, photoOf(LM), DAY, { check: slowAi({ ok: true, reason: 'The marina.' }), guard: okGuard })).awarded).toBe(MISSION_POINTS);
  });
});
