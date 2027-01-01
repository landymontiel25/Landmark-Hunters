// @vitest-environment jsdom
// Mapr Pro's plans (2026-12-09; store prices 2026-12-31): the App Store's
// own prices and periods (never typed-in ones), Annual picked first with its
// billed-yearly amount first, the trial words only when the store confirms
// them, the Trip Pass line, a clear unavailable state with Try again when
// the products don't load, purchase and restore outcomes as plain lines, and
// nothing bought or restored in the lab.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const IDS = vi.hoisted(() => ({
  monthly: 'com.landmarkhunters.app.pro.monthly',
  annual: 'com.landmarkhunters.app.pro.annual',
  tripPass: 'com.landmarkhunters.app.trippass',
}));
// The real store is never reached: every test passes its own.
vi.mock('../../lib/purchases', () => ({
  PRODUCT_IDS: IDS,
  loadProducts: vi.fn(async () => ({ ok: false, products: {} })),
  purchase: vi.fn(async () => ({ status: 'error', message: 'real store' })),
  restorePurchases: vi.fn(async () => ({ status: 'error', message: 'real store' })),
}));

// Store answers in a made-up currency amount, so nothing here can pass by
// matching an old typed-in price.
const product = (displayPrice, price, unit, trialEligible, extra = {}) => ({
  displayPrice,
  type: 'autoRenewable',
  trialEligible,
  price,
  currencyCode: 'USD',
  period: { unit, value: 1 },
  trialPeriod: trialEligible ? { unit: 'week', value: 1 } : null,
  ...extra,
});
const PASS = { displayPrice: '$3.33', type: 'consumable', trialEligible: false, price: 3.33, currencyCode: 'USD', period: null, trialPeriod: null };
const ELIGIBLE = {
  ok: true,
  products: {
    [IDS.monthly]: product('$7.00', 7, 'month', true),
    [IDS.annual]: product('$42.00', 42, 'year', true),
    [IDS.tripPass]: PASS,
  },
};
const NOT_ELIGIBLE = {
  ok: true,
  products: {
    [IDS.monthly]: product('$7.00', 7, 'month', false),
    [IDS.annual]: product('$42.00', 42, 'year', false),
    [IDS.tripPass]: PASS,
  },
};
const UNKNOWN = {
  ok: true,
  products: {
    [IDS.monthly]: product('$7.00', 7, 'month', undefined),
    [IDS.annual]: product('$42.00', 42, 'year', undefined),
  },
};

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  vi.clearAllMocks();
});

async function render(props = {}) {
  const { default: PaywallScreen } = await import('./PaywallScreen.jsx');
  const all = {
    uid: 'me',
    tripId: 'trip-1',
    onClose: vi.fn(),
    onPurchased: vi.fn(),
    loadProductsFn: vi.fn(async () => ELIGIBLE),
    purchaseFn: vi.fn(async () => ({ status: 'purchased' })),
    restoreFn: vi.fn(async () => ({ status: 'restored' })),
    ...props,
  };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<PaywallScreen {...all} />));
  await act(async () => {});
  return { el: container, ...all };
}
const row = (plan) => container.querySelector(`[role="radio"][data-plan="${plan}"]`);
const primary = () => container.querySelector('.oof-primary');
const subtext = () => container.querySelector('.mz-subtext').textContent;
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent === text);
const click = (node) => act(async () => node.click());

describe('PaywallScreen', () => {
  it("shows the store's prices, Annual picked with its yearly amount first, what Pro adds, and the fine print", async () => {
    const { el } = await render();
    expect(el.querySelector('h1').textContent).toBe('Unlock Mapr Pro');
    expect(el.querySelector('h1 .mz-mapr').textContent).toBe('Mapr');
    expect([...el.querySelectorAll('.mz-feature')].map((f) => f.textContent)).toEqual(['Unlimited offline check-insFree accounts get 5 a day.']);
    const radios = [...el.querySelectorAll('[role="radiogroup"] [role="radio"]')];
    expect(radios.map((r) => r.dataset.plan)).toEqual(['monthly', 'annual', 'tripPass']);
    expect(radios.map((r) => r.querySelector('.mz-plan-title').textContent)).toEqual(['Monthly', 'Annual', 'Trip Pass']);
    expect(row('annual').getAttribute('aria-checked')).toBe('true');

    expect(row('monthly').querySelector('.mz-plan-price').textContent).toBe('$7.00 a month');
    expect(row('monthly').querySelector('.mz-plan-trial').textContent).toBe('7 days free');
    expect(row('annual').querySelector('.mz-plan-price').textContent).toBe('$42.00 billed yearly');
    // The per-month figure and the saving are worked out from the store's
    // own prices, and come second.
    expect(row('annual').querySelector('.mz-plan-sub').textContent).toBe('About $3.50 a month, 50% less than monthly');
    const annualText = [...row('annual').querySelectorAll('.mz-plan-l > span')].map((s) => s.className);
    expect(annualText).toEqual(['mz-plan-title', 'mz-plan-price', 'mz-plan-sub']);
    expect(row('tripPass').querySelector('.mz-plan-price').textContent).toBe('$3.33 once');
    expect(row('tripPass').querySelector('.mz-plan-trial')).toBeNull();
    expect(el.querySelector('.mz-badge')).toBeNull();
    expect(el.textContent).not.toMatch(/SAVE|9\.99|59\.99|4\.99|1\.15/);

    expect(primary().textContent).toBe('Try free and subscribe');
    expect(primary().disabled).toBe(false);
    expect(subtext()).toBe('7 days free, then $42.00 billed yearly. Cancel anytime.');
    expect(el.querySelector('.mz-trust').textContent).toBe('Secured by Apple');
    expect(el.querySelector('.mz-renew').textContent).toBe("Monthly and Annual renew automatically until you cancel. Cancel anytime in your iPhone's Settings.");
    expect(button('Restore purchases')).toBeTruthy();
    const links = [...el.querySelectorAll('a.mz-link')];
    expect(links.map((a) => a.textContent)).toEqual(['Terms', 'Privacy Policy']);
    expect(links[0].getAttribute('href')).toBe('https://landmarkhunters.com/#/legal?section=terms');
    expect(links[1].getAttribute('href')).toBe('https://landmarkhunters.com/#/legal?section=privacy');
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  it('the Trip Pass line says its scope, its end and that it does not renew, in one line', async () => {
    await render();
    expect(row('tripPass').querySelector('.mz-plan-sub').textContent).toBe("Pro for this trip only, until its last stop ends. One payment, it doesn't renew.");
    await click(row('tripPass'));
    expect(primary().textContent).toBe('Buy Trip Pass');
    expect(subtext()).toBe('Pay $3.33 once for this trip.');
  });

  it('no trip (Settings, the Mapr tab): no Trip Pass', async () => {
    const { el } = await render({ tripId: null });
    expect([...el.querySelectorAll('[role="radio"]')].map((r) => r.dataset.plan)).toEqual(['monthly', 'annual']);
  });

  it('draws no dash and none of the old names or promises', async () => {
    const { el } = await render();
    expect(el.textContent).not.toMatch(/[\u2014\u2013]/);
    expect(el.textContent).not.toMatch(/Travel Personality|Taste Profile|plans your whole day|remembers what you like/);
  });

  it('takes termsUrl and privacyUrl from the host', async () => {
    const { el } = await render({ termsUrl: '/t', privacyUrl: '/p' });
    expect([...el.querySelectorAll('a.mz-link')].map((a) => a.getAttribute('href'))).toEqual(['/t', '/p']);
  });

  it('each plan sets the button and the line under it', async () => {
    await render();
    await click(row('monthly'));
    expect(primary().textContent).toBe('Try free and subscribe');
    expect(subtext()).toBe('7 days free, then $7.00 a month. Cancel anytime.');
    await click(row('annual'));
    expect(subtext()).toBe('7 days free, then $42.00 billed yearly. Cancel anytime.');
  });

  it('arrow keys move the pick through the plans, wrapping round', async () => {
    await render();
    const group = container.querySelector('[role="radiogroup"]');
    const key = (k) => act(async () => group.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
    await key('ArrowDown');
    expect(row('tripPass').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(row('tripPass'));
    await key('ArrowDown');
    expect(row('monthly').getAttribute('aria-checked')).toBe('true');
    await key('ArrowUp');
    expect(row('tripPass').getAttribute('aria-checked')).toBe('true');
  });

  it('no trial left: no trial words, and Subscribe', async () => {
    const { el } = await render({ loadProductsFn: vi.fn(async () => NOT_ELIGIBLE) });
    expect(el.querySelector('.mz-plan-trial')).toBeNull();
    expect(primary().textContent).toBe('Subscribe');
    expect(subtext()).toBe('$42.00 billed yearly. Cancel anytime.');
    expect(el.textContent).not.toMatch(/days free|free trial|try free/i);
  });

  it("the trial words only when the store confirms them: an unknown answer shows none", async () => {
    const { el } = await render({ loadProductsFn: vi.fn(async () => UNKNOWN) });
    expect(el.querySelector('.mz-plan-trial')).toBeNull();
    expect(primary().textContent).toBe('Subscribe');
    expect(el.textContent).not.toMatch(/days free|free trial/i);
  });

  it("an older build with no period or plain price: the store's price, no per-month line", async () => {
    const loadProductsFn = vi.fn(async () => ({
      ok: true,
      products: { [IDS.annual]: { displayPrice: '£40', type: 'autoRenewable', trialEligible: false } },
    }));
    const { el } = await render({ loadProductsFn });
    expect(row('annual').querySelector('.mz-plan-price').textContent).toBe('£40 billed yearly');
    expect(row('annual').querySelector('.mz-plan-sub')).toBeNull();
    expect(el.querySelectorAll('[role="radio"]')).toHaveLength(1);
  });

  it("products that don't load: \"Subscriptions aren't available right now\" with Try again, no prices, and nothing can be bought", async () => {
    for (const fail of [async () => ({ ok: false, products: {} }), async () => Promise.reject(new Error('x')), async () => ({ ok: true, products: { [IDS.tripPass]: PASS } })]) {
      const loadProductsFn = vi.fn(fail);
      const { el, purchaseFn } = await render({ loadProductsFn });
      expect(el.querySelector('.mz-unavailable').textContent).toContain("Subscriptions aren't available right now.");
      expect(el.querySelector('[role="radiogroup"]')).toBeNull();
      expect(el.querySelector('.mz-subtext')).toBeNull();
      expect(el.textContent).not.toMatch(/\$|days free|try free/i);
      expect(primary().disabled).toBe(true);
      expect(primary().getAttribute('aria-describedby')).toBe('mz-pay-unavailable');
      await click(primary());
      expect(purchaseFn).not.toHaveBeenCalled();
      // Terms, Privacy and Restore stay.
      expect(button('Restore purchases')).toBeTruthy();
      expect(el.querySelectorAll('a.mz-link')).toHaveLength(2);
      act(() => root.unmount());
      root = null;
      container.remove();
    }
  });

  it('Try again loads once more and shows the plans when the store answers', async () => {
    const loadProductsFn = vi.fn(async () => ({ ok: false, products: {} }));
    const { el } = await render({ loadProductsFn });
    loadProductsFn.mockImplementationOnce(async () => ELIGIBLE);
    await click(button('Try again'));
    await act(async () => {});
    expect(loadProductsFn).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.mz-unavailable')).toBeNull();
    expect(row('annual').querySelector('.mz-plan-price').textContent).toBe('$42.00 billed yearly');
    expect(primary().disabled).toBe(false);
  });

  it('while loading: the button is off and says why', async () => {
    let answer;
    const loadProductsFn = vi.fn(() => new Promise((r) => (answer = r)));
    const { el } = await render({ loadProductsFn });
    expect(primary().disabled).toBe(true);
    expect(el.querySelector('#mz-pay-why').textContent).toBe('Getting prices from the App Store…');
    await act(async () => answer(ELIGIBLE));
    expect(primary().disabled).toBe(false);
  });

  it('bought: onPurchased with the plan and the server entitlement; the product id and the trip go to the store', async () => {
    const entitlement = { pro: true, state: 'active' };
    const purchaseFn = vi.fn(async () => ({ status: 'purchased', verified: true, entitlement }));
    const { onPurchased } = await render({ purchaseFn, tripEndsAt: 123 });
    await click(primary());
    expect(purchaseFn).toHaveBeenCalledWith(IDS.annual, { uid: 'me', tripId: 'trip-1', tripEndsAt: 123 });
    expect(onPurchased).toHaveBeenCalledWith({ plan: 'annual', entitlement });
    await click(row('tripPass'));
    await click(primary());
    expect(purchaseFn).toHaveBeenLastCalledWith(IDS.tripPass, { uid: 'me', tripId: 'trip-1', tripEndsAt: 123 });
  });

  it('initialProducts from the host: used from the first frame, without loading again', async () => {
    const { el, loadProductsFn } = await render({ initialProducts: NOT_ELIGIBLE });
    expect(loadProductsFn).not.toHaveBeenCalled();
    expect(primary().textContent).toBe('Subscribe');
    expect(el.querySelector('.mz-plan-trial')).toBeNull();
  });

  it("initialProducts that didn't load: loads again on mount", async () => {
    const { loadProductsFn } = await render({ initialProducts: { ok: false, products: {} } });
    expect(loadProductsFn).toHaveBeenCalledTimes(1);
  });

  it('waits with the button off, then cancelled clears quietly', async () => {
    let answer;
    const purchaseFn = vi.fn(() => new Promise((r) => (answer = r)));
    const { onPurchased } = await render({ purchaseFn });
    await click(primary());
    expect(primary().disabled).toBe(true);
    await act(async () => answer({ status: 'cancelled' }));
    expect(primary().disabled).toBe(false);
    expect(container.querySelector('.mz-msg')).toBeNull();
    expect(onPurchased).not.toHaveBeenCalled();
  });

  it('pending and a thrown purchase show plain lines', async () => {
    const purchaseFn = vi.fn(async () => ({ status: 'pending' }));
    const { onPurchased } = await render({ purchaseFn });
    await click(primary());
    expect(container.querySelector('.mz-msg[role="status"]').textContent).toBe('Your purchase is pending approval.');
    purchaseFn.mockImplementationOnce(async () => {
      throw new Error('boom');
    });
    await click(primary());
    expect(container.querySelector('[role="alert"]').textContent).toBe("The purchase didn't go through. You haven't been charged.");
    expect(onPurchased).not.toHaveBeenCalled();
  });

  it('Restore purchases: restored, none, expired and error', async () => {
    const restoreFn = vi.fn(async () => ({ status: 'restored', entitlement: { pro: true } }));
    const { onPurchased } = await render({ restoreFn });
    await click(button('Restore purchases'));
    expect(restoreFn).toHaveBeenCalledWith('me');
    expect(onPurchased).toHaveBeenCalledWith({ plan: 'restore', entitlement: { pro: true } });

    restoreFn.mockImplementationOnce(async () => ({ status: 'none' }));
    await click(button('Restore purchases'));
    expect(container.querySelector('.mz-msg[role="status"]').textContent).toBe("We didn't find any purchases to restore.");

    restoreFn.mockImplementationOnce(async () => ({ status: 'expired', message: 'Your Mapr Pro subscription has ended. You can subscribe again any time.' }));
    await click(button('Restore purchases'));
    expect(container.querySelector('.mz-msg[role="status"]').textContent).toBe('Your Mapr Pro subscription has ended. You can subscribe again any time.');

    restoreFn.mockImplementationOnce(async () => ({ status: 'error', message: "We couldn't reach the App Store. Try again later." }));
    await click(button('Restore purchases'));
    expect(container.querySelector('[role="alert"]').textContent).toBe("We couldn't reach the App Store. Try again later.");
    expect(onPurchased).toHaveBeenCalledTimes(1);
  });

  it('the lab buys and restores nothing', async () => {
    const { el, purchaseFn, restoreFn, onPurchased } = await render({ lab: true });
    expect(primary().textContent).toBe('Try free and subscribe');
    expect(el.querySelectorAll('.mz-plan-trial')).toHaveLength(2);
    await click(primary());
    expect(el.querySelector('.mz-msg[role="status"]').textContent).toBe('Preview only. Nothing was bought.');
    await click(button('Restore purchases'));
    expect(el.querySelector('.mz-msg[role="status"]').textContent).toBe('Preview only.');
    const real = await import('../../lib/purchases');
    expect(purchaseFn).not.toHaveBeenCalled();
    expect(restoreFn).not.toHaveBeenCalled();
    expect(real.purchase).not.toHaveBeenCalled();
    expect(real.restorePurchases).not.toHaveBeenCalled();
    expect(onPurchased).not.toHaveBeenCalled();
  });

  it('the X closes', async () => {
    const { onClose } = await render();
    await click(container.querySelector('button[aria-label="Close"]'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
