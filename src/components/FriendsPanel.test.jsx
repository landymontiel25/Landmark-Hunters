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
vi.mock('../lib/ToastContext', async (orig) => ({ useToast: () => ({ show: vi.fn() }), runOptimistic: (await orig()).runOptimistic }));
const hapticSuccess = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ success: () => hapticSuccess() }));
// jsdom has no Web Animations API: a spy stands in, so pulse() runs for
// real and the spy records each element and its keyframes.
const pulse = vi.hoisted(() => vi.fn());
Element.prototype.animate = function animate(keyframes) {
  pulse(this, keyframes);
  return { cancel() {} };
};
vi.mock('../lib/friends', () => ({
  findUserByUsername: vi.fn(),
  sendFriendRequest: vi.fn(),
  acceptRequest: vi.fn(),
  declineRequest: vi.fn(),
  listFriends: vi.fn(async () => []),
  requestKey: (r) => r.id,
}));
vi.mock('../lib/blocks', () => ({ listBlockedUsers: vi.fn(async () => []), unblockUser: vi.fn() }));
const hiddenPeople = vi.hoisted(() => ({ set: new Set() }));
vi.mock('../lib/safetyApi', () => ({
  loadHiddenPeople: async () => hiddenPeople.set,
  withoutHidden: (items, uidOf, set) => items.filter((x) => !set.has(uidOf(x))),
}));

import FriendsPanel from './FriendsPanel';
import { findUserByUsername, sendFriendRequest, acceptRequest, listFriends } from '../lib/friends';

let container;
let root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  friends = { requests: [], reload: vi.fn(async () => {}), myUsername: 'me', friendsKnown: true, friendUids: new Set() };
  hapticSuccess.mockClear();
  pulse.mockClear();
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

describe('FriendsPanel success haptic and pulse', () => {
  const typeAndAdd = async (name) => {
    const input = container.querySelector('input[name="friend-username"]');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      set.call(input, name);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => button('Add').click());
    await act(async () => {});
  };

  it('a sent request buzzes once and pulses its line', async () => {
    findUserByUsername.mockResolvedValueOnce({ uid: 'ana', username: 'ana' });
    sendFriendRequest.mockResolvedValueOnce({});
    await mount();
    await typeAndAdd('ana');
    expect(container.textContent).toContain('Friend request sent to @ana.');
    expect(hapticSuccess).toHaveBeenCalledOnce();
    expect(pulse).toHaveBeenCalledOnce();
    expect(pulse.mock.calls[0][0].textContent).toBe('Friend request sent to @ana.');
  });

  it('a request that fails to send neither buzzes nor pulses', async () => {
    findUserByUsername.mockResolvedValueOnce({ uid: 'ana', username: 'ana' });
    sendFriendRequest.mockRejectedValueOnce(new Error('nope'));
    await mount();
    await typeAndAdd('ana');
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(pulse).not.toHaveBeenCalled();
  });

  it('accepting a request buzzes once and pulses the new friend row', async () => {
    friends.requests = [{ id: 'r1', from: 'ana', fromName: 'ana' }];
    acceptRequest.mockResolvedValueOnce({});
    listFriends.mockResolvedValue([{ friend: 'ana', friendName: 'ana' }]);
    await mount();
    await act(async () => button('Accept').click());
    await act(async () => {});
    expect(hapticSuccess).toHaveBeenCalledOnce();
    expect(pulse).toHaveBeenCalledOnce();
    const [row, keyframes] = pulse.mock.calls[0];
    expect(row.classList.contains('friend-row')).toBe(true);
    expect(row.textContent).toContain('@ana');
    expect(keyframes[1].scale).toBe('1.03');
    listFriends.mockResolvedValue([]);
  });

  it('lists no friend on the other side of a block, either way (docs/moderation.md)', async () => {
    hiddenPeople.set = new Set(['blocker']);
    listFriends.mockResolvedValue([{ friend: 'ana', friendName: 'ana' }, { friend: 'blocker', friendName: 'blocker' }]);
    await mount();
    await act(async () => {});
    expect(container.textContent).toContain('@ana');
    expect(container.textContent).not.toContain('blocker');
    hiddenPeople.set = new Set();
    listFriends.mockResolvedValue([]);
  });

  it('a failed accept neither buzzes nor pulses', async () => {
    friends.requests = [{ id: 'r1', from: 'ana', fromName: 'ana' }];
    acceptRequest.mockRejectedValueOnce(new Error('nope'));
    await mount();
    await act(async () => button('Accept').click());
    await act(async () => {});
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(pulse).not.toHaveBeenCalled();
  });
});
