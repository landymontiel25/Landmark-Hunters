import { PAYWALL_ON } from './featureFlags.js';
// Discovery alerts (docs/discovery-network-plan.md, Phase 5): the groups,
// their words for Settings, and the limits the server keeps. Each group is
// on unless its switch in users/{uid}/private/main.notificationPrefs is
// false.
export const ALERT_GROUPS = {
  tipWent: { label: 'People went because of your tip', help: 'Push, at most once a day.' },
  tipHelpful: { label: 'Helpful marks on your tips', help: 'In the app only.' },
  levelUp: { label: 'A new level in a city', help: 'Push.' },
  newFollower: { label: 'New followers', help: 'In the app; a push for your first 10.' },
  followTip: { label: 'Tips from people you follow', help: 'Push, at most 2 a day, in cities you have been to.' },
  nearbyFind: { label: 'Trusted finds near you', help: 'Push, at most once a week, within a mile.' },
};
export const ALERT_GROUP_IDS = Object.keys(ALERT_GROUPS);
export const FOLLOW_TIP_DAILY_MAX = 2;
export const FOLLOWER_PUSH_FIRST = 10;
export const NEARBY_FIND_MILES = 1;

// Every notification type with a switch in Settings → Notifications (owner,
// 2026-12-15: every type can be turned off). The discovery alerts above,
// plus the other pushes the server sends. The key is the switch in
// notificationPrefs (missing means on); firestore.rules notificationPrefsOk
// lists the same keys. The server checks it in one place: sendPushToUser's
// `pref` (api/_lib/push.js).
//
// Off means off: no push and no row in the app's Notifications list (the
// senders that write a row check notificationOn in
// api/_lib/notificationPrefs.js first).
export const NOTIFICATION_TYPES = {
  ...ALERT_GROUPS,
  cityArrived: { label: 'Your city was added', help: 'Push, once, when a city you asked for is added.' },
  airportLanding: { label: 'You landed at an airport', help: 'Push, once per landing, when the app notices you landed.' },
  offlineCheckinPaid: { label: 'Offline check-ins synced', help: 'Push, when one syncs and is verified.' },
  streakPartner: { label: 'Your streak partner finished', help: "Push, when they finish today's 3." },
  // App Store trial reminder (api/_lib/storeUpkeep.js, docs/storekit-server.md).
  trialReminder: { label: 'Free trial ending', help: 'Push, once, 2 days before a Pro free trial ends.' },
};
export const NOTIFICATION_TYPE_IDS = Object.keys(NOTIFICATION_TYPES);

// The switches in Settings, by what they're about. Each type once.
// Friends and Streaks first (pre-launch sweep, 2026-12-31). There is no
// Trips group: trip invites are only a row in Notifications, written by the
// inviter's app, and no trip push or reminder is sent by the server yet.
export const NOTIFICATION_SECTIONS = [
  { label: 'Friends', types: ['newFollower', 'followTip'] },
  { label: 'Streaks', types: ['streakPartner'] },
  { label: 'Your tips', types: ['tipWent', 'tipHelpful', 'levelUp'] },
  { label: 'Places and cities', types: ['nearbyFind', 'cityArrived', 'airportLanding'] },
  { label: 'Check-ins', types: ['offlineCheckinPaid'] },
  // Only while the paywall is on (featureFlags PAYWALL_ON): off, nothing
  // mentions Pro.
  ...(PAYWALL_ON ? [{ label: 'Pro', types: ['trialReminder'] }] : []),
];

export const alertOn = (prefs, group) => !prefs || prefs[group] !== false;
