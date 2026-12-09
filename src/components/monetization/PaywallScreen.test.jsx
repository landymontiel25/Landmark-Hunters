// @vitest-environment jsdom
// Mapr Pro's plans (2026-12-09): the three plans with their fixed prices,
// Annual picked first, the button and the line under it for each plan, the
// trial words when the store can't say, nothing bought until the products
// load, purchase and restore outcomes as plain lines, and nothing bought or
// restored in the lab.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const NO_PRODUCTS = vi.hoisted(() => "Mapr Pro isn't available right now. Try again later.");
const IDS = vi.hoisted(() => ({
  monthly: 'com.landmarkhunters.app.pro.monthly',
  annual: 'com.landmarkhunters.app.pro.annual',
  tripPass: 'com.landmarkhunters.app.trippass',
}));
// The real store is never reached: every test passes its own.
vi.mock('../../lib/purchases', () => ({
  PRODUCT_IDS: IDS,
  NO_PRODUCTS_MESSAGE: NO_PRODUCTS,
  loadProducts: vi.fn(async () => ({ ok: false, products: {} })),
  purchase: vi.fn(async () => ({ status: 'error', message: 'real store' })),
  restorePurchases: vi.fn(async () => ({ status: 'error', message: 'real store' })),
}));

const ELIGIBLE = {
  ok: true,
  products: {
    [IDS.monthly]: { displayPrice: '$1', type: 'autoRenewable', trialEligible: true },
    [IDS.annual]: { displayPrice: '$1', type: 'autoRenewable', trialEligible: true },
  },
};
const NOT_ELIGIBLE = {
  ok: true,
  products: {
    [IDS.monthly]: { displayPrice: '$1', type: 'autoRenewable', trialEligible: false },
    [IDS.annual]: { displayPrice: '$1', type: 'autoRenewable', trialEligible: false },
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
  it('shows the plans, Annual picked, with the fixed prices and the fine print', async () => {
    const { el } = await render();
    expect(el.querySelector('h1').textContent).toBe('Unlock Mapr Pro');
    expect(el.querySelector('h1 .mz-mapr').textContent).toBe('Mapr');
    const group = el.querySelector('[role="radiogroup"]');
    const radios = [...group.querySelectorAll('[role="radio"]')];
    expect(radios.map((r) => r.dataset.plan)).toEqual(['monthly', 'annual', 'tripPass']);
    expect(radios.map((r) => r.querySelector('.mz-plan-title').firstChild.textContent)).toEqual(['Monthly', 'Annual', 'Trip Pass']);
    expect(row('annual').getAttribute('aria-checked')).toBe('true');
    for (const p of ['monthly', 'tripPass']) expect(row(p).getAttribute('aria-checked')).toBe('false');

    expect(row('monthly').querySelector('.mz-plan-title').textContent).toBe('Monthly');
    expect(row('monthly').querySelector('.mz-plan-price').textContent).toBe('$9.99 a month');
    expect(row('monthly').querySelector('.mz-plan-trial').textContent).toBe('7 days free');
    expect(row('annual').querySelector('.mz-plan-title').textContent).toBe('AnnualSAVE 50%');
    expect(row('annual').querySelector('.mz-badge').textContent).toBe('SAVE 50%');
    expect(row('annual').querySelector('.mz-plan-price').textContent).toBe('$59.99 a year');
    expect(row('annual').querySelector('.mz-plan-sub').textContent).toBe('about $1.15 a week');
    expect(row('annual').querySelector('.mz-plan-trial').textContent).toBe('7 days free');
    expect(row('tripPass').querySelector('.mz-plan-title').textContent).toBe('Trip Pass');
    expect(row('tripPass').querySelector('.mz-plan-price').textContent).toBe('$4.99 per trip');
    expect(row('tripPass').querySelector('.mz-plan-sub').textContent).toBe('No subscription, just this trip');
    expect(row('tripPass').querySelector('.mz-plan-trial')).toBeNull();

    expect(primary().textContent).toBe('Try free and subscribe');
    expect(subtext()).toBe('Try 7 days free, then $59.99 a year. You can cancel anytime.');
    expect(el.querySelector('.mz-trust').textContent).toBe('Secured by Apple');
    expect(el.querySelector('.mz-trust svg')).toBeTruthy();
    expect(el.querySelector('.mz-renew').textContent).toBe('Your subscription renews automatically. Cancel anytime in Settings.');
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

  it('draws no dash and none of the old names', async () => {
    const { el } = await render();
    expect(el.textContent).not.toMatch(/[\u2014\u2013]/);
    expect(el.textContent).not.toMatch(/Travel Personality|Taste Profile/);
  });

  it('takes termsUrl and privacyUrl from the host', async () => {
    const { el } = await render({ termsUrl: '/t', privacyUrl: '/p' });
    const links = [...el.querySelectorAll('a.mz-link')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/t', '/p']);
  });

  it('each plan sets the button and the line under it', async () => {
    await render();
    const cases = [
      ['monthly', 'Try free and subscribe', 'Try 7 days free, then $9.99 a month. You can cancel anytime.'],
      ['tripPass', 'Continue', 'Pay $4.99 for this trip'],
      ['annual', 'Try free and subscribe', 'Try 7 days free, then $59.99 a year. You can cancel anytime.'],
    ];
    for (const [plan, label, line] of cases) {
      await click(row(plan));
      expect(row(plan).getAttribute('aria-checked')).toBe('true');
      expect(container.querySelectorAll('[aria-checked="true"]')).toHaveLength(1);
      expect(primary().textContent).toBe(label);
      expect(subtext()).toBe(line);
    }
  });

  it('arrow keys move the pick through the three plans, wrapping round', async () => {
    await render();
    const group = container.querySelector('[role="radiogroup"]');
    const key = (k) => act(async () => group.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })));
    const picked = () => container.querySelector('[aria-checked="true"]').dataset.plan;
    for (const want of ['tripPass', 'monthly', 'annual']) {
      await key('ArrowDown');
      expect(picked()).toBe(want);
      expect(document.activeElement).toBe(row(want));
    }
    for (const want of ['monthly', 'tripPass', 'annual']) {
      await key('ArrowUp');
      expect(picked()).toBe(want);
    }
    await key('ArrowRight');
    expect(picked()).toBe('tripPass');
    await key('ArrowLeft');
    expect(picked()).toBe('annual');
  });

  it('no trial left: no "7 days free", and Subscribe', async () => {
    await render({ loadProductsFn: vi.fn(async () => NOT_ELIGIBLE) });
    expect(container.querySelector('.mz-plan-trial')).toBeNull();
    expect(primary().textContent).toBe('Subscribe');
    expect(subtext()).toBe('$59.99 a year. You can cancel anytime.');
    await click(row('monthly'));
    expect(primary().textContent).toBe('Subscribe');
    expect(subtext()).toBe('$9.99 a month. You can cancel anytime.');
  });

  it('a store that fails, throws or rejects still shows every plan; buying loads once more, then a plain error and no purchase', async () => {
    const loaders = [
      [vi.fn(async () => ({ ok: false, products: {}, error: "Purchases aren't available here." })), "Purchases aren't available here."],
      [
        vi.fn(() => {
          throw new Error('boom');
        }),
        NO_PRODUCTS,
      ],
      [vi.fn(() => Promise.reject(new Error('boom'))), NO_PRODUCTS],
    ];
    for (const [loadProductsFn, line] of loaders) {
      const { el, purchaseFn, onPurchased } = await render({ loadProductsFn });
      expect(loadProductsFn).toHaveBeenCalledTimes(1);
      expect(el.querySelectorAll('[role="radio"]')).toHaveLength(3);
      for (const price of ['$9.99 a month', '$59.99 a year', '$4.99 per trip']) expect(el.textContent).toContain(price);
      expect(el.querySelectorAll('.mz-plan-trial')).toHaveLength(2);
      expect(primary().textContent).toBe('Try free and subscribe');
      await click(primary());
      expect(loadProductsFn).toHaveBeenCalledTimes(2);
      expect(purchaseFn).not.toHaveBeenCalled();
      expect(el.querySelector('[role="alert"]').textContent).toBe(line);
      expect(primary().disabled).toBe(false);
      expect(onPurchased).not.toHaveBeenCalled();
      act(() => root.unmount());
      root = null;
      container.remove();
    }
  });

  it('bought: onPurchased with the plan, the product id and the trip', async () => {
    const { purchaseFn, onPurchased } = await render({ tripEndsAt: 1234 });
    await click(row('tripPass'));
    await click(primary());
    expect(purchaseFn).toHaveBeenCalledWith(IDS.tripPass, { uid: 'me', tripId: 'trip-1', tripEndsAt: 1234 });
    expect(onPurchased).toHaveBeenCalledWith({ plan: 'tripPass' });
  });

  it('initialProducts from the host: no trial left shows Subscribe from the first frame, without loading again', async () => {
    const { default: PaywallScreen } = await import('./PaywallScreen.jsx');
    const loadProductsFn = vi.fn(async () => ELIGIBLE);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    // Synchronous first render: what the user sees before any effect runs.
    act(() => root.render(<PaywallScreen uid="me" initialProducts={NOT_ELIGIBLE} loadProductsFn={loadProductsFn} />));
    expect(primary().textContent).toBe('Subscribe');
    expect(container.querySelector('.mz-plan-trial')).toBeNull();
    await act(async () => {});
    expect(loadProductsFn).not.toHaveBeenCalled();
    expect(primary().textContent).toBe('Subscribe');
    expect(subtext()).toBe('$59.99 a year. You can cancel anytime.');
  });

  it("initialProducts that didn't load: loads again on mount", async () => {
    const loadProductsFn = vi.fn(async () => NOT_ELIGIBLE);
    await render({ initialProducts: { ok: false, products: {} }, loadProductsFn });
    expect(loadProductsFn).toHaveBeenCalledTimes(1);
    expect(primary().textContent).toBe('Subscribe');
  });

  it('a tap while the products still fail: the plain error, and nothing bought', async () => {
    const loadProductsFn = vi.fn(async () => ({ ok: false, products: {}, error: 'Store down.' }));
    const { el, purchaseFn } = await render({ initialProducts: { ok: false, products: {} }, loadProductsFn });
    await click(primary());
    expect(el.querySelector('[role="alert"]').textContent).toBe('Store down.');
    expect(purchaseFn).not.toHaveBeenCalled();
    // A failed answer without its own error line gets the plain one.
    loadProductsFn.mockImplementationOnce(async () => ({ ok: false, products: {} }));
    await click(primary());
    expect(el.querySelector('[role="alert"]').textContent).toBe(NO_PRODUCTS);
    expect(purchaseFn).not.toHaveBeenCalled();
  });

  it('a tap after the store recovers with no trial left: Subscribe shows, and only the next tap buys', async () => {
    const loadProductsFn = vi.fn(async () => ({ ok: false, products: {} }));
    const { el, purchaseFn, onPurchased } = await render({ loadProductsFn });
    expect(primary().textContent).toBe('Try free and subscribe');
    loadProductsFn.mockImplementation(async () => NOT_ELIGIBLE);
    await click(primary());
    expect(primary().textContent).toBe('Subscribe');
    expect(subtext()).toBe('$59.99 a year. You can cancel anytime.');
    expect(el.querySelector('.mz-plan-trial')).toBeNull();
    expect(purchaseFn).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    await click(primary());
    expect(loadProductsFn).toHaveBeenCalledTimes(2);
    expect(purchaseFn).toHaveBeenCalledTimes(1);
    expect(purchaseFn).toHaveBeenCalledWith(IDS.annual, { uid: 'me', tripId: 'trip-1', tripEndsAt: null });
    expect(onPurchased).toHaveBeenCalledWith({ plan: 'annual' });
  });

  it('a tap after the store recovers with the trial words still right buys on that tap', async () => {
    const loadProductsFn = vi.fn(async () => ({ ok: false, products: {} }));
    const { purchaseFn } = await render({ loadProductsFn });
    loadProductsFn.mockImplementation(async () => ELIGIBLE);
    await click(primary());
    expect(primary().textContent).toBe('Try free and subscribe');
    expect(purchaseFn).toHaveBeenCalledTimes(1);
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
    expect(container.querySelector('[role="status"]').textContent).toBe('Your purchase is pending approval.');
    purchaseFn.mockImplementationOnce(async () => {
      throw new Error('boom');
    });
    await click(primary());
    expect(container.querySelector('[role="alert"]').textContent).toBe("The purchase didn't go through. You haven't been charged.");
    expect(onPurchased).not.toHaveBeenCalled();
  });

  it('Restore purchases: restored, none and error', async () => {
    const restoreFn = vi.fn(async () => ({ status: 'restored' }));
    const { onPurchased } = await render({ restoreFn });
    await click(button('Restore purchases'));
    expect(restoreFn).toHaveBeenCalledWith('me');
    expect(onPurchased).toHaveBeenCalledWith({ plan: 'restore' });

    restoreFn.mockImplementationOnce(async () => ({ status: 'none' }));
    await click(button('Restore purchases'));
    expect(container.querySelector('[role="status"]').textContent).toBe("We didn't find any purchases to restore.");

    restoreFn.mockImplementationOnce(async () => ({ status: 'error', message: "We couldn't reach the App Store. Try again later." }));
    await click(button('Restore purchases'));
    expect(container.querySelector('[role="alert"]').textContent).toBe("We couldn't reach the App Store. Try again later.");
    expect(onPurchased).toHaveBeenCalledTimes(1);
  });

  it('the lab buys and restores nothing, with the trial words', async () => {
    const { el, purchaseFn, restoreFn, onPurchased } = await render({ lab: true });
    expect(primary().textContent).toBe('Try free and subscribe');
    expect(el.querySelectorAll('.mz-plan-trial')).toHaveLength(2);
    await click(primary());
    expect(el.querySelector('[role="status"]').textContent).toBe('Preview only. Nothing was bought.');
    await click(button('Restore purchases'));
    expect(el.querySelector('[role="status"]').textContent).toBe('Preview only.');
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
