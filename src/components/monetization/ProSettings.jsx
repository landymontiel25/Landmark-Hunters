import { useEffect, useRef, useState } from 'react';
import { SettingsSection, SettingsGroup, ButtonRow, ValueRow } from '../settings/SettingsList';
import ProPaywallSheet from './ProPaywallSheet';
import { PAYWALL_ON } from '../../lib/featureFlags';
import { proStatus } from '../../lib/entitlement';
import { isStoreProCached, refreshServerEntitlement, serverEntitlementCached } from '../../lib/offlineCheckins';
import { manageSubscriptions, restorePurchases, storeAvailable } from '../../lib/purchases';

// Settings' "Mapr Pro" section (2026-12-31): the account's status in words
// (Pro, Free trial with its end date, Trip Pass, Expired, Refunded, Ended
// by Apple, On another account, Free),
// from the server's entitlement (entitlements/{uid}; the phone's copy shows
// first and offline), then Subscribe (the same paywall as onboarding),
// Manage subscription (Apple's sheet, or Apple's page) and Restore
// purchases. Buying needs the iPhone app; on the web only the status and
// Manage show. Hidden for a guest (no account to buy with) and while the
// paywall is off (featureFlags PAYWALL_ON).
//   uid, isGuest
//   paywallOn, native, readServer, restoreFn, manageFn, paywallProps   tests
const NOTHING_TO_RESTORE = "We didn't find any purchases to restore.";
const RESTORED = 'Your purchases are restored.';

export default function ProSettings({
  uid,
  isGuest = false,
  paywallOn = PAYWALL_ON,
  native = storeAvailable(),
  readServer = refreshServerEntitlement,
  restoreFn = restorePurchases,
  manageFn = manageSubscriptions,
  paywallProps,
}) {
  const [ent, setEnt] = useState(() => (uid ? serverEntitlementCached(uid) : null));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const show = paywallOn && !!uid && !isGuest;
  useEffect(() => {
    if (!show) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => readServer(uid))
      .then((r) => {
        if (live && r?.entitlement) setEnt(r.entitlement);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [show, uid, readServer]);

  if (!show) return null;

  // The phone's own App Store answer only while the server has nothing.
  const storeHint = (!ent || ent.state === 'none') && isStoreProCached(uid);
  const status = proStatus(ent, { storeHint });
  const ended = ['expired', 'refunded', 'revoked', 'moved'].includes(status.kind);
  const canSubscribe = native && !status.subscribed;

  async function restore() {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    let r;
    try {
      r = await restoreFn(uid);
    } catch {
      r = { status: 'error', message: "We couldn't reach the App Store. Try again later." };
    }
    if (!mounted.current) return;
    setBusy(false);
    if (r?.entitlement) setEnt(r.entitlement);
    if (r?.status === 'restored') setMsg({ text: RESTORED });
    else if (r?.status === 'none') setMsg({ text: NOTHING_TO_RESTORE });
    else setMsg({ text: r?.message || "We couldn't reach the App Store. Try again later.", alert: r?.status !== 'expired' });
  }

  return (
    <SettingsSection id="pro" title="Mapr Pro">
      <SettingsGroup
        footer={
          <>
            {!native && <p>You can subscribe in the Landmark Hunters iPhone app.</p>}
            {msg &&
              (msg.alert ? (
                <p role="alert">{msg.text}</p>
              ) : (
                <p role="status">{msg.text}</p>
              ))}
          </>
        }
      >
        <ValueRow title="Status" value={status.label} detail={status.detail} />
        {canSubscribe && <ButtonRow title={ended ? 'Subscribe again' : 'Subscribe'} chevron onClick={() => setOpen(true)} />}
        <ButtonRow
          title="Manage subscription"
          onClick={() => {
            Promise.resolve()
              .then(() => manageFn())
              .catch(() => {});
          }}
        />
        {native && <ButtonRow title={busy ? 'Restoring…' : 'Restore purchases'} disabled={busy} onClick={restore} />}
      </SettingsGroup>
      {open && (
        <ProPaywallSheet
          uid={uid}
          onClose={() => setOpen(false)}
          onPurchased={(r) => {
            if (r?.entitlement) setEnt(r.entitlement);
            else setEnt(serverEntitlementCached(uid));
          }}
          paywallProps={paywallProps}
        />
      )}
    </SettingsSection>
  );
}
