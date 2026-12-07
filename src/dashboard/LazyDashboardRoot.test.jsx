// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const leave = vi.fn();
vi.mock('./leaveDashboard', () => ({ leaveDashboard: () => leave() }));

const { loadDashboardRoot } = await import('./loadDashboardRoot');
const { default: DashboardErrorBoundary } = await import('./DashboardErrorBoundary.jsx');

beforeEach(() => leave.mockClear());
afterEach(() => (document.body.innerHTML = ''));

describe('dashboard load failures go to the public site', () => {
  it('a chunk that fails to load sends the visitor to / and renders nothing', async () => {
    const mod = await loadDashboardRoot(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
    expect(leave).toHaveBeenCalledTimes(1);
    expect(mod.default()).toBeNull();
  });
  it('a chunk that loads is passed through untouched', async () => {
    const Root = () => null;
    expect((await loadDashboardRoot(async () => ({ default: Root }))).default).toBe(Root);
    expect(leave).not.toHaveBeenCalled();
  });
  it('a render error sends the visitor to / instead of a recovery card', async () => {
    const Boom = () => {
      throw new Error('boom');
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const el = document.createElement('div');
    document.body.appendChild(el);
    await act(async () =>
      createRoot(el, { onCaughtError: () => {} }).render(
        <DashboardErrorBoundary>
          <Boom />
        </DashboardErrorBoundary>
      )
    );
    spy.mockRestore();
    expect(leave).toHaveBeenCalled();
    expect(el.textContent).toBe('');
  });
});
