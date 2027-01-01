import { useEffect, useRef } from 'react';

// A toast's button that goes to another screen (the photo bonus's
// "Settings", an outbox notice's Open or Retake) used to navigate behind
// whatever was on top: the "Checked in!" sheet, its celebration, a level-up.
// The new screen sat covered (live test, 2027-01-01). This closes them
// first: CheckInContext (the check-in sheet and the love-reason ask),
// CelebrationOverlay (badge and level-up) and OfflineSyncCelebration (the
// synced check-in blast) each listen for the event, and so do the
// full-screen celebrations and the trivia quiz (useCloseOnNavigate).
export const CLOSE_CHECKIN_OVERLAYS_EVENT = 'lh:close-checkin-overlays';

export function closeCheckInOverlays() {
  try {
    window.dispatchEvent(new CustomEvent(CLOSE_CHECKIN_OVERLAYS_EVENT));
  } catch {
    /* no window */
  }
}

// Closes them, then goes to `path` ('/settings', or '#/settings'). The app
// runs on HashRouter, so a hash change is a router navigation (it pushes a
// history entry; Back returns).
export function navigateClear(path) {
  closeCheckInOverlays();
  const to = String(path || '').replace(/^#/, '');
  if (to) window.location.hash = to;
}

// Calls `close` (the component's own close: onClose, onDone) when a toast's
// button goes to another screen. For full-screen overlays that would cover it.
export function useCloseOnNavigate(close) {
  const ref = useRef(close);
  useEffect(() => {
    ref.current = close;
  });
  useEffect(() => {
    const on = () => ref.current?.();
    window.addEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, on);
    return () => window.removeEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, on);
  }, []);
}
