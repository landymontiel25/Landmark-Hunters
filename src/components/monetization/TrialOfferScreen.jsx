import CloseButton from '../planBuilder/CloseButton';
import { GoBackRow } from '../GoBack';
import { PRO_FEATURES, proFeatureSentence } from '../../lib/proFeatures';
import '../../screens/OfficialOnboardingFlow.css';
import './Monetization.css';

// How the free trial works (owner, 2026-12-09), the first of Mapr Pro's
// onboarding screens: three steps on a timeline, then the one gold action.
// Each step's day and words are separate elements, so no dash is drawn
// between them. Shown only when the store confirms the free trial
// (monetizationOnboarding.js). A 7 day trial: the reminder on day 5, 2 days
// before it ends on day 7 (the server sends it, 2026-12-31). What Pro adds
// is proFeatures.js, nothing more. Saves nothing; the host decides what
// each choice does.
//   onContinue()  "Start my free trial"
//   onClose()     the X or "Not now"
//   onGoBack()    onboarding's Go Back (2026-12-14), left of the gold action
//   pushDenied    notifications were turned down (iOS won't ask again): no
//                 reminder promise, a calendar reminder suggested instead
export const REMINDER_PROMISE = "We'll remind you 2 days before your trial ends.";
export const NO_REMINDER = "Notifications are off, so we can't remind you. Add a calendar reminder for 2 days before your trial ends.";
const steps = (pushDenied) => [
  { when: 'Today', text: `You get ${proFeatureSentence().toLowerCase()} right away.` },
  { when: 'Day 5', text: pushDenied ? NO_REMINDER : REMINDER_PROMISE },
  { when: 'Day 7', text: "Your trial ends and your plan starts. Cancel before then and you won't pay." },
];

export default function TrialOfferScreen({ onContinue, onClose, onGoBack = null, pushDenied = false }) {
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
          {steps(pushDenied).map((s) => (
            <li key={s.when} className="mz-tl-item">
              <span className="mz-tl-dot" aria-hidden="true" />
              <span className="mz-tl-text">
                <strong>{s.when}</strong>
                <span>{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <ul className="mz-features" aria-label="What Pro adds">
          {PRO_FEATURES.map((f) => (
            <li key={f.id} className="mz-feature">
              <span className="mz-feature-title">{f.title}</span>
              <span className="mz-feature-detail">{f.detail}</span>
            </li>
          ))}
        </ul>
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
