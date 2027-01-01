// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { NOTIFICATION_TYPES, NOTIFICATION_TYPE_IDS } from '../lib/alerts';
import { clearCooldowns } from '../lib/resendCooldown';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
// Every root this file mounts. Unmounted after each test so nothing (like the
// resend cooldown's once-a-second tick) keeps running after jsdom is gone.
let roots = [];
afterEach(() => {
  act(() => roots.forEach((r) => r.unmount()));
  roots = [];
  // The reset-link test saves a resend wait; drop it so later renders don't tick.
  clearCooldowns();
  container?.remove();
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
});

async function renderSettings({ signOutEverywhere = vi.fn(async () => {}), changePassword = vi.fn(), signedOut = false, providers = ['password'], isGuest = false, canUseAdminMode = false, resetPassword = vi.fn(async () => {}), native = false, friendsApi = null, alwaysLocation = false, realTheme = false, myProfile = {}, devicePush = null, exportMyData = vi.fn(async () => ({ filename: 'f.json', via: 'download' })) } = {}) {
  const user = signedOut
    ? null
    : isGuest
    ? { uid: 'g1', email: null, emailVerified: false, isAnonymous: true, providerData: [] }
    : {
        uid: 'u1',
        email: 'a@b.co',
        emailVerified: true,
        metadata: { creationTime: '2026-03-04T12:00:00Z' },
        providerData: providers.map((providerId) => ({ providerId })),
      };
  vi.doMock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native }, registerPlugin: () => ({}) }));
  vi.doMock('../lib/AuthContext', () => ({
    useAuth: () => ({
      user,
      isGuest,
      firebaseEnabled: true,
      signOutUser: vi.fn(),
      signOutEverywhere,
      resendVerification: vi.fn(),
      resetPassword,
      refreshUser: async () => {},
      changePassword,
      deleteAccount: vi.fn(),
    }),
  }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile, reload: async () => {} }) }));
  if (realTheme) vi.doUnmock('../lib/useTheme');
  else vi.doMock('../lib/useTheme', () => ({ useTheme: () => ({ pref: 'system', theme: 'light', setPref: () => {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({
    useUnits: () => ({ units: 'imperial', mode: 'auto', setMode: () => {}, autoCountry: 'US' }),
    countryName: () => 'United States',
  }));
  vi.doMock('../lib/AdminModeContext', () => ({
    useAdminMode: () => ({ adminMode: false, canUseAdminMode, setAdminMode: () => {} }),
  }));
  vi.doMock('../lib/ToastContext', () => ({ useToast: () => ({ show: vi.fn() }), runOptimistic: vi.fn() }));
  vi.doMock('../lib/alertPrefs', () => ({ getAlertPrefs: async () => ({}), setAlertPref: vi.fn(async () => {}) }));
  vi.doMock('../components/LocationAutocomplete', () => ({ default: () => <div /> }));
  vi.doMock('../components/PreferenceChips', () => ({ default: () => <div /> }));
  vi.doMock('../lib/exportData', () => ({ exportMyData }));
  vi.doMock('../components/SafetyList', () => ({ default: () => <div className="card section">Blocked &amp; Reported</div> }));
  if (alwaysLocation) {
    vi.doMock('../lib/featureFlags', async () => ({ ...(await vi.importActual('../lib/featureFlags')), ALWAYS_LOCATION_ON: true }));
    vi.doMock('../lib/backgroundLocation', async () => ({ ...(await vi.importActual('../lib/backgroundLocation')), requestAlwaysPermission: async () => true }));
  }
  if (friendsApi) {
    vi.doMock('../lib/friends', async () => ({ ...(await vi.importActual('../lib/friends')), ...friendsApi }));
    vi.doMock('../lib/pushNotifications', async () => ({
      ...(await vi.importActual('../lib/pushNotifications')),
      requestPushPermission: async () => true,
      getPushToken: async () => null,
    }));
  }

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
          <Route path="/profile/edit" element={<p>edit profile screen</p>} />
          <Route path="/help" element={<p>help screen</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { resetPassword, signOutEverywhere, changePassword };
}

const sections = () => [...document.querySelectorAll('.st-section')];
const section = (id) => document.querySelector(`.st-section[data-section="${id}"]`);
const rowTitles = (el) => [...el.querySelectorAll('.st-row-title')].map((t) => t.textContent);
const rowByTitle = (title) => [...document.querySelectorAll('.st-row')].find((r) => r.querySelector('.st-row-title')?.textContent === title);

async function type(el, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('Settings layout', () => {
  it("a Background Location switch that didn't save has Try again, which turns it on again", async () => {
    const setBackgroundLocationEnabled = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    await renderSettings({ friendsApi: { setBackgroundLocationEnabled }, alwaysLocation: true });
    const sw = rowByTitle('Background Location').querySelector('input[role=switch]');
    await act(async () => sw.click());
    expect(document.body.textContent).toContain("Couldn't turn on background location");
    const retry = [...document.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
    await act(async () => retry.click());
    expect(setBackgroundLocationEnabled).toHaveBeenCalledTimes(2);
    expect(setBackgroundLocationEnabled.mock.calls[1]).toEqual(['u1', true]);
    expect(document.body.textContent).not.toContain("Couldn't turn on background location");
  });

  it("a Push Notifications switch that didn't save has Try again, which turns it on again", async () => {
    const setPushNotificationsEnabled = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    await renderSettings({ friendsApi: { setPushNotificationsEnabled } });
    const sw = rowByTitle('Push Notifications').querySelector('input[role=switch]');
    await act(async () => sw.click());
    expect(document.body.textContent).toContain("Couldn't turn on notifications");
    const retry = [...document.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
    await act(async () => retry.click());
    expect(setPushNotificationsEnabled).toHaveBeenCalledTimes(2);
    expect(setPushNotificationsEnabled.mock.calls[1]).toEqual(['u1', true]);
    expect(document.body.textContent).not.toContain("Couldn't turn on notifications");
  });

  it('groups the page as Account, Mapr Pro, Privacy, Notifications, Game and travel, Your taste, Help and about', async () => {
    await renderSettings();
    expect(sections().map((s) => s.dataset.section)).toEqual(['account', 'pro', 'privacy', 'notifications', 'game', 'taste', 'help']);
    expect(sections().map((s) => s.querySelector('.st-heading').textContent)).toEqual([
      'Account',
      'Mapr Pro',
      'Privacy',
      'Notifications',
      'Game and travel',
      'Your taste',
      'Help and about',
    ]);
  });

  // Mapr Pro (2026-12-31): status, Subscribe, Manage, Restore; the same
  // paywall as onboarding.
  it('Mapr Pro in the iPhone app: the status, Subscribe, Manage subscription and Restore purchases; Subscribe opens the paywall', async () => {
    await renderSettings({ native: true });
    const pro = section('pro');
    expect(rowTitles(pro)).toEqual(['Status', 'Subscribe', 'Manage subscription', 'Restore purchases']);
    expect(rowByTitle('Status').querySelector('.st-value').textContent).toBe('Free');
    expect(document.querySelector('[role="dialog"][aria-label="Mapr Pro"]')).toBeNull();
    await act(async () => rowByTitle('Subscribe').click());
    await act(async () => {});
    const dialog = document.querySelector('[role="dialog"][aria-label="Mapr Pro"]');
    expect(dialog).toBeTruthy();
    expect(dialog.querySelector('h1').textContent).toBe('Unlock Mapr Pro');
    // No Trip Pass without a trip; the store here has no products, so it
    // says so instead of showing prices.
    expect(dialog.textContent).toContain("Subscriptions aren't available right now.");
    await act(async () => dialog.querySelector('button[aria-label="Close"]').click());
    expect(document.querySelector('[role="dialog"][aria-label="Mapr Pro"]')).toBeNull();
  });

  it('Mapr Pro on the web: the status and Manage only, with where to subscribe', async () => {
    await renderSettings();
    const pro = section('pro');
    expect(rowTitles(pro)).toEqual(['Status', 'Manage subscription']);
    expect(pro.textContent).toContain('You can subscribe in the Landmark Hunters iPhone app.');
  });

  it('an expired subscription shows Expired and Subscribe again', async () => {
    localStorage.setItem('lh.entitlement.u1', JSON.stringify({ pro: false, state: 'expired', tripPasses: [] }));
    localStorage.setItem('lh.storePro.u1', 'true');
    try {
      await renderSettings({ native: true });
      expect(rowByTitle('Status').querySelector('.st-value').textContent).toBe('Expired');
      expect(rowTitles(section('pro'))).toEqual(['Status', 'Subscribe again', 'Manage subscription', 'Restore purchases']);
    } finally {
      localStorage.clear();
    }
  });

  it('no Mapr Pro section for a guest, or with the paywall off', async () => {
    await renderSettings({ isGuest: true, native: true });
    expect(section('pro')).toBeNull();
    act(() => roots.forEach((r) => r.unmount()));
    roots = [];
    vi.resetModules();
    vi.doMock('../lib/featureFlags', async () => ({ ...(await vi.importActual('../lib/featureFlags')), PAYWALL_ON: false }));
    try {
      await renderSettings({ native: true });
      expect(section('pro')).toBeNull();
      expect(document.body.textContent).not.toMatch(/Mapr Pro|Subscribe/);
    } finally {
      vi.doUnmock('../lib/featureFlags');
    }
  });

  it("starts Account with an Edit Profile row that opens /profile/edit, and has no profile fields of its own", async () => {
    await renderSettings();
    const first = section('account').querySelector('.st-row');
    expect(first.querySelector('.st-row-title').textContent).toBe('Edit Profile');
    expect(first.getAttribute('href')).toBe('/profile/edit');
    expect(document.querySelector('input[name="bio"], textarea[name="bio"]')).toBeNull();
    await act(async () => first.click());
    expect(document.body.textContent).toContain('edit profile screen');
  });

  it('puts Privacy after Mapr Pro, with the public profile switch and the blocked list', async () => {
    await renderSettings();
    const privacy = sections()[2];
    expect(privacy.dataset.section).toBe('privacy');
    expect(rowTitles(privacy)).toContain('Public profile');
    expect(privacy.textContent).toContain('Blocked & Reported');
  });

  it('has a Mapr AI switch under Privacy that withdraws consent at once', async () => {
    await renderSettings();
    const consent = await import('../lib/aiConsent');
    await act(async () => consent.setAiConsent(true, { write: async () => {} }));
    expect(rowTitles(section('privacy'))).toContain('Mapr AI');
    const sw = rowByTitle('Mapr AI').querySelector('input[role=switch]');
    expect(sw.checked).toBe(true);
    await act(async () => sw.click());
    expect(consent.aiAllowed()).toBe(false);
    expect(localStorage.getItem(consent.AI_CONSENT_KEY)).toBe('declined');
    expect(sw.checked).toBe(false);
    expect(section('privacy').textContent).toContain('nothing is sent to an AI provider');
    await act(async () => sw.click());
    expect(consent.aiAllowed()).toBe(true);
    expect(section('privacy').textContent).toContain('Meta (Muse Spark) and Anthropic (Claude)');
    localStorage.removeItem(consent.AI_CONSENT_KEY);
    consent._resetAiConsent();
  });

  it('shows how you sign in and your email, with Change Password and the reset link under Account', async () => {
    await renderSettings();
    const account = section('account');
    expect(rowByTitle('Signed in with').querySelector('.st-value').textContent).toBe('Email and password');
    expect(rowByTitle('Email').querySelector('.st-value').textContent).toBe('a@b.co');
    expect(rowTitles(account)).toEqual(expect.arrayContaining(['Change Password', 'Email me a reset link', 'Delete Account']));
    expect(rowTitles(account).at(-1)).toBe('Delete Account');
    expect(rowByTitle('Joined').textContent).toContain('Mar 4, 2026');
  });

  it('a Google-only account sees "Google" and no password rows', async () => {
    await renderSettings({ providers: ['google.com'] });
    expect(rowByTitle('Signed in with').querySelector('.st-value').textContent).toBe('Google');
    expect(rowByTitle('Change Password')).toBeUndefined();
    expect(rowByTitle('Email me a reset link')).toBeUndefined();
  });

  it('never puts a typed password into the page: the fields are masked and have no value attribute', async () => {
    await renderSettings();
    await act(async () => rowByTitle('Change Password').click());
    const ids = ['current-password', 'new-password', 'confirm-password'];
    for (const id of ids) await type(document.getElementById(id), `secret-${id}`);
    for (const id of ids) {
      const el = document.getElementById(id);
      expect(el.type).toBe('password');
      expect(el.hasAttribute('value')).toBe(false);
      expect(document.body.innerHTML).not.toContain(`secret-${id}`);
    }
    // Cancel forgets them: opening again starts empty.
    await act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click());
    await act(async () => rowByTitle('Change Password').click());
    for (const id of ids) expect(document.getElementById(id).value).toBe('');
  });

  it('emails a reset link to the account email', async () => {
    const { resetPassword } = await renderSettings();
    await act(async () => rowByTitle('Email me a reset link').click());
    expect(resetPassword).toHaveBeenCalledWith('a@b.co');
    expect(document.querySelector('[role="status"]').textContent).toContain('We sent a reset link to a@b.co');
  });

  it('groups the notification switches by what they are about, each type once', async () => {
    await renderSettings();
    const groups = [...section('notifications').querySelectorAll('.st-group')];
    const byLabel = Object.fromEntries(groups.map((g) => [g.querySelector('.st-label')?.textContent, rowTitles(g)]));
    expect(rowTitles(section('notifications'))[0]).toBe('Push Notifications');
    const label = (ids) => ids.map((g) => NOTIFICATION_TYPES[g].label);
    expect(byLabel['Friends']).toEqual(label(['newFollower', 'followTip']));
    expect(byLabel['Streaks']).toEqual(label(['streakPartner']));
    expect(byLabel['Your tips']).toEqual(label(['tipWent', 'tipHelpful', 'levelUp']));
    expect(byLabel['Places and cities']).toEqual(label(['nearbyFind', 'cityArrived', 'airportLanding']));
    expect(byLabel['Check-ins']).toEqual(label(['offlineCheckinPaid']));
    expect(byLabel.Pro).toEqual(label(['trialReminder']));
    const all = ['Friends', 'Streaks', 'Your tips', 'Places and cities', 'Check-ins', 'Pro'].flatMap((l) => byLabel[l]);
    // Friends, then Streaks, lead the switches.
    expect(groups.map((g) => g.querySelector('.st-label')?.textContent).filter(Boolean).slice(0, 2)).toEqual(['Friends', 'Streaks']);
    expect(all.sort()).toEqual(label(NOTIFICATION_TYPE_IDS).sort());
  });

  it('ends with Sign Out, after Admin Mode, the legal rows and the version', async () => {
    await renderSettings({ canUseAdminMode: true });
    const help = rowTitles(section('help'));
    expect(help).toEqual(['Help', 'Request a Feature', 'Report a Bug', 'Terms of Service', 'Privacy Policy', 'Version', 'Open Admin Mode', 'Sign Out']);
    // The web build's real version and commit, from vite.config.js `define`.
    expect(rowByTitle('Version').querySelector('.st-value').textContent).toBe(`Web 1.0.0 (${__APP_BUILD__})`);
    expect(rowByTitle('Help').getAttribute('href')).toBe('/help');
    expect(rowByTitle('Terms of Service').getAttribute('href')).toBe('/legal?section=terms');
    expect(rowByTitle('Privacy Policy').getAttribute('href')).toBe('/legal?section=privacy');
    const all = [...document.querySelectorAll('.st-row-title')];
    expect(all.at(-1).textContent).toBe('Sign Out');
  });

  it('Help opens the Help screen, not Mapr', async () => {
    await renderSettings();
    expect(rowByTitle('Help').getAttribute('href')).toBe('/help');
    await act(async () => rowByTitle('Help').click());
    expect(document.body.textContent).toContain('help screen');
  });

  it('signed out still shows Help and Report a Bug, without Request a Feature or Sign Out', async () => {
    await renderSettings({ signedOut: true });
    expect(rowTitles(section('help'))).toEqual(['Help', 'Report a Bug', 'Terms of Service', 'Privacy Policy', 'Version']);
    expect(rowByTitle('Help').getAttribute('href')).toBe('/help');
    expect(rowByTitle('Report a Bug').getAttribute('href')).toBe('/report-bug');
  });

  it("shows the installed bundle's version and build in the app", async () => {
    vi.doMock('@capacitor/app', () => ({ App: { getInfo: async () => ({ version: '1.0', build: '202612150300' }) } }));
    await renderSettings({ native: true });
    expect(rowByTitle('Version').querySelector('.st-value').textContent).toBe('Version 1.0 (202612150300)');
    vi.doUnmock('@capacitor/app');
  });

  it('a guest gets no Edit Profile row and is told they are a guest', async () => {
    await renderSettings({ isGuest: true });
    expect(rowByTitle('Edit Profile')).toBeUndefined();
    expect(rowByTitle('Signed in with').querySelector('.st-value').textContent).toMatch(/Guest/);
    expect(rowByTitle('Email')).toBeUndefined();
    expect(rowTitles(sections().at(-1)).at(-1)).toBe('Sign Out');
  });

  it('has no Haptics switch on the web, which cannot vibrate', async () => {
    await renderSettings();
    expect(rowByTitle('Haptics')).toBeUndefined();
  });

  it('in the iOS app, the Haptics switch is on by default and remembers being turned off', async () => {
    localStorage.removeItem('lh.haptics');
    await renderSettings({ native: true });
    const row = rowByTitle('Haptics');
    expect(rowTitles(section('game'))).toContain('Haptics');
    expect(row.textContent).toContain('Light taps when you press buttons');
    const input = row.querySelector('input[role="switch"]');
    expect(input.checked).toBe(true);
    await act(async () => input.click());
    expect(input.checked).toBe(false);
    expect(localStorage.getItem('lh.haptics')).toBe('0');
    const { hapticsOn } = await import('../lib/haptics');
    expect(hapticsOn()).toBe(false);

    // Opening Settings again shows it still off.
    container.remove();
    document.body.innerHTML = '';
    await renderSettings({ native: true });
    expect(rowByTitle('Haptics').querySelector('input').checked).toBe(false);
    localStorage.removeItem('lh.haptics');
  });

  it('Appearance offers Match Phone, Light and Dark, starts on Match Phone, and Dark turns the app dark', async () => {
    localStorage.clear();
    const before = window.matchMedia;
    window.matchMedia = (query) => ({ media: query, matches: false, addEventListener() {}, removeEventListener() {} });
    try {
      await renderSettings({ realTheme: true });
      const seg = section('game').querySelector('[role="group"][aria-label="Appearance"]');
      const buttons = [...seg.querySelectorAll('button')];
      expect(buttons.map((b) => b.textContent)).toEqual(['Match Phone', 'Light', 'Dark']);
      expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
      expect(section('game').textContent).toContain("Follows your phone's Light or Dark setting, now Light.");
      expect(rowByTitle('Dark Mode')).toBeUndefined();

      await act(async () => buttons[2].click());
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
      expect(localStorage.getItem('lh-theme-pref')).toBe('dark');
      expect(section('game').textContent).toContain('Always Dark, whatever your phone uses.');
    } finally {
      window.matchMedia = before;
      document.documentElement.removeAttribute('data-theme');
      document.documentElement.style.colorScheme = '';
      localStorage.clear();
    }
  });
});

describe('Export my data (Account)', () => {
  it("sits in Account above Delete Account, says what's in the file, and downloads it", async () => {
    const exportMyData = vi.fn(async () => ({ filename: 'landmark-hunters-export-2026-12-15.json', via: 'download' }));
    await renderSettings({ exportMyData });
    const titles = rowTitles(section('account'));
    expect(titles.indexOf('Export my data')).toBeGreaterThan(-1);
    expect(titles.indexOf('Export my data')).toBeLessThan(titles.indexOf('Delete Account'));
    expect(section('account').textContent).toContain('profile, check-ins, ratings, trips, Mapr chats and points');
    expect(section('account').textContent).toContain('Other people only appear as a username');
    await act(async () => rowByTitle('Export my data').click());
    expect(exportMyData).toHaveBeenCalledTimes(1);
    expect(section('account').textContent).toContain('Downloaded landmark-hunters-export-2026-12-15.json.');
  });

  it('shows a loading state while the file is made, and ignores a second tap', async () => {
    let finish;
    const exportMyData = vi.fn(() => new Promise((r) => (finish = r)));
    await renderSettings({ exportMyData });
    await act(async () => rowByTitle('Export my data').click());
    const busy = rowByTitle('Preparing your file…');
    expect(busy.disabled).toBe(true);
    await act(async () => busy.click());
    expect(exportMyData).toHaveBeenCalledTimes(1);
    await act(async () => finish({ filename: 'f.json', via: 'share' }));
    expect(rowByTitle('Export my data').disabled).toBe(false);
  });

  it('a failure shows its message with Retry, and Retry runs it again', async () => {
    const exportMyData = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('x'), { userMessage: "You've exported your data 3 times today. Try again tomorrow." }))
      .mockResolvedValueOnce({ filename: 'f.json', via: 'download' });
    await renderSettings({ exportMyData });
    await act(async () => rowByTitle('Export my data').click());
    const alert = section('account').querySelector('[role="alert"]');
    expect(alert.textContent).toContain('Try again tomorrow');
    const retry = [...alert.querySelectorAll('button')].find((b) => b.textContent.includes('Retry'));
    await act(async () => retry.click());
    expect(exportMyData).toHaveBeenCalledTimes(2);
    expect(section('account').querySelector('[role="alert"]')).toBeNull();
  });
});

// Security audit attack 15: "Sign out of all devices", with a confirm step.
describe('Settings: Sign out of all devices', () => {
  const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent === text);

  it('sits under Sign-in, asks first, and Cancel does nothing', async () => {
    const { signOutEverywhere } = await renderSettings();
    const row = rowByTitle('Sign out of all devices');
    expect(row).toBeTruthy();
    expect(section('account').contains(row)).toBe(true);
    await act(async () => row.click());
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog.textContent).toContain('Sign out of all devices?');
    expect(dialog.textContent).toContain('this one too');
    await act(async () => button('Cancel').click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(signOutEverywhere).not.toHaveBeenCalled();
  });

  it('confirming signs out everywhere and leaves Settings', async () => {
    const { signOutEverywhere } = await renderSettings();
    await act(async () => rowByTitle('Sign out of all devices').click());
    await act(async () => button('Sign out everywhere').click());
    expect(signOutEverywhere).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('a failure says so plainly and stays open to try again', async () => {
    const signOutEverywhere = vi.fn(async () => {
      throw Object.assign(new Error('x'), { userMessage: 'Too many tries. Wait a bit, then try again.' });
    });
    await renderSettings({ signOutEverywhere });
    await act(async () => rowByTitle('Sign out of all devices').click());
    await act(async () => button('Sign out everywhere').click());
    expect(document.querySelector('[role="alert"]').textContent).toBe('Too many tries. Wait a bit, then try again.');
    expect(button('Sign out everywhere').disabled).toBe(false);
  });

  it('a guest has no such row (signed out, a guest could never get back in)', async () => {
    await renderSettings({ isGuest: true });
    expect(rowByTitle('Sign out of all devices')).toBeUndefined();
  });

  it('after a new password, says every other device is signed out', async () => {
    const changePassword = vi.fn(async () => ({ othersSignedOut: true }));
    await renderSettings({ changePassword });
    await act(async () => rowByTitle('Change Password').click());
    await type(document.getElementById('current-password'), 'old-pass-1');
    await type(document.getElementById('new-password'), 'new-pass-2');
    await type(document.getElementById('confirm-password'), 'new-pass-2');
    await act(async () => button('Change Password').click());
    expect(changePassword).toHaveBeenCalledWith('old-pass-1', 'new-pass-2');
    expect(document.body.textContent).toContain('Password changed successfully. Every other device is signed out.');
  });
});

// Pre-launch sweep (2026-12-31): nothing a non-admin sees is a test, debug
// or admin row, and permission asks only come from a tap.
describe('Settings: no test or admin rows for everyone else', () => {
  const allText = () => document.body.textContent;

  it('a non-admin with Push Notifications on has no test notification, Test tab, Admin or "Coming soon" row', async () => {
    await renderSettings({ myProfile: { pushNotificationsEnabled: true } });
    expect(rowByTitle('Push Notifications').querySelector('input').checked).toBe(true);
    expect(rowByTitle('Send test notification')).toBeUndefined();
    const titles = [...document.querySelectorAll('.st-row-title')].map((t) => t.textContent);
    for (const t of titles) expect(t).not.toMatch(/\btest\b|\badmin\b|debug|\blab\b|coming soon/i);
    expect(allText()).not.toMatch(/coming soon|send test notification|open admin mode/i);
  });

  it('the admin with Push Notifications on still has the test notification and Admin Mode', async () => {
    await renderSettings({ canUseAdminMode: true, myProfile: { pushNotificationsEnabled: true } });
    expect(rowByTitle('Send test notification')).toBeTruthy();
    expect(rowByTitle('Open Admin Mode')).toBeTruthy();
  });

  it('with Push Notifications off, the switches say they show in the app only', async () => {
    await renderSettings();
    expect(section('notifications').textContent).toContain('Push Notifications is off, so these show in the app only.');
  });

  it('opening Settings never asks iOS for notifications; on but not allowed on this phone offers the ask as a row', async () => {
    const requestPushPermission = vi.fn(async () => true);
    const savePushToken = vi.fn(async () => {});
    vi.doMock('../lib/pushNotifications', async () => ({
      ...(await vi.importActual('../lib/pushNotifications')),
      hasPushPermission: async () => false,
      requestPushPermission,
      getPushToken: async () => 'tok9',
    }));
    vi.doMock('../lib/friends', async () => ({ ...(await vi.importActual('../lib/friends')), savePushToken }));
    await renderSettings({ native: true, myProfile: { pushNotificationsEnabled: true } });
    await act(async () => {});
    expect(requestPushPermission).not.toHaveBeenCalled();
    const row = rowByTitle('Allow on this phone');
    expect(row).toBeTruthy();
    await act(async () => row.click());
    expect(requestPushPermission).toHaveBeenCalledTimes(1);
    expect(savePushToken).toHaveBeenCalledWith('u1', 'tok9', 'ios');
    expect(rowByTitle('Allow on this phone')).toBeUndefined();
  });
});

// Accessibility (F4): every control has a name VoiceOver reads, switches
// are real switches, and the groups read in the page's order.
describe('Settings: VoiceOver names and order', () => {
  it('every button, link, switch and field has an accessible name', async () => {
    await renderSettings({ myProfile: { pushNotificationsEnabled: true } });
    const nameOf = (el) =>
      (el.getAttribute('aria-label') ||
        (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby'))?.textContent) ||
        (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) ||
        el.closest('label')?.textContent ||
        el.textContent ||
        el.getAttribute('placeholder') ||
        '').trim();
    const controls = [...document.querySelectorAll('.st button, .st a[href], .st input, .st textarea, .st select')].filter((el) => el.type !== 'hidden');
    expect(controls.length).toBeGreaterThan(10);
    for (const el of controls) expect(nameOf(el), el.outerHTML.slice(0, 120)).not.toBe('');
    for (const sw of document.querySelectorAll('.st input[role="switch"]')) expect(sw.type).toBe('checkbox');
  });

  it('the section headings read in the page order, each a heading', async () => {
    await renderSettings();
    const headings = [...document.querySelectorAll('.st-heading')];
    expect(headings.map((h) => h.textContent)).toEqual(['Account', 'Mapr Pro', 'Privacy', 'Notifications', 'Game and travel', 'Your taste', 'Help and about']);
    for (const h of headings) expect(/^H[1-6]$/.test(h.tagName) || h.getAttribute('role') === 'heading').toBe(true);
  });
});

describe('Settings: large text and contrast (CSS)', () => {
  it('type is in rem, nothing is cut off with nowrap or an ellipsis, and the units and appearance pills wrap at 44 pt', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const css = readFileSync(join(__dirname, 'Settings.css'), 'utf8');
    expect(css).not.toMatch(/font-size:\s*\d+px/);
    expect(css).not.toMatch(/white-space:\s*nowrap|text-overflow:\s*ellipsis/);
    expect(css.slice(css.indexOf('.st-seg {'))).toMatch(/flex-wrap:\s*wrap/);
    expect(css.slice(css.indexOf('.st-seg-btn {'))).toMatch(/min-height:\s*44px/);
  });

  it('text on the page passes 4.5:1 in light and dark', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const css = readFileSync(join(__dirname, 'Settings.css'), 'utf8');
    const tokens = (block) => Object.fromEntries([...block.matchAll(/--st-(\w+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
    const dark = tokens(css.slice(css.indexOf('.st {'), css.indexOf('}', css.indexOf('.st {'))));
    const lightStart = css.indexOf("html[data-theme='light'] .st {");
    const light = tokens(css.slice(lightStart, css.indexOf('}', lightStart)));
    const lum = (hex) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a, b) => {
      const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    for (const t of [dark, light]) {
      expect(ratio(t.text, t.bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(t.text, t.surface)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(t.red, t.bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
