import { useEffect, useRef, useState } from 'react';
import CloseButton from '../planBuilder/CloseButton';
import { GoBackRow } from '../GoBack';
import ForwardReason from '../ForwardReason';
import { NO_PRODUCTS_MESSAGE, PRODUCT_IDS, loadProducts, purchase, restorePurchases } from '../../lib/purchases';
import { APP_URL } from '../../lib/itineraryShare';
import '../../screens/OfficialOnboardingFlow.css';
import './Monetization.css';

// Mapr Pro's plans (owner, 2026-12-09), after the trial timeline and the
// reminder ask: three plans as one radio group (Annual picked first), the
// one gold action, Apple's trust line, Restore purchases, Terms and Privacy
// Policy, and the auto-renew line. One screen, no scroll, on an iPhone SE.
//
// The prices are the final fixed words, never the store's displayPrice. The
// store only answers whether the free trial still applies: until it does
// (or when it can't), the trial words show. Nothing is bought until the
// products have loaded: the button loads them once more first, shows the
// store's plain error if they still don't, and if the trial words were
// wrong it fixes them and waits for another tap. Nothing here throws.
//   uid, tripId, tripEndsAt  passed to the purchase (a Trip Pass is per
//                          trip, and Pro until the trip ends)
//   initialProducts        loadProducts' answer when the host already has
//                          it: used instead of loading again (only when it
//                          loaded, ok true), so the trial words never
//                          change under the user
//   onClose()              the X
//   onGoBack()             onboarding's Go Back (2026-12-14), left of the
//                          gold action; off while a purchase or restore runs
//   onPurchased({ plan })  bought ('monthly', 'annual', 'tripPass') or
//                          restored (plan 'restore')
//   lab                    the Test tab: nothing is bought or restored
//   loadProductsFn, purchaseFn, restoreFn   the store (tests pass their own)
//   termsUrl, privacyUrl   the legal pages, opened in a new tab
// The app uses a HashRouter, so the public legal page is /#/legal.
const TERMS_URL = `${APP_URL}/#/legal?section=terms`;
const PRIVACY_URL = `${APP_URL}/#/legal?section=privacy`;

const PLANS = [
  { id: 'monthly', title: 'Monthly', price: '$9.99 a month', trial: true },
  { id: 'annual', title: 'Annual', price: '$59.99 a year', badge: 'SAVE 50%', sub: 'about $1.15 a week', trial: true },
  { id: 'tripPass', title: 'Trip Pass', price: '$4.99 per trip', sub: 'No subscription, just this trip' },
];

const GENERIC_PURCHASE_ERROR = "The purchase didn't go through. You haven't been charged.";
const PENDING = 'Your purchase is pending approval.';
const NOTHING_TO_RESTORE = "We didn't find any purchases to restore.";
const RESTORE_ERROR = "We couldn't reach the App Store. Try again later.";
const LAB_BUY = 'Preview only. Nothing was bought.';
const LAB_RESTORE = 'Preview only.';

// Whether the free trial still applies to a plan, by eligibilityOf's answer
// (null, unknown, shows as eligible).
const eligibleIn = (e, id) => (e ? e[id] === true : true);

// The button and the line under it for the picked plan.
function planAction(plan, eligible) {
  if (plan === 'tripPass') return { button: 'Continue', sub: 'Pay $4.99 for this trip' };
  const price = plan === 'monthly' ? '$9.99 a month' : '$59.99 a year';
  return eligible
    ? { button: 'Try free and subscribe', sub: `Try 7 days free, then ${price}. You can cancel anytime.` }
    : { button: 'Subscribe', sub: `${price}. You can cancel anytime.` };
}

// Per plan, whether the free trial still applies; null when the store
// didn't answer with products.
function eligibilityOf(r) {
  if (!r?.ok) return null;
  const p = r.products || {};
  return {
    monthly: p[PRODUCT_IDS.monthly]?.trialEligible === true,
    annual: p[PRODUCT_IDS.annual]?.trialEligible === true,
  };
}

function Lock() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7.5" rx="1.6" fill="currentColor" />
      <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export default function PaywallScreen({
  uid,
  tripId,
  tripEndsAt = null,
  initialProducts = null,
  onClose,
  onGoBack = null,
  onPurchased,
  lab = false,
  loadProductsFn = loadProducts,
  purchaseFn = purchase,
  restoreFn = restorePurchases,
  termsUrl = TERMS_URL,
  privacyUrl = PRIVACY_URL,
}) {
  const [plan, setPlan] = useState('annual');
  // null until the store answers with products: shown as eligible.
  const [trialEligible, setTrialEligible] = useState(() => eligibilityOf(initialProducts));
  const [busy, setBusy] = useState(false);
  // { text, alert }: the one plain line under the button.
  const [msg, setMsg] = useState(null);
  const mounted = useRef(true);
  const rowRefs = useRef({});
  const hasInitial = initialProducts?.ok === true;
  // The latest loadProducts answer: nothing is bought until one is ok.
  const lastLoad = useRef(hasInitial ? initialProducts : null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (lab || hasInitial) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => loadProductsFn())
      .then((r) => {
        if (!live) return;
        if (!lastLoad.current?.ok) lastLoad.current = r;
        const e = eligibilityOf(r);
        if (e) setTrialEligible(e);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [lab, hasInitial, loadProductsFn]);

  const eligible = (id) => eligibleIn(trialEligible, id);
  const action = planAction(plan, eligible(plan));

  function pick(id) {
    setPlan(id);
    setMsg(null);
  }

  // Arrow keys move the pick, like any radio group.
  function onKey(e) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = PLANS.findIndex((p) => p.id === plan);
    const next = PLANS[(i + step + PLANS.length) % PLANS.length].id;
    pick(next);
    rowRefs.current[next]?.focus();
  }

  async function buy() {
    if (busy) return;
    if (lab) {
      setMsg({ text: LAB_BUY });
      return;
    }
    setBusy(true);
    setMsg(null);
    if (lastLoad.current?.ok !== true) {
      let loaded;
      try {
        loaded = await loadProductsFn();
      } catch {
        loaded = null;
      }
      if (!mounted.current) return;
      if (loaded?.ok !== true) {
        setBusy(false);
        setMsg({ text: loaded?.error || NO_PRODUCTS_MESSAGE, alert: true });
        return;
      }
      lastLoad.current = loaded;
      const e = eligibilityOf(loaded);
      setTrialEligible(e);
      // The words on the button were wrong: show the right ones, and buy
      // only on the next tap.
      if (planAction(plan, eligibleIn(e, plan)).button !== action.button) {
        setBusy(false);
        return;
      }
    }
    let r;
    try {
      r = await purchaseFn(PRODUCT_IDS[plan], { uid, tripId, tripEndsAt });
    } catch {
      r = { status: 'error', message: GENERIC_PURCHASE_ERROR };
    }
    if (!mounted.current) return;
    setBusy(false);
    if (r?.status === 'purchased') onPurchased?.({ plan });
    else if (r?.status === 'cancelled') return;
    else if (r?.status === 'pending') setMsg({ text: PENDING });
    else setMsg({ text: r?.message || GENERIC_PURCHASE_ERROR, alert: true });
  }

  async function restore() {
    if (busy) return;
    if (lab) {
      setMsg({ text: LAB_RESTORE });
      return;
    }
    setBusy(true);
    setMsg(null);
    let r;
    try {
      r = await restoreFn(uid);
    } catch {
      r = { status: 'error', message: RESTORE_ERROR };
    }
    if (!mounted.current) return;
    setBusy(false);
    if (r?.status === 'restored') onPurchased?.({ plan: 'restore' });
    else if (r?.status === 'none') setMsg({ text: NOTHING_TO_RESTORE });
    else setMsg({ text: r?.message || RESTORE_ERROR, alert: true });
  }

  return (
    <div className="oof oof-fit mz mz-paywall">
      <div className="oof-top">
        <CloseButton onClick={() => onClose?.()} />
      </div>
      <h1 className="oof-title mz-in">
        Unlock <span className="mz-mapr">Mapr</span> Pro
      </h1>
      <div className="mz-plans mz-in" role="radiogroup" aria-label="Plans" onKeyDown={onKey}>
        {PLANS.map((p) => {
          const on = plan === p.id;
          return (
            <button
              key={p.id}
              ref={(n) => {
                rowRefs.current[p.id] = n;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              className="mz-plan"
              data-plan={p.id}
              onClick={() => pick(p.id)}
            >
              <span className="mz-plan-l">
                <span className="mz-plan-title">
                  {p.title}
                  {p.badge && <span className="mz-badge">{p.badge}</span>}
                </span>
                {p.sub && <span className="mz-plan-sub">{p.sub}</span>}
              </span>
              <span className="mz-plan-r">
                <span className="mz-plan-price">{p.price}</span>
                {p.trial && eligible(p.id) && <span className="mz-plan-trial">7 days free</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mz-pay">
        <p className="mz-subtext">{action.sub}</p>
        <ForwardReason id="mz-pay-why">{busy ? 'Talking to the App Store…' : ''}</ForwardReason>
        <GoBackRow onBack={onGoBack} disabled={busy}>
          <button type="button" className="oof-primary" disabled={busy} aria-busy={busy || undefined} aria-describedby={busy ? 'mz-pay-why' : undefined} onClick={buy}>
            {action.button}
          </button>
        </GoBackRow>
        {msg &&
          (msg.alert ? (
            <p className="mz-msg" role="alert">
              {msg.text}
            </p>
          ) : (
            <p className="mz-msg" role="status">
              {msg.text}
            </p>
          ))}
        <p className="mz-trust">
          <Lock />
          Secured by Apple
        </p>
        <p className="mz-renew">Your subscription renews automatically. Cancel anytime in Settings.</p>
        <div className="mz-links">
          <button type="button" className="mz-link" disabled={busy} onClick={restore}>
            Restore purchases
          </button>
          <a className="mz-link" href={termsUrl} target="_blank" rel="noopener noreferrer">
            Terms
          </a>
          <a className="mz-link" href={privacyUrl} target="_blank" rel="noopener noreferrer">
            Privacy Policy
          </a>
        </div>
      </div>
    </div>
  );
}
