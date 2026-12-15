import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import LandmarkThumb from '../LandmarkThumb';
import { descriptionLine } from '../../lib/stopCard';
import { factBullets } from '../../lib/factBullets';
import { durationLabel } from '../../lib/planBuilder';
import GoogleRatingLine from '../ratings/GoogleRatingLine';
import { useGlassSheet } from '../../lib/glassMotion';

// The planner's quick look at a landmark (pick step, 2026-12-07): its photo
// (with its credit), name, Google's rating with its review count (owner,
// 2026-12-08: every landmark shows it now; it was left out by design
// before), short summary and typical visit time, 3 to 5 of its own facts as
// plain bullets with no heading (owner, 2026-12-09; factBullets, the same
// list an itinerary stop's Show more has), and one button that adds
// it to or removes it from the plan (the same pick the row's check box
// toggles). No prices or opinion words. `rating` is the pick list's own
// answer for this place (PlanBuilder's useListGoogleRatings), so opening the
// sheet costs no lookup. Escape, the backdrop or Close shut it, and focus
// goes back to the row that opened it.

const FOCUSABLE = 'a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])';

export default function LandmarkSummarySheet({ landmark, picked, onToggle, onClose, rating = null }) {
  const titleId = useId();
  // Glass sheet (lib/glassMotion.js): Escape, the backdrop, Close or a swipe
  // down slide it back down, then onClose.
  // The body scrolls and the two buttons stay pinned under it, so Close is
  // always on screen however many facts the place has.
  const scrollRef = useRef(null);
  const { backdropRef, cardRef, scrimRef, dismiss, grabberProps, bodyProps } = useGlassSheet(onClose, { scrollRef });
  const dismissRef = useRef(dismiss);

  useEffect(() => {
    const opener = document.activeElement;
    // The sheet itself takes focus, so VoiceOver reads its name first.
    cardRef.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        dismissRef.current();
        return;
      }
      // Tab stays inside the sheet.
      if (e.key !== 'Tab' || !cardRef.current) return;
      const items = [...cardRef.current.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    };
  }, []);

  const minutes = Number(landmark.typicalMinutes) || 45;
  const bullets = factBullets(landmark, { min: 3, max: 5 });
  return createPortal(
    <div ref={backdropRef} className="modal-backdrop pb-sheet-backdrop glass-backdrop" onClick={() => dismiss()}>
      <div
        ref={cardRef}
        className="modal-card pb-sheet glass-surface glass-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        {...bodyProps}
      >
        <div className="glass-grabber" aria-hidden="true" {...grabberProps} />
        <div className="pb-sheet-body" ref={scrollRef}>
          <div className="pb-sheet-photo">
            <LandmarkThumb landmark={landmark} width="100%" height={180} />
          </div>
          <h2 className="pb-sheet-name" id={titleId}>
            {landmark.name}
          </h2>
          {rating && <GoogleRatingLine as="p" className="pb-sheet-rating" status={rating.status} google={rating.google} />}
          <p className="pb-sheet-summary">{descriptionLine(landmark)}</p>
          <p className="pb-sheet-meta">Typical visit: ~{durationLabel(minutes)}</p>
          {/* role="list": Safari drops list semantics when list-style is none. */}
          {bullets.length > 0 && (
            <ul className="pb-sheet-bullets" role="list">
              {bullets.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="pb-sheet-actions">
          <button type="button" className={picked ? 'pb-secondary' : 'pb-primary'} onClick={onToggle}>
            {picked ? 'Remove from my plan' : 'Add to my plan'}
          </button>
          <button type="button" className="pb-secondary" onClick={() => dismiss()}>
            Close
          </button>
        </div>
      </div>
      <div ref={scrimRef} className="glass-scrim" aria-hidden="true" />
    </div>,
    document.body
  );
}
