// @vitest-environment jsdom
// Swipe a notification left to delete it (owner, 2026-12-15): it asks
// first, then it's gone with an Undo that puts it back.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { swipe, setReducedMotion } from '../components/swipeTestUtils';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({
  rows: [],
  del: vi.fn(async () => {}),
  restore: vi.fn(async () => {}),
  toast: { show: vi.fn(() => 0), dismiss: () => {} },
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' }, loading: false, firebaseEnabled: true }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile: {}, profileFresh: false, requests: [], reload: async () => {} }) }));
vi.mock('../lib/soloStreaks', () => ({ subscribeMySoloStreak: () => () => {} }));
vi.mock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => h.toast }));
vi.mock('../lib/notifications', () => ({
  subscribeMyNotifications: (_uid, cb) => {
    cb(h.rows);
    return () => {};
  },
  markNotificationRead: async () => {},
  markNotificationsRead: async () => {},
  deleteNotification: (...a) => h.del(...a),
  restoreNotification: (...a) => h.restore(...a),
}));

const now = Math.floor(Date.now() / 1000);
let container;
let root;
beforeEach(() => {
  setReducedMotion(false);
  h.del.mockReset().mockImplementation(async () => {});
  h.restore.mockReset().mockImplementation(async () => {});
  h.toast.show.mockClear();
  h.rows = [
    { id: 'n1', uid: 'u1', type: 'admin_test', message: 'Push notifications are working on this device.', read: true, createdAt: { seconds: now - 7200 } },
    { id: 'n2', uid: 'u1', type: 'admin_test', message: 'A second notice.', read: true, createdAt: { seconds: now - 9000 } },
  ];
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});
async function renderIt() {
  const { default: Notifications } = await import('./Notifications.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>
    )
  );
}
const row = (text) => [...container.querySelectorAll('.notif-row')].find((r) => r.textContent.includes(text));
const sheetButton = (text) => [...document.querySelectorAll('[role="alertdialog"] button')].find((b) => b.textContent.trim() === text);
async function swipeAway(text) {
  vi.useFakeTimers();
  try {
    await swipe(row(text).querySelector('.notif-row-main'), { dx: -240 });
  } finally {
    vi.useRealTimers();
  }
}

describe('deleting a notification', () => {
  it('swipe, confirm, gone; Undo puts the same notice back', async () => {
    await renderIt();
    await swipeAway('Push notifications');
    expect(document.querySelector('[role="alertdialog"]').getAttribute('aria-label')).toBe('Delete this notification?');
    expect(h.del).not.toHaveBeenCalled();
    await act(async () => sheetButton('Delete').click());
    expect(h.del).toHaveBeenCalledWith('n1');
    expect(row('Push notifications')).toBeUndefined();
    expect(row('A second notice')).toBeTruthy();

    const [msg, opts] = h.toast.show.mock.calls.at(-1);
    expect(msg).toBe('Notification deleted.');
    expect(opts.actionLabel).toBe('Undo');
    await act(async () => opts.onAction());
    expect(h.restore).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1', uid: 'u1', message: 'Push notifications are working on this device.' }));
    expect(row('Push notifications')).toBeTruthy();
    expect(container.textContent).not.toMatch(/—/);
  });

  it('Keep it leaves it alone', async () => {
    await renderIt();
    await swipeAway('Push notifications');
    await act(async () => sheetButton('Keep it').click());
    expect(h.del).not.toHaveBeenCalled();
    expect(row('Push notifications')).toBeTruthy();
  });

  it("a delete that doesn't save puts the notice back and says so", async () => {
    h.del.mockImplementation(async () => {
      throw new Error('offline');
    });
    await renderIt();
    await swipeAway('Push notifications');
    await act(async () => sheetButton('Delete').click());
    expect(row('Push notifications')).toBeTruthy();
    expect(h.toast.show).toHaveBeenCalledWith(expect.stringContaining("Couldn't delete that notification"), expect.objectContaining({ actionLabel: 'Retry' }));
  });

  it('without a swipe (keyboard, VoiceOver): the Delete button is reachable and does the same', async () => {
    await renderIt();
    const btn = row('A second notice').querySelector('.swipe-row-action');
    expect(btn.getAttribute('aria-label')).toBe('Delete notification: A second notice.');
    expect(btn.getAttribute('tabindex')).toBe('0');
    await act(async () => btn.click());
    await act(async () => sheetButton('Delete').click());
    expect(h.del).toHaveBeenCalledWith('n2');
  });
});
