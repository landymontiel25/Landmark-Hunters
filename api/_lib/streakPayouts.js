// One payout per streak per day, whatever happens to the streak doc
// (security pass 8b, 2026-12-03). A streak's own `lastCompletedDay` was the
// only thing stopping a second close, and it can be wiped: reset-dual-streak
// sets it to null, and either member can delete a streak doc (leave) and
// start it again at zero. The day's deck and answers survive both, so
// close -> reset -> close paid the same day again. Now each close creates
// streak_day_payouts/{streakId}_{dayId} in its own transaction; a day with
// a ledger doc never pays again. Server only (firestore.rules), never
// cleared by a reset or a leave; account deletion removes a deleted
// member's (accountWipe.js, by memberIds).
//
// The key is the pair's members sorted ("{uidA}_{uidB}", pairPayoutKey),
// never the pair doc's own id: an old rule let friends create both A_B and
// B_A, and the ledger must still see one pair. A solo streak's key is the
// uid. dayId is localDayKey's "YYYY-M-D", so the id is only letters,
// digits, _ and -.

export const STREAK_DAY_PAYOUTS = 'streak_day_payouts';

export const pairPayoutKey = (memberIds) => [...(memberIds || [])].map(String).sort().join('_');

export function streakDayPayoutRef(db, key, dayId) {
  const id = `${key}_${dayId}`;
  if (!/^[\w-]{1,300}$/.test(id)) throw new Error(`bad streak payout id: ${id}`);
  return db.collection(STREAK_DAY_PAYOUTS).doc(id);
}

export const streakDayPayoutDoc = (streakId, dayId, memberIds, mode) => ({
  streakId,
  dayId,
  memberIds: [...(memberIds || [])],
  mode,
  paidAtMs: Date.now(),
});

// t.create on a doc that exists fails with ALREADY_EXISTS (gRPC code 6):
// another close of the same day won. Treated as "already closed".
export const isAlreadyExists = (e) => e?.code === 6 || e?.code === 'already-exists' || /ALREADY_EXISTS/.test(String(e?.message || ''));
