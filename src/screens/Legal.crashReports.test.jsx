// @vitest-environment jsdom
// D7: the Privacy Policy lists crash reports (and Crashlytics as a
// provider) only while CRASH_REPORTING_ON is on.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.doUnmock('../lib/featureFlags');
  vi.resetModules();
});

async function renderWith(on) {
  vi.resetModules();
  vi.doMock('../lib/featureFlags', async (orig) => ({ ...(await orig()), CRASH_REPORTING_ON: on }));
  const { default: Legal } = await import('./Legal');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/legal']}>
        <Legal />
      </MemoryRouter>
    )
  );
  return container.textContent;
}

describe('Legal crash reports paragraph', () => {
  it('is hidden while crash reporting is off', async () => {
    const text = await renderWith(false);
    expect(text).toContain('Privacy Policy');
    expect(text).not.toContain('Crash reports.');
    expect(text).not.toContain('Firebase Crashlytics');
  });

  it('shows while crash reporting is on', async () => {
    const text = await renderWith(true);
    expect(text).toContain('Crash reports.');
    expect(text).toContain('Firebase Crashlytics (Google):');
    expect(text).toContain("It never includes your name, email, account ID or anything you typed.");
  });
});
