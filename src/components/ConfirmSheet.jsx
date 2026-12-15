import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGlassSheet } from '../lib/glassMotion';

// A warning before something you can't quietly take back (Report, Block).
// const { confirm, node } = useConfirm();
// if (!(await confirm({ title, body, confirmLabel }))) return;
// ...and render {node} once in the screen.
export function useConfirm() {
  const [ask, setAsk] = useState(null);
  const resolver = useRef(null);
  const seq = useRef(0);

  // Each ask is its own sheet (key): a new ask while the last one is still
  // sliding out replaces it at once, and the old one's late close can't
  // answer or shut the new one. An unanswered earlier ask counts as Cancel.
  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setAsk({ ...opts, id: ++seq.current });
      }),
    []
  );
  const close = (id, answer) => {
    if (seq.current !== id) return;
    resolver.current?.(answer);
    resolver.current = null;
    setAsk(null);
  };

  const node = ask ? (
    <ConfirmSheet key={ask.id} {...ask} onConfirm={() => close(ask.id, true)} onCancel={() => close(ask.id, false)} />
  ) : null;
  return { confirm, node };
}

export default function ConfirmSheet({ title, body, confirmLabel = 'Continue', cancelLabel = 'Cancel', danger = true, onConfirm, onCancel }) {
  // Glass sheet (lib/glassMotion.js): Cancel, the backdrop, Escape or a swipe
  // down slide it away before onCancel. The confirm button answers at once,
  // as before.
  const { backdropRef, cardRef, scrimRef, dismiss, grabberProps, bodyProps } = useGlassSheet(onCancel);
  return createPortal(
    <div ref={backdropRef} className="modal-backdrop save-sheet-backdrop glass-backdrop" onClick={() => dismiss()}>
      <div
        ref={cardRef}
        className="modal-card save-sheet glass-surface glass-sheet"
        role="alertdialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        {...bodyProps}
      >
        <div className="glass-grabber" aria-hidden="true" {...grabberProps} />
        <h3 style={{ marginTop: 0 }}>
          {'\u{26A0}\u{FE0F}'} {title}
        </h3>
        {(Array.isArray(body) ? body : [body]).filter(Boolean).map((p, i) => (
          <p key={i} className="screen-subtitle" style={{ marginTop: i ? 8 : 0 }}>
            {p}
          </p>
        ))}
        <div className="save-sheet-actions">
          <button type="button" className="btn btn-ghost btn-sm" autoFocus onClick={() => dismiss()}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
      <div ref={scrimRef} className="glass-scrim" aria-hidden="true" />
    </div>,
    document.body
  );
}
