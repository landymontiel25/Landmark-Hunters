import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../lib/AuthContext';
import { useHideWhereAmI } from '../lib/whereAmIHold';
import { useHideStatusBar } from '../lib/statusBarHold';
import { buildTrip, recommendedLandmarks } from '../lib/planBuilder';
import OfficialOnboardingFlow from './OfficialOnboardingFlow';
import LabCoachPreview from './LabCoachPreview';
import { OO_STEPS, PLAN_OO_IDS, cityById, flowSteps } from './officialOnboardingSteps';
import { PAYWALL_ON } from '../lib/featureFlags';

// Test tab "Official Onboarding" (owner, 2026-11-11; planner-first since
// 2026-12-06): the real onboarding's flow (OfficialOnboardingFlow.jsx) in
// 'lab' mode, so the Test tab shows exactly what a new traveler sees.
// Nothing is saved: no account, no trip, no check-in, no rating. The
// controls jump between the 13 steps, Restart starts over, and "Pretend
// I'm at the place" puts you at the first stop for a pretend +100. "Full
// screen" shows the flow alone above everything, phone-wide, for
// screenshots. After Done, "See the map" shows what comes next: the map
// with the Itinerary coach (LabCoachPreview), its stage in memory only.
// Mapr Pro's three screens always show here, after "How did you hear", so
// they can be previewed: nothing is bought, restored or asked for, and
// "Not now" or the X is the X (on to the coach preview).

// Mapr Pro's screens only while the paywall is on (featureFlags PAYWALL_ON).
const STEP_IDS = flowSteps({ withSignup: true, withProOffer: PAYWALL_ON, withProPush: true });
// Past the steps: the end card, then the coach preview.
const END_IDS = ['done', 'coach'];
const labelOf = (id) => (id === 'done' ? 'Done' : id === 'coach' ? 'Coach preview' : OO_STEPS.find((s) => s.id === id)?.label || id);

// A trip to jump into the steps after the planner with: Miami, three of
// its recommended places. In memory only.
function sampleTrip() {
  const city = cityById('miami');
  const categoryIds = ['history-culture', 'food'];
  const picks = recommendedLandmarks(city, categoryIds).slice(0, 3);
  return picks.length ? buildTrip({ mode: 'lab', city, categoryIds, picks }) : null;
}

export default function OfficialOnboardingLab() {
  const { user, isGuest } = useAuth() || {};
  const [step, setStep] = useState('intro');
  const [trip, setTrip] = useState(null);
  const [log, setLog] = useState([]);
  const [pretend, setPretend] = useState(false);
  const [run, setRun] = useState(0);
  const [planKey, setPlanKey] = useState(0);
  const [full, setFull] = useState(false);
  const note = (text) => setLog((l) => [...l, `${new Date().toLocaleTimeString()}: ${text}`]);
  // The where-am-i row is off while the lab shows, inline and full screen,
  // as on the real route: its Check in pill coming and going with GPS
  // would move the step (whereAmIHold.js).
  useHideWhereAmI();
  // Full screen mirrors the real route: the iPhone's status bar is hidden
  // until Exit (statusBarHold.js; web: nothing). Inline, the Test tab's
  // header is showing, so the bar stays.
  useHideStatusBar(full);

  const move = (id, why) => {
    note(`${why}: ${labelOf(step)} \u{2192} ${labelOf(id)}`);
    setStep(id);
  };
  // A jump from the controls: into the planner starts it again (it can't
  // open mid-way); past it, a sample trip stands in until one is planned.
  const jump = (id, why) => {
    if (PLAN_OO_IDS.includes(id)) setPlanKey((k) => k + 1);
    if (['checkin', 'commit'].includes(id) && !trip) setTrip(sampleTrip());
    move(id, why);
  };
  const restart = () => {
    setStep('intro');
    setTrip(null);
    setLog([]);
    setRun((r) => r + 1);
  };
  const index = END_IDS.includes(step) ? STEP_IDS.length : STEP_IDS.indexOf(step);

  const flow = (
    <OfficialOnboardingFlow
      key={run}
      mode="lab"
      step={step}
      steps={STEP_IDS}
      onStep={move}
      trip={trip}
      onTripStart={setTrip}
      uid={user && !isGuest ? user.uid : null}
      guest={!user || !!isGuest}
      pretendHere={pretend}
      note={note}
      onFinish={() => move('done', 'Finished')}
      // The X: a real run ends onboarding and opens the map with the coach,
      // so the lab goes on to the coach preview. Nothing is saved.
      onQuit={() => move('coach', 'Quit with the X')}
      onRestart={restart}
      onSeeMap={() => move('coach', 'See the map')}
      planKey={planKey}
    />
  );

  return (
    <div>
      <div className="card section lab-controls">
        <div className="lab-controls-head">
          <strong>{'\u{1F9EA}'} Official Onboarding test</strong>
          <span className="tag">Nothing here is saved</span>
        </div>
        <div className="lab-steps">
          {OO_STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={`lab-step ${s.id === step ? 'active' : ''} ${i < index ? 'done' : ''}`}
              title={`Act ${s.act}`}
              onClick={() => jump(s.id, 'Jumped')}
            >
              {i + 1}. {s.label}
            </button>
          ))}
        </div>
        <div className="lab-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={restart}>
            {'\u{21BA}'} Restart
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={index === 0} onClick={() => jump(STEP_IDS[Math.max(0, index - 1)], 'Back')}>
            {'\u{2190}'} Back
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={END_IDS.includes(step)} onClick={() => (index + 1 >= STEP_IDS.length ? move('done', 'Next step') : jump(STEP_IDS[index + 1], 'Next step'))}>
            Next step {'\u{2192}'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFull(true)}>
            Full screen
          </button>
        </div>
        <div className="lab-actions" style={{ marginTop: 8 }}>
          <label className="fr-toggle">
            <input type="checkbox" checked={pretend} onChange={(e) => setPretend(e.target.checked)} /> Pretend I'm at the place
          </label>
        </div>
      </div>

      {!END_IDS.includes(step) && <p className="oo-act">Act {OO_STEPS.find((s) => s.id === step)?.act}</p>}

      <FullScreenHost full={full} onExit={() => setFull(false)} onRestart={restart}>
        {flow}
        {/* A key of its own: the flow beside it is keyed by run too. */}
        {step === 'coach' && <LabCoachPreview key={`coach-${run}`} pretendHere={pretend} note={note} onRestart={restart} />}
      </FullScreenHost>

      {log.length > 0 && (
        <div className="card section oo-log">
          <strong>What happened</strong>
          <ol>
            {log.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

// The flow lives in one DOM node that moves between its place on the page
// and a full-viewport overlay on <body> (above the tab bar), so going full
// screen and back keeps where you are: React never remounts it.
function FullScreenHost({ full, onExit, onRestart, children }) {
  const slot = useRef(null);
  const exitRef = useRef(null);
  // The node is made once and only ever moved or relabeled, never replaced.
  const [host] = useState(() => document.createElement('div'));

  useLayoutEffect(() => {
    const target = full ? document.body : slot.current;
    if (target && host.parentNode !== target) target.appendChild(host);
    if (full) {
      host.setAttribute('class', 'oof-full');
      host.setAttribute('role', 'dialog');
      host.setAttribute('aria-modal', 'true');
      host.setAttribute('aria-label', 'Onboarding, full screen');
    } else {
      host.removeAttribute('class');
      host.removeAttribute('role');
      host.removeAttribute('aria-modal');
      host.removeAttribute('aria-label');
    }
  }, [full, host]);
  useEffect(() => () => host.remove(), [host]);

  useEffect(() => {
    if (!full) return undefined;
    exitRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onExit();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [full, onExit]);

  return (
    <div ref={slot} className="oo-flow-slot">
      {createPortal(
        <>
          {full && (
            <div className="oof-full-bar">
              <button type="button" className="oof-full-btn" onClick={onRestart}>
                {'\u{21BA}'} Restart
              </button>
              <button type="button" className="oof-full-btn" ref={exitRef} onClick={onExit} aria-label="Exit full screen">
                Exit
              </button>
            </div>
          )}
          <div className={full ? 'oof-full-body' : undefined}>{children}</div>
        </>,
        host
      )}
    </div>
  );
}
