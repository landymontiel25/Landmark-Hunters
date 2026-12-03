import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { isBlocked, isRateLimited, recordFailure, resetRateLimitsForTests } from './rateLimit.js';

const from = (ip) => ({ headers: { 'x-forwarded-for': ip } });
const OPTS = { limit: 3, windowMs: 60 * 1000 };

beforeEach(() => resetRateLimitsForTests());
afterEach(() => vi.useRealTimers());

describe('isRateLimited (every call counts)', () => {
  it('lets `limit` calls through per window, per IP or per uid', () => {
    for (let i = 0; i < 3; i++) expect(isRateLimited(from('1.1.1.1'), 'k', OPTS)).toBe(false);
    expect(isRateLimited(from('1.1.1.1'), 'k', OPTS)).toBe(true);
    expect(isRateLimited(from('1.1.1.1'), 'k', { ...OPTS, id: 'u1' })).toBe(false);
    expect(isRateLimited(from('2.2.2.2'), 'k', OPTS)).toBe(false);
  });
});

describe('isBlocked / recordFailure (only failures count)', () => {
  it('blocks an IP once it has `limit` failures, until the window ends', () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    for (let i = 0; i < 3; i++) {
      expect(isBlocked(from('1.1.1.1'), 'k', OPTS)).toBe(false);
      recordFailure(from('1.1.1.1'), 'k', OPTS);
    }
    expect(isBlocked(from('1.1.1.1'), 'k', OPTS)).toBe(true);
    expect(isBlocked(from('2.2.2.2'), 'k', OPTS)).toBe(false);
    vi.setSystemTime(61 * 1000);
    expect(isBlocked(from('1.1.1.1'), 'k', OPTS)).toBe(false);
  });

  it('checking is not counting, and failures are separate from isRateLimited', () => {
    for (let i = 0; i < 10; i++) expect(isBlocked(from('1.1.1.1'), 'k', OPTS)).toBe(false);
    for (let i = 0; i < 3; i++) recordFailure(from('1.1.1.1'), 'k', OPTS);
    expect(isRateLimited(from('1.1.1.1'), 'k', OPTS)).toBe(false);
  });
});
