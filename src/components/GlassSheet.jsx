import { createPortal } from 'react-dom';
import { useGlassSheet } from '../lib/glassMotion';

// The glass sheet wrapper (lib/glassMotion.js) for a modal whose content
// stays its own: it slides up, a swipe down past half closes it, a short
// one springs back, and a pull up past the top resists (rubber band) rather
// than hitting a wall. The backdrop, Escape (modalA11y clicks the backdrop)
// and dismiss() slide it away before onClose.
//   <GlassSheet onClose={close} className="save-sheet">
//     {(dismiss) => <button onClick={() => dismiss()}>Done</button>}
//   </GlassSheet>
// locked: while something is saving, nothing dismisses it (no drag, no
// backdrop), as the old modals did. portal={false} renders in place (for a
// sheet that relies on its screen's CSS variables). Other props (role,
// aria-label, onClick) go on the card.
export default function GlassSheet({ onClose, className = '', backdropClassName = '', locked = false, portal = true, children, ...cardProps }) {
  const { backdropRef, cardRef, scrimRef, dismiss, grabberProps, bodyProps } = useGlassSheet(onClose);
  const node = (
    <div
      ref={backdropRef}
      className={`modal-backdrop ${backdropClassName} glass-backdrop`.replace(/\s+/g, ' ')}
      // The backdrop or the scrim over it, never a tap inside the card.
      onClick={(e) => !locked && (e.target === e.currentTarget || e.target === scrimRef.current) && dismiss()}
    >
      <div ref={cardRef} className={`modal-card ${className} glass-surface glass-sheet`.replace(/\s+/g, ' ')} {...cardProps} {...(locked ? null : bodyProps)}>
        <div className="glass-grabber" aria-hidden="true" {...(locked ? null : grabberProps)} />
        {typeof children === 'function' ? children(dismiss) : children}
      </div>
      <div ref={scrimRef} className="glass-scrim" aria-hidden="true" />
    </div>
  );
  return portal ? createPortal(node, document.body) : node;
}
