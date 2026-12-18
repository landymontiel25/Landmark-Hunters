// The words on the first itinerary celebration
// (FirstItineraryCelebration.jsx). Contractions, no em or en dashes, no
// exclamation marks, no emoji (firstItineraryCopy.test.js checks). Mapr's
// line is first person and two sentences at most (docs/design-language.md,
// "How Mapr talks").
import { FIRST_ITINERARY_POINTS } from '../lib/firstItineraryBonus';
import { REFERRER_BONUS_POINTS } from '../lib/referrals';

export const FIRST_ITINERARY_COPY = {
  // The owner's headline, exactly (2026-12-16).
  headline: 'Congratulations on making your first itinerary',
  points: `+${FIRST_ITINERARY_POINTS} points`,
  // A guest's points wait for sign-up, like a guest's check-in points.
  guestPoints: `Your ${FIRST_ITINERARY_POINTS} points are waiting for you. They're yours once you sign up.`,
  // An account whose email isn't verified yet: its points wait for that
  // (attack 4, 2026-12-18; api/_lib/firstItineraryBonus.js holdReason
  // 'unverified').
  verifyEmailPoints: `Your ${FIRST_ITINERARY_POINTS} points are waiting for you. They're yours once you verify your email.`,
  // The Test tab's lab shows the celebration and pays nothing.
  labNote: "This is a test run, so nothing's awarded here.",
  // Mapr's share push: why sharing makes the trip better, and the reward.
  maprShare: `Share your trip and you'll have company at the stops. You'll get ${REFERRER_BONUS_POINTS} points for each new friend who signs up from your link, verifies their number and checks in.`,
  // A guest has no username, so no link of its own yet: it says so.
  maprShareGuest: `Share your trip and you'll have company at the stops. Once you sign up, you'll get ${REFERRER_BONUS_POINTS} points for each new friend who joins from your link, verifies their number and checks in.`,
  share: 'Share my trip',
  notNow: 'Not now',
  // After a share went out, the second button just moves on.
  continue: 'Continue',
  copied: 'Link copied',
  shareTitle: 'Landmark Hunters',
  shareText: (city) =>
    city ? `I planned my first trip to ${city} on Landmark Hunters. Come along and check in with me.` : 'I planned my first trip on Landmark Hunters. Come along and check in with me.',
};
