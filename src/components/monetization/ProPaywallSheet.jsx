import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import PaywallScreen from './PaywallScreen';
import './Monetization.css';

// The same Mapr Pro paywall as onboarding's, opened from Settings and the
// Mapr tab (2026-12-31): full screen over the app, the X, Escape or a
// purchase closes it. No trip here, so no Trip Pass (that's bought for a
// trip just planned, in onboarding). Focus moves in on open and back to
// the control that opened it on close.
//   uid            the account buying
//   onClose()      closed with nothing bought
//   onPurchased({ plan, entitlement })  bought or restored; it then closes
//   paywallProps   passed on to PaywallScreen (tests pass their store)
export default function ProPaywallSheet({ uid, onClose, onPurchased, paywallProps = {} }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const opener = document.activeElement;
    ref.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') closeRef.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, []);

  return createPortal(
    <div className="mz-sheet" role="dialog" aria-modal="true" aria-label="Mapr Pro" tabIndex={-1} ref={ref}>
      <PaywallScreen
        uid={uid}
        tripId={null}
        onClose={() => onClose?.()}
        onPurchased={(r) => {
          onPurchased?.(r);
          onClose?.();
        }}
        {...paywallProps}
      />
    </div>,
    document.body,
  );
}
