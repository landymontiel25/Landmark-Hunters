// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// List rows that are plain divs with an onClick carry data-haptic, so the
// one click listener (haptics.js) gives them the same light tap as a button.
const impact = vi.fn(async () => {});
vi.mock('@capacitor/haptics', () => ({
  Haptics: { impact: (o) => impact(o), notification: vi.fn(), selectionChanged: vi.fn() },
  ImpactStyle: { Light: 'LIGHT' },
  NotificationType: { Success: 'SUCCESS' },
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));

import { installHapticTaps } from './haptics';
import CityList from '../components/CityList';

let uninstall = () => {};
let container;
afterEach(() => {
  uninstall();
  container?.remove();
  impact.mockClear();
  localStorage.clear();
});

const userClick = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
const settle = () => new Promise((r) => setTimeout(r, 0));

async function renderCities(props) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(<CityList cityIds={['miami']} cityPoints={{}} cityLastVisit={{}} {...props} />));
  return container.querySelector('.checkin-row');
}

describe('haptics on plain list rows', () => {
  it('a city row you can open taps, and still opens', async () => {
    uninstall = installHapticTaps();
    const onSelect = vi.fn();
    const row = await renderCities({ onSelect });
    expect(row.hasAttribute('data-haptic')).toBe(true);
    await act(async () => userClick(row.querySelector('div')));
    await settle();
    expect(onSelect).toHaveBeenCalledWith('miami');
    expect(impact).toHaveBeenCalledWith({ style: 'LIGHT' });
  });

  it("a city row with nothing to open (a friend's list) stays quiet", async () => {
    uninstall = installHapticTaps();
    const row = await renderCities({});
    expect(row.hasAttribute('data-haptic')).toBe(false);
    userClick(row);
    await settle();
    expect(impact).not.toHaveBeenCalled();
  });
});
