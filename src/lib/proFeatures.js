import { OFFLINE_FREE_PER_DAY } from './presence.js';

// What Mapr Pro unlocks: the one list. Only features the code really gates
// belong here (no promises): the paywall, the trial screen and Mapr's guide
// (api/_lib/appHelp.js) list exactly these, and each id is checked where it
// is gated (hasProFeature). Today that is one feature: more than
// OFFLINE_FREE_PER_DAY offline check-ins a day (offlineCheckins.js
// canCheckInOffline; the server's own check is api/offline-checkin.js).
// The owner's final Pro list is still to be decided (docs/open-work.md).
export const PRO_FEATURES = [
  {
    id: 'unlimitedOfflineCheckins',
    title: 'Unlimited offline check-ins',
    detail: `Free accounts get ${OFFLINE_FREE_PER_DAY} a day.`,
  },
];

export const PRO_FEATURE_IDS = PRO_FEATURES.map((f) => f.id);

// Whether this account gets a Pro feature: true with Pro, false without.
// An id that isn't on the list is never gated (it's free for everyone).
export const hasProFeature = (id, isPro) => (PRO_FEATURE_IDS.includes(id) ? isPro === true : true);

// The list as one short sentence for copy ("Unlimited offline check-ins").
export const proFeatureSentence = () => PRO_FEATURES.map((f) => f.title).join(', ');
