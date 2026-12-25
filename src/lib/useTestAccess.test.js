import { describe, it, expect, vi, beforeEach } from 'vitest';

// askTestAccess (owner, 2026-12-25): the server's answer decides; the owner
// keeps the tab only when the server can't be reached.
const refresh = vi.fn(async () => 't');
vi.mock('./firebase', () => ({ auth: { currentUser: { getIdToken: (f) => refresh(f) } } }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./apiBase', () => ({ API_BASE: 'https://x' }));
const { askTestAccess } = await import('./useTestAccess');
import { ADMIN_EMAILS } from './admins';

const reply = (status, body) => vi.fn(async () => ({ ok: status < 300, status, json: async () => body }));
const OWNER = { uid: 'o', email: ADMIN_EMAILS[0], emailVerified: true };

describe('askTestAccess', () => {
  beforeEach(() => refresh.mockClear());

  it('POSTs to /api/test-access with the sign-in and refreshes the token when the claim was just granted', async () => {
    const fetchImpl = reply(200, { allowed: true, claimGranted: true });
    expect(await askTestAccess(OWNER, { fetchImpl })).toEqual({ allowed: true, final: true });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://x/api/test-access');
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer t');
    expect(refresh).toHaveBeenCalledWith(true);
  });

  it('does not refresh when the claim was already there', async () => {
    expect(await askTestAccess(OWNER, { fetchImpl: reply(200, { allowed: true, claimGranted: false }) })).toEqual({ allowed: true, final: true });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a 403 is a firm no, even for the owner email', async () => {
    expect(await askTestAccess(OWNER, { fetchImpl: reply(403, { allowed: false }) })).toEqual({ allowed: false, final: true });
  });

  it('server unreachable: only the verified owner keeps the tab, and it is not final', async () => {
    const down = vi.fn(async () => {
      throw new Error('offline');
    });
    expect(await askTestAccess(OWNER, { fetchImpl: down })).toEqual({ allowed: true, final: false });
    expect(await askTestAccess({ ...OWNER, emailVerified: false }, { fetchImpl: reply(500, {}) })).toEqual({ allowed: false, final: false });
    expect(await askTestAccess({ uid: 'x', email: 'stranger@example.com', emailVerified: true }, { fetchImpl: down })).toEqual({ allowed: false, final: false });
  });
});
