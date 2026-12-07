import { describe, it, expect } from 'vitest';
import {
  ONBOARDING_VERSION,
  onboardingNoticeId,
  onboardingStatus,
  needsOnboardingNotice,
  noticeAction,
  isDeckComplete,
} from './onboardingVersion';

describe('ONBOARDING_VERSION', () => {
  it('is 2: the planner-first flow (2026-12-06), so accounts that finished version 1 get it as an update', () => {
    expect(ONBOARDING_VERSION).toBe(2);
    expect(onboardingStatus({ onboardingVersion: 1 })).toBe('update');
    expect(onboardingStatus({ onboardingSource: 'signup', onboardingVersion: 1 })).toBe('update');
    expect(noticeAction({ onboardingVersion: 1, onboardingNoticeVersion: 1 })).toBe('send');
    expect(onboardingNoticeId('u')).toBe('onboarding-v2-u');
  });
});

describe('onboardingStatus', () => {
  it('new user: signed up and never finished onboarding', () => {
    expect(onboardingStatus({ onboardingSource: 'signup' })).toBe('new');
    expect(onboardingStatus({ onboardingSource: 'signup', onboardingVersion: 0 })).toBe('new');
  });

  it('existing user: an account with no onboarding version at all', () => {
    expect(onboardingStatus({ username: 'old-timer', onboardingCompleted: true })).toBe('update');
    expect(onboardingStatus({})).toBe('update');
    expect(onboardingStatus(null)).toBe('update');
  });

  it('new user who went through sign-up without finishing the cards: treated as an existing user to nag', () => {
    expect(onboardingStatus({ onboardingSource: 'signup-skipped' })).toBe('update');
    expect(noticeAction({ onboardingSource: 'signup-skipped' })).toBe('send');
  });

  it('completed user: finished the current version', () => {
    expect(onboardingStatus({ onboardingVersion: ONBOARDING_VERSION })).toBe('complete');
    expect(onboardingStatus({ onboardingSource: 'signup', onboardingVersion: ONBOARDING_VERSION })).toBe('complete');
  });

  it('bumping the version turns completed users into "update", even ones who signed up through the app', () => {
    expect(onboardingStatus({ onboardingVersion: 1 }, 2)).toBe('update');
    expect(onboardingStatus({ onboardingSource: 'signup', onboardingVersion: 1 }, 2)).toBe('update');
    expect(onboardingStatus({ onboardingVersion: 2 }, 2)).toBe('complete');
    expect(onboardingStatus({ onboardingVersion: 3 }, 2)).toBe('complete');
  });
});

describe('needsOnboardingNotice', () => {
  it('existing users get it once', () => {
    expect(needsOnboardingNotice({})).toBe(true);
    expect(needsOnboardingNotice({ onboardingNoticeVersion: ONBOARDING_VERSION })).toBe(false);
  });

  it('new users do not: they run the flow instead', () => {
    expect(needsOnboardingNotice({ onboardingSource: 'signup' })).toBe(false);
  });

  it('completed users do not', () => {
    expect(needsOnboardingNotice({ onboardingVersion: ONBOARDING_VERSION })).toBe(false);
  });

  it('bumping the version notifies everyone again, including users already notified about the old one', () => {
    expect(needsOnboardingNotice({ onboardingVersion: 1, onboardingNoticeVersion: 1 }, 2)).toBe(true);
    expect(needsOnboardingNotice({ onboardingNoticeVersion: 1 }, 2)).toBe(true);
    expect(needsOnboardingNotice({ onboardingVersion: 2, onboardingNoticeVersion: 2 }, 2)).toBe(false);
  });

  it('uses a different notification id per version', () => {
    expect(onboardingNoticeId('u1', 1)).not.toBe(onboardingNoticeId('u1', 2));
  });

  it('uses a different notification id per user (firestore.rules: one owner per doc)', () => {
    expect(onboardingNoticeId('u1', 1)).not.toBe(onboardingNoticeId('u2', 1));
  });
});

describe('noticeAction', () => {
  it('sends the notification to an existing user the first time', () => {
    expect(noticeAction({})).toBe('send');
  });

  it('keeps putting it back until they finish', () => {
    expect(noticeAction({ onboardingNoticeVersion: ONBOARDING_VERSION })).toBe('resurface');
  });

  it('leaves new users and finished users alone', () => {
    expect(noticeAction({ onboardingSource: 'signup' })).toBe(null);
    expect(noticeAction({ onboardingVersion: ONBOARDING_VERSION, onboardingNoticeVersion: ONBOARDING_VERSION })).toBe(null);
  });

  it('starts over with a bumped version', () => {
    expect(noticeAction({ onboardingVersion: 1, onboardingNoticeVersion: 1 }, 2)).toBe('send');
  });
});

describe('isDeckComplete', () => {
  it('needs an answer for every card', () => {
    expect(isDeckComplete(39, 39)).toBe(true);
    expect(isDeckComplete(38, 39)).toBe(false);
    expect(isDeckComplete(0, 39)).toBe(false);
  });

  it('is never complete for an empty deck', () => {
    expect(isDeckComplete(0, 0)).toBe(false);
  });
});
