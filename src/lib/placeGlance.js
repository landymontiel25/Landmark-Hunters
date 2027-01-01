import { formatDistance } from './formatDistance';
import { haversineMeters } from './haversine';
import { BLOCK_MESSAGES, checkinBlockReason, isNearEnough, radiusFor } from './checkinRules';
import { CHECKIN_POINTS_BY_VISIT } from './checkinPoints';
import { checksInAnywhere, isAdmin } from './admins';
import { CHECKIN_RADIUS_ON } from './maprConstants';

export const HONOR_SYSTEM_LINE = "Check in from anywhere: it's on the honor system.";
export const ANYWHERE_LINE = 'You can check in here from anywhere.';
export const CLOSE_ENOUGH_LINE = "You're close enough to check in.";

// A place's page, under its rating (owner, 2026-12-31): how far it is from
// you and what checking in here pays and needs, in words (never color
// alone). The distance only once there's a GPS fix; nothing is guessed. The
// points are the server's rule (checkinPoints.js): paid only for a visit it
// verifies, and never near your saved home, so the line says "verified".
// There are no opening hours in the app's data (the import rules leave
// hours out), so there's no open or closed line.
// Whether you can check in never claims where you are unless the radius is
// on: with it off (maprConstants CHECKIN_RADIUS_ON) check-in works from
// anywhere on the honor system, and the line says exactly that. With it on,
// "close enough" only when the fix really is (isNearEnough). radiusOn is
// passed in by tests.
export function glanceLines({ coords, landmark, units = 'imperial', user = null, radiusOn = CHECKIN_RADIUS_ON }) {
  const hasPlace = Number.isFinite(landmark?.lat) && Number.isFinite(landmark?.lng);
  const hasFix = Number.isFinite(coords?.lat) && Number.isFinite(coords?.lng);
  const distance = hasPlace && hasFix ? `${formatDistance(haversineMeters(coords.lat, coords.lng, landmark.lat, landmark.lng), units)} away` : null;
  const [first, second, third] = CHECKIN_POINTS_BY_VISIT;
  const points = `${first} points for your first verified check-in here, then ${second}, then ${third}.`;
  let eligibility = null;
  if (!hasPlace) eligibility = null;
  else if (!radiusOn) eligibility = HONOR_SYSTEM_LINE;
  // The admin's check-in-from-anywhere switch: true, and no location claim.
  else if (isAdmin(user?.email) && checksInAnywhere(user)) eligibility = ANYWHERE_LINE;
  else {
    const reason = checkinBlockReason(coords, landmark, { anywhere: false });
    if (reason === 'too-far') eligibility = `Check in within ${formatDistance(radiusFor(landmark), units)} of this place.`;
    else if (reason) eligibility = BLOCK_MESSAGES[reason];
    else if (isNearEnough(coords, landmark)) eligibility = CLOSE_ENOUGH_LINE;
    else if (hasFix) eligibility = `Check in within ${formatDistance(radiusFor(landmark), units)} of this place.`;
    else eligibility = BLOCK_MESSAGES['no-location'];
  }
  return { distance, points, eligibility };
}
