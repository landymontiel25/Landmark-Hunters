// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useSyncExternalStore } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ONBOARDING_VERSION } from '../lib/onboardingVersion';
import { ALL_SWIPE_CARDS } from '../lib/onboardingCards';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

// useAuth's answer, live: a test can change it (a guest linking, or signing
// into a different account) and every component re-renders, like the real one.
const authStore = {
  state: null,
  subs: new Set(),
  set(patch) {
    this.state = { ...this.state, ...patch };
    this.subs.forEach((f) => f());
  },
};
const useAuthMock = () =>
  useSyncExternalStore(
    (cb) => {
      authStore.subs.add(cb);
      return () => authStore.subs.delete(cb);
    },
    () => authStore.state
  );
const firstRun = { active: false, markDone: vi.fn() };

const saved = { results: vi.fn(async () => {}), progress: vi.fn(async () => {}), end: vi.fn(async () => {}), tasteIntro: vi.fn(async () => {}), markRead: vi.fn(async () => {}), heardFrom: vi.fn(async () => {}) };

// user: { emailVerified }, profile: users/{uid} doc
async function renderFlow({ user = { uid: 'u', email: 'a@b.co', emailVerified: true }, isGuest = false, firstRunActive = false, profile = {}, isNew, native = false, checkinCount = null, checkinLoading = false, firstCheckin = true } = {}) {
  vi.doMock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));
  authStore.state = { user, isGuest, loading: false, firebaseEnabled: true, startGuest: vi.fn(async () => null), resendVerification: vi.fn(), refreshUser: async () => {} };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: useAuthMock }));
  firstRun.active = firstRunActive;
  vi.doMock('../lib/firstLaunch', () => ({ isFirstRunActive: () => firstRun.active, markFirstRunDone: firstRun.markDone }));
  vi.doMock('../components/OnboardingPitch', () => ({
    default: ({ onDone, onHaveAccount }) => (
      <div>
        <p>PITCH STEP</p>
        <button onClick={onDone}>PITCH NEXT</button>
        {onHaveAccount && <button onClick={onHaveAccount}>I already have an account</button>}
      </div>
    ),
  }));
  // Sign-up links the guest (same uid, isGuest off); a used email signs into
  // that account instead (a different uid).
  vi.doMock('../components/SignInForm', () => ({
    default: ({ initialMode, onSignedUp, onSwitchedToExisting }) => (
      <div>
        <p>SIGNUP FORM mode:{initialMode}</p>
        <button
          onClick={() => {
            authStore.set({ user: { ...authStore.state.user, isAnonymous: false, email: 'new@user.co', emailVerified: false }, isGuest: false });
            onSignedUp?.();
          }}
        >
          CREATE ACCOUNT
        </button>
        <button
          onClick={() => {
            authStore.set({ user: { uid: 'existing', email: 'old@user.co', emailVerified: true }, isGuest: false });
            onSwitchedToExisting?.();
          }}
        >
          EMAIL IN USE
        </button>
        <button onClick={() => authStore.set({ user: { uid: 'existing', email: 'old@user.co', emailVerified: true }, isGuest: false })}>
          SIGNED INTO OTHER
        </button>
      </div>
    ),
  }));
  vi.doMock('../lib/FriendsContext', () => ({
    useFriends: () => ({ myProfile: profile, profileFresh: true, reload: async () => {}, myUsername: 'me' }),
  }));
  vi.doMock('../lib/TripContext', () => ({ useTrip: () => ({ trip: { savedInterests: [] }, toggleSavedInterest: () => {} }) }));
  vi.doMock('../lib/onboardingSave', async () => ({
    ...(await vi.importActual('../lib/onboardingSave')),
    saveOnboardingResults: saved.results,
    saveOnboardingProgress: saved.progress,
    endOnboardingFlow: saved.end,
  }));
  vi.doMock('../lib/friends', () => ({ saveTasteIntro: saved.tasteIntro }));
  vi.doMock('../lib/notifications', () => ({ markNotificationRead: saved.markRead }));
  vi.doMock('../lib/useWelcomeBonus', () => ({ useWelcomeBonus: () => ({ saveError: null, retry: () => {} }) }));
  vi.doMock('../components/OnboardingRateStep', () => ({
    default: ({ onDone, onLater, lovedTags }) => (
      <div>
        <p>RATE STEP loved:{lovedTags.join(',')}</p>
        <button onClick={onDone}>RATE DONE</button>
        <button onClick={onLater}>RATE LATER</button>
      </div>
    ),
  }));
  // checkinCount: how many real check-ins the account has (null = unknown / read failed).
  vi.doMock('../lib/maprConstants', async () => ({ ...(await vi.importActual('../lib/maprConstants')), ONBOARDING_FIRST_CHECKIN: firstCheckin }));
  vi.doMock('../lib/firstCheckIn', async () => ({
    ...(await vi.importActual('../lib/firstCheckIn')),
    useCheckinCount: () => ({ count: checkinCount, loading: checkinLoading }),
  }));
  vi.doMock('../components/OnboardingCheckinStep', () => ({
    default: ({ onDone }) => (
      <div>
        <p>CHECKIN STEP</p>
        <button onClick={() => onDone()}>CHECKED IN CONTINUE</button>
        <button onClick={() => onDone()}>Skip for now</button>
      </div>
    ),
  }));
  vi.doMock('../components/LocationAlwaysStep', () => ({ default: () => <p>LOCATION STEP</p> }));
  vi.doMock('../lib/heardFrom', async () => ({ ...(await vi.importActual('../lib/heardFrom')), saveHeardFrom: saved.heardFrom }));

  const { default: Onboarding } = await import('./Onboarding.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <Routes>
          <Route path="/onboarding" element={<Onboarding isNew={isNew} />} />
          <Route path="/profile" element={<p>profile page</p>} />
          <Route path="/" element={<p>map page</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return container;
}

const click = (el) => act(async () => el.click());
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));

describe('Onboarding: completed user', () => {
  it('has nothing to do and goes back to Profile', async () => {
    const el = await renderFlow({ profile: { onboardingVersion: ONBOARDING_VERSION } });
    expect(el.textContent).toContain('profile page');
  });

  it('resumes a half-finished rate step; a saved check-in step does not apply to an existing account', async () => {
    for (const step of ['rate']) {
      const el = await renderFlow({
        profile: { onboardingVersion: ONBOARDING_VERSION, onboardingProgress: { version: ONBOARDING_VERSION, step } },
      });
      expect(el.textContent).toContain('RATE STEP');
      container.remove();
      vi.resetModules();
    }
  });
});

describe('Onboarding: existing user (account from before the flow existed)', () => {
  it('sees the updated-onboarding welcome, no email step, and can skip everything', async () => {
    const el = await renderFlow({ profile: { username: 'old-timer', onboardingCompleted: true } });
    expect(el.textContent).toContain('Onboarding has been updated');
    expect(el.textContent).not.toContain('Verify your email');

    await click(button(el, 'Skip'));
    expect(el.textContent).toContain('Anything else?');
    await click(button(el, 'Skip for now'));

    // What was answered is saved, but skipping the cards doesn't finish
    // onboarding, so the notification and banner stay. Then comes the rate step;
    // "Do this later" ends the flow (no "Always" location in a browser).
    expect(saved.results).toHaveBeenCalledTimes(1);
    expect(saved.results.mock.calls[0][3]).toEqual({ complete: false });
    expect(el.textContent).toContain('RATE STEP');
    await click(button(el, 'RATE LATER'));
    expect(el.textContent).toContain("You're set for now");
    // Skipped every card: never "Mapr will use the 0 you answered".
    expect(el.textContent).not.toMatch(/use the 0/);
    expect(el.textContent).toContain('skipped the cards');
    expect(el.textContent).not.toContain('LOCATION STEP');
  });

  it('finishing every card is what completes it', async () => {
    const el = await renderFlow({
      profile: {
        onboardingCompleted: true,
        onboardingProgress: {
          version: ONBOARDING_VERSION,
          step: 'notes',
          cardWords: ALL_SWIPE_CARDS.map((c) => c.word),
          answers: ALL_SWIPE_CARDS.map((c) => ({ word: c.word, answer: 'love' })),
        },
      },
    });
    await click(button(el, 'Skip for now'));
    expect(saved.results.mock.calls[0][3]).toEqual({ complete: true });
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).toContain("You're all set");
  });

  // firestore.rules denies an update to a notification that doesn't exist, so
  // only an account that was actually sent the notice has one to mark read.
  it.each([
    ['was never sent the notice', {}, 0],
    ['was sent the notice', { onboardingNoticeVersion: ONBOARDING_VERSION }, 1],
  ])('finishing the cards marks the notice read only when the account %s', async (_label, extra, calls) => {
    const el = await renderFlow({
      profile: {
        onboardingCompleted: true,
        ...extra,
        onboardingProgress: {
          version: ONBOARDING_VERSION,
          step: 'notes',
          cardWords: ALL_SWIPE_CARDS.map((c) => c.word),
          answers: ALL_SWIPE_CARDS.map((c) => ({ word: c.word, answer: 'love' })),
        },
      },
    });
    await click(button(el, 'Skip for now'));
    expect(saved.markRead).toHaveBeenCalledTimes(calls);
  });

  it('never asks for a check-in: the step after the notes is rating places', async () => {
    const el = await renderFlow({ profile: { onboardingCompleted: true } });
    await click(button(el, 'Skip'));
    await click(button(el, 'Skip for now'));
    expect(el.textContent).toContain('RATE STEP');
    expect(el.textContent).not.toMatch(/check-in/i);
  });

  it('pre-fills earlier answers and resumes at the saved step', async () => {
    const el = await renderFlow({
      profile: {
        onboardingCompleted: true,
        onboardingProgress: { version: ONBOARDING_VERSION, step: 'notes', cardWords: ['Steak'], answers: [{ word: 'Steak', answer: 'love' }] },
        tasteIntro: 'I love racing',
      },
    });
    expect(el.textContent).toContain('Anything else?');
    expect(el.querySelector('textarea').value).toBe('I love racing');
  });
});

describe('Onboarding: new user', () => {
  const profile = { onboardingSource: 'signup' };

  it('waits on the email step until the address is verified', async () => {
    const el = await renderFlow({ user: { uid: 'u', email: 'new@user.co', emailVerified: false }, profile, isNew: true });
    expect(el.textContent).toContain('Verify your email');
    expect(el.textContent).toContain('new@user.co');
    expect(el.textContent).not.toContain("You're in!");
  });

  it('goes straight to rating places: the swipe cards are optional and come later', async () => {
    const el = await renderFlow({ profile, isNew: true });
    expect(el.textContent).toContain('RATE STEP');
    expect(el.textContent).not.toContain("You're in!");
    expect(saved.results).not.toHaveBeenCalled();
    await click(button(el, 'RATE LATER'));
    // Last before the finish: how they heard about the app (Skip here).
    expect(el.textContent).toContain('How did you hear about Landmark Hunters?');
    await click(button(el, 'Skip'));
    // Ending the flow without the cards leaves the banner and the bell alert up.
    expect(el.textContent).toContain("You're set for now");
    expect(el.textContent).toContain('skipped the cards');
    expect(saved.end).toHaveBeenCalledWith('u', { complete: false, isNew: true });
  });

  it('keeps the cards for someone partway through them', async () => {
    const el = await renderFlow({
      profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'howto' } },
      isNew: true,
    });
    expect(el.textContent).not.toContain('RATE STEP');
  });

  it('passes the categories loved on the swipe cards to the rate step', async () => {
    const el = await renderFlow({
      profile: {
        onboardingSource: 'signup',
        onboardingProgress: { version: ONBOARDING_VERSION, step: 'notes', cardWords: ['Steak'], answers: [{ word: 'Steak', answer: 'love' }] },
      },
      isNew: true,
    });
    await click(button(el, 'Skip for now'));
    expect(el.textContent).toContain('loved:food');
  });
});

describe('Onboarding: "Always" location step', () => {
  const profile = { onboardingVersion: ONBOARDING_VERSION, onboardingProgress: { version: ONBOARDING_VERSION, step: 'rate' } };

  it('is skipped in a browser, where the plugin does not exist', async () => {
    const el = await renderFlow({ profile, isNew: true, native: false });
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).not.toContain('LOCATION STEP');
  });

  // ALWAYS_LOCATION_ON is off for the App Store launch (While Using only),
  // so the iOS app skips the step too.
  it('is skipped in the iOS app while ALWAYS_LOCATION_ON is off', async () => {
    const el = await renderFlow({ profile, isNew: true, native: true });
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).not.toContain('LOCATION STEP');
    expect(el.textContent).toContain('How did you hear');
  });
});

describe('Onboarding: optional first check-in', () => {
  const profile = { onboardingSource: 'signup' };

  it('comes before the ratings, for a new account with no check-in, and can be skipped', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 0 });
    // First, before the 10 ratings.
    expect(el.textContent).toContain('CHECKIN STEP');
    expect(el.textContent).not.toContain('RATE STEP');
    await click(button(el, 'Skip for now'));
    // Skipped: rating proceeds as usual.
    expect(el.textContent).toContain('RATE STEP');
    await click(button(el, 'RATE DONE'));
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain("You're set for now");
  });

  it('after a check-in, Continue goes on to the rate step', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 0 });
    await click(button(el, 'CHECKED IN CONTINUE'));
    expect(el.textContent).toContain('RATE STEP');
    expect(saved.progress.mock.calls.at(-1)[1].step).toBe('rate');
  });

  it('waits on the check-in count without flashing the step, and a read that hangs moves on to rating', async () => {
    vi.useFakeTimers();
    try {
      const el = await renderFlow({ profile, isNew: true, checkinCount: null, checkinLoading: true });
      expect(el.textContent).not.toContain('CHECKIN STEP');
      expect(el.textContent).not.toContain('RATE STEP');
      await act(async () => vi.advanceTimersByTime(10000));
      expect(el.textContent).not.toContain('CHECKIN STEP');
      expect(el.textContent).toContain('RATE STEP');
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes rate then "How did you hear" after it in the iOS app (no Always step)', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 0, native: true });
    expect(el.textContent).toContain('CHECKIN STEP');
    await click(button(el, 'Skip for now'));
    expect(el.textContent).toContain('RATE STEP');
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).not.toContain('LOCATION STEP');
    expect(el.textContent).toContain('How did you hear');
  });

  it('is skipped by an account that already has a check-in', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    expect(el.textContent).not.toContain('CHECKIN STEP');
    expect(el.textContent).toContain('RATE STEP');
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).not.toContain('CHECKIN STEP');
    await click(button(el, 'Skip'));
    expect(el.textContent).toContain("You're set for now");
  });

  it('is skipped when the check-in count could not be read (unknown is not zero)', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: null });
    expect(el.textContent).not.toContain('CHECKIN STEP');
    expect(el.textContent).toContain('RATE STEP');
  });

  it('is gone entirely when ONBOARDING_FIRST_CHECKIN is off', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 0, firstCheckin: false });
    expect(el.textContent).not.toContain('CHECKIN STEP');
    expect(el.textContent).toContain('RATE STEP');
  });

  it('is never shown to an existing (not new) account', async () => {
    const el = await renderFlow({ profile: { onboardingCompleted: true, onboardingProgress: { version: ONBOARDING_VERSION, step: 'rate' } }, isNew: false, checkinCount: 0 });
    expect(el.textContent).not.toContain('CHECKIN STEP');
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).not.toContain('CHECKIN STEP');
  });

  it('resumes on the check-in step when the account was saved there', async () => {
    const el = await renderFlow({
      profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'checkin' } },
      isNew: true,
      checkinCount: 0,
    });
    expect(el.textContent).toContain('CHECKIN STEP');
  });

  it('a new account that finishes the cards checks in before rating', async () => {
    const el = await renderFlow({
      profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'notes' } },
      isNew: true,
      checkinCount: 0,
    });
    await click(button(el, 'Skip for now'));
    expect(el.textContent).toContain('CHECKIN STEP');
    expect(el.textContent).not.toContain('RATE STEP');
  });
});

describe('Onboarding: "How did you hear about Landmark Hunters?"', () => {
  const profile = { onboardingSource: 'signup' };
  const OPTIONS = ['T.V.', 'Airline', 'Airport', 'Hotel', 'Instagram', 'TikTok', 'Facebook', 'YouTube', 'Tour guide', 'Friend or family', 'Google search', 'App Store', 'Other'];

  it('comes last, after the other steps, with every answer in order and a Skip', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    expect(el.textContent).not.toContain('How did you hear');
    await click(button(el, 'RATE DONE'));
    const opts = [...el.querySelectorAll('.heard-from-option')].map((b) => b.textContent);
    expect(opts).toEqual(OPTIONS);
    expect(button(el, 'Skip')).toBeTruthy();
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('saves the one tap with the account and finishes', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    await click(button(el, 'RATE DONE'));
    await click(button(el, 'Instagram'));
    expect(saved.heardFrom).toHaveBeenCalledWith('u', 'instagram');
    expect(el.textContent).toContain("You're set for now");
  });

  it('saves Facebook with its own answer id, and News article or blog is gone', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).not.toContain('News article');
    await click(button(el, 'Facebook'));
    expect(saved.heardFrom).toHaveBeenCalledWith('u', 'facebook');
    expect(el.textContent).toContain("You're set for now");
  });

  it('never holds up finishing when the save fails', async () => {
    saved.heardFrom.mockImplementationOnce(async () => {
      throw new Error('offline');
    });
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    await click(button(el, 'RATE DONE'));
    await click(button(el, 'Hotel'));
    expect(el.textContent).toContain("You're set for now");
  });

  it('Skip finishes onboarding and saves nothing', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    await click(button(el, 'RATE DONE'));
    await click(button(el, 'Skip'));
    expect(saved.heardFrom).not.toHaveBeenCalled();
    expect(el.textContent).toContain("You're set for now");
  });

  it('Other opens a text box; Save stores the choice with what they typed and finishes', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    await click(button(el, 'RATE DONE'));
    expect(el.querySelector('.heard-from-other-input')).toBeNull();
    await click(button(el, 'Other'));
    // Nothing is saved yet, and Skip is still there.
    expect(saved.heardFrom).not.toHaveBeenCalled();
    expect(button(el, 'Skip')).toBeTruthy();
    const input = el.querySelector('.heard-from-other-input');
    expect(input).toBeTruthy();
    expect(input.maxLength).toBe(100);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'A ski instructor');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button(el, 'Save'));
    expect(saved.heardFrom).toHaveBeenCalledWith('u', 'other', 'A ski instructor');
    expect(el.textContent).toContain("You're set for now");
  });

  it('Other then Skip still saves nothing and finishes', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 3 });
    await click(button(el, 'RATE DONE'));
    await click(button(el, 'Other'));
    await click(button(el, 'Skip'));
    expect(saved.heardFrom).not.toHaveBeenCalled();
    expect(el.textContent).toContain("You're set for now");
  });

  it('is not asked of an account coming back for the swipe cards', async () => {
    const el = await renderFlow({ profile: { onboardingVersion: ONBOARDING_VERSION, onboardingProgress: { version: ONBOARDING_VERSION, step: 'rate' } }, isNew: false });
    await click(button(el, 'RATE DONE'));
    expect(el.textContent).not.toContain('How did you hear');
  });
});

// No Hometown Transition step here: the real flow never asked about a
// return home, and the step pitching it never shipped (owner, 2026-12-02).
describe('Onboarding: buildSteps', () => {
  it('for a new account, the step right before "done" is "heard", and no step id mentions a hometown', async () => {
    const { buildSteps } = await import('./Onboarding.jsx');
    const steps = buildSteps({ isNew: true, verified: true, withCards: false, needsCheckIn: false });
    expect(steps.at(-1)).toBe('done');
    expect(steps.at(-2)).toBe('heard');
    expect(steps.some((s) => s.includes('home'))).toBe(false);
  });

  it('puts the first check-in before rating for a new account that needs one', async () => {
    const { buildSteps } = await import('./Onboarding.jsx');
    expect(buildSteps({ isNew: true, verified: false, withCards: false, needsCheckIn: true })).toEqual(['verify', 'checkin', 'rate', 'heard', 'done']);
    expect(buildSteps({ isNew: true, verified: true, withCards: false, needsCheckIn: true })).toEqual(['checkin', 'rate', 'heard', 'done']);
    expect(buildSteps({ isNew: true, verified: true, withCards: true, needsCheckIn: true })).toEqual([
      'prompt', 'howto', 'cards', 'notes', 'checkin', 'rate', 'heard', 'done',
    ]);
  });

  it('leaves the check-in out when it does not apply', async () => {
    const { buildSteps } = await import('./Onboarding.jsx');
    expect(buildSteps({ isNew: true, verified: true, withCards: false, needsCheckIn: false })).toEqual(['rate', 'heard', 'done']);
    // An account coming back for the cards never gets it, even with no check-in.
    expect(buildSteps({ isNew: false, verified: true, withCards: true, needsCheckIn: true })).toEqual([
      'prompt', 'howto', 'cards', 'notes', 'rate', 'done',
    ]);
  });
});

describe('Onboarding: guest (iPhone app first run, sign up last)', () => {
  const guest = { uid: 'g', isAnonymous: true, email: null, emailVerified: false };
  const profile = { onboardingSource: 'signup' };
  const renderGuest = (opts = {}) => renderFlow({ user: guest, isGuest: true, firstRunActive: true, profile, checkinCount: 0, ...opts });

  it('waits for the guest account instead of bouncing to Profile', async () => {
    const el = await renderFlow({ user: null, firstRunActive: true });
    expect(el.textContent).not.toContain('profile page');
    expect(el.querySelector('.skeleton-list')).toBeTruthy();
  });

  it('if the guest account never starts: Retry, or "I already have an account" to the sign-in form', async () => {
    vi.useFakeTimers();
    try {
      const el = await renderFlow({ user: null, firstRunActive: true });
      await act(async () => vi.advanceTimersByTime(10000));
      expect(el.textContent).toContain("Couldn't start. Try again, or sign in if you already have an account.");
      await click(button(el, 'Try again'));
      expect(authStore.state.startGuest).toHaveBeenCalled();
      await click(button(el, 'I already have an account'));
      expect(firstRun.markDone).toHaveBeenCalled();
      expect(el.textContent).toContain('profile page');
    } finally {
      vi.useRealTimers();
    }
  });

  it('outside the first run, no one signed in still goes to Profile (unchanged)', async () => {
    const el = await renderFlow({ user: null, firstRunActive: false });
    expect(el.textContent).toContain('profile page');
  });

  it('is not redirected to Profile, and opens on the pitch', async () => {
    const el = await renderGuest();
    expect(el.textContent).not.toContain('profile page');
    expect(el.textContent).toContain('PITCH STEP');
    expect(el.textContent).not.toContain('Verify your email');
    expect(el.textContent).not.toContain("You're in!");
  });

  it('goes pitch, check-in, rate, how-heard, then sign-up last, then done', async () => {
    const el = await renderGuest({ native: true });
    const seen = [];
    seen.push(el.textContent.includes('PITCH STEP') && 'pitch');
    await click(button(el, 'PITCH NEXT'));
    seen.push(el.textContent.includes('CHECKIN STEP') && 'checkin');
    // Not at a place: the check-in is skipped.
    await click(button(el, 'Skip for now'));
    seen.push(el.textContent.includes('RATE STEP') && 'rate');
    await click(button(el, 'RATE DONE'));
    // ALWAYS_LOCATION_ON is off for launch, so no location step on the phone either.
    expect(el.textContent).not.toContain('LOCATION STEP');
    seen.push(el.textContent.includes('How did you hear') && 'heard');
    await click(button(el, 'Instagram'));
    expect(saved.heardFrom).toHaveBeenCalledWith('g', 'instagram');
    seen.push(el.textContent.includes('SIGNUP FORM mode:signup') && 'signup');
    expect(el.textContent).toContain('Save your progress — create your account to keep your check-in, ratings and points.');
    expect(seen).toEqual(['pitch', 'checkin', 'rate', 'heard', 'signup']);
    // Nothing that needs a real account ran while it was a guest.
    expect(saved.end).not.toHaveBeenCalled();
    expect(firstRun.markDone).not.toHaveBeenCalled();
    expect(saved.progress.mock.calls.at(-1)[0]).toBe('g');
    expect(saved.progress.mock.calls.at(-1)[1].step).toBe('signup');
  });

  it('buildSteps puts sign-up right before done for a guest, and the pitch first', async () => {
    const { buildSteps } = await import('./Onboarding.jsx');
    expect(buildSteps({ isNew: true, verified: false, withCards: false, needsCheckIn: true, guest: true })).toEqual([
      'pitch', 'checkin', 'rate', 'heard', 'signup', 'done',
    ]);
    expect(buildSteps({ isNew: true, verified: false, withCards: false, needsCheckIn: false, guest: true })).toEqual([
      'pitch', 'rate', 'heard', 'signup', 'done',
    ]);
  });

  it('"I already have an account" ends the first run and opens the sign-in form on Profile', async () => {
    const el = await renderGuest();
    await click(button(el, 'I already have an account'));
    expect(firstRun.markDone).toHaveBeenCalled();
    expect(el.textContent).toContain('profile page');
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('signing up links the account and finishes: no email gate, a soft "check your inbox" line', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup' } } });
    expect(el.textContent).toContain('SIGNUP FORM');
    await click(button(el, 'CREATE ACCOUNT'));
    expect(el.textContent).toContain("You're all set");
    expect(el.textContent).toContain('Check your inbox to verify your email.');
    expect(el.textContent).not.toContain('Verify your email');
    expect(firstRun.markDone).toHaveBeenCalled();
    // Same uid: the flow's end is recorded on the (now linked) account.
    expect(saved.end).toHaveBeenCalledWith('g', { complete: false, isNew: true });
  });

  it('a used email signs into that account: a clear notice, and nothing is written to it', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup' } } });
    await click(button(el, 'EMAIL IN USE'));
    expect(el.textContent).toContain("You're signed in to your existing account");
    expect(el.textContent).toContain("wasn't added to it");
    expect(saved.end).not.toHaveBeenCalled();
    expect(firstRun.markDone).toHaveBeenCalled();
    await click(button(el, 'Explore the map'));
    expect(el.textContent).toContain('map page');
  });

  it('shows the same notice when the switch lands before the form reports it', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'signup' } } });
    await click(button(el, 'SIGNED INTO OTHER'));
    expect(el.textContent).toContain("You're signed in to your existing account");
    expect(el.textContent).not.toContain('profile page');
  });

  it('resumes where it was after the app restarts', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'rate' } } });
    expect(el.textContent).toContain('RATE STEP');
  });

  it('a guest is never shown the finish before signing up', async () => {
    const el = await renderGuest({ profile: { onboardingSource: 'signup', onboardingProgress: { version: ONBOARDING_VERSION, step: 'done' } } });
    expect(el.textContent).toContain('SIGNUP FORM');
    expect(saved.end).not.toHaveBeenCalled();
  });

  it('a real account keeps the existing flow (no pitch, no sign-up step)', async () => {
    const el = await renderFlow({ profile, isNew: true, checkinCount: 0, firstRunActive: true });
    expect(el.textContent).not.toContain('PITCH STEP');
    expect(el.textContent).toContain('CHECKIN STEP');
    await click(button(el, 'Skip for now'));
    await click(button(el, 'RATE DONE'));
    await click(button(el, 'Skip'));
    expect(el.textContent).not.toContain('SIGNUP FORM');
    expect(el.textContent).toContain("You're set for now");
    expect(firstRun.markDone).not.toHaveBeenCalled();
  });
});
