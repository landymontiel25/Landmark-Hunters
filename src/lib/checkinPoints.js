// Check-in points (owner, 2026-11-29), paid by the server once a visit is
// verified (api/_lib/checkinPayout.js). Counted per account and per place:
// the 1st paid visit to a place is 100, the 2nd 20, the 3rd 10, the 4th and
// later 0 (130 a place at most), and only one paid visit per place per day.
// Its own file so the API can import it under plain Node.
export const POINTS_PER_CHECKIN = 100;
export const CHECKIN_POINTS_BY_VISIT = [POINTS_PER_CHECKIN, 20, 10];
export const MAX_POINTS_PER_PLACE = CHECKIN_POINTS_BY_VISIT.reduce((a, b) => a + b, 0);

// What the next paid visit to a place is worth, given how many visits there
// were already paid: 0 -> 100, 1 -> 20, 2 -> 10, 3+ -> 0.
export function pointsForPaidVisit(paidVisits) {
  return CHECKIN_POINTS_BY_VISIT[paidVisits] || 0;
}

// No check-in points within this distance of the account's saved home
// (anti-farming item 6, on again 2026-11-23): decided by the server
// (api/_lib/checkinPayout.js) from the home it keeps, never the phone's word.
export const HOME_RADIUS_METERS = 804.672; // 0.5 miles
export const HOME_RADIUS_EXCLUSION_ENABLED = true;
