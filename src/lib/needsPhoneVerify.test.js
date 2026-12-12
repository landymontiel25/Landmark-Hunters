import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PHONE_VERIFY_AT_SIGNUP } from './featureFlags';
import { markPhoneVerified, needsPhoneVerify } from './needsPhoneVerify';

// The switch (featureFlags.js), flipped per test: the real file keeps it off.
const flag = vi.hoisted(() => ({ on: true }));
vi.mock('./featureFlags', async (orig) => ({
  ...(await orig()),
  get PHONE_VERIFY_AT_SIGNUP() {
    return flag.on;
  },
}));

const fresh = { uid: 'u1', isAnonymous: false, email: 'a@b.co', phoneNumber: null };

describe('needsPhoneVerify: PHONE_VERIFY_AT_SIGNUP off (owner, 2026-12-11)', () => {
  beforeEach(() => {
    flag.on = false;
  });
  afterEach(() => {
    flag.on = true;
  });

  it('the mock flips the switch the module reads', () => {
    expect(PHONE_VERIFY_AT_SIGNUP).toBe(false);
  });

  it('never asks anyone, not even a brand-new account with no number', () => {
    expect(needsPhoneVerify(fresh, { newAccount: true })).toBe(false);
    expect(needsPhoneVerify({ ...fresh, uid: 'u-mid' }, { newAccount: true })).toBe(false);
    expect(needsPhoneVerify(fresh)).toBe(false);
  });
});

describe('needsPhoneVerify (switch on)', () => {
  it('is true for a new, signed-in, non-anonymous account with no phone number', () => {
    expect(needsPhoneVerify(fresh, { newAccount: true })).toBe(true);
  });

  it('is false when nobody is signed in', () => {
    expect(needsPhoneVerify(null, { newAccount: true })).toBe(false);
    expect(needsPhoneVerify(undefined, { newAccount: true })).toBe(false);
  });

  it('is false for a guest (anonymous)', () => {
    expect(needsPhoneVerify({ ...fresh, isAnonymous: true }, { newAccount: true })).toBe(false);
  });

  it('is false once Firebase Auth has a phone number', () => {
    expect(needsPhoneVerify({ ...fresh, phoneNumber: '+13055550100' }, { newAccount: true })).toBe(false);
  });

  it('is false for an account that is not new (finished onboarding, or from before)', () => {
    expect(needsPhoneVerify(fresh, { newAccount: false })).toBe(false);
    expect(needsPhoneVerify(fresh)).toBe(false);
  });

  it('only reads the auth record: a phone saved elsewhere on the object does not count', () => {
    expect(needsPhoneVerify({ ...fresh, profile: { phone: '+13055550100' } }, { newAccount: true })).toBe(true);
  });

  it('is false for an account that confirmed a code this session, and only that one', () => {
    markPhoneVerified('u-verified');
    expect(needsPhoneVerify({ ...fresh, uid: 'u-verified' }, { newAccount: true })).toBe(false);
    expect(needsPhoneVerify({ ...fresh, uid: 'u-other' }, { newAccount: true })).toBe(true);
  });
});
