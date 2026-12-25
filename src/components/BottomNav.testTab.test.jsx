// @vitest-environment jsdom
// The Test tab shows only when the server allows the account (owner,
// 2026-12-25), never just because of who is signed in.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let access = { checking: false, allowed: false };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me', email: 'me@example.com' } }) }));
vi.mock('../lib/useFeedGate', () => ({ useFeedCity: () => null }));
vi.mock('../lib/useTestAccess', () => ({ default: () => access }));

import BottomNav from './BottomNav';

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter>
        <BottomNav />
      </MemoryRouter>
    )
  );
  return container;
}
const testLink = (el) => [...el.querySelectorAll('a')].find((a) => a.getAttribute('href') === '/test');

describe('BottomNav Test tab', () => {
  it('hides the tab for a non-allowed account and while checking', () => {
    access = { checking: false, allowed: false };
    expect(testLink(render())).toBeUndefined();
    act(() => root.unmount());
    container.remove();
    access = { checking: true, allowed: false };
    expect(testLink(render())).toBeUndefined();
  });

  it('shows the tab when the server allows the account', () => {
    access = { checking: false, allowed: true };
    expect(testLink(render())).toBeDefined();
  });
});
