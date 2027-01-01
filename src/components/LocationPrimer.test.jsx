// @vitest-environment jsdom
// The one-line location primer (pre-launch sweep, 2026-12-31, after
// review): only for a denied or unavailable location, VoiceOver names, its
// buttons, and never during onboarding.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ value: {}, native: true, assign: null }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => h.value }));
vi.mock('@capacitor/core', async (orig) => ({ ...(await orig()), Capacitor: { isNativePlatform: () => h.native } }));
vi.mock('../lib/locationPrimer', async (orig) => ({ ...(await orig()), openLocationSettings: (...a) => h.assign?.(...a) }));
const { default: LocationPrimer, LOCATION_PRIMER_DENIED_TEXT, LOCATION_PRIMER_UNAVAILABLE_TEXT } = await import('./LocationPrimer.jsx');

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  h.native = true;
});
async function render(path = '/') {
  host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () =>
    (root = createRoot(host)).render(
      <MemoryRouter initialEntries={[path]}>
        <LocationPrimer />
      </MemoryRouter>
    )
  );
}
const buttons = () => [...host.querySelectorAll('button')].map((b) => b.textContent);
const button = (name) => [...host.querySelectorAll('button')].find((b) => b.textContent === name);
const geo = (locationPrimer) => ({ locationPrimer, dismissLocationPrimer: vi.fn(), refresh: vi.fn() });

describe('LocationPrimer', () => {
  it('denied in the app: one line in a named region, Not now and Open Settings', async () => {
    h.value = geo('denied');
    h.assign = vi.fn();
    await render();
    const region = host.querySelector('[role="region"]');
    expect(region.getAttribute('aria-label')).toBe('Location');
    expect(region.querySelector('p').textContent).toBe(LOCATION_PRIMER_DENIED_TEXT);
    expect(LOCATION_PRIMER_DENIED_TEXT).not.toMatch(/!|—/);
    expect(buttons()).toEqual(['Not now', 'Open Settings']);
    await act(async () => button('Open Settings').click());
    expect(h.assign).toHaveBeenCalledWith({ native: true });
    await act(async () => button('Not now').click());
    expect(h.value.dismissLocationPrimer).toHaveBeenCalledTimes(1);
  });

  it('denied on the web: says where to allow it, with Not now only', async () => {
    h.native = false;
    h.value = geo('denied');
    await render();
    expect(host.textContent).toMatch(/browser's site settings/);
    expect(buttons()).toEqual(['Not now']);
  });

  it('unavailable: Try again asks for a fresh fix', async () => {
    h.value = geo('unavailable');
    await render();
    expect(host.querySelector('p').textContent).toBe(LOCATION_PRIMER_UNAVAILABLE_TEXT);
    await act(async () => button('Try again').click());
    expect(h.value.refresh).toHaveBeenCalledTimes(1);
  });

  it('shows nothing while location works or after Not now', async () => {
    h.value = geo(null);
    await render();
    expect(host.innerHTML).toBe('');
  });

  it('never during onboarding', async () => {
    h.value = geo('denied');
    await render('/onboarding');
    expect(host.innerHTML).toBe('');
  });

  it('its CSS uses rem type, wraps, keeps 44 pt targets, and uses theme tokens for light and dark', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const css = readFileSync(join(__dirname, 'LocationPrimer.css'), 'utf8');
    expect(css).toMatch(/font-size:\s*0\.9375rem/);
    expect(css).toMatch(/flex-wrap:\s*wrap/);
    expect(css).toMatch(/min-height:\s*44px/);
    expect(css).toMatch(/var\(--text-primary/);
    expect(css).toMatch(/var\(--bg-elevated/);
    expect(css).not.toMatch(/white-space:\s*nowrap|text-overflow:\s*ellipsis/);
  });
});
