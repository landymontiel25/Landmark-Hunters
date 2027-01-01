import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { WRITE_QUEUED_EVENT, WRITE_REJECTED_EVENT, QUEUED_MESSAGE, REJECTED_MESSAGE } from './offlineWrite';
import { OUTBOX_NOTICE_EVENT } from './outbox';
import { navigateClear } from './closeCheckInOverlays';

// Small, bottom-of-screen messages for things that happened off-screen --
// mostly "that didn't save, we put it back" after an optimistic update had
// to be undone. Optional action button (e.g. Retry).
// A toast already showing is never stacked again: the same `key` (different
// words for the same thing), or the same message on a toast with no button,
// returns the one on screen, its timer stretched to the longer of the two.
// A toast with a button (Retry, say) only dedupes by an explicit key: each
// Retry is for its own failed change. Once it's gone, it can show again.
const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);
  // What's on screen right now, kept in step with `toasts` so two shows in
  // the same tick still see each other.
  const listRef = useRef([]);
  const commit = useCallback((next) => {
    listRef.current = next;
    setToasts(next);
  }, []);

  // id -> { timer, until } (until: Infinity for a toast that stays).
  const timersRef = useRef(new Map());

  const dismiss = useCallback(
    (id) => {
      clearTimeout(timersRef.current.get(id)?.timer);
      timersRef.current.delete(id);
      commit(listRef.current.filter((t) => t.id !== id));
    },
    [commit]
  );

  const schedule = useCallback(
    (id, durationMs) => {
      const until = durationMs ? Date.now() + durationMs : Infinity;
      const cur = timersRef.current.get(id);
      if (cur && cur.until >= until) return;
      clearTimeout(cur?.timer);
      timersRef.current.set(id, { until, timer: durationMs ? setTimeout(() => dismiss(id), durationMs) : null });
    },
    [dismiss]
  );

  const show = useCallback(
    (message, { actionLabel, onAction, tone = 'error', durationMs = 6000, key } = {}) => {
      const k = key ?? (actionLabel ? null : message);
      const showing = k == null ? null : listRef.current.find((t) => t.key === k);
      if (showing) {
        schedule(showing.id, durationMs);
        return showing.id;
      }
      const id = ++idRef.current;
      const kept = listRef.current.slice(-2);
      // The oldest drops off to keep three: its timer goes with it.
      for (const t of listRef.current) {
        if (kept.includes(t)) continue;
        clearTimeout(timersRef.current.get(t.id)?.timer);
        timersRef.current.delete(t.id);
      }
      commit([...kept, { id, key: k, message, actionLabel, onAction, tone }]);
      schedule(id, durationMs);
      return id;
    },
    [commit, schedule]
  );

  // Writes made offline are queued by Firestore: say so when they are, and say
  // so if one is rejected after reconnecting (see offlineWrite.js).
  useEffect(() => {
    const queued = () => show(QUEUED_MESSAGE, { tone: 'info' });
    const rejected = () => show(REJECTED_MESSAGE, { durationMs: 10000 });
    // What the phone's outbox finished or gave up on (outbox.js). Its
    // button closes the check-in sheet and celebrations first, so the
    // screen it opens (Settings, the place's page) isn't left covered.
    const outbox = (e) => {
      const d = e?.detail;
      if (!d?.message) return;
      const go = d.href ? () => navigateClear(d.href) : null;
      show(d.message, { tone: d.tone || 'info', durationMs: go ? 12000 : 8000, ...(d.key ? { key: d.key } : {}), ...(go ? { actionLabel: d.actionLabel || 'Open', onAction: go } : {}) });
    };
    window.addEventListener(WRITE_QUEUED_EVENT, queued);
    window.addEventListener(WRITE_REJECTED_EVENT, rejected);
    window.addEventListener(OUTBOX_NOTICE_EVENT, outbox);
    return () => {
      window.removeEventListener(WRITE_QUEUED_EVENT, queued);
      window.removeEventListener(WRITE_REJECTED_EVENT, rejected);
      window.removeEventListener(OUTBOX_NOTICE_EVENT, outbox);
    };
  }, [show]);

  // Stable across toast show/dismiss, so a toast doesn't re-render every
  // screen that holds useToast().
  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
            <span className="toast-text">{t.message}</span>
            {t.actionLabel && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  dismiss(t.id);
                  t.onAction?.();
                }}
              >
                {t.actionLabel}
              </button>
            )}
            <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              {'\u{2715}'}
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// Falls back to a no-op outside the provider (tests, isolated renders).
export function useToast() {
  return useContext(ToastContext) || { show: () => 0, dismiss: () => {} };
}

/**
 * Optimistic update helper: apply the change to the UI now, run the real
 * request in the background, and undo it (with a toast + Retry) if the
 * request fails.
 *   runOptimistic({ apply, commit, rollback, toast, errorMessage })
 * errorMessage may be a function of the error, for a refusal that says
 * why in plain words (err.userMessage).
 */
export async function runOptimistic({ apply, commit, rollback, toast, errorMessage, retry }) {
  apply?.();
  try {
    return await commit();
  } catch (err) {
    rollback?.();
    const message = typeof errorMessage === 'function' ? errorMessage(err) : errorMessage;
    toast?.show(message || "That didn't save, so we put it back.", retry ? { actionLabel: 'Retry', onAction: retry } : {});
    return undefined;
  }
}
