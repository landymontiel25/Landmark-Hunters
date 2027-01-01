import { useEffect, useRef, useState } from 'react';
import CloseButton from '../planBuilder/CloseButton';
import { GoBackRow } from '../GoBack';
import ForwardReason from '../ForwardReason';
import { requestPushPermission } from '../../lib/pushNotifications';
import '../../screens/OfficialOnboardingFlow.css';
import { NO_REMINDER } from './TrialOfferScreen';
import './Monetization.css';

// The trial reminder ask (owner, 2026-12-09), after the trial timeline: a
// bell, why it helps, and the system notification prompt behind the one
// gold action. Shown only with a confirmed free trial, while the question
// can still be asked. A refusal or a failed prompt says we can't remind
// them and suggests a calendar reminder, then Continue moves on.
//   onContinue({ granted })  after "Enable notifications" (granted), or
//                            Continue after a refusal (not granted)
//   onClose()                the X or "Not now"
//   onGoBack()               onboarding's Go Back (2026-12-14), left of the
//                            gold action; off while the prompt is up
//   requestPermission        the system prompt (tests pass their own)
//   lab                      the Test tab: no real prompt, granted false
function Bell() {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true">
      <path
        d="M48 16c-12.2 0-22 9.8-22 22v14.5c0 3-1 5.9-2.8 8.3L19 66.5c-1.3 1.7-.1 4.1 2 4.1h54c2.1 0 3.3-2.4 2-4.1l-4.2-5.7c-1.8-2.4-2.8-5.3-2.8-8.3V38c0-12.2-9.8-22-22-22z"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M40 76a8 8 0 0 0 16 0" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <path d="M48 10v6" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export default function PushReminderScreen({ onContinue, onClose, onGoBack = null, requestPermission = requestPushPermission, lab = false }) {
  const [busy, setBusy] = useState(false);
  // Turned down (or the prompt failed): no reminder, Continue moves on.
  const [refused, setRefused] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function enable() {
    if (busy) return;
    if (lab) {
      onContinue?.({ granted: false });
      return;
    }
    setBusy(true);
    let granted = false;
    try {
      granted = (await requestPermission()) === true;
    } catch {
      granted = false;
    }
    if (!mounted.current) return;
    setBusy(false);
    if (granted) onContinue?.({ granted: true });
    else setRefused(true);
  }

  return (
    <div className="oof oof-fit mz mz-push">
      <div className="oof-top">
        <CloseButton onClick={() => onClose?.()} />
      </div>
      <div className="mz-in mz-center">
        <div className="mz-art">
          <Bell />
        </div>
        <h1 className="oof-title">Don't lose your free trial</h1>
        {refused ? (
          <p className="mz-body" role="status">
            {NO_REMINDER}
          </p>
        ) : (
          <p className="mz-body">We'll remind you 2 days before your trial ends, so you can decide with time to spare.</p>
        )}
      </div>
      <div className="oof-foot mz-foot">
        <ForwardReason id="mz-push-why">{busy ? 'Waiting for your answer to the notifications question.' : ''}</ForwardReason>
        <GoBackRow onBack={onGoBack} disabled={busy}>
          {refused ? (
            <button type="button" className="oof-primary" onClick={() => onContinue?.({ granted: false })}>
              Continue
            </button>
          ) : (
            <button type="button" className="oof-primary" disabled={busy} aria-busy={busy || undefined} aria-describedby={busy ? 'mz-push-why' : undefined} onClick={enable}>
              Enable notifications
            </button>
          )}
        </GoBackRow>
        <button type="button" className="oof-secondary" onClick={() => onClose?.()}>
          Not now
        </button>
      </div>
    </div>
  );
}
