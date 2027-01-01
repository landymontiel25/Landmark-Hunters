import { VISITS_PROVEN } from '../../src/lib/visitProof.js';
import { describe, it, expect } from 'vitest';
import { FOLLOW_RATE_LIMIT } from './follows.js';
import { FOLLOW_TIP_DAILY_MAX, FOLLOWER_PUSH_FIRST, NOTIFICATION_SECTIONS, NOTIFICATION_TYPES, NOTIFICATION_TYPE_IDS } from '../../src/lib/alerts.js';
import { TIP_MAX_CHARS, TIP_MAX_LINKS, TIP_MIN_CHARS, TIP_RATE_LIMIT, TIP_REPORT_HIDE, TIP_CHECKIN_MAX_AGE_DAYS, TIP_TAGS } from '../../src/lib/tips.js';
import { APP_HELP, QUIZZES_ON, QUIZZES_OFF_HELP, QUIZ_HELP_CITY, QUIZ_HELP_LANDMARK, QUIZ_HELP_ITINERARY } from './appHelp.js';
import { QUIZZES_ON as APP_QUIZZES_ON } from '../../src/lib/featureFlags.js';
import { MIN_RATINGS_FOR_PICKS, DEFAULT_DISTANCE_MI } from '../../src/lib/nearbyPicks.js';
import { MAX_REVIEW_PHOTOS } from '../../src/lib/reviews.js';
import { MAX_GROUP_MEMBERS } from '../../src/lib/groupTrips.js';
import { TASTE_DISPLAY_CAP, TASTE_MIN_GUESSES, TASTE_PERFECT_WINDOW, TASTE_WINDOW } from '../../src/lib/maprConstants.js';
import { CHECKIN_RADIUS_METERS, MAX_CHECKIN_PHOTOS, POINTS_PER_CHECKIN } from '../../src/lib/leaderboard.js';
import { PRESENCE_LIMITS } from '../../src/lib/presence.js';
import { PHOTO_BONUS_POINTS, PHOTO_BONUSES_PER_DAY } from './photoBonus.js';
import { CITY_ARRIVED_MESSAGE } from '../../src/lib/cityArrival.js';
import { SAY } from '../../src/screens/officialOnboardingSteps.js';
import { REFERRER_BONUS_POINTS, REFERRED_BONUS_POINTS } from './referralBonus.js';
import { FIRST_ITINERARY_POINTS } from './firstItineraryBonus.js';
import { FIRST_ITINERARY_COPY } from '../../src/components/firstItineraryCopy.js';
import { TRIVIA_POINTS, TRIVIA_MAX_POINTS, LANDMARK_QUIZ_PAID_RUNS } from '../../src/lib/landmarkQuizScoring.js';

// Mapr answers "how does the app work" from APP_HELP only, so the numbers it
// quotes must stay tied to the constants the app actually uses.
describe('APP_HELP stays in sync with code constants', () => {
  it('quotes the referral split and the first itinerary bonus (2026-12-16)', () => {
    expect(APP_HELP).toContain(`then you get ${REFERRER_BONUS_POINTS} and your friend gets ${REFERRED_BONUS_POINTS}`);
    expect(APP_HELP).toContain(`"${FIRST_ITINERARY_COPY.headline}" and "+${FIRST_ITINERARY_POINTS} points"`);
    expect(APP_HELP).toContain(FIRST_ITINERARY_COPY.maprShare);
  });
  // Kept in QUIZ_HELP_LANDMARK while quizzes are off (owner, 2026-12-29).
  it('quotes the landmark trivia points and the 3 paid completions rule (owner, 2026-12-25)', () => {
    expect(QUIZ_HELP_LANDMARK).toContain(`Points per question, in order: ${TRIVIA_POINTS.join(', ')} (${TRIVIA_MAX_POINTS} for a perfect run)`);
    expect(QUIZ_HELP_LANDMARK).toContain(`earn points on each place's quiz ${LANDMARK_QUIZ_PAID_RUNS} times`);
    expect(QUIZ_HELP_LANDMARK).toContain("You've earned points on this quiz 3 times. This run won't earn points.");
    expect(QUIZ_HELP_LANDMARK).toContain('"Sign in to earn points"');
  });
  it('quotes the picks rating threshold', () => {
    expect(APP_HELP).toContain(`It needs ${MIN_RATINGS_FOR_PICKS} ratings`);
    expect(APP_HELP).toContain(`Rate ${MIN_RATINGS_FOR_PICKS} places`);
  });
  it('quotes the default picks distance', () => {
    expect(APP_HELP).toContain(`${DEFAULT_DISTANCE_MI} by default`);
  });
  it('quotes the photo caps', () => {
    expect(APP_HELP).toContain(`up to ${MAX_REVIEW_PHOTOS} can be added when you rate or check in`);
    expect(APP_HELP).toContain(`up to ${MAX_CHECKIN_PHOTOS} per check-in`);
    expect(APP_HELP).toContain(`holds at most ${MAX_REVIEW_PHOTOS} photos`);
  });
  it('quotes the photo bonus', () => {
    expect(APP_HELP).toContain(`you get +${PHOTO_BONUS_POINTS} points, once per place and at most ${PHOTO_BONUSES_PER_DAY} places a day`);
  });
  it('quotes the group trip member cap', () => {
    expect(APP_HELP).toContain(`holds up to ${MAX_GROUP_MEMBERS} people`);
  });
  it('quotes the verified-visit radius and accuracy for each kind of place', () => {
    const { landmark, indoor, area } = PRESENCE_LIMITS;
    expect(APP_HELP).toContain(`${landmark.radiusMeters} m for a statue, building or single landmark (GPS accuracy ${landmark.maxAccuracyMeters} m or better)`);
    expect(APP_HELP).toContain(`${indoor.radiusMeters} m for a museum, restaurant, bar or other indoor place (accuracy ${indoor.maxAccuracyMeters} m or better)`);
    expect(APP_HELP).toContain(`${area.radiusMeters} m for a park, campus, beach or neighborhood (accuracy ${area.maxAccuracyMeters} m or better)`);
  });
  it('quotes the check-in radius and first-visit points', () => {
    expect(APP_HELP).toContain(`radius is ${CHECKIN_RADIUS_METERS} m`);
    expect(APP_HELP).toContain(`${POINTS_PER_CHECKIN} points on the 1st ${VISITS_PROVEN ? 'verified visit' : 'check-in'}`);
  });
  it('quotes the taste score window, minimum, cap and perfect run', () => {
    expect(APP_HELP).toContain(`last ${TASTE_WINDOW} such guesses`);
    expect(APP_HELP).toContain(`until ${TASTE_MIN_GUESSES} guesses have been answered`);
    expect(APP_HELP).toContain(`above ${TASTE_DISPLAY_CAP}% until your last ${TASTE_PERFECT_WINDOW} guesses`);
  });
  it('explains the Just me / A group question', () => {
    expect(APP_HELP).toContain('"Just me" or "A group"');
  });
  it('describes tips with the same numbers the server enforces', () => {
    expect(APP_HELP).toContain(`${TIP_MIN_CHARS} to ${TIP_MAX_CHARS} characters`);
    expect(APP_HELP).toContain(`${TIP_RATE_LIMIT.limit} tips an hour, at most ${TIP_MAX_LINKS} links`);
    expect(APP_HELP).toContain(`${TIP_REPORT_HIDE} reports from different people hide the tip`);
    expect(APP_HELP).toContain(`under ${TIP_CHECKIN_MAX_AGE_DAYS} days old`);
    for (const t of TIP_TAGS) expect(APP_HELP).toContain(t.label);
  });
  it('describes follows with the server\'s limit', () => {
    expect(APP_HELP).toContain(`up to ${FOLLOW_RATE_LIMIT} new follows an hour`);
    expect(APP_HELP).toContain('never a list of who follows someone');
  });
  it('describes Taste match without numbers', () => {
    expect(APP_HELP).toContain('"Taste match: High" or "Taste match: Some"');
    expect(APP_HELP).toContain('You never see a number or a percentage');
  });
  it('describes community picks without numbers', () => {
    expect(APP_HELP).toContain('Found by people like you');
    expect(APP_HELP).toContain('Share this find?');
    expect(APP_HELP).toContain('You never see the lift, weights or how full a city is');
  });
  it('describes discoverer levels without points', () => {
    expect(APP_HELP).toContain('Local, then Trusted, then Insider');
    expect(APP_HELP).toContain('You never see points, scores or who did what with your tips');
  });
  it('describes discovery alerts with the server\'s limits', () => {
    expect(APP_HELP).toContain(`a push for your first ${FOLLOWER_PUSH_FIRST} followers`);
    expect(APP_HELP).toContain(`at most ${FOLLOW_TIP_DAILY_MAX} a day`);
    expect(APP_HELP).toContain('Settings → Notifications has a switch for every kind of notification');
  });
  it('names every notification switch and its section, and what off means', () => {
    for (const t of NOTIFICATION_TYPE_IDS) expect(APP_HELP).toContain(NOTIFICATION_TYPES[t].label);
    for (const s of NOTIFICATION_SECTIONS) expect(APP_HELP).toContain(s.label);
    expect(APP_HELP).toContain("Turn one off and you won't get it as a push or in Notifications.");
  });
  it('describes the feed and where it shows', () => {
    expect(APP_HELP).toContain("Mapr thinks you'd like");
    expect(APP_HELP).toContain('Everywhere else the Map stays home');
  });
  it('describes the Itinerary + planner and says the old trip buttons are gone (December 2026)', () => {
    expect(APP_HELP).toContain('Building a trip with +');
    expect(APP_HELP).toContain('five steps: pick the city, pick the categories you like, pick the landmarks you want, your plan (the stops in order with the time they take), then check in');
    expect(APP_HELP).toContain('"Start Your Visit" on the plan saves the trip to your Itinerary and goes on to step 5, the check-in');
    expect(APP_HELP).toContain('"Open directions" closes the planner and opens the Map with directions');
    expect(APP_HELP).toContain('"Not there yet" closes the planner');
    expect(APP_HELP).toContain('a "You can build" label');
    expect(APP_HELP).toContain('or close the planner with its X; it never blocks anything');
    expect(APP_HELP).toContain('"This is where you can continue to make your own trip/itineraries."');
    expect(APP_HELP).toContain('"Where are you starting from?"');
    expect(APP_HELP).toContain('A starting point you pick is stop 1: number 1 in the plan\'s list and pin 1 on its map');
    expect(APP_HELP).toContain('the landmarks are numbered from 2');
    expect(APP_HELP).toContain('more than about 80 km from every stop');
    expect(APP_HELP).toContain('"Use My Current Location" or filled in from your saved home is never a numbered stop');
    expect(APP_HELP).not.toContain('a "Build a trip" label');
    expect(APP_HELP).not.toContain('leads with "🧭 Plan a trip with Mapr"');
    expect(APP_HELP).not.toContain('"Create New Trip" sits under it');
    expect(APP_HELP).not.toContain("Itinerary's Create New Trip");
  });
  it('describes the hometown step and the city-added notice with the app\'s words (December 7, 2026)', () => {
    expect(APP_HELP).toContain(CITY_ARRIVED_MESSAGE);
    expect(APP_HELP).toContain(SAY.homeOnboarding[0]);
    expect(APP_HELP).toContain(SAY.homeSupported);
    expect(APP_HELP).toContain(SAY.homeRequested);
    expect(APP_HELP).not.toContain('Then "Where\'s home?"');
    expect(APP_HELP).not.toContain('the problem and how Mapr solves it');
  });
});

// Every quiz hidden behind one switch (owner, 2026-12-29): Mapr says they're
// off for now and never explains how to play one; the quiz text is kept.
describe('APP_HELP while quizzes are off', () => {
  it('follows the app: the server switch matches src/lib/featureFlags.js', () => {
    expect(QUIZZES_ON).toBe(APP_QUIZZES_ON);
    expect(QUIZZES_ON).toBe(false);
  });
  it('says quizzes are turned off for now and leaves out every quiz entry', () => {
    expect(APP_HELP).toContain(QUIZZES_OFF_HELP);
    expect(QUIZZES_OFF_HELP).toContain('every quiz in the app is turned off for now');
    expect(QUIZZES_OFF_HELP).toContain('Photo missions still work');
    expect(QUIZZES_OFF_HELP).not.toContain('\u2014');
    for (const entry of [QUIZ_HELP_CITY, QUIZ_HELP_LANDMARK, QUIZ_HELP_ITINERARY]) expect(APP_HELP).not.toContain(entry);
    const rest = APP_HELP.replace(QUIZZES_OFF_HELP, '');
    expect(rest).not.toMatch(/Take quiz|Test your knowledge|City trivia \(|Landmark trivia \(|finish a city quiz/);
  });
  it('describes no trivia mission as live, and keeps the photo missions', () => {
    const rest = APP_HELP.replace(QUIZZES_OFF_HELP, '');
    expect(rest).not.toMatch(/multiple-choice|right trivia answer|trivia answer or|trivia, place|trivia and photo missions|Trivia missions:|either a trivia question/i);
    for (const m of rest.matchAll(/trivia/gi)) expect(rest.slice(m.index, m.index + 220)).toMatch(/turned off for now|trivia question shows no mission/);
    expect(rest).toContain('Right now only photo missions show');
    expect(rest).toContain('"Take mission photo" opens the camera');
    expect(rest).toContain('so those places show no mission');
  });
  it('keeps the quiz entries word for word for when they come back', () => {
    expect(QUIZ_HELP_CITY).toContain('- City trivia (December 2026, Park City first;');
    expect(QUIZ_HELP_CITY).toContain('- City quiz prompt on arrival (December 25, 2026)');
    expect(QUIZ_HELP_LANDMARK).toContain('- Landmark trivia (December 2026)');
    expect(QUIZ_HELP_ITINERARY).toContain('- "Test your knowledge" (December 24, 2026)');
  });
});
