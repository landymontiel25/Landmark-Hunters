import { useId, useState } from 'react';
import { CRASH_REPORTING_ON } from '../lib/featureFlags';
import { crashReportingActive, sendTestCrash, sendTestError } from '../lib/crashReporting';
import './MaprHealthCard.css';

// The Test tab's "Crash reporting" card (D7, 2026-12-31). Only rendered
// inside the Test tab (OnboardingLab, behind TestTabGuard: the owner and
// TEST_TAB_EMAILS). Shows whether crash reporting is live here and has two
// buttons: "Send test error" (a non-fatal report) and "Test crash" (closes
// the app on purpose, after a confirm; the report goes up on the next
// launch). Both stay disabled while CRASH_REPORTING_ON is off or outside the
// iPhone app. Same look as the Mapr provider card; no gold (neither button
// is the screen's main action, and the crash one is destructive).
export default function CrashTestCard({ active = crashReportingActive() }) {
  const titleId = useId();
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState('');

  const testError = async () => {
    setStatus('');
    const r = await sendTestError().catch(() => ({ ok: false, reason: 'failed' }));
    setStatus(r.ok ? 'Test error sent. It shows in the Crashlytics console within a few minutes.' : 'The test error could not be sent.');
  };

  const crash = async () => {
    setConfirming(false);
    const r = await sendTestCrash().catch(() => ({ ok: false, reason: 'failed' }));
    if (!r.ok) setStatus('The test crash could not run.');
  };

  return (
    <section className="mhc" aria-labelledby={titleId}>
      <h1 id={titleId} className="mhc-title">
        Crash reporting
      </h1>
      <p className="mhc-sub">Firebase Crashlytics, iPhone app only. Reports hold the error type and code locations, never what anyone typed.</p>
      <dl className="mhc-list">
        <div className="mhc-row">
          <dt>CRASH_REPORTING_ON</dt>
          <dd data-testid="crash-flag">{CRASH_REPORTING_ON ? 'On' : 'Off'}</dd>
        </div>
        <div className="mhc-row">
          <dt>Live on this device</dt>
          <dd data-testid="crash-live">{active ? 'Yes' : 'No'}</dd>
        </div>
      </dl>
      {!active && (
        <p className="mhc-meta">
          {CRASH_REPORTING_ON ? 'Open the iPhone app to test. The website has no crash reporting.' : 'Crash reporting is off, so nothing is collected and these buttons are disabled.'}
        </p>
      )}
      <div className="mhc-actions">
        <button type="button" className="mhc-btn" onClick={testError} disabled={!active}>
          Send test error
        </button>
        {!confirming && (
          <button type="button" className="mhc-btn" onClick={() => setConfirming(true)} disabled={!active}>
            Test crash
          </button>
        )}
      </div>
      {confirming && (
        <div role="group" aria-label="Confirm test crash">
          <p className="mhc-meta">This closes the app right away. The report goes up the next time you open it.</p>
          <div className="mhc-actions">
            <button type="button" className="mhc-btn" onClick={crash}>
              Crash the app now
            </button>
            <button type="button" className="mhc-btn" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {status && (
        <p className="mhc-done" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
