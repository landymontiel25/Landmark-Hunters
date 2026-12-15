// Discovery alerts (docs/discovery-network-plan.md, Phase 5): the groups,
// their words for Settings, and the limits the server keeps. Each group is
// on unless its switch in users/{uid}/private/main.notificationPrefs is
// false.
export const ALERT_GROUPS = {
  tipWent: { label: 'People went because of your tip', help: 'Push, at most once a day.' },
  tipHelpful: { label: 'Helpful marks on your tips', help: 'In the app only.', inAppOnly: true },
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
// Off stops the push. The row in the app's Notifications list is still
// written, so nothing is lost, except for Helpful marks, which never push:
// their switch keeps them out of the list. The streak partner one is a push
// only, so off means nothing at all.
export const NOTIFICATION_TYPES = {
  ...ALERT_GROUPS,
  cityArrived: { label: 'Your city was added', help: 'Push, once, when a city you asked for is added.' },
  offlineCheckinPaid: { label: 'Offline check-ins synced', help: 'Push, when one syncs and is verified.' },
  streakPartner: { label: 'Your streak partner finished', help: "Push, when they finish today's 3." },
};
export const NOTIFICATION_TYPE_IDS = Object.keys(NOTIFICATION_TYPES);

// The switches in Settings, by what they're about. Each type once.
export const NOTIFICATION_SECTIONS = [
  { label: 'Friend activity', types: ['newFollower', 'followTip', 'streakPartner'] },
  { label: 'Your tips', types: ['tipWent', 'tipHelpful', 'levelUp'] },
  { label: 'Places and cities', types: ['nearbyFind', 'cityArrived'] },
  { label: 'Check-ins', types: ['offlineCheckinPaid'] },
];

export const alertOn = (prefs, group) => !prefs || prefs[group] !== false;
