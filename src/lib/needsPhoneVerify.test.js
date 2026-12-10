import { describe, it, expect } from 'vitest';
import { markPhoneVerified, needsPhoneVerify } from './needsPhoneVerify';

const fresh = { uid: 'u1', isAnonymous: false, email: 'a@b.co', phoneNumber: null };

describe('needsPhoneVerify', () => {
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
