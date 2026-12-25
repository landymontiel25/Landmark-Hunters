// The trip builder's X (owner, 2026-12-08): top right on every step of the
// Itinerary's planner and on onboarding's check-in (onboarding's planner
// has none: owner, 2026-12-24, no X before "Start Your Visit"), a 44 pt
// target. It quits the builder at once, with no
// confirmation; the host decides where that lands. Shared by the builder's
// top bar (PlanBuilder.jsx) and onboarding's check-in (TripCheckinStep.jsx),
// so it's the same button in the same spot. Styles: .pb-close in
// PlanBuilder.css.
import './PlanBuilder.css';

function Cross() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export default function CloseButton({ onClick }) {
  return (
    <button type="button" className="pb-close" onClick={onClick} aria-label="Close">
      <Cross />
    </button>
  );
}
