import { describe, it, expect, vi } from 'vitest';

vi.mock('./apiBase', () => ({ API_BASE: 'https://x' }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
const { signOutEverywhereOnServer } = await import('./accountApi.js');

describe('signOutEverywhereOnServer (attack 15)', () => {
  it('POSTs to /api/sign-out-everywhere with the sign-in', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, validSince: 5 }) }));
    expect(await signOutEverywhereOnServer({ fetchImpl })).toEqual({ ok: true, validSince: 5 });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://x/api/sign-out-everywhere');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer t');
  });
  it("throws with the server's plain message", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ error: 'Too many tries. Wait a bit, then try again.' }) }));
    await expect(signOutEverywhereOnServer({ fetchImpl })).rejects.toMatchObject({ status: 429, userMessage: 'Too many tries. Wait a bit, then try again.' });
  });
});
