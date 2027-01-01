// @vitest-environment jsdom
// The /test routes' gate (owner, 2026-12-25): a non-allowed account is sent
// to the Map and the lab never renders; an allowed one gets the lab.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let access = { checking: false, allowed: false };
vi.mock('../lib/useTestAccess', () => ({ default: () => access }));

import TestTabGuard from './TestTabGuard';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function render(path = '/test') {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<p>map</p>} />
          <Route path="/test" element={<TestTabGuard><p>lab</p></TestTabGuard>} />
          <Route path="/test/onboarding" element={<TestTabGuard><p>lab</p></TestTabGuard>} />
          <Route path="/test/*" element={<TestTabGuard><p>lab</p></TestTabGuard>} />
        </Routes>
      </MemoryRouter>
    )
  );
  return container;
}

describe('TestTabGuard', () => {
  it('redirects a non-allowed account to the Map, never rendering the lab', () => {
    access = { checking: false, allowed: false };
    // A deep link to any /test address (security pass, 2026-12-31).
    for (const path of ['/test', '/test/onboarding', '/test/anything/deeper']) {
      const el = render(path);
      expect(el.textContent).toBe('map');
      act(() => root.unmount());
      container.remove();
      root = null;
    }
  });

  it('shows the quiet loader while checking, not the lab', () => {
    access = { checking: true, allowed: false };
    const el = render();
    expect(el.querySelector('[role="status"]')).not.toBeNull();
    expect(el.textContent).not.toContain('lab');
  });

  it('renders the lab for an allowed account', () => {
    access = { checking: false, allowed: true };
    expect(render().textContent).toBe('lab');
  });
});
