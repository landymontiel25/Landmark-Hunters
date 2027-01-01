// @vitest-environment jsdom
// The one-line location ask (pre-launch sweep, 2026-12-31): VoiceOver names,
// its two buttons, and never during onboarding.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const geo = vi.hoisted(() => ({ value: {} }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => geo.value }));
const { default: LocationPrimer, LOCATION_PRIMER_TEXT } = await import('./LocationPrimer.jsx');

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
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
const button = (name) => [...host.querySelectorAll('button')].find((b) => b.textContent === name);

describe('LocationPrimer', () => {
  it('one line, a named region, Not now then Allow location, each a 44 pt button', async () => {
    geo.value = { locationPrimer: true, allowLocation: vi.fn(), dismissLocationPrimer: vi.fn() };
    await render();
    const region = host.querySelector('[role="region"]');
    expect(region.getAttribute('aria-label')).toBe('Location');
    expect(region.querySelector('p').textContent).toBe(LOCATION_PRIMER_TEXT);
    expect([...region.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Not now', 'Allow location']);
    // Mapr isn't speaking here, and it never ranks or nags.
    expect(LOCATION_PRIMER_TEXT).not.toMatch(/!|\u2014/);
    await act(async () => button('Allow location').click());
    expect(geo.value.allowLocation).toHaveBeenCalledTimes(1);
    await act(async () => button('Not now').click());
    expect(geo.value.dismissLocationPrimer).toHaveBeenCalledTimes(1);
  });

  it('shows nothing once asked or dismissed', async () => {
    geo.value = { locationPrimer: false, allowLocation: vi.fn(), dismissLocationPrimer: vi.fn() };
    await render();
    expect(host.innerHTML).toBe('');
  });

  it('never during onboarding, so it never stacks with onboarding\'s own asks', async () => {
    geo.value = { locationPrimer: true, allowLocation: vi.fn(), dismissLocationPrimer: vi.fn() };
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
