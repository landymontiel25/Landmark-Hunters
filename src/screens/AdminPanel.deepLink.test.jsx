// @vitest-environment jsdom
// A deep link to /admin (security pass, 2026-12-31), through the real Admin
// Mode gate (lib/AdminModeContext.jsx): only the allow-listed admin with a
// verified email gets the panel; signed out, a guest, anyone else, or the
// admin's address before it is verified all land on the Map. The server and
// firestore.rules check every admin write again (docs/admin-access.md).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let auth = { user: null, loading: false };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/adminSettings', () => ({ DEFAULT_ADMIN_SETTINGS: { adminMode: false, checkinAnywhere: false }, subscribeAdminSettings: () => () => {}, saveAdminSettings: vi.fn(async () => {}) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock('../lib/announcement', () => ({ subscribeAnnouncement: (cb) => (cb(''), () => {}), setAnnouncement: vi.fn(), clearAnnouncement: vi.fn(), ANNOUNCEMENT_MAX: 280 }));
vi.mock('../lib/onboardingSave', () => ({ restartOnboardingAsNew: vi.fn() }));
const { default: AdminPanel } = await import('./AdminPanel.jsx');
const { AdminModeProvider } = await import('../lib/AdminModeContext.jsx');

async function render(path) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  await act(async () =>
    createRoot(el).render(
      <AdminModeProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/admin" element={<AdminPanel />} />
            <Route path="/" element={<p>map</p>} />
          </Routes>
        </MemoryRouter>
      </AdminModeProvider>
    )
  );
  return el;
}
afterEach(() => (document.body.innerHTML = ''));

describe('/admin deep links', () => {
  it.each([
    ['signed out', null],
    ['a guest', { uid: 'g', isAnonymous: true, email: null, emailVerified: false }],
    ['another account', { uid: 'x', email: 'someone@example.com', emailVerified: true }],
    ["the admin's address, not verified", { uid: 'u', email: 'landymontiel25@gmail.com', emailVerified: false }],
  ])('%s lands on the Map', async (_who, user) => {
    auth = { user, loading: false };
    expect((await render('/admin?tab=tools')).textContent).toBe('map');
  });

  it('the verified admin gets the panel', async () => {
    auth = { user: { uid: 'me', email: 'landymontiel25@gmail.com', emailVerified: true }, loading: false };
    expect((await render('/admin')).textContent).toContain('Admin Mode');
  });
});
