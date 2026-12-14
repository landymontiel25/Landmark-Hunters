import CloseButton from '../planBuilder/CloseButton';
import { GoBackRow } from '../GoBack';
import '../../screens/OfficialOnboardingFlow.css';
import './Monetization.css';

// How the free trial works (owner, 2026-12-09), the first of Mapr Pro's
// onboarding screens: three steps on a timeline, then the one gold action.
// Each step's day and words are separate elements, so no dash is drawn
// between them. Saves nothing; the host decides what each choice does.
//   onContinue()  "Start my free trial"
//   onClose()     the X or "Not now"
//   onGoBack()    onboarding's Go Back (2026-12-14), left of the gold action
const STEPS = [
  { when: 'Today', text: 'You get full access right away.' },
  { when: 'Day 5', text: "We'll remind you before your trial ends." },
  { when: 'Day 7', text: "Your plan starts. Cancel before then and you won't pay." },
];

export default function TrialOfferScreen({ onContinue, onClose, onGoBack = null }) {
  return (
    <div className="oof oof-fit mz mz-trial">
      <div className="oof-top">
        <CloseButton onClick={() => onClose?.()} />
      </div>
      <div className="mz-in">
        <p className="oof-label">How your free trial works</p>
        <h1 className="oof-title">
          Try <span className="mz-mapr">Mapr</span> Pro free for 7 days
        </h1>
        <ol className="mz-timeline">
          {STEPS.map((s) => (
            <li key={s.when} className="mz-tl-item">
              <span className="mz-tl-dot" aria-hidden="true" />
              <span className="mz-tl-text">
                <strong>{s.when}</strong>
                <span>{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mz-body">
          <span className="mz-mapr">Mapr</span> Pro plans your whole day around you, remembers what you like, and gets better
          every trip.
        </p>
      </div>
      <div className="oof-foot mz-foot">
        <GoBackRow onBack={onGoBack}>
          <button type="button" className="oof-primary" onClick={() => onContinue?.()}>
            Start my free trial
          </button>
        </GoBackRow>
        <button type="button" className="oof-secondary" onClick={() => onClose?.()}>
          Not now
        </button>
      </div>
    </div>
  );
}
