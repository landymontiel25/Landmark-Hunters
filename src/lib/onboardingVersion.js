// The version of the onboarding flow. Bump this number whenever the flow
// changes enough that everyone should redo it: every account whose
// users/{uid}.onboardingVersion is missing or lower gets the "Onboarding has
// been updated" notification, plus a banner on the Map and Mapr tabs (its X
// hides it for the session only) until they finish the flow. Nothing locks
// the app. The Test tab (OnboardingLab) ignores this number.
// 1: swipe cards + notes. 2 (2026-12-06): the planner-first flow
// (OfficialOnboardingFlow.jsx), finished when it reaches its end.
export const ONBOARDING_VERSION = 2;

export const ONBOARDING_NOTICE_MESSAGE = 'Onboarding has been updated. Finish it to get better picks from Mapr.';

// 'complete': finished this version (or a later one).
// 'new': created the account through sign-up and has never finished
//        onboarding. The flow starts on its own, right after email
//        verification.
// 'update': an account from before onboarding existed (no version), one that
//        finished an older version, or a new account that left the flow
//        without finishing it (onboardingSource becomes 'signup-skipped').
//        Gets the notification and banner, and is never dropped into the
//        flow uninvited.
export function onboardingStatus(profile, current = ONBOARDING_VERSION) {
  const done = Number(profile?.onboardingVersion) || 0;
  if (done >= current) return 'complete';
  if (done === 0 && profile?.onboardingSource === 'signup') return 'new';
  return 'update';
}

// One notification doc per user per version, so bumping the version notifies
// everyone again while a repeat load never sends a second copy. The uid has to
// be in the id: notifications/{id} is a single shared collection, and
// firestore.rules only lets a uid touch docs it owns, so one global
// "onboarding-v1" doc was permission-denied for everyone but its first writer.
export const onboardingNoticeId = (uid, version = ONBOARDING_VERSION) => `onboarding-v${version}-${uid}`;

export function needsOnboardingNotice(profile, current = ONBOARDING_VERSION) {
  return onboardingStatus(profile, current) === 'update' && (Number(profile?.onboardingNoticeVersion) || 0) < current;
}

// What to do about the notification this session. 'send': never sent for this
// version, so create it. 'resurface': already sent, but onboarding still isn't
// finished, so make it unread again, so it keeps showing up (and keeps
// counting in the red badge) until they finish. null: nothing to do.
export function noticeAction(profile, current = ONBOARDING_VERSION) {
  if (onboardingStatus(profile, current) !== 'update') return null;
  return needsOnboardingNotice(profile, current) ? 'send' : 'resurface';
}

// Onboarding counts as done only once every card has an answer (answers from
// an earlier run count). Skipping the cards, or leaving some unanswered, still
// saves what was answered, but leaves the notification and banner up until the
// rest is done. The notes step is optional and doesn't matter here.
export const isDeckComplete = (answeredCount, deckSize) => deckSize > 0 && answeredCount >= deckSize;
