// What an account owns in Firestore, by where it lives: one list for the
// account deletion wipe (accountWipe.js) and the "Export my data" download
// (api/account-export.js), so the two can't drift (owner, 2026-12-15). A
// collection added here is wiped AND exported, unless EXPORT_SKIP below
// says why the export leaves it out.
//
// The collections each one handles step by step (users, usernames,
// checkins, reviews, tips, follows, streaks, streak_day_payouts,
// group_trips, mapr_chats, mapr_projects, custom_landmarks) aren't listed
// here: they need more than a delete or a copy.

// Docs whose id is the uid.
export const BY_ID = ['mapr_neighbors', 'mapr_user_models', 'admin_settings', 'alert_log', 'checkin_payouts', 'follow_log', 'notify_gates', 'onboarding_payouts', 'first_itinerary_bonuses', 'presence_state', 'referral_stats', 'reputation', 'reputation_scores', 'tip_post_log', 'referrals', 'entitlements', 'mapr_taste', 'city_requests'];
// [collection, field holding the uid].
export const BY_FIELD = [
  ['leaderboard_entries', 'userId'],
  ['pick_feedback', 'userId'],
  ['planning_events', 'userId'],
  ['recommendation_log', 'userId'],
  ['mission_answers', 'userId'],
  ['checkin_place_payouts', 'userId'],
  ['landing_bonuses', 'userId'],
  ['mission_photos', 'userId'],
  ['photo_bonuses', 'userId'],
  ['community_photo_bonuses', 'userId'],
  ['photo_check_claims', 'userId'],
  ['landmark_bonuses', 'userId'],
  ['itinerary_bonuses', 'userId'],
  ['bug_reports', 'userId'],
  ['feature_requests', 'userId'],
  ['notifications', 'uid'],
  ['save_errors', 'uid'],
  ['friend_requests', 'from'],
  ['friend_requests', 'to'],
  ['friend_edges', 'owner'],
  ['friend_edges', 'friend'],
  ['blocks', 'blockerUid'],
  ['blocks', 'blockedUid'],
  ['community_photos', 'photoUid'],
  ['shared_itineraries', 'ownerUid'],
  // Invites sent to this account (one-a-day stamps; ids are {from}_{to}).
  ['invite_pairs', 'to'],
  // App Store purchase -> account map (api/_lib/appStore.js); ids are the
  // purchase's originalTransactionId.
  ['store_transactions', 'uid'],
];
// Ids that start with "{uid}_".
// City quizzes (owner, 2026-12-25): trivia_rounds/{uid}_{roundId} (each
// run's answers) and trivia_progress/{uid}_{cityId} (slot bests).
export const BY_ID_PREFIX = ['photo_bonus_days', 'follow_alerted', 'offline_checkins', 'offline_checkin_days', 'itinerary_bonus_days', 'streak_activity', 'invite_pairs', 'trivia_rounds', 'trivia_progress'];
// Storage folders whose files are named {uid}.jpg or {uid}_{n}.jpg.
export const PHOTO_FOLDERS = ['checkin_photos', 'review_photos', 'landmark_photos'];

// Storage folders holding {folder}/{uid}/..., every file in them the
// account's: account_exports is a big "Export my data" file
// (api/account-export.js); guide_uploads is a PDF dropped in the Test tab's
// PDF DROPPER and not yet published or discarded (owner, 2026-12-25;
// docs/guides.md). A published guide (guides/{cityId}/) is the app's, not
// the uploader's, and stays.
export const UID_FOLDERS = ['account_exports', 'guide_uploads'];

export const OWNED_DATA = { BY_ID, BY_FIELD, BY_ID_PREFIX, PHOTO_FOLDERS, UID_FOLDERS };

// Wiped but not exported, and why. Keys are a collection (BY_ID,
// BY_ID_PREFIX) or "collection.field" (BY_FIELD). Everything else in the
// lists above is exported.
export const EXPORT_SKIP = {
  mapr_neighbors: 'a list of other people (taste neighbors), not your data',
  follow_alerted: "a server log of follow alerts, keyed by the other person's uid",
  'friend_edges.friend': "the other person's copy of a friendship (yours is friend_edges.owner)",
  'blocks.blockedUid': 'would show who blocked you',
  'invite_pairs.to': "the other person's one-a-day invite stamp, not your data",
  reputation_scores: 'server-only points the app never shows (firestore.rules, reputation_scores)',
  'store_transactions.uid': 'a server-only map from an App Store purchase id to your account; what it grants is in entitlements',
  'photo_check_claims.userId': 'a server-only lock held while a photo is checked (photoClaim.js); what it paid is in photo_bonuses, community_photo_bonuses and mission_photos',
};
