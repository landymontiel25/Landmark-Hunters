import { FieldValue } from 'firebase-admin/firestore';

// Server-recorded things a traveler did on a day that finish a solo streak
// day by themselves (closeSoloStreakDay.js), beside a verified check-in, 3
// different landmarks answered and today's 3 cards. One doc per account and
// day, streak_activity/{uid}_{dayId}, written only by the server in the same
// transaction that pays for the thing (Admin SDK; firestore.rules: no client
// reads or writes), so a phone can never claim one. dayId is the user's day
// (streakClock.js userDayKey: the streak's pinned zone, else UTC).
//
// Each kind is a field set to true:
//   itinerary: an itinerary bonus was paid that day (itineraryBonus.js, and
//              the first itinerary bonus, firstItineraryBonus.js).
//   quiz:      a finished trivia round (item 21, api/_lib/triviaGame.js).
export const STREAK_ACTIVITY = 'streak_activity';
export const STREAK_ACTIVITY_KINDS = ['itinerary', 'quiz'];

export function streakActivityRef(db, uid, dayId) {
  const id = `${uid}_${dayId}`;
  if (!/^[\w-]{1,300}$/.test(id)) throw new Error(`bad streak activity id: ${id}`);
  return db.collection(STREAK_ACTIVITY).doc(id);
}

// [ref, data] for a caller to t.set(ref, data, { merge: true }) inside its
// own paying transaction.
export function streakActivityWrite(db, uid, dayId, kind) {
  if (!STREAK_ACTIVITY_KINDS.includes(kind)) throw new Error(`unknown streak activity: ${kind}`);
  return [streakActivityRef(db, uid, dayId), { userId: uid, dayId, [kind]: true, updatedAt: FieldValue.serverTimestamp() }];
}

// Pure: the day's doc (or null) has any true flag (the doc is server-only,
// so every flag in it was set by a server that judged it; the trivia game,
// api/_lib/triviaGame.js, writes `quiz` there directly).
export const hasStreakActivity = (data) => !!data && typeof data === 'object' && Object.values(data).some((v) => v === true);
