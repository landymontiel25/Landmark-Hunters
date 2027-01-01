import { useEffect, useMemo, useRef, useState } from 'react';
import PlanBuilder from '../components/planBuilder/PlanBuilder';
import LandmarkThumb from '../components/LandmarkThumb';
import { MaprLine } from '../components/NewUI';
import { MaprBubble, MaprSays } from '../components/MaprTutorial';
import OnboardingPitch from '../components/OnboardingPitch';
import { PITCH_SCREENS } from '../components/onboardingPitchScreens';
import { GoBackRow } from '../components/GoBack';
import HeardFromQuestion from '../components/HeardFromQuestion';
import SignInForm from '../components/SignInForm';
import PhoneVerifyScreen from '../components/PhoneVerifyScreen';
import { PHONE_VERIFY_AT_SIGNUP } from '../lib/featureFlags';
import TripCheckinStep from '../components/planBuilder/TripCheckinStep';
import { HomeAsk } from './HometownTransition';
import TrialOfferScreen from '../components/monetization/TrialOfferScreen';
import PushReminderScreen from '../components/monetization/PushReminderScreen';
import PaywallScreen from '../components/monetization/PaywallScreen';
import { PRODUCT_IDS, tripPassFor } from '../lib/purchases';
import { planStops, planSummary, durationLabel } from '../lib/planBuilder';
import { FitPhaseContext, useFitPhase, useFitToScreen } from '../lib/useFitToScreen';
import { preloadOnboardingChunks, signupTourChunk } from '../lib/onboardingChunks';
import LoadPiece from '../components/LoadPiece';
import FirstItineraryCelebration from '../components/FirstItineraryCelebration';
import { usePulseOnChange } from '../lib/pulse';
import { HEARD_FROM, cleanHeardFromOther } from '../lib/heardFromOptions';
import { OO_TABS, PLAN_OO_IDS, PLAN_TO_OO, PRO_OO_IDS, SAY, cityById, cityName, emphasizeEveryTime } from './officialOnboardingSteps';
import './OfficialOnboardingFlow.css';

// The onboarding flow (planner-first, 2026-12-06): one component for the
// real onboarding (Onboarding.jsx, mode 'real') and the Test tab's
// simulation (OfficialOnboardingLab.jsx, mode 'lab', which saves nothing).
// Steps in OO_STEPS order: the pitch, then the trip plan builder's four
// screens (city, categories, the landmarks, the plan: steps 2 to 5), the
// first check-in at the peak with the review ask (TripCheckinStep, shared
// with the Itinerary +), the summary, sign-up
// (guests only), hometown and "How did you hear", then Mapr Pro's screens
// when the host includes them (the trial, the reminder ask, the plans).
// Location is While Using only (ALWAYS_LOCATION_ON is off).
//
// The host owns the step and the trip, and does the saving:
//   step            the current OO step id ('done' shows the lab's end card)
//   steps           the ids this run goes through (flowSteps)
//   onStep(id, why) move to a step
//   trip            the planner's trip once "Start Your Visit" is tapped
//   onTripStart(t)  "Start Your Visit": save it (real) or log it (lab).
//                   The real host returns { celebration: Promise<boolean |
//                   'verify-email'> }: true when the server paid (or held)
//                   the account's first itinerary +100 soon enough,
//                   'verify-email' when it's held until the email is
//                   verified (the celebration says so). Then the first itinerary
//                   celebration shows over the check-in until its "Not now"
//                   (FirstItineraryCelebration.jsx). The lab shows it on its
//                   first start in a run and pays nothing.
//   username        the account's @username, for the celebration's share
//                   link (none for a guest: the app's link instead)
//   onHome(cityId)  save the hometown; returns a promise. Only once it
//                   resolves (within HOME_SAVE_MS) does Mapr say it'll
//                   remember it (SAY.homeSaved); a rejection, a timeout or
//                   no onHome (the lab) just moves on
//   onCityRequest({ cityKey, cityLabel, country })  a hometown that isn't
//                   in the app yet: never onHome (homeCity only holds app
//                   city ids). Same wait; saved or not, the flow moves on.
//                   The lab passes neither, so it saves nothing.
//   onHeard(id, text), onFinish()
//   onQuit()        the X, top right on the check-in and Mapr Pro's
//                   screens: quits onboarding at once. Real: the same end
//                   as finishing, onto the map, with the trip "Start Your
//                   Visit" saved. Lab: on to the coach preview, nothing
//                   saved. No onQuit, no X. Never before "Start Your Visit"
//                   (owner, 2026-12-24: onboarding has no X): the pitch and
//                   the planner's four screens have no X, no Skip and no
//                   other way out, only Go Back between them. The pitch's
//                   "I already have an account" stays: it's how a
//                   returning user signs in.
//   onSeeMap()      the lab's end card: on to the map with the Itinerary
//                   coach (LabCoachPreview; the step 'coach' shows nothing
//                   here)
//   note(text)      the lab's log (real: nothing)
//   winPoints, savedWin  real flow: this run's first check-in as the
//                   progress keeps it (its points; the win itself,
//                   { place: { id, name, regionId }, points }), so after a
//                   restart Go Back from the summary shows "Checked In!"
//                   again, never a second check-in
//   onProOfferShown()  the real flow reached its first Mapr Pro screen:
//                   called once a run (the host marks it seen). The lab's
//                   is never called.
//   onProPushResult(granted)  the reminder ask's answer, before moving on.
//   proProducts     the store's products as the host loaded them
//                   (purchases loadProducts), for the plans' trial words.
//   proPushDenied   notifications were turned down before: the trial
//                   screen says we can't remind them (2026-12-31).
//   phoneNeeded     real flow only: the account sign-up just made (or a
//                   restart found linked) has no verified number yet
//                   (lib/needsPhoneVerify.js). From the sign-up step on,
//                   "Verify your number" shows instead, with no skip, until
//                   onPhoneVerified. A guest isn't asked before it links,
//                   so the form still shows first. The lab never passes it.
// Mapr Pro's screens: "Not now" and the X are onQuit; the last one
// (the plans) moves on after a purchase or a restore, which past the last
// step is onFinish. The lab's buy nothing.
//
// Go Back (owner, 2026-12-11; everywhere since 2026-12-14): left of the
// main button on every screen but the first, it goes to the previous screen
// (onStep with the step before, 'Go Back') with what was picked there kept:
// the pitch's last screen, the planner's own steps and choices (city,
// categories, picks, start time and place: kept here in planState, so the
// planner opens again as it was left), the check-in's win, the sign-up
// form's words (never the password) and its place (the closing photo, the
// tour's last tab), the hometown pick, the "How did you hear" answer. The
// check-in goes back to the plan; "Start Your Visit" again hands the new
// trip over. The tour's first tab goes back to the form (the lab) or, with
// the account made, to the step before sign-up, as does the phone check
// (forward again, it's asked again). "I'll remember it" goes back to the
// hometown question, Mapr Pro's screens to the screen before, and the lab's
// end card to the last step.

// The lab's pretend sign-up form and the tab tour after sign-up (the Test
// tab's own pieces) come in their own file (signupTourChunk), warmed as
// onboarding opens. A failed download shows "Try again" in their place
// (LoadPiece), never a crash.
const pickLabSignUp = (m) => m.LabSignUp;
const pickTutorialTabs = (m) => m.TutorialTabs;

// The hometown save's wait. Offline, a Firestore write only settles once the
// server answers (maybe never), so past this the flow moves on without
// "I'll remember it"; the write still syncs later, and the line never comes.
// With no connection at all, it doesn't wait: the write is queued, the
// screen says so (HOME_OFFLINE) and Next goes on. Firestore keeps that
// queue in memory only (firebase.js), so it says to keep the app open.
const HOME_SAVE_MS = 5000;
export const HOME_OFFLINE = "No connection. We'll save this once you're back online. Keep the app open until then.";
const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function Primary({ children, onClick, disabled = false }) {
  return (
    <button type="button" className="oof-primary" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

function Secondary({ children, onClick }) {
  return (
    <button type="button" className="oof-secondary" onClick={onClick}>
      {children}
    </button>
  );
}

// The summary's stops as cards (owner, 2026-12-16), like the Itinerary's
// stop cards: each landmark its own card, its photo (LandmarkThumb: a
// tinted tile while it loads or when there's none, never a blank one) with
// the stop's number in its top-left corner, then the name and the time and
// length, all inside one square. A start you entered is card 1, "Starting
// point", on a tinted tile with a map pin instead of a photo. Two columns,
// one at larger text sizes (where a card may grow taller), so nothing is
// cut.
function PinGlyph() {
  return (
    <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" fill="currentColor" />
      <circle cx="12" cy="10" r="2.4" fill="var(--oof-surface)" />
    </svg>
  );
}

// The trip keeps a stop's first photo as `image`; LandmarkThumb reads
// `images` (and looks up Google's photo when there's none or it fails).
function StopPhoto({ stop }) {
  const place = useMemo(() => ({ ...stop, images: stop.images || (stop.image ? [stop.image] : []) }), [stop]);
  return <LandmarkThumb landmark={place} width="100%" height="100%" />;
}

function StopCards({ trip }) {
  return (
    <ol className="oof-cards" aria-label={trip.name}>
      {planStops(trip).entries.map((e) => {
        if (e.kind === 'start') {
          return (
            <li key={e.key} className="oof-card oof-card-start">
              <span className="oof-card-photo oof-card-pin">
                <PinGlyph />
                <span className="oof-card-label">Starting point</span>
              </span>
              <span className="oof-card-num">{e.n}</span>
              <span className="oof-card-text">
                <span className="oof-stop-name">{e.name}</span>
                <span className="oof-stop-meta">{trip.start.startLabel}</span>
              </span>
            </li>
          );
        }
        const at = trip.schedule?.[e.index];
        return (
          <li key={e.key} className="oof-card">
            <span className="oof-card-photo" aria-hidden="true">
              <StopPhoto stop={e.stop} />
            </span>
            <span className="oof-card-num">{e.n}</span>
            <span className="oof-card-text">
              <span className="oof-stop-name">{e.stop.name}</span>
              {at && (
                <span className="oof-stop-meta">
                  {at.startLabel} · {durationLabel(at.minutes)}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// Step 7: the trip, named and summed up. "We", never "I built". When the
// city already had an itinerary, the stops went into it (trip.addedTo is
// its name), so it says that instead of naming a new one. Its cards can be
// many, so where the flow runs full screen the step is one screen tall and
// its body scrolls above Next, the way the planner's pick step does: the
// fit-to-screen zoom never shrinks the cards.
function Commit({ mode, trip, onNext, onBack }) {
  if (!trip) {
    return (
      <div className="oof nav-clear">
        <MaprLine>Plan your first trip and I'll keep it here.</MaprLine>
        <GoBackRow onBack={onBack}>
          <Primary onClick={() => onNext('city', 'No trip yet: back to the planner')}>Plan my trip</Primary>
        </GoBackRow>
      </div>
    );
  }
  const city = cityName({ label: trip.cityLabel || '' });
  return (
    <div className="oof nav-clear oof-commit">
      <div className="oof-commit-body">
        <p className="oof-label">Summary</p>
        <h1 className="oof-title">{mode === 'real' && trip.addedTo ? trip.addedTo : trip.name}</h1>
        <p className="oof-meta">{planSummary(trip)}</p>
        <MaprLine>
          {SAY.commit(city)}
          {mode === 'real' ? ` ${trip.addedTo ? SAY.commitAdded(trip.addedTo) : SAY.commitSaved}` : ''}
        </MaprLine>
        {/* A start you entered is 1 here too, as on the plan (owner, 2026-12-14). */}
        <StopCards trip={trip} />
      </div>
      <div className="oof-foot">
        <GoBackRow onBack={onBack}>
          <Primary onClick={() => onNext(null, 'Saw the summary')}>Next</Primary>
        </GoBackRow>
      </div>
    </div>
  );
}

// The tab tour, lab and real flow: the Profile line only counts points this
// run actually earned or holds (the lab's are the pretend check-in's).
const tourTabs = (points) => OO_TABS.map((t) => (t.tab === 'Profile' ? { ...t, say: SAY.profileTab(points) } : t));

// Step 8, sign-up, kept as it was (owner, 2026-12-06): Mapr's ask, the
// "every time" line, the form, then the tour of every
// tab and the closing photo. The real flow's form is the real SignInForm
// (it links the guest, same uid, so the check-in, the trip and the held
// points carry over; no skip); the lab's is the pretend one. An account
// that's already linked (a restart mid-tour) goes straight to the tour.
//
// The lab keeps the owner's sign-up words exactly. The real flow only says
// what's true for this run: the points line names the points earned or held
// (none: "Save your day"). The tour's Profile line follows the run's points
// in both (owner, 2026-12-07).
// The sub-step (form, tour, photo) is reported through onPhase, so the host
// can save it and a restart after linking picks up where it was.
// Go Back: the form's goes to the step before (onGoBack); the photo's to
// the tour's last tab; the tour's first tab to the form in the lab, and in
// the real flow (the account is made, the form can't run again) to the
// step before (onGoBack).
// resumePhase: back here from the next step, the sub-step it was on.
// draft, onDraft: the form's words, kept by the host across Go Back (never
// the password).
function SignupStep({ lab, guest, points = 0, initialPhase = null, resumePhase = null, onPhase, onSignedUp, onSwitchedToExisting, note, onDone, onGoBack, draft = null, onDraft }) {
  const [phase, setPhaseState] = useState(() => resumePhase || (lab || guest ? 'form' : initialPhase && initialPhase !== 'form' ? initialPhase : 'tabs'));
  // The tour opens on its last tab when Go Back comes from the photo.
  const [tourTab, setTourTab] = useState(0);
  const setPhase = (next) => {
    setPhaseState(next);
    onPhase?.(next);
  };
  // Linked by any path (a Google redirect can land without the form's
  // callback): the form is done, on to the tour.
  useEffect(() => {
    if (!lab && !guest && phase === 'form') setPhase('tabs');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lab, guest, phase]);
  const [form, setForm] = useState(() => ({ name: '', email: '', age: false, via: null, ...draft, password: '' }));
  const editForm = (patch) => {
    const nextForm = { ...form, ...patch };
    setForm(nextForm);
    // Never the password.
    onDraft?.({ name: nextForm.name, email: nextForm.email, age: nextForm.age, via: nextForm.via });
  };
  // Each sub-step is its own screen for the fit-to-screen net.
  useFitPhase(`signup-${phase}`);
  const signupLines = lab ? SAY.signup : [SAY.signupReal(points)];
  const tabs = tourTabs(points);
  if (phase === 'form') {
    return (
      <div className="nav-clear oof-signup-form">
        <MaprSays lines={signupLines} />
        <MaprBubble>{emphasizeEveryTime(SAY.everyTime[0])}</MaprBubble>
        {lab ? (
          <LoadPiece
            chunk={signupTourChunk}
            pick={pickLabSignUp}
            boxClass="oo-load-box"
            googleFirst
            onGoBack={onGoBack}
            data={form}
            set={editForm}
            onDone={(via) => {
              editForm({ via });
              note(`Signed up (${via}, pretend)`);
              setPhase('tabs');
            }}
          />
        ) : (
          <SignInForm
            initialMode="signup"
            onGoBack={onGoBack}
            onSignedUp={() => {
              onSignedUp?.();
              setPhase('tabs');
            }}
            onSwitchedToExisting={onSwitchedToExisting}
            draft={draft}
            onDraft={onDraft}
          />
        )}
      </div>
    );
  }
  if (phase === 'tabs') {
    return (
      <div>
        <LoadPiece
          chunk={signupTourChunk}
          pick={pickTutorialTabs}
          boxClass="oo-load-box"
          stops={tabs}
          initialTab={tourTab}
          onGoBack={
            lab
              ? () => {
                  note('Go Back: the sign-up form');
                  setForm((d) => ({ ...d, password: '' }));
                  setPhase('form');
                }
              : onGoBack
          }
          onDone={() => {
            note('Finished the tab tour');
            setPhase('hook');
          }}
        />
      </div>
    );
  }
  return (
    <div className="tut nav-clear">
      {/* The owner's picture (owner, 2026-11-14): a traveler with a backpack
          and a map on the phone, gold pins down a sunset street. Full size. */}
      <figure className="oo-hook-photo">
        <img
          src="/onboarding/onboarding-see-you-tomorrow.jpg"
          alt="A traveler with a backpack looks at a map on their phone while gold pins float down a city street at sunset."
          width="820"
          height="1024"
          decoding="async"
        />
      </figure>
      <MaprSays lines={SAY.hook} />
      <GoBackRow
        onBack={() => {
          note('Go Back: the tab tour');
          setTourTab(tabs.length - 1);
          setPhase('tabs');
        }}
      >
        <button type="button" className="btn btn-primary btn-block fr-tap" onClick={onDone}>
          Finish {'\u{2192}'}
        </button>
      </GoBackRow>
    </div>
  );
}

// The lab's end card: what a real run would have saved. Nothing was. "See
// the map" goes on to the coach preview.
// Go Back: the last step.
function LabDone({ result, onRestart, onSeeMap, onBack }) {
  const heard = result.heard === 'skipped' ? 'skipped' : result.heard ? `${HEARD_FROM.find((o) => o.id === result.heard.id)?.label}${result.heard.other ? ` (${result.heard.other})` : ''}` : 'None';
  return (
    <div className="oof nav-clear oof-done">
      <h1 className="oof-title">Done</h1>
      <MaprLine>{SAY.done[0]}</MaprLine>
      <ul className="oof-done-list" aria-label="What a real run saves">
        <li>
          <strong>Trip:</strong> {result.trip ? `${result.trip.name} · ${planSummary(result.trip)} (saved to the Itinerary in a real run)` : 'None'}
        </li>
        <li>
          <strong>First check-in:</strong> {result.win ? `${result.win.place.name}, +${result.win.points} (pretend)` : 'not yet'}
        </li>
        <li>
          <strong>Hometown:</strong> {cityById(result.home)?.label || result.homeRequest?.cityLabel || 'None'}
        </li>
        <li>
          <strong>Heard about us:</strong> {heard}
        </li>
        <li>Next, the map with the Itinerary tab's coach. Nothing here was saved.</li>
      </ul>
      <div className="oof-foot">
        {onSeeMap && (
          <GoBackRow onBack={onBack}>
            <Primary onClick={onSeeMap}>See the map</Primary>
          </GoBackRow>
        )}
        {onRestart && <Secondary onClick={onRestart}>Restart</Secondary>}
      </div>
    </div>
  );
}

// Every step sits in a FitStep: where the flow runs full screen (the real
// route and the Test tab's Full screen, which set --oo-avail-h) a step
// that's a little taller than the screen is zoomed to fit, never below
// FIT_MIN_ZOOM; one taller than that keeps its full size and scrolls in a
// box the full room tall, main button pinned (useFitToScreen.js,
// data-fit-scroll). Elsewhere the probe is 0 tall and nothing changes. The two boxes are
// always there, so going full screen and back never remounts the step.
// A step's sub-screens (the check-in's win, sign-up's tour) report
// themselves (useFitPhase), so each is measured fresh and locked again.
//
// Except the steps that scroll instead (owner, 2026-12-16): Your First
// Trip (route), whose map takes most of the screen and whose body scrolls
// down to the stops, and the summary (commit), whose cards scroll above
// Next. They're never zoomed: zoom stays 1 and they're laid out to the
// room themselves (PlanBuilder.css, OfficialOnboardingFlow.css).
export const NO_FIT_STEPS = ['route', 'commit'];
export const fitsToScreen = (step) => !NO_FIT_STEPS.includes(step);

function FitStep({ watch, enabled = true, children }) {
  const [phase, setPhase] = useState(null);
  const { boxRef, probeRef, zoom } = useFitToScreen({ enabled, watch: `${watch}|${phase ?? ''}` });
  return (
    <div className="oo-fit">
      <div ref={probeRef} className="oo-fit-probe" aria-hidden="true" />
      <div ref={boxRef} className="oo-fit-box" data-fit-zoom={zoom} data-fit-off={enabled ? undefined : ''}>
        <FitPhaseContext.Provider value={setPhase}>{children}</FitPhaseContext.Provider>
      </div>
    </div>
  );
}

// Marks a sub-screen that has no component of its own to report it.
function FitPhase({ phase }) {
  useFitPhase(phase);
  return null;
}

// The real flow's "Verify your number" gate: from the sign-up step on, an
// account the sign-up just made shows it instead of the step until its
// number is confirmed. The lab never has it, and nobody does while
// PHONE_VERIFY_AT_SIGNUP (lib/featureFlags.js) is off.
function phoneGateOn({ mode, phoneNeeded, steps, step }) {
  if (!PHONE_VERIFY_AT_SIGNUP) return false;
  const signupAt = steps ? steps.indexOf('signup') : -1;
  return mode !== 'lab' && !!phoneNeeded && signupAt >= 0 && steps.indexOf(step) >= signupAt;
}

// The Landmark Hunters logo at the top of every onboarding screen (owner,
// 2026-12-11): the owner's own wordmark file (2026-12-16,
// public/brand/landmark-hunters-logo.png, used byte for byte; its SHA-256
// is pinned in onboardingLogo.test.js). It already says the name, so no
// text beside it. The file has a white background and dark text, so dark
// mode shows its dark twin instead (public/brand/landmark-hunters-logo-dark.png:
// black background, light text, the same gold pin; also pinned), on a plate
// that follows the page, white in light mode and black in dark
// (OfficialOnboardingFlow.css). Both are in the page and the theme on
// <html data-theme> picks one, so it switches live with no reload. Hidden
// from VoiceOver, so it isn't read out on every step. Not on "Verify your
// number" (a full-screen sheet of its own, PhoneVerifyScreen) or where the
// step shows nothing (the lab's coach preview has its own screen).
const ONBOARDING_LOGO_SRC = '/brand/landmark-hunters-logo.png';
const ONBOARDING_LOGO_DARK_SRC = '/brand/landmark-hunters-logo-dark.png';

function OnboardingLogo() {
  return (
    <div className="oo-logo" aria-hidden="true">
      <span className="oo-logo-plate">
        <img
          className="oo-logo-mark oo-logo-mark-light"
          src={ONBOARDING_LOGO_SRC}
          alt="Landmark Hunters"
          width="272"
          height="90"
          decoding="async"
        />
        <img
          className="oo-logo-mark oo-logo-mark-dark"
          src={ONBOARDING_LOGO_DARK_SRC}
          alt=""
          width="272"
          height="90"
          decoding="async"
        />
      </span>
    </div>
  );
}

const logoShows = (props) => {
  const { mode = 'real', step } = props;
  if (!step || step === 'coach') return false;
  if (step === 'done') return mode === 'lab';
  return !phoneGateOn({ ...props, mode });
};

export default function OfficialOnboardingFlow(props) {
  const logo = logoShows(props);
  // Every piece the flow downloads later (the maps, the tab tour) starts
  // now, so a later step never waits on the network, or fails offline.
  useEffect(() => {
    preloadOnboardingChunks();
  }, []);
  // The step's own box is always there, logo or not, so the logo coming or
  // going (the phone gate) never remounts the step. With the logo, the
  // step's room (--oo-avail-h) is the screen less the logo's row.
  return (
    <FitStep watch={props.step} enabled={fitsToScreen(props.step)}>
      {logo && <OnboardingLogo />}
      <div className={logo ? 'oo-step oo-step-logo' : 'oo-step'}>
        <FlowStep {...props} />
      </div>
    </FitStep>
  );
}

function FlowStep({
  mode = 'real',
  step,
  steps,
  onStep,
  trip = null,
  onTripStart,
  uid = null,
  guest = false,
  pretendHere = false,
  note = () => {},
  onHaveAccount = null,
  onSignedUp,
  onSwitchedToExisting,
  onHome,
  onCityRequest,
  onHeard,
  onFinish,
  onQuit,
  onRestart,
  onSeeMap,
  planKey = 0,
  winPoints = 0,
  savedWin = null,
  signupPhase = null,
  onSignupPhase,
  onWon,
  onProOfferShown,
  onProPushResult,
  proProducts = null,
  proPushDenied = false,
  phoneNeeded = false,
  onPhoneVerified,
  username = null,
}) {
  const lab = mode === 'lab';
  // What the lab's end card lists; the real flow saves as it goes instead.
  // A real run's saved win (savedWin, from the progress) is this run's win.
  const [result, setResult] = useState(() => ({ win: savedWin, home: null, heard: null }));
  // "Start Your Visit" saved the trip (PlanBuilder buzzes): the check-in
  // step's title pulses once as it shows. Not on a later Go Back to it.
  const [startedAt, setStartedAt] = useState(null);
  const checkinTitleRef = useRef(null);
  usePulseOnChange(checkinTitleRef, startedAt);
  // The first itinerary celebration ({ city }) while it shows. The lab's
  // shows once a run.
  const [celebration, setCelebration] = useState(null);
  const labCelebrated = useRef(false);
  const endCelebration = () => {
    note('First itinerary celebration: on to the check-in');
    setCelebration(null);
  };
  const [home, setHome] = useState(null);
  // A picked city that isn't in the app yet ({ cityKey, cityLabel, country }).
  const [homeRequest, setHomeRequest] = useState(null);
  // The hometown save: 'saving' while onHome runs (Finish is off, a second
  // tap does nothing), then the city id once it landed.
  const [homeSave, setHomeSave] = useState(null);
  const homeSaving = useRef(false);
  // Finish with no connection: the save is queued, and the step says so
  // before Next goes on (the why for the move-on).
  const [homeOffline, setHomeOffline] = useState(null);
  // Go Back: the step it went back to (that step reopens as it was left),
  // and the sign-up's sub-step, for coming back to it.
  const [backTo, setBackTo] = useState(null);
  const [signupPhaseNow, setSignupPhaseNow] = useState(null);
  // The planner's choices (PlanBuilder onStateChange), for this planKey:
  // the planner opens again with them after Go Back unmounts it. A new
  // planKey (the lab's jumps) starts it fresh.
  const [plan, setPlan] = useState(null);
  // The sign-up form's words so far, never the password.
  const [signupDraft, setSignupDraft] = useState(null);

  // The first Mapr Pro screen of a real run: reported once.
  const proShown = useRef(false);
  useEffect(() => {
    if (lab || proShown.current || !PRO_OO_IDS.includes(step)) return;
    proShown.current = true;
    onProOfferShown?.();
  }, [lab, step, onProOfferShown]);

  // The step after this one; past the last, the flow is finished.
  const next = (why, target = null) => {
    setBackTo(null);
    const id = target || steps[steps.indexOf(step) + 1];
    if (!id) {
      onFinish?.();
      return;
    }
    onStep(id, why);
  };
  const go = (target, why) => next(why, target);
  // Go Back: the step before this one; none on the first. The lab's end
  // card comes after the last step.
  const at = !steps ? -1 : step === 'done' ? steps.length : steps.indexOf(step);
  const backFrom = (i) => {
    const prev = i > 0 ? steps[i - 1] : null;
    return prev
      ? () => {
          setBackTo(prev);
          onStep(prev, 'Go Back');
        }
      : null;
  };
  const back = backFrom(at);
  const returning = backTo === step;

  if (step === 'intro') {
    return (
      <div className="tut nav-clear oof-gutter">
        {/* Back from the planner: its last screen. */}
        <OnboardingPitch onDone={() => next('Watched the intro')} onHaveAccount={onHaveAccount} initialScreen={returning ? PITCH_SCREENS.length - 1 : 0} />
      </div>
    );
  }

  if (PLAN_OO_IDS.includes(step)) {
    // Opened again (Go Back from the pitch or the check-in): as it was left,
    // on this step.
    const kept = plan && plan.key === planKey ? { ...plan.state, step: PLAN_OO_IDS.indexOf(step) } : null;
    return (
      <div className="oof-plan nav-clear">
        <PlanBuilder
          key={planKey}
          // Onboarding's own behaviour (owner, 2026-12-16): a steady origin,
          // Next's reason line, a map that retries. The Itinerary's planner
          // doesn't pass it.
          steady
          mode={lab ? 'lab' : 'onboarding'}
          initialCityId={trip?.cityId}
          initialState={kept}
          onStateChange={(state) => setPlan({ key: planKey, state })}
          onStepChange={(id) => {
            const oo = PLAN_TO_OO[id];
            if (oo && oo !== step) onStep(oo, `Planner: ${id}`);
          }}
          onStart={(t) => {
            const started = onTripStart?.(t);
            setStartedAt(Date.now());
            note(`Start Your Visit: ${t.name}, ${t.stops.length} stops${lab ? ' (not saved)' : ''}`);
            const city = t.cityLabel ? cityName({ label: t.cityLabel }) : null;
            if (lab) {
              if (!labCelebrated.current) {
                labCelebrated.current = true;
                setCelebration({ city });
                note('First itinerary celebration (lab: nothing awarded)');
              }
            } else {
              // Only once the server said paid or held (the host decides).
              Promise.resolve(started?.celebration).then((yes) => {
                if (yes === true || yes === 'verify-email') setCelebration({ city, verifyEmail: yes === 'verify-email' });
              });
            }
            go('checkin', 'Started the visit');
          }}
          // No onClose: no X before "Start Your Visit" (owner, 2026-12-24).
          onGoBack={back}
        />
      </div>
    );
  }

  if (step === 'checkin') {
    return (
      <>
        {celebration && (
          <FirstItineraryCelebration guest={guest} verifyEmail={!!celebration.verifyEmail} username={username} city={celebration.city} lab={lab} note={note} onDone={endCelebration} />
        )}
        <TripCheckinStep
          // Onboarding only: "at the place" held steady, the fixed slot with
          // its reason line, a map framed once (owner, 2026-12-16).
          steady
          className="nav-clear oof-fit"
          titleRef={checkinTitleRef}
          mode={mode}
          trip={trip}
          uid={uid}
          guest={guest}
          pretendAtPlace={pretendHere}
          first
          showReviewAsk
          note={note}
          // This run's win, back from the summary (after a restart too: the
          // progress keeps it) or after Go Back to the plan and "Start Your
          // Visit" again: "Checked In!" again, never a second check-in asked
          // for. A run saved before the win itself was kept has only its
          // points: "Checked In!" with those.
          initialWin={result.win || (winPoints > 0 ? { place: { id: null, name: '', regionId: trip?.regionId || null }, points: winPoints } : null)}
          onWon={(win) => {
            setResult((r) => (r.win ? r : { ...r, win }));
            onWon?.(win);
          }}
          onDone={({ why }) => go('commit', why)}
          onSkip={(why) => go('commit', why)}
          onPlanTrip={(why) => go('city', why)}
          onClose={onQuit}
          onGoBack={back}
        />
      </>
    );
  }

  // The real sign-up made the account: its number comes before the tour and
  // everything after it, here and on a restart at or past sign-up.
  // Go Back: the step before sign-up (the gate stands in for every step
  // from sign-up on, so going back one of those would show it again).
  if (phoneGateOn({ mode, phoneNeeded, steps, step })) {
    return <PhoneVerifyScreen onVerified={onPhoneVerified} onGoBack={backFrom(steps.indexOf('signup'))} />;
  }

  if (step === 'commit') {
    // Go Back: the check-in, on "Checked In!" when this run won (kept in
    // memory and, in the real flow, in the progress).
    return <Commit mode={mode} trip={trip} onBack={back} onNext={(target, why) => (target ? go(target, why) : next(why))} />;
  }

  if (step === 'signup') {
    return (
      <div className="oof-gutter oof-signup oof-fit">
        <SignupStep
          lab={lab}
          guest={guest}
          points={result.win?.points || winPoints}
          // Forward again after Go Back from the tour (the account made):
          // the tour from its first tab.
          initialPhase={signupPhaseNow && signupPhaseNow !== 'form' ? 'tabs' : signupPhase}
          resumePhase={returning ? signupPhaseNow : null}
          draft={signupDraft}
          onDraft={setSignupDraft}
          onPhase={(phase) => {
            setSignupPhaseNow(phase);
            onSignupPhase?.(phase);
          }}
          onGoBack={back}
          onSignedUp={onSignedUp}
          onSwitchedToExisting={onSwitchedToExisting}
          note={note}
          onDone={() => next('Finished sign-up')}
        />
      </div>
    );
  }

  if (step === 'home') {
    // Saved: Mapr's promise, then on.
    // Go Back: the question again, the city still picked (Finish saves it
    // again).
    if (homeOffline) {
      return (
        <div className="oof-gutter">
          <FitPhase phase="home-offline" />
          <div className="tut nav-clear">
            <p className="oo-home-offline" role="status">
              {HOME_OFFLINE}
            </p>
            <GoBackRow
              onBack={() => {
                note('Go Back: the hometown question');
                setHomeOffline(null);
              }}
            >
              <button type="button" className="btn btn-primary btn-block fr-tap" onClick={() => next(homeOffline)}>
                Next {'\u{2192}'}
              </button>
            </GoBackRow>
          </div>
        </div>
      );
    }
    if (homeSave && homeSave !== 'saving') {
      return (
        <div className="oof-gutter">
          <FitPhase phase="home-saved" />
          <div className="tut nav-clear">
            <MaprSays lines={SAY.homeSaved} />
            <GoBackRow
              onBack={() => {
                note('Go Back: the hometown question');
                setHomeSave(null);
              }}
            >
              <button type="button" className="btn btn-primary btn-block fr-tap" onClick={() => next(`Hometown: ${cityById(homeSave)?.label} (saved)`)}>
                Next {'\u{2192}'}
              </button>
            </GoBackRow>
          </div>
        </div>
      );
    }
    return (
      <div className="oof-gutter">
        <HomeAsk
          data={{ home: home || '', homeRequest }}
          set={(patch) => {
            setHome(patch.home || null);
            setHomeRequest(patch.homeRequest ?? null);
          }}
          note={() => {}}
          lines={SAY.homeOnboarding}
          busy={homeSave === 'saving'}
          onGoBack={back}
          keepPick
          onNext={async () => {
            if (homeSaving.current) return;
            // true once save() lands within HOME_SAVE_MS; false when it
            // fails or is still pending then.
            const settles = async (save) => {
              let timer;
              const saved = await Promise.race([
                Promise.resolve()
                  .then(save)
                  .then(
                    () => true,
                    () => false
                  ),
                new Promise((r) => {
                  timer = setTimeout(() => r(false), HOME_SAVE_MS);
                }),
              ]);
              clearTimeout(timer);
              return saved;
            };
            // No connection: start the save (Firestore queues the write
            // and sends it once the phone is back online) without waiting
            // on it, and say so.
            if (isOffline() && ((homeRequest && onCityRequest && homeRequest.cityKey) || (!homeRequest && onHome))) {
              const request = homeRequest;
              const picked = home;
              setResult((r) => ({ ...r, home: request ? null : picked, homeRequest: request || null }));
              Promise.resolve()
                .then(() => (request ? onCityRequest(request) : onHome(picked)))
                .catch(() => {});
              setHomeOffline(request ? `Hometown request: ${request.cityLabel} (offline, queued)` : `Hometown: ${cityById(picked)?.label} (offline, queued)`);
              return;
            }
            // Not in the app yet: a city request, never the hometown, and
            // on either way (Mapr's reply already said what happens next).
            if (homeRequest) {
              const request = homeRequest;
              setResult((r) => ({ ...r, home: null, homeRequest: request }));
              const moveOn = (how) => next(`Hometown request: ${request.cityLabel} (${how})`);
              // No key (a name with no Latin letter or digit, say): the
              // reply still shows, but there's nothing the rules would take.
              if (!onCityRequest || !request.cityKey) {
                moveOn('not saved');
                return;
              }
              homeSaving.current = true;
              setHomeSave('saving');
              const saved = await settles(() => onCityRequest(request));
              homeSaving.current = false;
              setHomeSave(null);
              moveOn(saved ? 'saved' : 'not saved');
              return;
            }
            const picked = home;
            setResult((r) => ({ ...r, home: picked, homeRequest: null }));
            const notSaved = () => next(`Hometown: ${cityById(picked)?.label} (not saved)`);
            if (!onHome) {
              notSaved();
              return;
            }
            homeSaving.current = true;
            setHomeSave('saving');
            const saved = await settles(() => onHome(picked));
            homeSaving.current = false;
            if (!saved) {
              setHomeSave(null);
              notSaved();
              return;
            }
            setHomeSave(picked);
          }}
        />
      </div>
    );
  }

  if (step === 'heard') {
    return (
      <div className="oof-gutter">
        <HeardFromQuestion
          onAnswer={(id, text) => {
            onHeard?.(id, text);
            const other = id === 'other' ? cleanHeardFromOther(text) : '';
            setResult((r) => ({ ...r, heard: { id, other } }));
            next(`Heard about us: ${HEARD_FROM.find((o) => o.id === id)?.label}${other ? ` (${other})` : ''}${lab ? ' (not saved)' : ''}`);
          }}
          onSkip={() => {
            setResult((r) => ({ ...r, heard: 'skipped' }));
            next('Skipped "How did you hear"');
          }}
          onGoBack={back}
          initialAnswer={result.heard && result.heard !== 'skipped' ? result.heard : null}
        />
      </div>
    );
  }

  if (step === 'proTrial') {
    // The trial's length and days come from the store (the annual plan's).
    const trialPeriod = proProducts?.products?.[PRODUCT_IDS.annual]?.trialPeriod ?? null;
    return <TrialOfferScreen pushDenied={proPushDenied} trialPeriod={trialPeriod} onContinue={() => next('Free trial: continue')} onClose={onQuit} onGoBack={back} />;
  }

  if (step === 'proPush') {
    return (
      <PushReminderScreen
        lab={lab}
        onContinue={({ granted } = {}) => {
          onProPushResult?.(granted === true);
          next(`Trial reminder: ${granted ? 'allowed' : 'not allowed'}`);
        }}
        onClose={onQuit}
        onGoBack={back}
      />
    );
  }

  if (step === 'proPaywall') {
    // A Trip Pass is for the trip just planned (purchases tripPassFor).
    const tripPass = tripPassFor(trip);
    return (
      <PaywallScreen
        uid={uid}
        tripId={tripPass?.tripId ?? null}
        tripEndsAt={tripPass?.tripEndsAt ?? null}
        initialProducts={proProducts}
        lab={lab}
        onPurchased={({ plan: bought } = {}) => next(`Mapr Pro: ${bought}`)}
        onClose={onQuit}
        onGoBack={back}
      />
    );
  }

  if (step === 'done' && lab) return <LabDone result={{ ...result, trip }} onRestart={onRestart} onSeeMap={onSeeMap} onBack={back} />;
  return null;
}
