import { CHECKIN_RADIUS_ON } from './maprConstants.js';

// Is a check-in proof that someone was at the place? Only while the check-in
// radius is on (maprConstants CHECKIN_RADIUS_ON). Off (owner, 2026-11-24),
// anyone checks in from anywhere and the server passes every check-in at a
// known place (api/verify-checkin.js, presence.radiusOff), so check-ins run
// on the honor system: nothing the app, Mapr or the terms say may call one
// verified or location-proven (D3, 2026-12-31). Every word below follows
// the switch, so flipping it back needs no copy change. Pure: the server
// (Mapr's prompt, alerts, APP_HELP) imports it too.
export const VISITS_PROVEN = CHECKIN_RADIUS_ON;

// The badge on a check-in, rating, review or tip the server passed.
export const visitBadge = (proven = VISITS_PROVEN) => (proven ? 'Verified visit' : 'Checked in');
// The same mid-sentence ("Found by Ana · checked in").
export const visitPhrase = (proven = VISITS_PROVEN) => (proven ? 'verified visit' : 'checked in');
// "Tips you share after a verified visit" / "after a check-in".
export const afterVisit = (proven = VISITS_PROVEN) => (proven ? 'after a verified visit' : 'after a check-in');

// What a passed check-in's own presence says: "Verified visit" only when a
// GPS reading really put it at the place. One passed with the radius off,
// or by the admin's from-anywhere switch, was never measured.
export const presenceProven = (presence) =>
  presence?.verified === true && presence.radiusOff !== true && presence.adminAnywhere !== true;

// Any point route that refuses an account whose email isn't verified
// (api/_lib/verifyAuth.js refuseUnverified).
export const UNVERIFIED_POINTS_MESSAGE = 'Verify your email to earn points.';

// One sentence on how a check-in is checked, for help, terms and Mapr.
export function checkinProofLine(proven = VISITS_PROVEN) {
  return proven
    ? "A check-in earns points only at the place: right after you check in, our server checks a fresh GPS reading from your phone against the place."
    : "Check-ins run on the honor system right now: the distance rule is off, so you can check in from anywhere and the app has no location proof that you were there. Please check in only where you really are.";
}

// "Leaderboard rules and fair play" (src/screens/LeaderboardRules.jsx), for
// whichever state ships. [{ h, blocks }] like Legal.jsx: a block is a
// paragraph, or an array for a list.
export function fairPlaySections(proven = VISITS_PROVEN) {
  return [
    {
      h: 'How check-ins are checked',
      blocks: proven
        ? [
            checkinProofLine(true),
            [
              'How close you need to be depends on the place: 30 m for a single landmark, 60 m indoors, 150 m for a park, campus or beach, or the place\'s own larger area.',
              'Location has to be on, with a good enough signal. The check-in has to be under 10 minutes old and the GPS reading under 2 minutes old.',
              'If the server can\'t confirm it, the check-in still saves but earns no points, and it says why: too far away, too weak a signal, or the location came too late. Go to the place and check in again.',
              'A confirmed check-in shows "Verified visit".',
            ],
          ]
        : [
            checkinProofLine(false),
            [
              'A check-in still earns points, wherever you are, so a high score doesn\'t prove someone went to those places.',
              'While this is on, check-ins, ratings and tips show "Checked in" instead of "Verified visit".',
              'If the distance rule comes back, a check-in will earn points only at the place, and the app will say so here.',
            ],
          ],
    },
    {
      h: 'How points are earned',
      blocks: [
        [
          'Check-ins: 100 points for your first visit to a place, 20 for the second, 10 for the third, then none. One paid visit per place per day, and none within half a mile of your saved home.',
          'Photos, missions, streak days, itineraries and a few places\' own bonuses add more. Our server decides every payout; the app can\'t add points by itself.',
        ],
      ],
    },
    {
      h: 'Who earns points',
      blocks: [
        [
          'Points go to accounts with a verified email, a phone number, or a Google or Apple sign-in.',
          'An account whose email isn\'t verified earns nothing from photos, missions, streak days or a place\'s bonus. Its check-in and itinerary points wait, and pay once the email is verified.',
          'A guest earns no points and isn\'t on a leaderboard until it signs up.',
        ],
      ],
    },
    {
      h: 'Who sees the leaderboard',
      blocks: [
        'Weekly, monthly and yearly boards show usernames and points only, never where or when you checked in. You need to be signed in to see them.',
      ],
    },
    {
      h: 'Fair play',
      blocks: [
        [
          'No fake check-ins, faked locations, scripts, or extra accounts to farm points.',
          'We may remove points, or suspend or close accounts, that break these rules (Terms of Service, "What you can\'t post or do").',
        ],
      ],
    },
  ];
}

// The Terms' "Points and badges" line about check-ins (Legal.jsx).
export function legalCheckinLine(proven = VISITS_PROVEN) {
  return proven
    ? "Check-ins rely on your device's GPS, which isn't always exact."
    : "Check-ins run on the honor system right now: the app doesn't check where you are, so a check-in or a score isn't proof that someone visited a place.";
}
