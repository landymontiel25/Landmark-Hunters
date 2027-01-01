// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
// Unmounted after each test so nothing Settings starts (like the resend
// wait's tick) keeps running after jsdom is gone.
let roots = [];
afterEach(() => {
  act(() => roots.forEach((r) => r.unmount()));
  roots = [];
  container?.remove();
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
});

async function renderSettings({
  providers = ['password'],
  deleteAccount = vi.fn(async () => {}),
  emailVerified = true,
  refreshUser = async () => {},
  signOutUser = vi.fn(),
  isGuest = false,
} = {}) {
  const user = isGuest
    ? { uid: 'g1', email: null, emailVerified: false, isAnonymous: true, providerData: [] }
    : {
        uid: 'u1',
        email: 'a@b.co',
        emailVerified,
        providerData: providers.map((providerId) => ({ providerId })),
      };
  vi.doMock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false }, registerPlugin: () => ({}) }));
  vi.doMock('../lib/AuthContext', () => ({
    useAuth: () => ({
      user,
      isGuest,
      firebaseEnabled: true,
      signOutUser,
      resendVerification: vi.fn(),
      refreshUser,
      changePassword: vi.fn(),
      deleteAccount,
    }),
  }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile: {}, reload: async () => {} }) }));
  vi.doMock('../lib/useTheme', () => ({ useTheme: () => ({ pref: 'dark', theme: 'dark', setPref: () => {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({
    useUnits: () => ({ units: 'imperial', mode: 'auto', setMode: () => {}, autoCountry: 'US' }),
    countryName: () => 'United States',
  }));
  vi.doMock('../lib/AdminModeContext', () => ({
    useAdminMode: () => ({ adminMode: false, canUseAdminMode: false, setAdminMode: () => {} }),
  }));
  vi.doMock('../lib/ToastContext', () => ({
    useToast: () => ({ show: vi.fn() }),
    runOptimistic: vi.fn(),
  }));
  vi.doMock('../components/LocationAutocomplete', () => ({ default: () => <div /> }));
  vi.doMock('../components/PreferenceChips', () => ({ default: () => <div /> }));

  const { default: Settings } = await import('./Settings.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/settings']}>
        <Routes>
          <Route path="/settings" element={<Settings />} />
          <Route path="/" element={<p>start screen</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { deleteAccount };
}

const byText = (txt) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === txt);

async function type(el, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function openModal() {
  await act(async () => byText('Delete Account').click());
}

describe('Settings > Delete Account', () => {
  it('keeps the confirm button disabled until DELETE and a password are typed', async () => {
    await renderSettings();
    await openModal();
    expect(byText('Delete My Account').disabled).toBe(true);
    await type(document.getElementById('delete-confirm'), 'delete');
    await type(document.getElementById('delete-password'), 'pw');
    expect(byText('Delete My Account').disabled).toBe(true);
    await type(document.getElementById('delete-confirm'), 'DELETE');
    expect(byText('Delete My Account').disabled).toBe(false);
    await type(document.getElementById('delete-password'), '');
    expect(byText('Delete My Account').disabled).toBe(true);
  });

  it('shows a friendly message, never the raw Firebase error, on a wrong password', async () => {
    const deleteAccount = vi.fn(async () => {
      throw Object.assign(new Error('Firebase: Error (auth/wrong-password).'), { code: 'auth/wrong-password' });
    });
    await renderSettings({ deleteAccount });
    await openModal();
    await type(document.getElementById('delete-confirm'), 'DELETE');
    await type(document.getElementById('delete-password'), 'nope');
    await act(async () => byText('Delete My Account').click());
    expect(deleteAccount).toHaveBeenCalledWith('nope');
    const alert = document.querySelector('[role="alert"]');
    expect(alert.textContent).toMatch(/password doesn't match/i);
    expect(document.body.textContent).not.toMatch(/Firebase: Error/);
    expect(document.body.textContent).not.toContain('start screen');
    expect(byText('Delete My Account').disabled).toBe(false);
  });

  it('deletes and goes to the start screen on success', async () => {
    const { deleteAccount } = await renderSettings();
    await openModal();
    await type(document.getElementById('delete-confirm'), 'DELETE');
    await type(document.getElementById('delete-password'), 'right');
    await act(async () => byText('Delete My Account').click());
    expect(deleteAccount).toHaveBeenCalledWith('right');
    expect(document.body.textContent).toContain('start screen');
  });

  it("says deleting doesn't cancel an App Store subscription, links to the App Store's page, and that Pro and a Trip Pass end", async () => {
    await renderSettings();
    await openModal();
    const note = document.querySelector('[data-testid="delete-billing-note"]');
    expect(note.textContent).toMatch(/doesn't cancel a Mapr Pro subscription/);
    expect(note.textContent).toMatch(/Apple keeps billing you until you cancel it there/);
    expect(note.textContent).toMatch(/Mapr Pro and any Trip Pass end/);
    const link = note.querySelector('a');
    expect(link.getAttribute('href')).toBe('https://apps.apple.com/account/subscriptions');
    expect(link.textContent).toBe('Manage subscriptions');
  });

  it('Google-only accounts need no password field, just DELETE', async () => {
    const { deleteAccount } = await renderSettings({ providers: ['google.com'] });
    await openModal();
    expect(document.getElementById('delete-password')).toBeNull();
    await type(document.getElementById('delete-confirm'), 'DELETE');
    await act(async () => byText('Delete My Account').click());
    expect(deleteAccount).toHaveBeenCalledWith(undefined);
  });
});

describe('Settings > Delete Account for a guest', () => {
  it('asks for no password and never mentions Google: DELETE alone deletes', async () => {
    const { deleteAccount } = await renderSettings({ isGuest: true });
    await openModal();
    expect(document.getElementById('delete-password')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Google/);
    expect(document.body.textContent).not.toMatch(/leaderboard/);
    expect(document.body.textContent).toMatch(/deletes everything saved so far/);
    // A guest could have bought a Trip Pass too: the billing note shows.
    expect(document.querySelector('[data-testid="delete-billing-note"]')).not.toBeNull();
    expect(byText('Delete My Account').disabled).toBe(true);
    await type(document.getElementById('delete-confirm'), 'DELETE');
    await act(async () => byText('Delete My Account').click());
    expect(deleteAccount).toHaveBeenCalledWith(undefined);
    expect(document.body.textContent).toContain('start screen');
  });

  it('a failed guest delete stays on the dialog with the message, ready to try again', async () => {
    const deleteAccount = vi.fn(async () => {
      throw Object.assign(new Error("Couldn't delete all your data. Try again."), { userMessage: "Couldn't delete all your data. Try again." });
    });
    await renderSettings({ isGuest: true, deleteAccount });
    await openModal();
    await type(document.getElementById('delete-confirm'), 'DELETE');
    await act(async () => byText('Delete My Account').click());
    expect(document.querySelector('[role="alert"]').textContent).toMatch(/Try again/);
    expect(document.body.textContent).not.toContain('start screen');
    expect(byText('Delete My Account').disabled).toBe(false);
  });
});

describe('Settings auth failures', () => {
  it('swallows a failed refreshUser on mount and a failed sign-out (no unhandled rejection), and re-enables Sign Out', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const refreshUser = vi.fn(async () => {
      throw new Error('offline');
    });
    const signOutUser = vi.fn(async () => {
      throw new Error('offline');
    });
    await renderSettings({ emailVerified: false, refreshUser, signOutUser });
    expect(refreshUser).toHaveBeenCalled();
    await act(async () => byText('Sign Out').click());
    expect(signOutUser).toHaveBeenCalledTimes(1);
    expect(byText('Sign Out').disabled).toBe(false);
    errSpy.mockRestore();
  });
});
