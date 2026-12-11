import './GoBack.css';

// "Go Back" (owner, 2026-12-11): on every official onboarding screen but
// the first, left of the screen's main button, it returns to the previous
// screen with what was picked there still picked. A secondary button
// (docs/design-language.md: white, hairline, pill; black in dark mode),
// the same height as the main button beside it and at least 44 pt.
// Shared by the real onboarding and the Test tab's simulation, which run
// the same screens (OfficialOnboardingFlow.jsx).
export function GoBackButton({ onClick }) {
  return (
    <button type="button" className="go-back" onClick={onClick}>
      Go Back
    </button>
  );
}

// The button row: Go Back on the left, the screen's own button (children)
// taking the rest. Without onBack it's just the children, as before.
export function GoBackRow({ onBack, className = '', children }) {
  if (!onBack) return children;
  return (
    <div className={`go-back-row ${className}`.trim()}>
      <GoBackButton onClick={onBack} />
      {children}
    </div>
  );
}
