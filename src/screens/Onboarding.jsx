import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useTrip } from '../lib/TripContext';
import { INTERESTS } from '../data/regions';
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
import PhoneVerifyScreen from '../components/PhoneVerifyScreen';
import { markPhoneVerified, needsPhoneVerify } from '../lib/needsPhoneVerify';
import { useHideWhereAmI } from '../lib/whereAmIHold';
import { useHideStatusBar } from '../lib/statusBarHold';
import OfficialOnboardingFlow from './OfficialOnboardingFlow';
import { PRO_OO_IDS, flowSteps, resumeStep } from './officialOnboardingSteps';
import { markMonetizationOnboardingSeen, monetizationOnboardingOffer } from '../lib/monetizationOnboarding';
import { pushPermissionState } from '../lib/pushNotifications';
import { setPushNotificationsEnabled } from '../lib/friends';
import { CELEBRATE_WAIT_MS, bonusCelebrates, claimFirstItineraryBonus, isFinalBonusAnswer, markFirstItineraryPending } from '../lib/firstItineraryBonus';
import { closeStreakDayAfterBonus } from '../lib/itineraryBonus';

// The real onboarding (planner-first, 2026-12-06), run right after sign-up
// (Profile shows it), on the iPhone app's first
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
// the Itinerary tab's coach. The step is saved to the account as it changes,
// so closing the app resumes there.
//
// "Start Your Visit" saves the trip as the itinerary (named for its city,
// lib/tripNames.js; the plan screen's heading still says "Your First Trip") and the picked categories as saved interests and taste (+10 each,
// like a loved swipe card; saveOnboardingCategories). The account's first
// one pays +100 through the server (api/first-itinerary-bonus.js; a guest's
// is held until sign-up), celebrated (FirstItineraryCelebration, owner
// 2026-12-16) only when the server says paid or held soon enough. The picked landmarks
// are only planned, so they aren't saved as onboarding places (known visits). Reaching the end
// records ONBOARDING_VERSION, which clears the notification and banner.
// Signing up with an email or Google that already has an account signs into
// that one instead; this session's progress stays on the guest and a notice
// says so.
const INTEREST_IDS = new Set(INTERESTS.map((i) => i.id));

// The progress's record of what "Start Your Visit" put in the Itinerary:
// { added: [{ regionId, ids }], named: [regionId] }. In memory, added is
// { [regionId]: ids }.
function plannedFrom(saved) {
  const added = {};
  for (const e of Array.isArray(saved?.added) ? saved.added : []) {
    if (e && typeof e.regionId === 'string' && Array.isArray(e.ids)) added[e.regionId] = e.ids.filter((id) => typeof id === 'string');
  }
  const named = Array.isArray(saved?.named) ? saved.named.filter((r) => typeof r === 'string') : [];
  return { added, named };
}
const plannedToSave = ({ added, named }) => ({
  added: Object.entries(added)
    .filter(([, ids]) => ids.length)
    .map(([regionId, ids]) => ({ regionId, ids })),
  named,
});

// This run's first check-in, as the progress keeps it: the place's id, name
// and city and the points, all "Checked In!" needs to show it again.
const winToSave = (w) => ({
  place: { id: w.place?.id ?? null, name: w.place?.name || '', regionId: w.place?.regionId || w.place?.region || null },
  points: Number(w.points) || 0,
});
function winFrom(saved) {
  if (!saved?.place || typeof saved.place !== 'object') return null;
  return { place: { id: saved.place.id ?? null, name: String(saved.place.name || ''), regionId: saved.place.regionId || null }, points: Number(saved.points) || 0 };
}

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
  const { isGuest } = useAuth();
  const { myUsername } = useFriends();
  const tripActions = useTrip();

  const progress = profile?.onboardingProgress?.version === ONBOARDING_VERSION ? profile.onboardingProgress : null;
  // Decided once, on entry: a guest's flow stays the guest flow after the
  // sign-up step links the account (isGuest turns false then). Saved with
  // the progress (startedAsGuest), so a restart after linking still has the
  // sign-up step and its place in it.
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
  const [pro, setPro] = useState({ offer: false, trial: false, pushOn: false, pushDenied: false, products: null });
  const uid = user?.uid;
  useEffect(() => {
    if (!uid || isGuest) return undefined;
    let live = true;
    (async () => {
      const got = await Promise.resolve()
        .then(() => monetizationOnboardingOffer(uid))
        .catch(() => null);
      const offer = got?.show === true;
      // The trial screens only when the store confirms the free trial.
      const trial = got?.withTrial === true;
      const push =
        offer && trial
          ? await Promise.resolve()
              .then(() => pushPermissionState())
              .catch(() => 'prompt')
          : 'prompt';
      // Only products that loaded go to the paywall; otherwise it loads again.
      const products = got?.products?.ok === true ? got.products : null;
      if (live) setPro({ offer, trial, pushOn: push === 'granted', pushDenied: push === 'denied', products });
    })();
    return () => {
      live = false;
    };
  }, [uid, isGuest]);

  // The reminder ask only when it can still be asked: not when notifications
  // are already on, and not when they were turned down (iOS won't ask
  // again; the trial screen then says we can't remind them).
  const steps = flowSteps({ withSignup: guestFlow, withProOffer: pro.offer, withProTrial: pro.trial, withProPush: !pro.pushOn && !pro.pushDenied });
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
  // The win itself (2026-12-14): after a restart, Go Back from the summary
  // shows "Checked In!" with it, never a second check-in.
  const [win, setWin] = useState(() => winFrom(progress?.win));
  // The first itinerary bonus's claim (see startTrip): done once the server
  // gave its last word; the in-flight ask; the celebration shown already.
  const bonus = useRef({ done: progress?.firstItineraryClaimed === true, asking: null, celebrated: false });
  const save = (patch) =>
    saveOnboardingProgress(user.uid, {
      ...(guestFlow ? { startedAsGuest: true } : {}),
      ...(trip ? { trip } : {}),
      // The server answered: a restart doesn't ask again.
      ...(bonus.current.done ? { firstItineraryClaimed: true } : {}),
      ...patch,
    }).catch(() => {});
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

  // The first itinerary bonus (owner, 2026-12-16), decided by the server:
  // asked after "Start Your Visit" once the trip's save lands (the server
  // checks the saved trip), until it gives its last word (paid, held,
  // already, not-eligible; lib/firstItineraryBonus.js isFinalBonusAnswer).
  // The celebration shows only when that answer is paid or held and comes
  // within CELEBRATE_WAIT_MS of the tap, and once: a later answer, Go Back
  // and "Start Your Visit" again, or a restart (the server says 'already')
  // never shows it. A run whose ask got no last word asks again on the next
  // entry, without a celebration.
  const claimBonus = (saving) => {
    const b = bonus.current;
    if (b.done) return Promise.resolve(null);
    if (b.asking) return b.asking;
    const asking = Promise.resolve(saving)
      .then(() => claimFirstItineraryBonus())
      .then((out) => {
        if (isFinalBonusAnswer(out)) b.done = true;
        // Paid: the day counts toward the solo streak on the server
        // (streak_activity), so ask it to close today (lib/itineraryBonus.js).
        if (Number(out?.awarded) > 0) closeStreakDayAfterBonus();
        return out;
      })
      .catch(() => null)
      .finally(() => {
        if (b.asking === asking) b.asking = null;
      });
    b.asking = asking;
    return asking;
  };
  useEffect(() => {
    if (!bonus.current.done && progress?.trip?.stops?.length) claimBonus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Whether "Start Your Visit" celebrates: true only for a paid or held
  // answer within the wait, and only once; 'verify-email' for one held
  // until the email is verified (holdReason 'unverified'), so the
  // celebration says what the points wait for.
  const celebrationFor = (asking) =>
    new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        settled = true;
        resolve(false);
      }, CELEBRATE_WAIT_MS);
      asking.then((out) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const yes = !bonus.current.celebrated && bonusCelebrates(out);
        if (yes) bonus.current.celebrated = true;
        resolve(yes && out?.held === true && out?.holdReason === 'unverified' ? 'verify-email' : yes);
      });
    });

  // What this run's "Start Your Visit" put in the Itinerary (2026-12-14):
  // the stops it added that weren't there already, by city, and the cities
  // it named. Saved with the progress (arrays, so a save replaces them
  // whole), so "Start Your Visit" again after Go Back, even after a
  // restart, takes back only its own: the stops this plan dropped come off
  // (never ones the Itinerary already had), a name it gave a city the plan
  // left empty goes, and the summary names what it named the first time.
  const [planned, setPlanned] = useState(() => plannedFrom(progress?.itinerary));

  // "Start Your Visit": the trip, its categories and its landmarks.
  const startTrip = (picked) => {
    const keep = new Set(picked.stops.map((s) => s.id));
    const regions = new Set(picked.stops.map((s) => s.regionId));
    const start = tripActions.trip;
    const byRegion = { ...start.byRegion };
    const itineraryNames = { ...start.itineraryNames };
    const placesIn = (r) => start.placesByRegion?.[r]?.length || 0;
    const kept = {};
    for (const [r, ids] of Object.entries(planned.added)) {
      kept[r] = ids.filter((id) => keep.has(id));
      const now = byRegion[r] || [];
      const left = now.filter((id) => keep.has(id) || !ids.includes(id));
      if (left.length === now.length) continue;
      tripActions.setRegionSelection(r, left);
      if (left.length) byRegion[r] = left;
      else delete byRegion[r];
    }
    const named = planned.named.filter((r) => {
      if (regions.has(r) || byRegion[r]?.length || placesIn(r)) return true;
      tripActions.renameItinerary(r, '');
      delete itineraryNames[r];
      return false;
    });
    const state = { ...start, byRegion, itineraryNames };
    // A city that already had an itinerary (not one this run made) gets
    // the stops added to it: remember its name, so the summary says where
    // they went.
    const region = picked.regionId;
    const own = planned.added[region] || [];
    const had = !planned.named.includes(region) && ((start.byRegion?.[region] || []).some((id) => !own.includes(id)) || placesIn(region));
    const t = had ? { ...picked, addedTo: tripActions.itineraryName?.(region) || start.itineraryNames?.[region] || picked.cityLabel } : picked;
    // What this start adds, and the cities it names (saveTripToItinerary
    // names a city with nothing in it).
    const added = { ...kept };
    for (const r of regions) {
      const there = byRegion[r] || [];
      const fresh = picked.stops.filter((s) => s.regionId === r && !there.includes(s.id)).map((s) => s.id);
      added[r] = [...new Set([...(kept[r] || []), ...fresh])];
      if (!there.length && !placesIn(r) && !named.includes(r)) named.push(r);
    }
    const next = { added, named };
    setPlanned(next);
    setTrip(t);
    saveTripToItinerary({ ...tripActions, trip: state }, t);
    // Adds only; never removes. A Set, because each toggle flips it.
    for (const tag of new Set(t.categoryIds)) {
      if (INTEREST_IDS.has(tag) && !tripActions.trip.savedInterests.includes(tag)) tripActions.toggleSavedInterest(tag);
    }
    // The categories seed taste like loved swipe cards. The stops are only
    // planned, not visited, so they never become onboarding places (Mapr
    // reads those as known visits).
    saveOnboardingCategories(user.uid, profile, t.categoryIds).catch(() => {});
    const saving = save({ step: 'checkin', trip: t, itinerary: plannedToSave(next) });
    // The first itinerary bonus (see above): the flow shows the celebration
    // if this resolves true.
    if (bonus.current.done) return { celebration: Promise.resolve(false) };
    return { celebration: celebrationFor(claimBonus(saving)) };
  };

  // After "How did you hear", or the X on the check-in or Mapr Pro's
  // screens: the flow is done and the map opens, with the Itinerary tab's
  // coach. Records ONBOARDING_VERSION. There's no X before "Start Your
  // Visit" (owner, 2026-12-24), so every way here has the trip saved.
  const finished = useRef(false);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    // The iPhone app's first run is over (lib/firstLaunch.js).
    if (guestFlow) markFirstRunDone();
    // Ending the flow deletes the saved trip the first itinerary bonus's
    // server checks, so it waits for the ask in flight (at most its 8 s
    // timeout). Still no last word: the trip's stops are kept on the account
    // (firstItineraryTrip) and the next launch asks again (AuthContext).
    const owed = () => !bonus.current.done && !!trip?.stops?.length;
    Promise.resolve(bonus.current.asking || (owed() ? claimBonus() : null))
      .then(() => {
        if (!owed()) return endOnboardingFlow(user.uid, { complete: true, isNew });
        markFirstItineraryPending(user.uid);
        return endOnboardingFlow(user.uid, { complete: true, isNew, keepBonusTrip: trip });
      })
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

  // On a Mapr Pro screen this run doesn't have (saved there, not offered
  // now): onboarding just ends, onto the map.
  const proGone = PRO_OO_IDS.includes(current) && !steps.includes(current);
  useEffect(() => {
    if (proGone) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proGone]);

  // The phone gate (lib/needsPhoneVerify.js): only a new account, read from
  // the live auth user. A confirmed code bumps this so the gate opens.
  const [, setPhoneVerified] = useState(0);
  const phoneNeeded = needsPhoneVerify(user, { newAccount: guestFlow || status === 'new' || isNewProp === true });
  const onPhoneVerified = () => {
    markPhoneVerified(user.uid);
    setPhoneVerified((n) => n + 1);
  };

  // Full screen while the flow shows: the header, the where-am-i row and the
  // tab bar step aside (new-ui-live.css), and come back on every way out.
  // Here, not in OfficialOnboardingFlow, so the Test tab's lab keeps them.
  const showsFlow = !nothingToDo;
  useEffect(() => {
    if (!showsFlow) return undefined;
    document.body.classList.add('onboarding-open');
    return () => document.body.classList.remove('onboarding-open');
  }, [showsFlow]);
  // The where-am-i row isn't rendered at all while the flow shows (only
  // hiding it left the row and its Check in pill in the page, moving the
  // step as GPS drifted; whereAmIHold.js).
  useHideWhereAmI(showsFlow);
  // The iPhone's status bar (time, signal, battery) is hidden while the
  // flow shows and comes back when it ends (statusBarHold.js; web: nothing).
  useHideStatusBar(showsFlow);

  if (nothingToDo) return <Navigate to="/profile" replace />;

  // A brand-new account verifies its number before onboarding goes on. A
  // guest's run asks right after the sign-up step links it (and again on a
  // restart past it), inside the flow; an account that signed up first is
  // asked before anything shows.
  if (phoneNeeded && !guestFlow) return <PhoneVerifyScreen onVerified={onPhoneVerified} />;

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
        username={myUsername || profile?.username || null}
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
        winPoints={winPoints}
        savedWin={win}
        // The first win stands: a later one (a repeat paying 0) never
        // replaces it or lowers the points.
        onWon={(w) => {
          if (win) return;
          const got = winToSave(w);
          const kept = { ...got, points: Math.max(winPoints, got.points) };
          setWin(kept);
          setWinPoints(kept.points);
          save({ step: 'checkin', winPoints: kept.points, win: kept });
        }}
        signupPhase={progress?.signupPhase || null}
        onSignupPhase={(phase) => save({ step: 'signup', signupPhase: phase, winPoints })}
        onSwitchedToExisting={onSwitchedToExisting}
        phoneNeeded={phoneNeeded}
        onPhoneVerified={onPhoneVerified}
        onHome={(cityId) => saveHomeCity(user.uid, cityId)}
        // A hometown that isn't in the app yet: a city request (the flow
        // waits on it like onHome and moves on if it fails).
        onCityRequest={(request) => saveCityRequest(user.uid, request)}
        onHeard={(id, text) => (id === 'other' ? saveHeardFrom(user.uid, id, text) : saveHeardFrom(user.uid, id)).catch(() => {})}
        onFinish={finish}
        // The X on the check-in and Mapr Pro's screens (and their "Not
        // now"): onboarding ends for good, the same way as finishing, and
        // the map opens. Never before "Start Your Visit" (owner,
        // 2026-12-24: onboarding has no X): the pitch and the planner have
        // no way out but "I already have an account" (sign-in), only Go Back.
        onQuit={finish}
        onProOfferShown={() => markMonetizationOnboardingSeen(user.uid)}
        proProducts={pro.products}
        proPushDenied={pro.pushDenied}
        onProPushResult={(granted) => {
          if (granted) Promise.resolve().then(() => setPushNotificationsEnabled(user.uid, true)).catch(() => {});
        }}
      />
    </>
  );
}
