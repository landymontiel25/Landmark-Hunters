import { useState } from 'react';
import ProPaywallSheet from './ProPaywallSheet';
import { PAYWALL_ON } from '../../lib/featureFlags';
import { proFeatureSentence } from '../../lib/proFeatures';
import { isProCached } from '../../lib/offlineCheckins';
import { storeAvailable } from '../../lib/purchases';
import './Monetization.css';

// The Mapr tab's way to Mapr Pro (2026-12-31): one small hairline row on
// Mapr's home that opens the same paywall as onboarding and Settings. Only
// in the iPhone app (where it can be bought), for a signed-in account that
// isn't Pro, while the paywall is on (featureFlags PAYWALL_ON). It names
// what Pro adds (proFeatures.js), nothing more.
//   uid, isGuest
//   paywallOn, native, isPro, paywallProps   tests
export default function ProEntryRow({ uid, isGuest = false, paywallOn = PAYWALL_ON, native = storeAvailable(), isPro = isProCached, paywallProps }) {
  const [open, setOpen] = useState(false);
  const [bought, setBought] = useState(false);
  if (!paywallOn || !native || !uid || isGuest || bought) return null;
  if (!open && isPro(uid)) return null;
  return (
    <>
      <button type="button" className="mz-entry" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="mz-entry-text">
          <span className="mz-entry-title">
            <span className="mz-mapr">Mapr</span> Pro
          </span>
          <span className="mz-entry-sub">{proFeatureSentence()}</span>
        </span>
        <span className="mz-entry-chevron" aria-hidden="true">
          {'\u{203A}'}
        </span>
      </button>
      {open && <ProPaywallSheet uid={uid} onClose={() => setOpen(false)} onPurchased={() => setBought(true)} paywallProps={paywallProps} />}
    </>
  );
}
