// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));

import CheckInButton from './CheckInButton';

const landmark = { id: 'lm1', name: 'Test Cafe', lat: 25.7, lng: -80.2 };
const base = { user: { uid: 'me' }, firebaseEnabled: true, claimedMap: {}, checkingIn: null, onCheckIn: () => {} };

let container;
let root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const render = (props) => act(() => root.render(<CheckInButton landmark={landmark} {...base} {...props} />));
const btn = () => container.querySelector('button');
const swap = () => btn().querySelector('.icon-swap');

describe('CheckInButton icon', () => {
  it('crossfades the pin to an hourglass while checking in, and back', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    render({});
    expect(swap().dataset.state).toBe('pin');
    expect(swap().hasAttribute('data-animate')).toBe(false);
    expect(btn().textContent).toContain('Check In');
    render({ checkingIn: 'lm1' });
    expect(swap().dataset.state).toBe('busy');
    expect(swap().dataset.animate).toBe('true');
    expect(btn().disabled).toBe(true);
    expect(btn().textContent).toContain('Checking in…');
    render({ claimedMap: { lm1: true } });
    expect(swap().dataset.state).toBe('pin');
    expect(btn().textContent).toContain('Check In Again');
  });

  it('keeps the plain stop-card label free of icons until it goes busy', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    render({ plain: true });
    expect(btn().textContent).toBe('Check in');
    expect(swap()).toBeNull();
    render({ plain: true, checkingIn: 'lm1' });
    expect(swap().dataset.state).toBe('busy');
  });
});

// Check-in with no fix (pre-launch sweep, 2026-12-31): the GPS gate says
// there's no location, and a tap asks for it instead of sitting disabled.
describe('CheckInButton with no location fix', () => {
  it('is tappable, says to enable location, and a tap asks for location (refresh), not a check-in', async () => {
    vi.resetModules();
    const refresh = vi.fn();
    const onCheckIn = vi.fn();
    vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, refresh }) }));
    vi.doMock('../lib/checkinRules', async (orig) => ({ ...(await orig()), checkinBlockReason: () => 'no-location' }));
    const { default: Button } = await import('./CheckInButton');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Button landmark={landmark} {...base} onCheckIn={onCheckIn} />));
    expect(btn().disabled).toBe(false);
    expect(btn().textContent).toBe('Enable location to check in');
    act(() => btn().click());
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onCheckIn).not.toHaveBeenCalled();
    vi.doUnmock('../lib/GeoContext');
    vi.doUnmock('../lib/checkinRules');
  });
});
