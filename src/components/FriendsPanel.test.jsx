// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

let friends;
// Stable, like the real context: a new user object every render would
// re-run the panel's loads forever.
const auth = { user: { uid: 'me' } };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => friends }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: vi.fn() }), runOptimistic: vi.fn() }));
vi.mock('../lib/friends', () => ({
  findUserByUsername: vi.fn(),
  sendFriendRequest: vi.fn(),
  acceptRequest: vi.fn(),
  declineRequest: vi.fn(),
  listFriends: vi.fn(async () => []),
  requestKey: (r) => r.id,
}));
vi.mock('../lib/blocks', () => ({ listBlockedUsers: vi.fn(async () => []), unblockUser: vi.fn() }));

import FriendsPanel from './FriendsPanel';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  friends = { requests: [], reload: vi.fn(async () => {}), myUsername: 'me', friendsKnown: true, friendUids: new Set() };
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  act(() => root?.unmount());
  container.remove();
});

function Where() {
  return <p className="where">{useLocation().pathname}</p>;
}
const mount = async () => {
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<FriendsPanel />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    )
  );
};
const button = (t) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === t);

// The @username is changed on Edit Profile only (owner, 2026-12-08).
describe('FriendsPanel username', () => {
  it('shows your @username read-only, with Edit Profile', async () => {
    await mount();
    expect(container.textContent).toContain('Your username is @me.');
    expect(container.querySelector('input[name="username"]')).toBeNull();
    await act(async () => button('Edit Profile').click());
    expect(container.querySelector('.where').textContent).toBe('/profile/edit');
  });

  it('with no username yet, "Choose a username" opens Edit Profile', async () => {
    friends = { ...friends, myUsername: null };
    await mount();
    expect(container.querySelector('input[name="username"]')).toBeNull();
    await act(async () => button('Choose a username').click());
    expect(container.querySelector('.where').textContent).toBe('/profile/edit');
  });
});
