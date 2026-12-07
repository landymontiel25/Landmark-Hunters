// The Itinerary coach's look (lib/itineraryCoach.js), on its own: the gold
// ring on the Itinerary tab, and on the + its ring, three arrows and the
// label. Presentational only, no storage: the host decides when to show
// them (BottomNav and Itinerary from the real coach stage; a preview can
// show them as it likes). All decorative: hidden from VoiceOver, never in
// the way of a tap. Styles: .itin-coach-* in styles/new-ui-live.css.

// The words next to the + (owner, 2026-12-07).
export const COACH_PLUS_LABEL = 'You can build';

// The pulse around the Itinerary tab's icon. Goes inside the icon.
export function TabCoachRing() {
  return <span className="itin-coach-tab-ring" aria-hidden="true" />;
}

// The pulse around the +. Goes inside the + button.
export function PlusCoachRing() {
  return <span className="itin-coach-ring" aria-hidden="true" />;
}

// One small arrow pointing right; CSS turns it to point at the +.
export function CoachArrow({ dir }) {
  return (
    <svg className={`itin-coach-arrow itin-coach-arrow--${dir}`} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M2 8h10M8 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The three arrows and the label, next to the + (a sibling of the button,
// inside the + wrapper).
export function PlusCoachHint({ label = COACH_PLUS_LABEL }) {
  return (
    <span className="itin-coach-hint" aria-hidden="true">
      <CoachArrow dir="above" />
      <CoachArrow dir="left" />
      <CoachArrow dir="below" />
      <span className="itin-coach-label">{label}</span>
    </span>
  );
}
