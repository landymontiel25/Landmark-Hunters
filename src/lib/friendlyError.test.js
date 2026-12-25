import { describe, it, expect, afterEach, vi } from 'vitest';
import { friendlyError, fetchJson, isRetryable, isAppCheckFailure, OFFLINE_MESSAGE } from './friendlyError';

afterEach(() => vi.unstubAllGlobals());

describe('friendlyError', () => {
  it('maps Firebase codes to plain language', () => {
    expect(friendlyError({ code: 'unavailable' })).toMatch(/Can't reach the server/);
    expect(friendlyError({ code: 'permission-denied' })).toMatch(/permission/);
  });

  it('prefers the server-written message from our own API', () => {
    expect(friendlyError({ userMessage: 'Sign in to use the AI features.', status: 401 })).toBe(
      'Sign in to use the AI features.'
    );
  });

  it('maps HTTP status when there is no server message', () => {
    expect(friendlyError({ status: 503 })).toMatch(/temporarily unavailable/);
  });

  it('turns a failed fetch into a connection message', () => {
    expect(friendlyError(new TypeError('Failed to fetch'))).toMatch(/connection/);
  });

  it('never leaks raw backend text', () => {
    expect(friendlyError(new Error('FirebaseError: [code=internal] stack trace'))).toBe('Something went wrong. Try again.');
  });

  it('never shows a raw auth/ code from a token refresh or similar', () => {
    expect(friendlyError({ code: 'auth/network-request-failed', message: 'Firebase: Error (auth/network-request-failed).' })).toBe(
      'Network error. Check your connection and try again.'
    );
    expect(friendlyError({ code: 'auth/some-new-code' })).not.toMatch(/auth\//);
  });

  it('says offline when the device is offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(friendlyError({ code: 'unavailable' })).toBe(OFFLINE_MESSAGE);
  });
});

describe('fetchJson', () => {
  it('throws with status and the server message', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 429, json: async () => ({ error: 'Slow down.' }) }));
    await expect(fetchJson('/api/x')).rejects.toMatchObject({ status: 429, userMessage: 'Slow down.' });
  });

  it('returns parsed JSON on success', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => ({ a: 1 }) }));
    await expect(fetchJson('/api/x')).resolves.toEqual({ a: 1 });
  });

  it('turns an HTML error page into a friendly message, never a parse error', async () => {
    vi.stubGlobal('fetch', async () => ({
      ok: false,
      status: 504,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    }));
    const err = await fetchJson('/api/x').catch((e) => e);
    expect(friendlyError(err)).toMatch(/took too long/);
    expect(friendlyError(err)).not.toMatch(/Unexpected|token/);
  });

  it('does not call a missing API route "that was removed"', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404, json: async () => null }));
    const err = await fetchJson('/api/x').catch((e) => e);
    expect(friendlyError(err)).not.toMatch(/couldn't find/i);
  });

  it('ends a hung call with a took-too-long message', async () => {
    vi.stubGlobal(
      'fetch',
      (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))
    );
    const err = await fetchJson('/api/x', {}, { timeoutMs: 10 }).catch((e) => e);
    expect(friendlyError(err)).toMatch(/took too long/);
  });
});

describe('isRetryable', () => {
  it('is false for our own plain-language answers, true for real failures', () => {
    const own = Object.assign(new Error('x'), { userMessage: 'You already sent @bob a request.' });
    expect(isRetryable(own)).toBe(false);
    expect(isRetryable({ code: 'unavailable' })).toBe(true);
    expect(isRetryable(Object.assign(new Error('x'), { userMessage: 'Busy', status: 503 }))).toBe(true);
    expect(isRetryable(null)).toBe(true);
  });
});

describe('isAppCheckFailure', () => {
  it("is the server's 401 app-check-failed only, never a plain 401", () => {
    expect(isAppCheckFailure(401, { code: 'app-check-failed' })).toBe(true);
    expect(isAppCheckFailure(401, { error: 'Sign in first.' })).toBe(false);
    expect(isAppCheckFailure(401, null)).toBe(false);
    expect(isAppCheckFailure(403, { code: 'app-check-failed' })).toBe(false);
  });
});
