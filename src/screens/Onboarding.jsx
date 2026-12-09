import { useEffect, useRef, useState } from 'react';
import { useVisibleInterval } from '../lib/useVisibleInterval';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useTrip } from '../lib/TripContext';
import { INTERESTS } from '../data/regions';
import { friendlyError } from '../lib/friendlyError';
import { useSlowLoad } from '../lib/useSlowLoad';
import { markNotificationRead } from '../lib/notifications';
import { ONBOARDING_VERSION, onboardingStatus, onboardingNoticeId } from '../lib/onboardingVersion';
import { endOnboardingFlow, saveOnboardingCategories, saveOnboardingProgress } from '../lib/onboardingSave';
import { saveTripToItinerary } from '../lib/planBuilder';
import { startItineraryCoach } from '../lib/itineraryCoach';
import { useWelcomeBonus } from '../lib/useWelcomeBonus';
import ErrorNotice from '../components/ErrorNotice';
import { saveHeardFrom } from '../lib/heardFrom';
import { saveHomeCity } from '../lib/homeCity';
import { saveCityRequest } from '../lib/cityRequests';
import { SkeletonList } from '../components/Skeleton';
import { isFirstRunActive, markFirstRunDone } from '../lib/firstLaunch';
import SwitchedAccountNotice from '../components/SwitchedAccountNotice';
import OfficialOnboardingFlow from './OfficialOnboardingFlow';
import { PRO_OO_IDS, flowSteps, resumeStep } from './officialOnboardingSteps';
import { markMonetizationOnboardingSeen, monetizationOnboardingOffer } from '../lib/monetizationOnboarding';
import { hasPushPermission } from '../lib/pushNotifications';
import { setPushNotificationsEnabled } from '../lib/friends';

// The real onboarding (planner-first, 2026-12-06), run right after sign-up
// (Profile shows it once the email is verified), on the iPhone app's first
// run as a guest (FirstRunGate), and, for accounts from before the current
// ONBOARDING_VERSION, from the notification and the Map/Mapr banner (route
// /onboarding). The screens are OfficialOnboardingFlow.jsx, the same flow
// the Test tab's Official Onboarding runs without saving anything.
//
// Steps, in OO_STEPS order (officialOnboardingSteps.js): the pitch (problem
// + solution) -> the trip planner's city, categories, landmarks and plan ->
// the first check-in (real, skippable: "Not there yet"), with the review
// ask right after a win -> the summary -> sign-up (guests only; it links
// the guest, same uid, so everything carries over) -> hometown -> "How did
// you hear" -> Mapr Pro's screens, once, for a signed-in account without
// Pro (the trial, the reminder ask without notification permission, the
// plans; "Not now" or the X on any of them is the end) -> the map, with
// the Itinerary tab's coach. A new email account
// verifies its email first. The step is saved to the account as it changes,
// so closing the app resumes there.
//
// "Start Your Visit" saves the trip as the itinerary ("Your First Trip ·
// {city}") and the picked categories as saved interests and taste (+10 each,
// like a loved swipe card; saveOnboardingCategories). The picked landmarks
// are only planned, so they aren't saved as onboarding places (known visits). Reaching the end
// records ONBOARDING_VERSION, which clears the notification and banner.
// Signing up with an email or Google that already has an account signs into
// that one instead; this session's progress stays on the guest and a notice
// says so.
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
  // The account the flow is showing for, and its last fresh profile (see
  // keepFlow below). Adjusted while rendering, like guestUid.
  const [shownFor, setShownFor] = useState(null);
  const [lastProfile, setLastProfile] = useState(null);
  if (user && profileFresh && !authLoading) {
    if (shownFor !== user.uid) setShownFor(user.uid);
    if (lastProfile !== myProfile) setLastProfile(myProfile);
  }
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
  // Once the flow is showing for this account it stays mounted, even while
  // the profile reloads: a guest linking at sign-up (same uid) makes
  // FriendsContext read the profile again, and unmounting here would lose
  // the step and the guest run. The last fresh profile stands in meanwhile.
  const keepFlow = shownFor === user.uid;
  if (!profileFresh && !keepFlow) {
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
      profile={profileFresh ? myProfile : lastProfile}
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
  const tripActions = useTrip();

  const progress = profile?.onboardingProgress?.version === ONBOARDING_VERSION ? profile.onboardingProgress : null;
  // Decided once, on entry: a guest's flow stays the guest flow after the
  // sign-up step links the account (isGuest turns false then). Saved with
  // the progress (startedAsGuest), so a restart after linking still has the
  // sign-up step, its place in it, and no email gate.
  const [guestFlow] = useState(() => !!isGuest || progress?.startedAsGuest === true);
  const status = onboardingStatus(profile);
  const isNew = guestFlow || (isNewProp ?? profile?.onboardingSource === 'signup');

  // Decided once, on entry: opening /onboarding after everything is finished
  // and nothing is half-done has nothing to show.
  const [nothingToDo] = useState(() => status === 'complete' && !progress && isNewProp === undefined);

  // Mapr Pro's screens: asked in the background, never waited on (off until
  // the answer comes, so a fast run may just not see them). A guest has no
  // account to buy with, so it's asked again once the guest links (same
  // uid, isGuest off). Only in the iPhone app; without a free trial left
  // (the store says so) it's just the plans, with no trial words.
  const [pro, setPro] = useState({ offer: false, trial: true, pushOn: false, products: null });
  const uid = user?.uid;
  useEffect(() => {
    if (!uid || isGuest) return undefined;
    let live = true;
    (async () => {
      const got = await Promise.resolve()
        .then(() => monetizationOnboardingOffer(uid))
        .catch(() => null);
      const offer = got?.show === true;
      const trial = got?.withTrial !== false;
      const pushOn =
        offer && trial
          ? await Promise.resolve()
              .then(() => hasPushPermission())
              .catch(() => false)
          : false;
      // Only products that loaded go to the paywall; otherwise it loads again.
      const products = got?.products?.ok === true ? got.products : null;
      if (live) setPro({ offer, trial, pushOn: pushOn === true, products });
    })();
    return () => {
      live = false;
    };
  }, [uid, isGuest]);

  const steps = flowSteps({ withSignup: guestFlow, withProOffer: pro.offer, withProTrial: pro.trial, withProPush: !pro.pushOn });
  // A run saved on one of Mapr Pro's screens is otherwise over: it ends
  // (below) instead of starting again at the pitch.
  const [stepId, setStepId] = useState(() => (PRO_OO_IDS.includes(progress?.step) ? progress.step : resumeStep(progress, steps)));
  const [trip, setTrip] = useState(() => (progress?.trip?.stops?.length ? progress.trip : null));

  // A guest finishes by signing up: until the account is linked, nothing
  // after the sign-up step shows.
  const current = guestFlow && isGuest && steps.indexOf(stepId) > steps.indexOf('signup') ? 'signup' : stepId;

  // This run's first check-in points (earned, or held for a guest) and the
  // sign-up sub-step, kept with the progress for a restart.
  const [winPoints, setWinPoints] = useState(() => Number(progress?.winPoints) || 0);
  const save = (patch) =>
    saveOnboardingProgress(user.uid, { ...(guestFlow ? { startedAsGuest: true } : {}), ...(trip ? { trip } : {}), ...patch }).catch(() => {});
  const goTo = (id, patch = {}) => {
    setStepId(id);
    save({ step: id, ...patch });
  };

  // The one-time Welcome bonus, once the trip is started (a guest's waits
  // for sign-up: useWelcomeBonus skips guests; firestore.rules refuse it).
  const { saveError: bonusError, retry: retryBonus } = useWelcomeBonus(!!trip && !isGuest);

  const exit = (to) => {
    onExit?.();
    navigate(to);
  };

  // "Start Your Visit": the trip, its categories and its landmarks.
  const startTrip = (picked) => {
    // A city that already has an itinerary gets the stops added to it:
    // remember its name, so the summary says where they went.
    const region = picked.regionId;
    const had = tripActions.trip.byRegion?.[region]?.length || tripActions.trip.placesByRegion?.[region]?.length;
    const t = had ? { ...picked, addedTo: tripActions.itineraryName?.(region) || tripActions.trip.itineraryNames?.[region] || picked.cityLabel } : picked;
    setTrip(t);
    saveTripToItinerary(tripActions, t);
    // Adds only; never removes. A Set, because each toggle flips it.
    for (const tag of new Set(t.categoryIds)) {
      if (INTEREST_IDS.has(tag) && !tripActions.trip.savedInterests.includes(tag)) tripActions.toggleSavedInterest(tag);
    }
    // The categories seed taste like loved swipe cards. The stops are only
    // planned, not visited, so they never become onboarding places (Mapr
    // reads those as known visits).
    saveOnboardingCategories(user.uid, profile, t.categoryIds).catch(() => {});
    save({ step: 'checkin', trip: t });
  };

  // After "How did you hear", or the X on the planner or the check-in: the
  // flow is done and the map opens, with the Itinerary tab's coach. Records
  // ONBOARDING_VERSION. Only "Start Your Visit" saves a trip, so an X
  // before it leaves none.
  const finished = useRef(false);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    // The iPhone app's first run is over (lib/firstLaunch.js).
    if (guestFlow) markFirstRunDone();
    endOnboardingFlow(user.uid, { complete: true, isNew })
      .then(() => reload?.())
      .catch(() => {});
    // Every onboarding notice up to the newest one sent (an account told
    // about version 1 has onboarding-v1-{uid}). Never past it: updating a
    // notification that doesn't exist is denied by firestore.rules, and an
    // older one that was never sent just fails quietly.
    const sent = Math.min(Number(profile?.onboardingNoticeVersion) || 0, ONBOARDING_VERSION);
    for (let v = 1; v <= sent; v += 1) markNotificationRead(onboardingNoticeId(user.uid, v)).catch(() => {});
    startItineraryCoach(user.uid);
    exit('/');
  };

  // A guest who just signed up with email: "check your inbox" on the last
  // steps, never a wait (no email gate on this path).
  const inboxNote = guestFlow && !isGuest && !!user.email && !user.emailVerified;

  // On a Mapr Pro screen this run doesn't have (saved there, not offered
  // now): onboarding just ends, onto the map.
  const proGone = PRO_OO_IDS.includes(current) && !steps.includes(current);
  useEffect(() => {
    if (proGone) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proGone]);

  // The email step is a gate for a new email account: nothing else shows
  // until the address is verified. A guest has none until it signs up.
  const emailGate = isNew && !guestFlow && !user.emailVerified;

  // Full screen while the flow shows: the header, the where-am-i row and the
  // tab bar step aside (new-ui-live.css), and come back on every way out.
  // Here, not in OfficialOnboardingFlow, so the Test tab's lab keeps them.
  const showsFlow = !nothingToDo && !emailGate;
  useEffect(() => {
    if (!showsFlow) return undefined;
    document.body.classList.add('onboarding-open');
    return () => document.body.classList.remove('onboarding-open');
  }, [showsFlow]);

  if (nothingToDo) return <Navigate to="/profile" replace />;
  if (emailGate) {
    return <VerifyEmail email={user.email} resend={resendVerification} refresh={refreshUser} />;
  }

  return (
    <>
      {bonusError && (
        <div style={{ padding: '8px 16px 0' }}>
          <ErrorNotice compact message={bonusError} onRetry={retryBonus} />
        </div>
      )}
      <OfficialOnboardingFlow
        mode="real"
        step={proGone ? null : current}
        steps={steps}
        onStep={(id) => goTo(id)}
        trip={trip}
        onTripStart={startTrip}
        uid={user.uid}
        guest={!!isGuest}
        onHaveAccount={
          guestFlow
            ? () => {
                // Straight to the sign-in form. The guest account is left as
                // it is (signing in replaces it); nothing is saved for it here.
                markFirstRunDone();
                exit('/profile');
              }
            : null
        }
        verifyNote={inboxNote}
        winPoints={winPoints}
        onWon={(w) => {
          setWinPoints(w.points || 0);
          save({ step: 'checkin', winPoints: w.points || 0 });
        }}
        signupPhase={progress?.signupPhase || null}
        onSignupPhase={(phase) => save({ step: 'signup', signupPhase: phase, winPoints })}
        onSwitchedToExisting={onSwitchedToExisting}
        onHome={(cityId) => saveHomeCity(user.uid, cityId)}
        // A hometown that isn't in the app yet: a city request (the flow
        // waits on it like onHome and moves on if it fails).
        onCityRequest={(request) => saveCityRequest(user.uid, request)}
        onHeard={(id, text) => (id === 'other' ? saveHeardFrom(user.uid, id, text) : saveHeardFrom(user.uid, id)).catch(() => {})}
        onFinish={finish}
        // The X on the planner, the check-in and Mapr Pro's screens (and
        // their "Not now"): onboarding ends for good, the same way as
        // finishing, and the map opens.
        onQuit={finish}
        onProOfferShown={() => markMonetizationOnboardingSeen(user.uid)}
        proProducts={pro.products}
        onProPushResult={(granted) => {
          if (granted) Promise.resolve().then(() => setPushNotificationsEnabled(user.uid, true)).catch(() => {});
        }}
      />
    </>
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
