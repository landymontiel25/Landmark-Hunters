// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { NOTIFICATION_TYPES, NOTIFICATION_TYPE_IDS } from '../lib/alerts';

const prefs = vi.hoisted(() => ({ saved: {}, fail: false }));
vi.mock('../lib/alertPrefs', () => ({
  getAlertPrefs: vi.fn(async () => ({ ...prefs.saved })),
  setAlertPref: vi.fn(async (uid, type, on) => {
    if (prefs.fail) throw new Error('offline');
    prefs.saved[type] = on;
  }),
}));

import AlertSettings from './AlertSettings';
import { setAlertPref } from '../lib/alertPrefs';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  prefs.saved = {};
  prefs.fail = false;
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  act(() => root?.unmount());
  container.remove();
});
const mount = async (props = {}) => {
  root = createRoot(container);
  await act(async () => root.render(<AlertSettings uid="u1" {...props} />));
  await act(async () => {});
};
const switchFor = (type) => [...container.querySelectorAll('.st-switch-row')].find((r) => r.textContent.includes(NOTIFICATION_TYPES[type].label)).querySelector('input');

describe('AlertSettings', () => {
  it('shows a switch for every notification type, on when never set', async () => {
    prefs.saved = { levelUp: false };
    await mount();
    expect(container.querySelectorAll('input[role="switch"]')).toHaveLength(NOTIFICATION_TYPE_IDS.length);
    for (const t of NOTIFICATION_TYPE_IDS) expect(switchFor(t).checked).toBe(t !== 'levelUp');
    expect(container.textContent).toContain("Turn a type off and you won't get it as a push or in Notifications.");
  });

  it.each(['cityArrived', 'offlineCheckinPaid', 'streakPartner', 'followTip'])('turning %s off saves it, and on again', async (type) => {
    await mount();
    await act(async () => switchFor(type).click());
    expect(setAlertPref).toHaveBeenLastCalledWith('u1', type, false);
    expect(switchFor(type).checked).toBe(false);
    await act(async () => switchFor(type).click());
    expect(setAlertPref).toHaveBeenLastCalledWith('u1', type, true);
    expect(switchFor(type).checked).toBe(true);
  });

  it('a failed save puts the switch back and says so', async () => {
    const toast = { show: vi.fn() };
    prefs.fail = true;
    await mount({ toast });
    await act(async () => switchFor('cityArrived').click());
    expect(switchFor('cityArrived').checked).toBe(true);
    expect(toast.show).toHaveBeenCalledWith("Couldn't save that.", expect.objectContaining({ actionLabel: 'Try again', onAction: expect.any(Function) }));
  });
});
