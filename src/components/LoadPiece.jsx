import { createElement, useEffect, useState } from 'react';
import './LoadPiece.css';

// Shows a piece that downloads its own file (lib/retryChunk.js): its
// module at once when it's already in, else `boxClass` while it loads (the
// same box the piece fills, so nothing moves when it arrives). If it can't
// load after its retries, the same box says so in plain words with a "Try
// again" that loads it again. The screen around it stays as it is: never
// a crash, never a dead end.
//
// pick(module): the component in the module (default export by default).
// Every other prop goes to the piece.

export const LOAD_FAILED = "This part didn't load. Check your connection, then try again.";
export const LOAD_OFFLINE = "No connection. This part loads when you're back online.";

export default function LoadPiece({ chunk, pick = (m) => m.default, boxClass = '', ...props }) {
  const [mod, setMod] = useState(() => chunk.module);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (mod) return undefined;
    let live = true;
    chunk.load().then(
      (m) => live && setMod(m),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, [chunk, mod, attempt]);
  // Back online: try again by itself.
  useEffect(() => {
    if (!failed || typeof window === 'undefined') return undefined;
    const online = () => {
      setFailed(false);
      setAttempt((a) => a + 1);
    };
    window.addEventListener('online', online);
    return () => window.removeEventListener('online', online);
  }, [failed]);

  if (mod) return createElement(pick(mod), props);
  if (failed) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return (
      <div className={`${boxClass} oo-load-error`.trim()} role="alert">
        <p className="oo-load-error-text">{offline ? LOAD_OFFLINE : LOAD_FAILED}</p>
        <button
          type="button"
          className="oo-load-retry"
          onClick={() => {
            setFailed(false);
            setAttempt((a) => a + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  return <div className={`${boxClass} oo-load-wait`.trim()} aria-hidden="true" />;
}
