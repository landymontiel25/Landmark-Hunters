import './ForwardReason.css';

// Why a screen's forward button (Next, Finish, Check In, Send code) is off,
// in plain words, right beside it (owner, 2026-12-16). The line is always
// there, empty while the button works, with its height kept (.oo-why in
// OfficialOnboardingFlow.css), so the reason coming and going never moves
// the button. Read out when it changes.
// id: for the button's aria-describedby.
export default function ForwardReason({ id, className = '', children }) {
  return (
    <p id={id} className={`oo-why ${className}`.trim()} aria-live="polite">
      {children}
    </p>
  );
}
