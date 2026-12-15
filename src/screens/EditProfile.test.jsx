// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

const DAY = 24 * 60 * 60 * 1000;
const PICKED = new Blob(['jpeg'], { type: 'image/jpeg' });
const PUB = { uid: 'u1', username: 'ann', displayName: 'Ann', bio: '', avatarURL: null, travelPrefs: ['food'] };

async function render({ user = { uid: 'u1', email: 'a@b.co' }, isGuest = false, pub = PUB, taken = new Set(), suggestions = [], available = null } = {}) {
  const setUsername = vi.fn(async (name) => name);
  const saveProfileDetails = vi.fn(async () => {});
  const suggestUsernames = vi.fn(async () => suggestions);
  const authValue = { user, isGuest };
  const friendsValue = { myProfile: pub, setUsername };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => authValue }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => friendsValue }));
  vi.doMock('../lib/friends', async () => ({
    ...(await vi.importActual('../lib/friends')),
    getUserProfile: async () => pub,
    isUsernameAvailable: available || (async (name) => !taken.has(name)),
    suggestUsernames,
  }));
  vi.doMock('../lib/editProfile', async () => ({ ...(await vi.importActual('../lib/editProfile')), saveProfileDetails }));
  const saveAvatar = vi.fn(async () => 'https://x/avatars%2Fu1.jpg');
  const removeAvatar = vi.fn(async () => {});
  vi.doMock('../lib/avatar', () => ({ saveAvatar, removeAvatar }));
  // The sheet as Edit Profile uses it: it hands back the crop, saving nothing.
  vi.doMock('../components/AvatarEditor', () => ({
    default: ({ onStage, onClose }) => (
      <div>
        <button type="button" onClick={() => { onStage(PICKED); onClose(); }}>STAGE PHOTO</button>
        <button type="button" onClick={() => { onStage(null); onClose(); }}>STAGE REMOVE</button>
      </div>
    ),
  }));
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  const { default: EditProfile } = await import('./EditProfile.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    root = createRoot(container);
    root.render(
      <MemoryRouter initialEntries={['/profile', '/profile/edit']} initialIndex={1}>
        <Routes>
          <Route path="/profile/edit" element={<EditProfile />} />
          <Route path="/profile" element={<p>profile page</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { setUsername, saveProfileDetails, suggestUsernames, saveAvatar, removeAvatar };
}

const $ = (sel) => container.querySelector(sel);
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const saveBtn = () => button('Save');

async function type(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  });
}
async function click(el) {
  await act(async () => {
    el.click();
  });
}
// Past the handle check's wait, then let its lookups land.
async function waitForCheck() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 400));
  });
  await act(async () => {});
}

describe('Edit Profile', () => {
  it("a name check that failed has Try again, which checks the same name again", async () => {
    const available = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(true);
    await render({ available });
    await type($('#ep-handle'), 'annie');
    await waitForCheck();
    expect(container.textContent).toContain("Couldn't check that name");
    const retry = [...container.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
    await click(retry);
    await waitForCheck();
    expect(available).toHaveBeenCalledTimes(2);
    expect(available.mock.calls[1][0]).toBe('annie');
    expect(container.textContent).toContain('@annie is free.');
  });

  it('shows the fields in order, with Save off until something changes', async () => {
    await render();
    const labels = [...container.querySelectorAll('.ep-label')].map((l) => l.textContent);
    expect(labels).toEqual(['Name', 'Username', 'Bio', 'Link', 'Home city', 'Travel preferences']);
    expect(button('Change picture') || button('Add picture')).toBeTruthy();
    expect($('#ep-name').value).toBe('Ann');
    expect($('#ep-handle').value).toBe('ann');
    expect(saveBtn().disabled).toBe(true);
    await type($('#ep-name'), 'Ann Lee');
    expect(saveBtn().disabled).toBe(false);
    // Back to how it was: nothing to save.
    await type($('#ep-name'), 'Ann');
    expect(saveBtn().disabled).toBe(true);
  });

  it('keeps no password, email, phone, birthday or account switches here', async () => {
    await render();
    expect(container.textContent).not.toMatch(/password|email|phone|birthday|notification|delete/i);
  });

  it('counts the bio and name as you type', async () => {
    await render();
    await type($('#ep-bio'), 'Out every weekend');
    expect(container.textContent).toContain('17/150');
    expect(container.textContent).toContain('3/30');
  });

  it('greys out a handle changed in the last 30 days and says when it opens', async () => {
    const changed = Date.now() - 10 * DAY;
    await render({ pub: { ...PUB, usernameChangedAt: { toMillis: () => changed } } });
    expect($('#ep-handle').disabled).toBe(true);
    const unlock = new Date(changed + 30 * DAY).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    expect(container.textContent).toContain(`You can change this again on ${unlock}.`);
  });

  it('offers three variations when a handle is taken, and a tap fills it in', async () => {
    const { suggestUsernames } = await render({ taken: new Set(['bob']), suggestions: ['bob_', 'bob.42', 'bob123'] });
    await type($('#ep-handle'), 'Bob');
    expect($('#ep-handle').value).toBe('bob');
    await waitForCheck();
    expect(container.textContent).toContain('@bob is taken.');
    expect(suggestUsernames).toHaveBeenCalledWith('bob', 'u1', 3);
    const chips = [...container.querySelectorAll('.ep-suggest .ep-chip')].map((c) => c.textContent);
    expect(chips).toEqual(['@bob_', '@bob.42', '@bob123']);
    expect(saveBtn().disabled).toBe(true);
    await click(button('@bob.42'));
    expect($('#ep-handle').value).toBe('bob.42');
    await waitForCheck();
    expect(container.textContent).toContain('@bob.42 is free.');
    expect(saveBtn().disabled).toBe(false);
  });

  it('says why a handle is not allowed, inline', async () => {
    await render();
    await type($('#ep-handle'), 'a');
    expect(container.textContent).toContain('3 to 30 characters');
    expect(saveBtn().disabled).toBe(true);
  });

  it('shows a link problem inline and blocks Save', async () => {
    await render();
    await type($('#ep-link'), 'not a link');
    expect(container.textContent).toContain("That doesn't look like a link.");
    expect(saveBtn().disabled).toBe(true);
  });

  it('Cancel goes back and saves nothing', async () => {
    const { setUsername, saveProfileDetails } = await render();
    await type($('#ep-bio'), 'Changed my mind');
    await click(button('Cancel'));
    expect(container.textContent).toContain('profile page');
    expect(setUsername).not.toHaveBeenCalled();
    expect(saveProfileDetails).not.toHaveBeenCalled();
  });

  it('Save claims the new handle, then writes only the changed details', async () => {
    const { setUsername, saveProfileDetails } = await render();
    await type($('#ep-handle'), 'ann.lee');
    await waitForCheck();
    await type($('#ep-bio'), 'Out every weekend');
    await type($('#ep-link'), 'annlee.com');
    await type($('#ep-city'), 'miami');
    await click(button('Tech & Startups'));
    await click(saveBtn());
    expect(setUsername).toHaveBeenCalledWith('ann.lee');
    expect(saveProfileDetails).toHaveBeenCalledWith('u1', {
      bio: 'Out every weekend',
      link: 'https://annlee.com',
      homeCity: 'miami',
      travelPrefs: ['food', 'tech'],
    });
    expect(container.textContent).toContain('profile page');
  });

  it('keeps you on the screen with the reason when the handle claim fails', async () => {
    const { setUsername, saveProfileDetails } = await render();
    setUsername.mockRejectedValueOnce(Object.assign(new Error('x'), { userMessage: 'That username is already taken.' }));
    await type($('#ep-handle'), 'ann.lee');
    await waitForCheck();
    await click(saveBtn());
    expect(container.textContent).toContain('That username is already taken.');
    expect(saveProfileDetails).not.toHaveBeenCalled();
  });

  it('a picked picture only previews: Cancel uploads nothing', async () => {
    const { saveAvatar, removeAvatar, saveProfileDetails } = await render();
    await click(button('Add picture'));
    await click(button('STAGE PHOTO'));
    expect($('.ep-avatar img').getAttribute('src')).toBe('blob:preview');
    expect(saveBtn().disabled).toBe(false);
    await click(button('Cancel'));
    expect(container.textContent).toContain('profile page');
    expect(saveAvatar).not.toHaveBeenCalled();
    expect(removeAvatar).not.toHaveBeenCalled();
    expect(saveProfileDetails).not.toHaveBeenCalled();
  });

  it('a picked picture uploads and saves on Save', async () => {
    const { saveAvatar, saveProfileDetails } = await render();
    await click(button('Add picture'));
    await click(button('STAGE PHOTO'));
    await click(saveBtn());
    expect(saveAvatar).toHaveBeenCalledWith('u1', PICKED);
    expect(saveProfileDetails).not.toHaveBeenCalled();
    expect(container.textContent).toContain('profile page');
  });

  it('Remove picture waits for Save too', async () => {
    const { removeAvatar } = await render({ pub: { ...PUB, avatarURL: 'https://x/a.jpg' } });
    await click(button('Change picture'));
    await click(button('STAGE REMOVE'));
    expect(removeAvatar).not.toHaveBeenCalled();
    await click(saveBtn());
    expect(removeAvatar).toHaveBeenCalledWith('u1');
  });

  it('asks a guest to sign in instead', async () => {
    await render({ isGuest: true, user: { uid: 'g', isAnonymous: true } });
    expect(container.textContent).toContain('Sign in to set your picture');
    expect($('#ep-name')).toBeNull();
  });
});

// The keyboard's Next / Return key (item 18).
describe('Edit Profile Return key', () => {
  const pressEnter = async (el) => {
    el.focus();
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => {
      el.dispatchEvent(e);
    });
    return e;
  };

  it('walks name -> @handle -> bio, where Return stays a new line', async () => {
    const { saveProfileDetails } = await render();
    expect($('#ep-name').getAttribute('enterkeyhint')).toBe('next');
    expect($('#ep-handle').getAttribute('autocomplete')).toBe('username');
    expect($('#ep-link').getAttribute('inputmode')).toBe('url');
    expect($('#ep-link').getAttribute('autocomplete')).toBe('url');
    await type($('#ep-name'), 'Ann Lee');
    await pressEnter($('#ep-name'));
    expect(document.activeElement).toBe($('#ep-handle'));
    await pressEnter($('#ep-handle'));
    expect(document.activeElement).toBe($('#ep-bio'));
    const inBio = await pressEnter($('#ep-bio'));
    expect(inBio.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe($('#ep-bio'));
    expect(saveProfileDetails).not.toHaveBeenCalled();
  });

  it('walks link -> home city, and Return on the last field saves', async () => {
    const { saveProfileDetails } = await render();
    await type($('#ep-link'), 'annlee.com');
    await pressEnter($('#ep-link'));
    expect(document.activeElement).toBe($('#ep-city'));
    expect(saveProfileDetails).not.toHaveBeenCalled();
    await pressEnter($('#ep-city'));
    expect(saveProfileDetails).toHaveBeenCalledWith('u1', { link: 'https://annlee.com' });
    expect(container.textContent).toContain('profile page');
  });

  it('skips a locked @handle, and saves nothing while there is nothing to save', async () => {
    const { saveProfileDetails } = await render({ pub: { ...PUB, usernameChangedAt: { toMillis: () => Date.now() - DAY } } });
    await pressEnter($('#ep-name'));
    expect(document.activeElement).toBe($('#ep-bio'));
    await pressEnter($('#ep-city'));
    expect(saveProfileDetails).not.toHaveBeenCalled();
  });

  it('keeps the link check: a bad link blocks Return from saving', async () => {
    const { saveProfileDetails } = await render();
    await type($('#ep-link'), 'not a link');
    await pressEnter($('#ep-city'));
    expect(saveProfileDetails).not.toHaveBeenCalled();
  });
});
