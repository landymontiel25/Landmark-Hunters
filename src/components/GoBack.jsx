import './GoBack.css';

// "Go Back" (owner, 2026-12-11): on every official onboarding screen but
// the first, left of the screen's main button, it returns to the previous
// screen with what was picked there still picked. A secondary button
// (docs/design-language.md: white, hairline, pill; black in dark mode),
// the same height as the main button beside it and at least 44 pt.
// Shared by the real onboarding and the Test tab's simulation, which run
// the same screens (OfficialOnboardingFlow.jsx).
// disabled: off while the screen's own work runs (a sign-up in flight).
export function GoBackButton({ onClick, disabled = false }) {
  return (
    <button type="button" className="go-back" disabled={disabled} onClick={onClick}>
      Go Back
    </button>
  );
}

// The button row: Go Back on the left, the screen's own button (children)
// taking the rest. Without onBack it's just the children, as before.
// disabled turns Go Back off (the main button keeps its own state).
export function GoBackRow({ onBack, disabled = false, className = '', children }) {
  if (!onBack) return children;
  return (
    <div className={`go-back-row ${className}`.trim()}>
      <GoBackButton onClick={onBack} disabled={disabled} />
      {children}
    </div>
  );
}
