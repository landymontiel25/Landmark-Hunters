import { useEffect, useRef, useState } from 'react';
import { useVisibleInterval } from '../lib/useVisibleInterval';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useTrip } from '../lib/TripContext';
import { INTERESTS } from '../data/regions';
import { allSwipeCards } from '../lib/onboardingCards';
import { saveTasteIntro } from '../lib/friends';
import { friendlyError } from '../lib/friendlyError';
import { usePersistentState } from '../lib/usePersistentState';
import { useSlowLoad } from '../lib/useSlowLoad';
import { needsFirstCheckIn, useCheckinCount } from '../lib/firstCheckIn';
import { markNotificationRead } from '../lib/notifications';
import { ONBOARDING_VERSION, isDeckComplete, onboardingStatus, onboardingNoticeId } from '../lib/onboardingVersion';
import {
  answersToPairs,
  cardForWord,
  endOnboardingFlow,
  prefillAnswers,
  saveOnboardingProgress,
  saveOnboardingResults,
} from '../lib/onboardingSave';
import { useWelcomeBonus } from '../lib/useWelcomeBonus';
import { HowToStep, SwipeCardStack } from '../components/OnboardingSteps';
import { Capacitor } from '@capacitor/core';
import OnboardingRateStep from '../components/OnboardingRateStep';
import OnboardingCheckinStep from '../components/OnboardingCheckinStep';
import LocationAlwaysStep from '../components/LocationAlwaysStep';
import ErrorNotice from '../components/ErrorNotice';
import { saveHeardFrom } from '../lib/heardFrom';
import HeardFromQuestion from '../components/HeardFromQuestion';
import { SkeletonList } from '../components/Skeleton';
import { ALWAYS_LOCATION_ON } from '../lib/featureFlags';
import OnboardingPitch from '../components/OnboardingPitch';
import SignInForm from '../components/SignInForm';
import { MaprBubble } from '../components/MaprTutorial';
import { isFirstRunActive, markFirstRunDone } from '../lib/firstLaunch';
import SwitchedAccountNotice from '../components/SwitchedAccountNotice';

// The real onboarding flow, run right after sign-up (Profile shows it once
// the email is verified) and, for accounts from before it existed or before
// the current ONBOARDING_VERSION, from the notification and the Map/Mapr
// banner (route /onboarding). The Test tab (OnboardingLab) is the sandbox
// for trying new versions of the same pieces without saving anything.
//
// Steps for a NEW account: verify email (until verified) -> first check-in
// (optional, only for accounts with no check-in yet, and only at a place the
// user is actually at; ONBOARDING_FIRST_CHECKIN) -> rate (real places until
// the account has the 10 ratings that unlock picks; skips itself if it
// already does; "Do this later"; the check-in's own rating counts toward
// the 10) ->
// "Always" location (iOS app) -> "How did you hear" -> done. The swipe cards are NOT in a new account's path: they are optional
// and can be done any time later, from the banner on the Map and Mapr tabs or
// the bell alert, which come back to this same screen as an 'update' account.
//
// Steps for an account coming back for the cards (the banner / bell / an older
// ONBOARDING_VERSION): prompt -> instructions -> cards -> notes -> rate.
// Every step but verify has a Skip. The step and the swipes are saved to the
// account as they happen, so closing the app resumes here.
//
// The swipes and notes are saved when the notes step ends; that write is what
// records ONBOARDING_VERSION. The rate, check-in and location steps never
// affect it.
//
// Steps for a GUEST (iPhone app, fresh install: FirstRunGate signs in
// anonymously and opens this screen; owner, 2026-12-03): the pitch (problem +
// solution) -> first check-in (optional, its points are held until sign-up)
// -> rate -> "Always" location (iOS app, flag) -> "How did you hear" -> sign
// up LAST, which links the guest (same uid) so all of it carries over ->
// done. No email gate: done just asks them to check their inbox. Signing up
// with an email or Google that already has an account signs into that one
// instead; this session's progress stays on the guest and a notice says so.
const RATE_STEP = 'rate';
const CHECKIN_STEP = 'checkin';
const CARD_STEPS = ['prompt', 'howto', 'cards', 'notes'];
const HEARD_STEP = 'heard';
const PITCH_STEP = 'pitch';
const SIGNUP_STEP = 'signup';

export function buildSteps({ isNew, verified, withCards, needsCheckIn, guest = false }) {
  if (guest) {
    return [
      PITCH_STEP,
      ...(needsCheckIn ? [CHECKIN_STEP] : []),
      RATE_STEP,
      ...(ALWAYS_LOCATION_ON && Capacitor.isNativePlatform() ? ['location'] : []),
      HEARD_STEP,
      SIGNUP_STEP,
      'done',
    ];
  }
  return [
    ...(isNew && !verified ? ['verify'] : []),
    ...(withCards ? CARD_STEPS : []),
    ...(isNew && needsCheckIn ? [CHECKIN_STEP] : []),
    RATE_STEP,
    // "Always" location is an iOS-app permission (backgroundLocation.js has no
    // web fallback); in a browser the button could only ever fail with an error
    // about iOS Settings, a dead end right before the finish.
    ...(isNew && ALWAYS_LOCATION_ON && Capacitor.isNativePlatform() ? ['location'] : []),
    // "How did you hear about us?": last, after sign-up, one tap or Skip.
    ...(isNew ? [HEARD_STEP] : []),
    'done',
  ];
}

const INTEREST_IDS = new Set(INTERESTS.map((i) => i.id));

export default function Onboarding({ isNew: isNewProp, onExit }) {
  const { user, isGuest, loading: authLoading, firebaseEnabled, startGuest } = useAuth();
  const { myProfile, profileFresh, reload } = useFriends();
  const navigate = useNavigate();
  // The profile read can fail for good (rules, a missing document, no
  // connection); without this the skeleton below would never go away.
  const profileStuck = useSlowLoad(!authLoading && !!user && !profileFresh);
  // The iPhone app's first run: FirstRunGate is starting the guest account,
  // so there's no one signed in for a moment. Wait for it here instead of
  // bouncing to Profile.
  const waitingForGuest = !authLoading && !user && !!firebaseEnabled && isFirstRunActive();
  const guestStuck = useSlowLoad(waitingForGuest);
  // A guest who signs up with an email or Google that already has an account
  // is signed into that account (a different uid), so the flow below is
  // replaced by a notice. Kept here, above the per-account flow, because
  // the switch remounts it. Remembered while rendering ("adjust state while
  // rendering"), so it can be seen even before SignInForm's callback runs.
  const [guestUid, setGuestUid] = useState(null);
  const [switchedFlag, setSwitchedFlag] = useState(false);
  if (user && isGuest && guestUid !== user.uid) setGuestUid(user.uid);
  const switched = switchedFlag || (!!guestUid && !!user && !isGuest && user.uid !== guestUid);

  const leave = (to) => {
    onExit?.();
    navigate(to);
  };

  if (authLoading) return <SkeletonList count={3} label="Loading" />;
  if (switched) return <SwitchedAccountNotice onDone={() => leave('/')} />;
  if (waitingForGuest) {
    if (!guestStuck) return <SkeletonList count={3} label="Loading" />;
    return (
      <div style={{ padding: '24px 20px' }}>
        <ErrorNotice message="Couldn't start. Try again, or sign in if you already have an account." onRetry={() => startGuest?.().catch(() => {})} />
        <button
          type="button"
          className="btn btn-ghost btn-block"
          style={{ marginTop: 10 }}
          onClick={() => {
            markFirstRunDone();
            leave('/profile');
          }}
        >
          I already have an account
        </button>
      </div>
    );
  }
  if (!firebaseEnabled || !user) return <Navigate to="/profile" replace />;
  if (!profileFresh) {
    if (profileStuck) {
      return (
        <div style={{ padding: '24px 20px' }}>
          <ErrorNotice
            message="We couldn't load your profile. Check your connection and try again."
            onRetry={() => reload()}
          />
        </div>
      );
    }
    return <SkeletonList count={3} label="Loading" />;
  }
  return (
    <Flow
      key={user.uid}
      user={user}
      profile={myProfile}
      isNewProp={isNewProp}
      onExit={onExit}
      navigate={navigate}
      reload={reload}
      onSwitchedToExisting={() => setSwitchedFlag(true)}
    />
  );
}

function Flow({ user, profile, isNewProp, onExit, navigate, reload, onSwitchedToExisting }) {
  const { resendVerification, refreshUser, isGuest } = useAuth();
  const { trip, toggleSavedInterest } = useTrip();

  // Decided once, on entry: a guest's flow stays the guest flow after the
  // sign-up step links the account (isGuest turns false then), so it goes on
  // to done instead of falling into the email gate.
  const [guestFlow] = useState(() => !!isGuest);
  const status = onboardingStatus(profile);
  const isNew = guestFlow || (isNewProp ?? profile?.onboardingSource === 'signup');
  const progress = profile?.onboardingProgress?.version === ONBOARDING_VERSION ? profile.onboardingProgress : null;

  // Decided once, on entry: opening /onboarding after everything is finished
  // and nothing is half-done has nothing to show. Finishing later in this
  // same visit must not trigger it.
  const [nothingToDo] = useState(() => status === 'complete' && !progress && isNewProp === undefined);

  const [cardWords] = useState(() => {
    const saved = (progress?.cardWords || []).filter((w) => cardForWord(w));
    return saved.length ? saved : allSwipeCards().map((c) => c.word);
  });
  const [answers, setAnswers] = useState(() =>
    prefillAnswers({ cardWords, progress, profile, savedInterests: trip.savedInterests })
  );
  // New accounts start at the first check-in (which falls forward to the
  // rating step when it doesn't apply); the cards are for later. Anyone who
  // is partway through them (saved progress on a card step) keeps them.
  // A guest starts at the pitch and never gets the cards.
  const withCards = !guestFlow && (!isNew || CARD_STEPS.includes(progress?.step));
  const [stepId, setStepId] = useState(progress?.step || (guestFlow ? PITCH_STEP : withCards ? 'prompt' : CHECKIN_STEP));
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [resultsSaved, setResultsSaved] = useState(false);

  const verified = !!user.emailVerified;
  // Only a new account that has no real check-in yet (rating-only claims do
  // not count) is offered the first one. Unknown (still loading / failed) never
  // counts as zero (the step is left out if the read fails); while it loads the
  // step is kept in the list so a resume on it is not skipped past, and it
  // drops out the moment the count shows a check-in. A read that hangs past
  // the slow-load wait drops the step for good (a late answer can't pull the
  // user back to it), so a new account is never stuck on a skeleton.
  const { count: checkinCount, loading: checkinLoading } = useCheckinCount(isNew ? user.uid : null);
  const checkinStuck = useSlowLoad(checkinLoading);
  // Latched (React's "adjust state while rendering"): once given up, it
  // stays given up.
  const [checkinGaveUp, setCheckinGaveUp] = useState(false);
  if (checkinStuck && !checkinGaveUp) setCheckinGaveUp(true);
  const needsCheckIn = !checkinGaveUp && !checkinStuck && (checkinLoading || needsFirstCheckIn(checkinCount));
  const steps = buildSteps({ isNew, verified, withCards, needsCheckIn, guest: guestFlow });
  // A saved or in-flight step that no longer applies (email just verified)
  // falls forward to the next one that does.
  const ORDER = [PITCH_STEP, 'verify', 'prompt', 'howto', 'cards', 'notes', CHECKIN_STEP, RATE_STEP, 'location', HEARD_STEP, SIGNUP_STEP, 'done'];
  // The email step is a gate: nothing else shows until the address is verified.
  const reached =
    steps[0] === 'verify'
      ? 'verify'
      : steps.includes(stepId)
      ? stepId
      : steps.find((s) => ORDER.indexOf(s) > ORDER.indexOf(stepId)) || 'done';
  // A guest only finishes by signing up: until the account is linked, the
  // end of the flow is the sign-up step.
  const current = guestFlow && isGuest && reached === 'done' ? SIGNUP_STEP : reached;

  const cards = cardWords.map(cardForWord);
  const persist = (patch) => {
    saveOnboardingProgress(user.uid, { step: current, cardWords, answers: answersToPairs(answers), ...patch }).catch(() => {});
  };
  const goTo = (id, patch) => {
    setStepId(id);
    persist({ step: id, ...patch });
  };
  const next = (patch) => {
    const after = steps[steps.indexOf(current) + 1] || 'done';
    goTo(after, patch);
  };

  // A guest's Welcome bonus runs once the sign-up step has linked the
  // account (useWelcomeBonus skips guests; firestore.rules refuse it).
  const { saveError: bonusError, retry: retryBonus } = useWelcomeBonus(resultsSaved || (guestFlow && !isGuest && current === 'done'));

  const deckDone = isDeckComplete(answers.length, cardWords.length);

  // Saves what was swiped, then moves on. The version (which clears the
  // notification and banner) is recorded only when every card has an answer,
  // so skipping the cards leaves both up until they're done.
  const finishCore = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await saveOnboardingResults(user.uid, profile, answers, { complete: deckDone });
      // Loved categories also become saved preferences, so Trip Setup's
      // "Use My Preferences" starts from them. Adds only; never removes.
      // A Set, because several cards can share a category and each toggle
      // flips it: two "food" cards would switch it on and straight back off.
      const loved = new Set(answers.filter((a) => a.answer === 'love' && INTEREST_IDS.has(a.card.tag)).map((a) => a.card.tag));
      for (const tag of loved) if (!trip.savedInterests.includes(tag)) toggleSavedInterest(tag);
      if (deckDone) {
        setResultsSaved(true);
        // Only when the notice was ever sent: updating a notification that
        // doesn't exist is denied by firestore.rules (a new account that
        // finishes onboarding in one go never gets one).
        if (profile?.onboardingNoticeVersion) markNotificationRead(onboardingNoticeId(user.uid)).catch(() => {});
      }
      next();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  };

  // Reaching the end drops the saved progress; from here nothing resumes.
  const clearedRef = useRef(false);
  useEffect(() => {
    // Never for a guest (it reaches done only once linked; see current).
    if (current !== 'done' || clearedRef.current || isGuest) return;
    clearedRef.current = true;
    // The iPhone app's first run is over (lib/firstLaunch.js).
    if (guestFlow) markFirstRunDone();
    // Reload after: a new account that skipped the cards turns into 'update'
    // here, which is what puts up the banner and the bell alert right away.
    endOnboardingFlow(user.uid, { complete: deckDone, isNew })
      .then(() => reload?.())
      .catch(() => {});
  }, [current, user.uid, deckDone, isNew, reload, isGuest, guestFlow]);

  const exit = (to) => {
    onExit?.();
    navigate(to);
  };

  if (nothingToDo) return <Navigate to="/profile" replace />;

  if (current === PITCH_STEP) {
    return (
      <div className="nav-clear">
        <OnboardingPitch
          onDone={() => next()}
          onHaveAccount={() => {
            // Straight to the sign-in form. The guest account is left as it
            // is (signing in replaces it); nothing is saved for it here.
            markFirstRunDone();
            exit('/profile');
          }}
        />
      </div>
    );
  }
  if (current === SIGNUP_STEP) {
    return <SignupStep onSignedUp={() => goTo('done')} onSwitchedToExisting={onSwitchedToExisting} />;
  }
  if (current === 'verify') {
    return <VerifyEmail email={user.email} resend={resendVerification} refresh={refreshUser} />;
  }
  if (current === 'prompt') {
    return (
      <div className="lab-center nav-clear">
        <h1 className="screen-title">
          <span>{'\u{1F389}'}</span> {isNew ? "You're in!" : 'Onboarding has been updated'}
        </h1>
        <p className="screen-subtitle">
          Rate a few things you're into. It takes 60-90 seconds
          {answers.length ? ", and we've filled in what you've already told us" : ''}.
        </p>
        <button type="button" className="btn btn-primary btn-block" onClick={() => next()}>
          Next {'\u{2192}'}
        </button>
        <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => goTo('notes')}>
          Skip
        </button>
      </div>
    );
  }
  if (current === 'howto') {
    return (
      <div className="nav-clear">
        <HowToStep onNext={() => next()} />
        <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => goTo('notes')}>
          Skip this step
        </button>
      </div>
    );
  }
  if (current === 'cards') {
    return (
      <SwipeCardStack
        cards={cards}
        answers={answers}
        onAnswer={(card, answer) => {
          const list = [...answers.filter((a) => a.card.word !== card.word), { card, answer }];
          setAnswers(list);
          persist({ step: 'cards', answers: answersToPairs(list) });
        }}
        onUndo={() => {
          const list = answers.slice(0, -1);
          setAnswers(list);
          persist({ step: 'cards', answers: answersToPairs(list) });
        }}
        onFinished={() => next()}
        onSkip={() => next()}
      />
    );
  }
  if (current === 'notes') {
    return (
      <NotesStep
        uid={user.uid}
        savedIntro={profile?.tasteIntro || ''}
        saving={saving}
        error={saveError}
        onDone={finishCore}
      />
    );
  }
  if (current === RATE_STEP) {
    const lovedTags = [...new Set(answers.filter((a) => a.answer === 'love').map((a) => a.card.tag))];
    return <OnboardingRateStep lovedTags={lovedTags} onDone={() => next()} onLater={() => next()} />;
  }
  if (current === CHECKIN_STEP) {
    // While the count loads the step stays in the list (see needsCheckIn), so
    // an account that turns out to have a check-in never sees it flash up.
    if (checkinLoading) return <SkeletonList count={3} label="Loading" />;
    return <OnboardingCheckinStep onDone={() => next()} />;
  }
  if (current === 'location') return <LocationAlwaysStep onDone={() => next()} />;
  if (current === HEARD_STEP) return <HeardFromStep uid={user.uid} onDone={() => next()} />;

  if (guestFlow) {
    return (
      <div className="lab-center nav-clear">
        <h1 className="screen-title">You're all set</h1>
        <p className="screen-subtitle">Your account keeps your check-in, ratings and points.</p>
        {user.email && !user.emailVerified && (
          <p className="screen-subtitle" role="status">
            Check your inbox to verify your email.
          </p>
        )}
        {bonusError && <ErrorNotice compact message={bonusError} onRetry={retryBonus} />}
        <button type="button" className="btn btn-primary btn-block" onClick={() => exit('/mapr')}>
          See my Mapr picks {'\u{2192}'}
        </button>
        <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => exit('/')}>
          Explore the map
        </button>
      </div>
    );
  }

  return (
    <div className="lab-center nav-clear">
      <h1 className="screen-title">
        <span>{'\u{1F3C1}'}</span> {deckDone ? "You're all set" : "You're set for now"}
      </h1>
      <p className="screen-subtitle">
        {deckDone
          ? 'Mapr has what you told it and will use it for your very next picks. You can change any of it later in Settings.'
          : `${
              answers.length
                ? `Mapr will use the ${answers.length} ${answers.length === 1 ? 'card' : 'cards'} you answered.`
                : "You skipped the cards, so Mapr doesn't know your taste yet."
            } Finish the rest of the cards any time: the banner on the Map tab brings you back.`}
      </p>
      {bonusError && <ErrorNotice compact message={bonusError} onRetry={retryBonus} />}
      <button type="button" className="btn btn-primary btn-block" onClick={() => exit('/mapr')}>
        See my Mapr picks {'\u{2192}'}
      </button>
      <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => exit('/')}>
        Explore the map
      </button>
    </div>
  );
}

// The guest flow's last step: sign up, which links the guest account (same
// uid), so the check-in, ratings and held points carry over. Email (and
// Google where the form offers it). No skip: this is how the flow ends.
function SignupStep({ onSignedUp, onSwitchedToExisting }) {
  return (
    <div className="nav-clear">
      <MaprBubble>Save your progress — create your account to keep your check-in, ratings and points.</MaprBubble>
      <SignInForm initialMode="signup" onSignedUp={onSignedUp} onSwitchedToExisting={onSwitchedToExisting} />
    </div>
  );
}

// New accounts wait here until the emailed link is tapped. The screen checks
// again on its own (every few seconds, and whenever the app comes back to
// the front, which is what happens after switching over to Mail and back),
// and a button forces a check.
function VerifyEmail({ email, resend, refresh }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // Polls only while the app is in front (and checks once on coming back).
  useVisibleInterval(() => refresh().catch(() => {}), 4000);

  const run = async (fn, done) => {
    setBusy(true);
    setMessage('');
    try {
      await fn();
      setMessage(done);
    } catch (err) {
      setMessage(friendlyError(err, "That didn't work. Try again in a moment."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lab-center nav-clear">
      <h1 className="screen-title">
        <span>{'\u{1F4E7}'}</span> Verify your email
      </h1>
      <p className="screen-subtitle">
        We sent a link to <strong>{email}</strong>. Tap it, then come back here. Check your spam folder if you don't
        see it.
      </p>
      {message && (
        <p className="tag tag-free" role="status" style={{ display: 'block', marginBottom: 14 }}>
          {message}
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={busy}
        onClick={() => run(refresh, "Not verified yet. Tap the link in the email, then try again.")}
      >
        I've verified it
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-block"
        style={{ marginTop: 10 }}
        disabled={busy}
        onClick={() => run(resend, 'Sent. Check your inbox.')}
      >
        Resend the email
      </button>
    </div>
  );
}

// "How did you hear about Landmark Hunters?" One tap saves it and moves on;
// Other opens a short text box first (owner, 2026-12-02); Skip, always
// there, saves nothing and moves on. The save never holds up the finish: it
// runs in the background and a failed one is dropped. The screen itself is
// shared with the Test tab's simulation (components/HeardFromQuestion.jsx).
function HeardFromStep({ uid, onDone }) {
  const answer = (id, text) => {
    (id === 'other' ? saveHeardFrom(uid, id, text) : saveHeardFrom(uid, id)).catch(() => {});
    onDone();
  };
  return <HeardFromQuestion onAnswer={answer} onSkip={onDone} />;
}

// The old "Tell Mapr what you love" step and the test tab's "Anything else?"
// are the same free-text field (users/{uid}.tasteIntro), so this is one
// screen for both. It shares Settings' draft key, and starts from what the
// account already has saved.
function NotesStep({ uid, savedIntro, saving, error, onDone }) {
  const [text, setText, clearDraft] = usePersistentState(`tasteIntro.${uid}`, '');
  const [textError, setTextError] = useState(null);

  useEffect(() => {
    if (!text && savedIntro) setText(savedIntro);
    // Only when the saved copy arrives; typing must never be overwritten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedIntro]);

  const trimmed = text.trim();
  const submittingRef = useRef(false);
  const submit = async (save) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
      await submitInner(save);
    } finally {
      submittingRef.current = false;
    }
  };
  const submitInner = async (save) => {
    setTextError(null);
    if (save && trimmed && trimmed !== savedIntro.trim()) {
      try {
        await saveTasteIntro(uid, text);
        clearDraft();
      } catch (err) {
        setTextError(err);
        return;
      }
    }
    onDone();
  };

  const shownError = textError || error;
  return (
    <div>
      <h1 className="screen-title">
        <span>{'\u{1F9E9}'}</span> Anything else?
      </h1>
      <p className="screen-subtitle">
        Tell Mapr what you already love in your own words: places, moods, brands. It reads this as written. For
        example: "I love racing, steak, and pickleball. On a Saturday night I want a club, not a trail."
      </p>
      <textarea
        className="rating-comment"
        name="taste-intro"
        autoComplete="off"
        autoCapitalize="sentences"
        aria-label="Anything else you love or hate"
        rows={5}
        maxLength={2000}
        placeholder="Optional"
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={saving}
      />
      {shownError && (
        <ErrorNotice
          compact
          message={friendlyError(shownError, "Couldn't save that. Your text is still here. Try again, or skip for now.")}
          onRetry={() => submit(true)}
        />
      )}
      <button type="button" className="btn btn-primary btn-block" style={{ marginTop: 20 }} disabled={saving} onClick={() => submit(true)}>
        {saving ? 'Saving…' : `${trimmed ? 'Save & continue' : 'Continue'} \u{2192}`}
      </button>
      <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 10 }} disabled={saving} onClick={() => submit(false)}>
        Skip for now
      </button>
    </div>
  );
}
