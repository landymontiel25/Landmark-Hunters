// @vitest-environment jsdom
// Settings' Mapr Pro section and the Mapr tab's Mapr Pro row (2026-12-31):
// both open the same paywall; Manage and Restore; the server's entitlement
// decides the status; nothing shows with the paywall off.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../lib/firebase', () => ({ db: null, storage: null, auth: null, appCheckInstance: null }));
vi.mock('../../lib/apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('../../lib/leaderboard', () => ({ uploadCheckinPhotoFile: vi.fn(), addCheckinPhotoURL: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true }, registerPlugin: () => ({}) }));

const { default: ProSettings } = await import('./ProSettings.jsx');
const { default: ProEntryRow } = await import('./ProEntryRow.jsx');

const ANNUAL = 'com.landmarkhunters.app.pro.annual';
const PRODUCTS = {
  ok: true,
  products: { [ANNUAL]: { displayPrice: '$42.00', type: 'autoRenewable', trialEligible: false, price: 42, currencyCode: 'USD', period: { unit: 'year', value: 1 }, trialPeriod: null } },
};

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  document.body.innerHTML = '';
  localStorage.clear();
  vi.clearAllMocks();
});

async function mount(node) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(node));
  await act(async () => {});
  return container;
}
const titles = () => [...container.querySelectorAll('.st-row-title')].map((t) => t.textContent);
const rowByTitle = (t) => [...container.querySelectorAll('.st-row')].find((r) => r.querySelector('.st-row-title')?.textContent === t);
const dialog = () => document.querySelector('[role="dialog"][aria-label="Mapr Pro"]');
const paywallProps = { loadProductsFn: async () => PRODUCTS, purchaseFn: vi.fn(async () => ({ status: 'purchased', entitlement: { pro: true, state: 'active', tripPasses: [] } })) };

describe('ProSettings', () => {
  const readServer = (entitlement) => vi.fn(async () => ({ ok: true, entitlement }));

  it("shows the server's status: Pro, Free trial with its end, Trip Pass, Expired", async () => {
    const DAY = 86_400_000;
    const cases = [
      [{ pro: true, state: 'active', tripPasses: [] }, 'Pro', ['Status', 'Manage subscription', 'Restore purchases']],
      [{ pro: true, inTrial: true, state: 'trial', trialEndsAt: Date.now() + 3 * DAY, tripPasses: [] }, 'Free trial', ['Status', 'Manage subscription', 'Restore purchases']],
      [{ pro: false, state: 'none', tripPasses: [{ tripId: 't', expiresAt: Date.now() + DAY }] }, 'Trip Pass', ['Status', 'Subscribe', 'Manage subscription', 'Restore purchases']],
      [{ pro: false, state: 'expired', tripPasses: [] }, 'Expired', ['Status', 'Subscribe again', 'Manage subscription', 'Restore purchases']],
    ];
    for (const [ent, label, rows] of cases) {
      await mount(<ProSettings uid="u1" native readServer={readServer(ent)} paywallProps={paywallProps} />);
      expect(rowByTitle('Status').querySelector('.st-value').textContent).toBe(label);
      expect(titles()).toEqual(rows);
      if (label === 'Free trial') expect(rowByTitle('Status').textContent).toMatch(/Your free trial ends /);
      act(() => root.unmount());
      root = null;
    }
  });

  it('Subscribe opens the same paywall; a purchase closes it and shows Pro from the server answer', async () => {
    await mount(<ProSettings uid="u1" native readServer={readServer({ pro: false, state: 'none', tripPasses: [] })} paywallProps={paywallProps} />);
    await act(async () => rowByTitle('Subscribe').click());
    await act(async () => {});
    expect(dialog().querySelector('h1').textContent).toBe('Unlock Mapr Pro');
    expect(dialog().querySelector('[data-plan="annual"] .mz-plan-price').textContent).toBe('$42.00 billed yearly');
    await act(async () => dialog().querySelector('.oof-primary').click());
    expect(paywallProps.purchaseFn).toHaveBeenCalledWith(ANNUAL, { uid: 'u1', tripId: null, tripEndsAt: null });
    expect(dialog()).toBeNull();
    expect(rowByTitle('Status').querySelector('.st-value').textContent).toBe('Pro');
  });

  it('Escape closes the paywall', async () => {
    await mount(<ProSettings uid="u1" native readServer={readServer(null)} paywallProps={paywallProps} />);
    await act(async () => rowByTitle('Subscribe').click());
    expect(dialog()).toBeTruthy();
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(dialog()).toBeNull();
  });

  it("Manage opens Apple's subscriptions; Restore restores and says how it went", async () => {
    const manageFn = vi.fn(async () => 'native');
    const restoreFn = vi.fn(async () => ({ status: 'restored', entitlement: { pro: true, state: 'active', tripPasses: [] } }));
    await mount(<ProSettings uid="u1" native readServer={readServer(null)} manageFn={manageFn} restoreFn={restoreFn} />);
    await act(async () => rowByTitle('Manage subscription').click());
    expect(manageFn).toHaveBeenCalledTimes(1);
    await act(async () => rowByTitle('Restore purchases').click());
    expect(restoreFn).toHaveBeenCalledWith('u1');
    expect(container.querySelector('[role="status"]').textContent).toBe('Your purchases are restored.');
    expect(rowByTitle('Status').querySelector('.st-value').textContent).toBe('Pro');
    restoreFn.mockResolvedValueOnce({ status: 'expired', message: 'Your Mapr Pro subscription has ended. You can subscribe again any time.', entitlement: { pro: false, state: 'expired', tripPasses: [] } });
    await act(async () => rowByTitle('Restore purchases').click());
    expect(rowByTitle('Status').querySelector('.st-value').textContent).toBe('Expired');
    expect(container.querySelector('[role="status"]').textContent).toContain('has ended');
  });

  it('nothing with the paywall off, for a guest, or signed out', async () => {
    for (const props of [{ paywallOn: false }, { isGuest: true }, { uid: null }]) {
      const el = await mount(<ProSettings uid="u1" native readServer={readServer(null)} {...props} />);
      expect(el.textContent).toBe('');
      act(() => root.unmount());
      root = null;
    }
  });
});

describe('ProEntryRow (the Mapr tab)', () => {
  it('a small row that opens the same paywall, naming only what Pro adds', async () => {
    const el = await mount(<ProEntryRow uid="u1" native isPro={() => false} paywallProps={paywallProps} />);
    const row = el.querySelector('button.mz-entry');
    expect(row.querySelector('.mz-entry-text').textContent).toBe('Mapr ProUnlimited offline check-ins');
    expect(row.getAttribute('aria-haspopup')).toBe('dialog');
    await act(async () => row.click());
    await act(async () => {});
    expect(dialog().querySelector('h1').textContent).toBe('Unlock Mapr Pro');
    await act(async () => dialog().querySelector('button[aria-label="Close"]').click());
    expect(dialog()).toBeNull();
    expect(el.querySelector('button.mz-entry')).toBeTruthy();
  });

  it('hidden with the paywall off, off the iPhone app, for a guest, signed out or Pro', async () => {
    for (const props of [{ paywallOn: false }, { native: false }, { isGuest: true }, { uid: null }, { isPro: () => true }]) {
      const el = await mount(<ProEntryRow uid="u1" native isPro={() => false} {...props} />);
      expect(el.querySelector('.mz-entry')).toBeNull();
      act(() => root.unmount());
      root = null;
    }
  });
});
