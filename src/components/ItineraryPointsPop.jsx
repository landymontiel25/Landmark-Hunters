import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '../lib/fluidSpring';
import { useToast } from '../lib/ToastContext';
import { ITINERARY_BONUS_COPY as COPY, ITINERARY_BONUS_EVENT, itineraryBonusNotice } from '../lib/itineraryBonus';
import { isItineraryCelebrationOpen } from '../lib/achievements';
import './ItineraryPointsPop.css';

// "+100 points" landing after a new itinerary (owner, item 19). The first
// itinerary celebration's gold points pill (FirstItineraryCelebration.css
// .fic-points), on its own, small and short-lived: it pops in near the top
// (the same scale pop, transform and opacity only), stays SHOW_MS and fades
// out. No burst, no buttons, never a gate: it doesn't take taps, so nothing
// under it is blocked. Reduce Motion: it fades in over 150 ms, nothing moves.
// The amount is the server's (api/_lib/itineraryBonus.js); 0 shows nothing.
// A held guest bonus or the day's limit is a plain toast instead.
export const SHOW_MS = 2400;

export default function ItineraryPointsPop({ reduceMotion }) {
  const toast = useToast();
  const [pop, setPop] = useState(null);
  const n = useRef(0);
  useEffect(() => {
    const on = (e) => {
      const notice = itineraryBonusNotice(e?.detail);
      if (!notice) return;
      if (notice.note) {
        toast.show(notice.note, { tone: 'info', durationMs: 8000 });
        return;
      }
      // The itinerary celebration (item 20) is up and shows these points
      // itself: one celebration, not two.
      if (isItineraryCelebrationOpen()) return;
      n.current += 1;
      setPop({ key: n.current, points: notice.pop });
    };
    window.addEventListener(ITINERARY_BONUS_EVENT, on);
    return () => window.removeEventListener(ITINERARY_BONUS_EVENT, on);
  }, [toast]);
  useEffect(() => {
    if (!pop) return undefined;
    const id = setTimeout(() => setPop(null), SHOW_MS);
    return () => clearTimeout(id);
  }, [pop]);
  if (!pop) return null;
  const calm = reduceMotion ?? prefersReducedMotion();
  const node = (
    <div className="ipp" role="status" aria-live="polite" data-calm={calm ? '' : undefined} data-testid="itinerary-points-pop" key={pop.key}>
      <span className="ipp-points">{COPY.points(pop.points)}</span>
      <span className="ipp-label">{COPY.label}</span>
    </div>
  );
  if (typeof document === 'undefined') return node;
  return createPortal(node, document.body);
}
