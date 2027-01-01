import { useCallback, useEffect, useRef, useState } from 'react';
import CloseButton from '../planBuilder/CloseButton';
import { GoBackRow } from '../GoBack';
import ForwardReason from '../ForwardReason';
import { PRODUCT_IDS, loadProducts, purchase, restorePurchases } from '../../lib/purchases';
import { PRO_FEATURES } from '../../lib/proFeatures';
import { annualEquivalent, billedEvery, perPeriod, trialWords } from '../../lib/storePrices';
import { APP_URL } from '../../lib/itineraryShare';
import '../../screens/OfficialOnboardingFlow.css';
import './Monetization.css';

// Mapr Pro's plans (owner, 2026-12-09; store prices 2026-12-31): what Pro
// adds (proFeatures.js, nothing more), the plans as one radio group (Annual
// picked first), the one gold action, Apple's trust line, Restore
// purchases, Terms and Privacy Policy, and the auto-renew line. One screen,
// no scroll, on an iPhone SE. Onboarding, Settings and the Mapr tab all open
// this same screen.
//
// Every price is the App Store's own displayPrice and period (purchases
// loadProducts), never a typed-in one. Until the products load nothing can
// be bought; if they don't load, the screen says subscriptions aren't
// available, with Try again, instead of showing prices. The free trial words
// show only when the store confirms the trial applies (trialEligible true).
// The yearly plan's billed amount is its main line; about-a-month is
// secondary. A Trip Pass shows only with a trip, its scope, end and "doesn't
// renew" in one line. Nothing here throws.
//   uid, tripId, tripEndsAt  passed to the purchase (a Trip Pass is per
//                          trip, and Pro until the trip ends)
//   initialProducts        loadProducts' answer when the host already has
//                          it: used instead of loading again (only when it
//                          loaded, ok true), so the words never change
//                          under the user
//   onClose()              the X
//   onGoBack()             onboarding's Go Back (2026-12-14), left of the
//                          gold action; off while a purchase or restore runs
//   onPurchased({ plan, entitlement })  bought ('monthly', 'annual',
//                          'tripPass') or restored (plan 'restore');
//                          entitlement is the server's answer when it came
//   lab                    the Test tab: nothing is bought or restored
//   loadProductsFn, purchaseFn, restoreFn   the store (tests pass their own)
//   termsUrl, privacyUrl   the legal pages, opened in a new tab
// The app uses a HashRouter, so the public legal page is /#/legal.
const TERMS_URL = `${APP_URL}/#/legal?section=terms`;
const PRIVACY_URL = `${APP_URL}/#/legal?section=privacy`;

export const UNAVAILABLE_MESSAGE = "Subscriptions aren't available right now.";
const GENERIC_PURCHASE_ERROR = "The purchase didn't go through. You haven't been charged.";
const PENDING = 'Your purchase is pending approval.';
const NOTHING_TO_RESTORE = "We didn't find any purchases to restore.";
const RESTORE_ERROR = "We couldn't reach the App Store. Try again later.";
const LAB_BUY = 'Preview only. Nothing was bought.';
const LAB_RESTORE = 'Preview only.';
export const TRIP_PASS_LINE = "Pro for this trip only, until its last stop ends. One payment, it doesn't renew.";

const TITLES = { monthly: 'Monthly', annual: 'Annual', tripPass: 'Trip Pass' };

// The plans the store answered with, in order; a Trip Pass only with a trip.
function plansFrom(load, tripId) {
  if (load?.ok !== true) return [];
  // A product with no store price is as good as missing.
  const priced = (x) => (x && typeof x.displayPrice === 'string' && x.displayPrice ? x : null);
  const p = load.products || {};
  const monthly = priced(p[PRODUCT_IDS.monthly]);
  const annual = priced(p[PRODUCT_IDS.annual]);
  const pass = priced(p[PRODUCT_IDS.tripPass]);
  const out = [];
  if (monthly) {
    out.push({ id: 'monthly', product: monthly, price: `${monthly.displayPrice} ${perPeriod(monthly.period, 'month')}`, sub: null });
  }
  if (annual) {
    out.push({ id: 'annual', product: annual, price: `${annual.displayPrice} ${billedEvery(annual.period, 'year')}`, sub: annualEquivalent(annual, monthly) });
  }
  if (pass && tripId) out.push({ id: 'tripPass', product: pass, price: `${pass.displayPrice} once`, sub: TRIP_PASS_LINE });
  return out;
}

// The free trial applies to this plan only when the store says so.
const trialFor = (plan) => (plan && plan.id !== 'tripPass' && plan.product?.trialEligible === true ? trialWords(plan.product.trialPeriod) || 'Free trial' : null);

// The button and the line under it for the picked plan.
function planAction(plan) {
  if (!plan) return { button: 'Subscribe', sub: '' };
  if (plan.id === 'tripPass') return { button: 'Buy Trip Pass', sub: `Pay ${plan.product.displayPrice} once for this trip.` };
  const price = plan.id === 'annual' ? `${plan.product.displayPrice} ${billedEvery(plan.product.period, 'year')}` : `${plan.product.displayPrice} ${perPeriod(plan.product.period, 'month')}`;
  const trial = trialFor(plan);
  return trial
    ? { button: 'Try free and subscribe', sub: `${trial[0].toUpperCase()}${trial.slice(1)}, then ${price}. Cancel anytime.` }
    : { button: 'Subscribe', sub: `${price}. Cancel anytime.` };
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
  const hasInitial = initialProducts?.ok === true;
  // { status: 'loading' | 'ready' | 'unavailable', result }
  const [load, setLoad] = useState(() => (hasInitial ? { status: 'ready', result: initialProducts } : { status: 'loading', result: null }));
  const plans = plansFrom(load.result, tripId);
  const subs = plans.filter((p) => p.id !== 'tripPass');
  const ready = load.status === 'ready' && subs.length > 0;
  const unavailable = load.status === 'unavailable' || (load.status === 'ready' && subs.length === 0);
  const [planId, setPlanId] = useState('annual');
  const plan = plans.find((p) => p.id === planId) || plans.find((p) => p.id === 'annual') || plans[0] || null;
  const [busy, setBusy] = useState(false);
  // { text, alert }: the one plain line under the button.
  const [msg, setMsg] = useState(null);
  const mounted = useRef(true);
  const rowRefs = useRef({});

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Asks the store; the state is already 'loading' (first render, or Try
  // again sets it).
  const fetchProducts = useCallback(() => {
    return Promise.resolve()
      .then(() => loadProductsFn())
      .catch(() => null)
      .then((r) => {
        if (!mounted.current) return;
        setLoad(r?.ok === true ? { status: 'ready', result: r } : { status: 'unavailable', result: null });
      });
  }, [loadProductsFn]);

  useEffect(() => {
    if (hasInitial) return;
    fetchProducts();
  }, [hasInitial, fetchProducts]);

  const action = planAction(plan);

  function pick(id) {
    setPlanId(id);
    setMsg(null);
  }

  // Arrow keys move the pick, like any radio group.
  function onKey(e) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step || !plans.length) return;
    e.preventDefault();
    const i = Math.max(0, plans.findIndex((p) => p.id === plan?.id));
    const next = plans[(i + step + plans.length) % plans.length].id;
    pick(next);
    rowRefs.current[next]?.focus();
  }

  async function buy() {
    if (busy || !ready || !plan) return;
    if (lab) {
      setMsg({ text: LAB_BUY });
      return;
    }
    setBusy(true);
    setMsg(null);
    let r;
    try {
      r = await purchaseFn(PRODUCT_IDS[plan.id], { uid, tripId, tripEndsAt });
    } catch {
      r = { status: 'error', message: GENERIC_PURCHASE_ERROR };
    }
    if (!mounted.current) return;
    setBusy(false);
    if (r?.status === 'purchased') onPurchased?.({ plan: plan.id, entitlement: r.entitlement || null });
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
    if (r?.status === 'restored') onPurchased?.({ plan: 'restore', entitlement: r.entitlement || null });
    else if (r?.status === 'none') setMsg({ text: NOTHING_TO_RESTORE });
    else if (r?.status === 'expired') setMsg({ text: r.message });
    else setMsg({ text: r?.message || RESTORE_ERROR, alert: true });
  }

  const why = busy ? 'Talking to the App Store…' : load.status === 'loading' ? 'Getting prices from the App Store…' : '';

  return (
    <div className="oof oof-fit mz mz-paywall">
      <div className="oof-top">
        <CloseButton onClick={() => onClose?.()} />
      </div>
      <h1 className="oof-title mz-in">
        Unlock <span className="mz-mapr">Mapr</span> Pro
      </h1>
      <ul className="mz-features mz-in" aria-label="What Pro adds">
        {PRO_FEATURES.map((f) => (
          <li key={f.id} className="mz-feature">
            <span className="mz-feature-title">{f.title}</span>
            <span className="mz-feature-detail">{f.detail}</span>
          </li>
        ))}
      </ul>
      {ready && (
        <div className="mz-plans mz-in" role="radiogroup" aria-label="Plans" onKeyDown={onKey}>
          {plans.map((p) => {
            const on = plan?.id === p.id;
            const trial = trialFor(p);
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
                  <span className="mz-plan-title">{TITLES[p.id]}</span>
                  <span className="mz-plan-price">{p.price}</span>
                  {p.sub && <span className="mz-plan-sub">{p.sub}</span>}
                </span>
                {trial && (
                  <span className="mz-plan-r">
                    <span className="mz-plan-trial">{trial}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {unavailable && (
        <div className="mz-unavailable mz-in" role="status">
          <p className="mz-unavailable-text" id="mz-pay-unavailable">
            {UNAVAILABLE_MESSAGE}
          </p>
          <button
            type="button"
            className="oof-secondary mz-retry"
            disabled={busy}
            onClick={() => {
              setLoad({ status: 'loading', result: null });
              fetchProducts();
            }}
          >
            Try again
          </button>
        </div>
      )}
      <div className="mz-pay">
        {ready && <p className="mz-subtext">{action.sub}</p>}
        <ForwardReason id="mz-pay-why">{why}</ForwardReason>
        <GoBackRow onBack={onGoBack} disabled={busy}>
          <button
            type="button"
            className="oof-primary"
            disabled={busy || !ready}
            aria-busy={busy || undefined}
            aria-describedby={unavailable && !busy ? 'mz-pay-unavailable' : why ? 'mz-pay-why' : undefined}
            onClick={buy}
          >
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
        <p className="mz-renew">Monthly and Annual renew automatically until you cancel. Cancel anytime in your iPhone's Settings.</p>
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
