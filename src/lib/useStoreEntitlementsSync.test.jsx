// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let native = true;
let txHandler = null;
const off = vi.fn();
const refreshStoreEntitlements = vi.fn(async () => true);
const settlePendingTripPass = vi.fn(() => 1);
const TRIP_PASS = 'com.landmarkhunters.app.trippass';
vi.mock('./purchases', () => ({
  PRODUCT_IDS: { tripPass: TRIP_PASS, annual: 'com.landmarkhunters.app.pro.annual' },
  settlePendingTripPass: (uid) => settlePendingTripPass(uid),
  storeAvailable: () => native,
  refreshStoreEntitlements: (uid) => refreshStoreEntitlements(uid),
  onTransactionUpdated: (cb) => {
    txHandler = cb;
    return off;
  },
}));

const { useStoreEntitlementsSync } = await import('./useStoreEntitlementsSync.js');

function Probe({ uid }) {
  useStoreEntitlementsSync(uid);
  return null;
}

let root;
const setVisibility = (v) => Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  native = true;
  txHandler = null;
  setVisibility('visible');
  vi.clearAllMocks();
});

async function mount(uid) {
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe uid={uid} />));
}

describe('useStoreEntitlementsSync', () => {
  it('asks the store at sign-in, on coming back to the front and on every transaction update', async () => {
    await mount('u1');
    expect(refreshStoreEntitlements).toHaveBeenCalledTimes(1);
    expect(refreshStoreEntitlements).toHaveBeenLastCalledWith('u1');

    setVisibility('hidden');
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    expect(refreshStoreEntitlements).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    expect(refreshStoreEntitlements).toHaveBeenCalledTimes(2);

    await act(async () => txHandler({ productId: 'x' }));
    expect(refreshStoreEntitlements).toHaveBeenCalledTimes(3);
  });

  it('a Trip Pass update records the pending Trip Pass; other updates do not', async () => {
    await mount('u1');
    await act(async () => txHandler({ productId: 'com.landmarkhunters.app.pro.annual', transactionId: '1' }));
    expect(settlePendingTripPass).not.toHaveBeenCalled();
    await act(async () => txHandler({ productId: TRIP_PASS, transactionId: '2' }));
    expect(settlePendingTripPass).toHaveBeenCalledTimes(1);
    expect(settlePendingTripPass).toHaveBeenCalledWith('u1');
    expect(refreshStoreEntitlements).toHaveBeenCalledTimes(3);
    // An update without a payload, or a settle that throws, never breaks the sync.
    await act(async () => txHandler());
    settlePendingTripPass.mockImplementationOnce(() => {
      throw new Error('x');
    });
    await act(async () => txHandler({ productId: TRIP_PASS }));
    expect(refreshStoreEntitlements).toHaveBeenCalledTimes(5);
  });

  it('a new account re-asks; signing out stops listening', async () => {
    await mount('u1');
    await act(async () => root.render(<Probe uid="u2" />));
    expect(refreshStoreEntitlements).toHaveBeenLastCalledWith('u2');
    expect(off).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<Probe uid={null} />));
    expect(off).toHaveBeenCalledTimes(2);
    refreshStoreEntitlements.mockClear();
    await act(async () => document.dispatchEvent(new Event('visibilitychange')));
    expect(refreshStoreEntitlements).not.toHaveBeenCalled();
  });

  it('does nothing signed out or off the iPhone app, and a failing store never throws', async () => {
    await mount(null);
    native = false;
    await act(async () => root.render(<Probe uid="u1" />));
    expect(refreshStoreEntitlements).not.toHaveBeenCalled();
    expect(txHandler).toBeNull();
    act(() => root.unmount());

    native = true;
    refreshStoreEntitlements.mockRejectedValueOnce(new Error('x'));
    await mount('u1');
    expect(refreshStoreEntitlements).toHaveBeenCalledTimes(1);
  });
});
