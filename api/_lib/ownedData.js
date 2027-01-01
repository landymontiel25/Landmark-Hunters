// What an account owns in Firestore, by where it lives: one list for the
// account deletion wipe (accountWipe.js) and the "Export my data" download
// (api/account-export.js), so the two can't drift (owner, 2026-12-15). A
// collection added here is wiped AND exported, unless EXPORT_SKIP below
// says why the export leaves it out.
//
// The collections each one handles step by step (STEP_BY_STEP below)
// aren't in the first lists: they need more than a delete or a copy.
// NOT_OWNED, at the end, says why every other collection is left alone.

// Docs whose id is the uid.
export const BY_ID = ['mapr_neighbors', 'mapr_user_models', 'admin_settings', 'alert_log', 'checkin_payouts', 'follow_log', 'notify_gates', 'onboarding_payouts', 'first_itinerary_bonuses', 'presence_state', 'referral_stats', 'reputation', 'reputation_scores', 'tip_post_log', 'referrals', 'entitlements', 'mapr_taste', 'city_requests', 'upload_quota'];
// upload_quota/{uid}: today's photo upload allowance (src/lib/uploadQuota.js).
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
  // Landmark quiz records, {uid}_{landmarkId} (api/_lib/landmarkQuiz.js).
  ['landmark_quiz_scores', 'userId'],
  // Tips you reported on other people's posts (api/tips.js reportTip).
  // The tip keeps its reportCount, so a tip your report hid stays hidden.
  ['tip_reports', 'uid'],
  // The moderation queue (api/_lib/moderationQueue.js, docs/moderation.md).
  // Reports you filed go, like tip_reports: the content keeps its own
  // reportedBy or reportCount, so what your report hid stays hidden until
  // the owner decides. Queue docs about your content (ownerUid) go too:
  // they hold copies of your text (a held reply, a reported comment), which
  // leave with your account.
  ['reports', 'reporterUid'],
  ['reports', 'ownerUid'],
  // Reputation events (api/_lib/reputationJob.js): your marks and visits
  // on other people's tips, and theirs on yours. The nightly job drops
  // events naming a deleted account too; this doesn't wait for it.
  ['influence_events', 'actorUid'],
  ['influence_events', 'finderUid'],
  // App Store purchase -> account map (api/_lib/appStore.js); ids are the
  // purchase's originalTransactionId.
  ['store_transactions', 'uid'],
];
// Ids that start with "{uid}_".
// City quizzes (owner, 2026-12-25): trivia_rounds/{uid}_{roundId} (each
// run's answers) and trivia_progress/{uid}_{cityId} (slot bests).
// photo_bonus_checks/{uid}_{landmarkId}: the photos already checked for a
// place's photo bonus (photoBonus.js).
export const BY_ID_PREFIX = ['photo_bonus_days', 'follow_alerted', 'offline_checkins', 'offline_checkin_days', 'itinerary_bonus_days', 'streak_activity', 'invite_pairs', 'trivia_rounds', 'trivia_progress', 'photo_bonus_checks'];
// Storage folders whose files are named {uid}.jpg or {uid}_{n}.jpg.
export const PHOTO_FOLDERS = ['checkin_photos', 'review_photos', 'landmark_photos'];

// Storage folders holding {folder}/{uid}/..., every file in them the
// account's: account_exports is a big "Export my data" file
// (api/account-export.js); guide_uploads is a PDF dropped in the Test tab's
// PDF DROPPER and not yet published or discarded (owner, 2026-12-25;
// docs/guides.md). A published guide (guides/{cityId}/) is the app's, not
// the uploader's, and stays. private_place_photos/{uid}/{placeId}/ holds
// the photos on their My Places (privatePlaces.js).
export const UID_FOLDERS = ['account_exports', 'guide_uploads', 'private_place_photos'];

export const OWNED_DATA = { BY_ID, BY_FIELD, BY_ID_PREFIX, PHOTO_FOLDERS, UID_FOLDERS };

// Wiped but not exported, and why. Keys are a collection (BY_ID,
// BY_ID_PREFIX) or "collection.field" (BY_FIELD). Everything else in the
// lists above is exported.
export const EXPORT_SKIP = {
  mapr_neighbors: 'a list of other people (taste neighbors), not your data',
  follow_alerted: "a server log of follow alerts, keyed by the other person's uid",
  'friend_edges.friend': "the other person's copy of a friendship (yours is friend_edges.owner)",
  'blocks.blockedUid': 'would show who blocked you',
  'reports.ownerUid': 'would show who reported you (each queue doc names its reporter)',
  'invite_pairs.to': "the other person's one-a-day invite stamp, not your data",
  reputation_scores: 'server-only points the app never shows (firestore.rules, reputation_scores)',
  'store_transactions.uid': 'a server-only map from an App Store purchase id to your account; what it grants is in entitlements',
  'photo_check_claims.userId': 'a server-only lock held while a photo is checked (photoClaim.js); what it paid is in photo_bonuses, community_photo_bonuses and mission_photos',
  'influence_events.actorUid': 'server-only reputation events, rebuilt each night from your Helpful and Save marks (in this file as tip_reactions) and your check-ins',
  'influence_events.finderUid': 'would show who marked or visited because of your tips',
};

// The collections the wipe and the export handle step by step (see the
// top of this file, accountWipe.js and accountExport.js), not through the
// lists above.
export const STEP_BY_STEP = [
  'users',
  'usernames',
  'checkins',
  'reviews',
  'tips',
  'tip_reactions',
  'tip_views',
  'tip_photo_claims',
  'follows',
  'streaks',
  'streak_day_payouts',
  'group_trips',
  'mapr_chats',
  'mapr_projects',
  'custom_landmarks',
  'user_landmark_photos',
];

// Every other collection (firestore.rules, or the server's own), and why
// an account's wipe and export leave it alone. ownedData.test.js fails on
// a collection that is in none of these lists, so a new one gets a
// decision.
export const NOT_OWNED = {
  // The app's own data, no account in it.
  store_notifications: 'App Store notices already handled (api/_lib/appStore.js), keyed by Apple\'s notificationUUID; no uid in them',
  landmark_ratings: 'per-place rating totals, no uid (each rating is in reviews)',
  landmark_overrides: "admin pin moves; updatedBy is the admin's uid",
  landmark_edits: "admin corrections to built-in places; the admin's own",
  region_stats: 'per-city counts, no uid',
  city_guides: 'published city guides, the app\'s, not the uploader\'s',
  city_guide_text: 'text of published city guides, no uid',
  place_ids: 'Google place ids for places, no uid',
  place_backfill_usage: 'daily photo backfill search count, no uid',
  trivia_answers: 'city quiz answer keys, no uid',
  app_config: 'app switches, no uid',
  // Owner tools and stats.
  admin_pointer: "the admin's own uid, so reports reach them",
  dashboard_access: "admin emails for the stats dashboard, the owner's",
  big_misses: 'per-place Mapr misses for the dashboard, no uid',
  ai_errors: "why an AI call failed (photoCheck.js): feature, model, status and the API's message, no uid",
  ai_call_log: 'per-call token counts (aiCallLog.js), no uid or text',
  diagnostics: "Mapr's last provider error and success (maprSpark.js), no uid",
  study_summaries: 'daily totals for the dashboard, no uid',
  mapr_metrics: 'daily Mapr totals, no uid',
  growth_metrics: 'dashboard totals, no uid',
  engagement_metrics: 'dashboard totals, no uid',
  retention_cohorts: 'dashboard totals, no uid',
  accuracy_by_category: 'dashboard totals, no uid',
  accuracy_by_city: 'dashboard totals, no uid',
  taste_score: 'dashboard totals, no uid',
  presence_metrics: 'dashboard totals, no uid',
  tip_metrics: 'dashboard totals, no uid',
  network_metrics: 'dashboard totals, no uid',
  app_metrics: 'dashboard totals, no uid',
  // Models built over everyone.
  mapr_models: "Mapr's shared models, no uid",
  mapr_similarity: 'place-to-place similarity per city, no uid',
  mapr_ncf_model: "Mapr's shared model, no uid",
  mapr_similarity_matrix: 'place-to-place similarity, no uid',
  community_density: 'per-city activity counts, no uid',
  community_founding: 'the first 25 Locals per city; the nightly reputation job drops accounts that no longer exist',
  // Server bookkeeping.
  tip_sweep_state: "the tip review sweep's cursor, no uid",
  photo_hashes: 'anti-fraud photo fingerprints, hashes only (kept on purpose, accountWipe.js)',
  referral_phones: 'anti-fraud referral phone hashes (kept on purpose, accountWipe.js)',
  usage_quota: 'daily rate-limit counters, a day each; removed by the Firestore TTL policy (docs/rate-limits.md)',
  usage_burst: 'short rate-limit windows; removed by the Firestore TTL policy (docs/rate-limits.md)',
  usage_spend: 'daily AI spend totals, no uid',
  // Admin deletions on email request (adminAccountDelete.js).
  account_deletion_audit: 'proof a deletion request was done: a hash of the uid, no personal data',
};
