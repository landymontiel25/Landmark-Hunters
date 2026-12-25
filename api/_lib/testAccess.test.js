import { describe, it, expect } from 'vitest';
import { testAccessAllowed, testTabEmails, TEST_TAB_ENV } from './testAccess.js';
import { ADMIN_EMAILS } from '../../src/lib/admins.js';

// Test tab access (owner, 2026-12-25): the owner plus TEST_TAB_EMAILS, by
// verified email only. Placeholder addresses; no real list value is here.
const OWNER = ADMIN_EMAILS[0];
const env = (v) => ({ [TEST_TAB_ENV]: v });
const acct = (email, emailVerified = true) => ({ uid: 'u', email, emailVerified });

describe('testAccessAllowed', () => {
  it('allows the owner, with the env var set or empty', () => {
    expect(testAccessAllowed(acct(OWNER), env('family@example.com'))).toBe(true);
    expect(testAccessAllowed(acct(OWNER), {})).toBe(true);
    expect(testAccessAllowed(acct(OWNER.toUpperCase()), env(''))).toBe(true);
  });

  it('allows an email listed in TEST_TAB_EMAILS, any case and spacing', () => {
    const e = env(' Family@Example.com , other@example.com,,');
    expect(testAccessAllowed(acct('family@example.com'), e)).toBe(true);
    expect(testAccessAllowed(acct('OTHER@example.com'), e)).toBe(true);
  });

  it('refuses an unverified email, even the owner or a listed one', () => {
    expect(testAccessAllowed(acct(OWNER, false), {})).toBe(false);
    expect(testAccessAllowed(acct('family@example.com', false), env('family@example.com'))).toBe(false);
  });

  it('refuses anyone else, a missing email and no account', () => {
    const e = env('family@example.com');
    expect(testAccessAllowed(acct('stranger@example.com'), e)).toBe(false);
    expect(testAccessAllowed(acct(''), e)).toBe(false);
    expect(testAccessAllowed(null, e)).toBe(false);
  });

  it('with the env var empty or unset, only the owner is on the list', () => {
    expect(testTabEmails({})).toEqual([OWNER]);
    expect(testTabEmails(env(' , '))).toEqual([OWNER]);
    expect(testAccessAllowed(acct('family@example.com'), {})).toBe(false);
  });
});
