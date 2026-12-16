import { describe, it, expect, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { increment: (n) => ({ __inc: n }), serverTimestamp: () => 'now' } }));
vi.mock('./leaderboardPoints.js', () => ({ cleanUserName: (n) => n || 'Explorer', leaderboardPointWrites: () => [] }));
const { referralDecision, payReferral, phoneKey, REFERRALS_PER_MONTH, REFERRALS_LIFETIME, REFERRER_BONUS_POINTS, REFERRED_BONUS_POINTS, NEW_ACCOUNT_WINDOW_MS } = await import('./referralBonus.js');

// The referral doc was written at T; a genuinely new account was made a few
// seconds before it (the app records it right as the account starts).
const T = Date.parse('2026-11-20T15:00:00Z');
const referral = { referrerUid: 'ref', referredUid: 'new', referredClaimed: false, referrerClaimed: false, createdAt: { toMillis: () => T } };
const month = '2026-11';
const NEW_ACCOUNT = { phoneNumber: '+13055550100', metadata: { creationTime: new Date(T - 5000).toUTCString() } };
const OLD_ACCOUNT = { phoneNumber: '+13055550100', metadata: { creationTime: new Date(T - 30 * 24 * 3600 * 1000).toUTCString() } };

describe('referral decision', () => {
  it('needs a verified phone, an unused number, a verified visit, and room under the caps', () => {
    const ok = { referral, phone: '+13055550100', phoneUsedBy: null, verifiedVisit: true, referrerStats: null, month, accountCreatedMs: T - 5000, referralCreatedMs: T };
    expect(referralDecision(ok)).toEqual({ pay: true });
    expect(referralDecision({ ...ok, phone: null }).reason).toBe('needs-phone');
    expect(referralDecision({ ...ok, phoneUsedBy: 'someone-else' }).reason).toBe('phone-used');
    expect(referralDecision({ ...ok, verifiedVisit: false }).reason).toBe('needs-verified-checkin');
    expect(referralDecision({ ...ok, referrerStats: { total: REFERRALS_LIFETIME } }).reason).toBe('referrer-cap');
    expect(referralDecision({ ...ok, referrerStats: { total: 1, month, monthCount: REFERRALS_PER_MONTH } }).reason).toBe('referrer-month-cap');
    expect(referralDecision({ ...ok, referrerStats: { total: 1, month: '2026-10', monthCount: REFERRALS_PER_MONTH } })).toEqual({ pay: true });
    expect(referralDecision({ ...ok, referral: { ...referral, referredClaimed: true, referrerClaimed: true } }).reason).toBe('already');
  });

  it('a genuinely new account only (2026-12-16): made at most 10 minutes before the referral', () => {
    const ok = { referral, phone: '+13055550100', phoneUsedBy: null, verifiedVisit: true, referrerStats: null, month, accountCreatedMs: T - 5000, referralCreatedMs: T };
    expect(referralDecision({ ...ok, accountCreatedMs: T - NEW_ACCOUNT_WINDOW_MS })).toEqual({ pay: true });
    expect(referralDecision({ ...ok, accountCreatedMs: T - NEW_ACCOUNT_WINDOW_MS - 1 }).reason).toBe('old-account');
    expect(referralDecision({ ...ok, accountCreatedMs: null }).reason).toBe('old-account');
    expect(referralDecision({ ...ok, referralCreatedMs: null }).reason).toBe('old-account');
  });

  it('self-share pays nothing', () => {
    const ok = { phone: '+13055550100', phoneUsedBy: null, verifiedVisit: true, referrerStats: null, month, accountCreatedMs: T, referralCreatedMs: T };
    expect(referralDecision({ ...ok, referral: { ...referral, referrerUid: 'new' } }).reason).toBe('self');
    expect(referralDecision({ ...ok, referral: { ...referral, referrerUid: '' } }).reason).toBe('self');
  });
});

function fakeDb(initial) {
  const docs = new Map(Object.entries(initial));
  const ref = (path) => ({ path, get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }) });
  return {
    docs,
    collection: (n) => ({
      doc: (id) => ref(`${n}/${id}`),
      where: (_f, _o, v) => ({ get: async () => ({ docs: [...docs.entries()].filter(([p, d]) => p.startsWith(`${n}/`) && d.userId === v).map(([, d]) => ({ data: () => d })) }) }),
    }),
    runTransaction: async (fn) =>
      fn({
        get: (r) => r.get(),
        set: (r, d, o) => docs.set(r.path, o?.merge ? { ...(docs.get(r.path) || {}), ...d } : d),
        update: (r, d) => docs.set(r.path, { ...docs.get(r.path), ...d }),
      }),
  };
}

describe('paying a referral', () => {
  const base = () => ({ 'referrals/new': { ...referral }, 'users/new': { username: 'n' }, 'users/ref': { username: 'r' } });
  const verified = { userId: 'new', visited: true, presence: { verified: true } };

  it('a new account pays the referrer 100 and the friend 50, once; records the phone and the referrer count', async () => {
    const db = fakeDb({ ...base(), 'checkins/new_x': verified });
    const out = await payReferral(db, 'new', { authUser: async () => NEW_ACCOUNT });
    expect(REFERRER_BONUS_POINTS).toBe(100);
    expect(REFERRED_BONUS_POINTS).toBe(50);
    expect(out).toMatchObject({ paid: true, referrerPoints: 100, referredPoints: 50 });
    expect(db.docs.get('users/new').bonusPoints).toEqual({ __inc: 50 });
    expect(db.docs.get('users/ref').bonusPoints).toEqual({ __inc: 100 });
    expect(db.docs.get(`referral_phones/${phoneKey('+13055550100')}`)).toMatchObject({ referredUid: 'new' });
    expect(db.docs.get('referral_stats/ref')).toMatchObject({ total: 1, monthCount: 1 });
    // The same sign-up again pays nothing.
    expect((await payReferral(db, 'new', { authUser: async () => NEW_ACCOUNT })).reason).toBe('already');
    expect(db.docs.get('users/ref').bonusPoints).toEqual({ __inc: 100 });
  });

  it('exploit: an old account that signs in through a link pays nobody', async () => {
    const db = fakeDb({ ...base(), 'checkins/new_x': verified });
    expect(await payReferral(db, 'new', { authUser: async () => OLD_ACCOUNT })).toEqual({ paid: false, reason: 'old-account' });
    expect(db.docs.get('users/new').bonusPoints).toBeUndefined();
    expect(db.docs.get('users/ref').bonusPoints).toBeUndefined();
    expect(db.docs.has(`referral_phones/${phoneKey('+13055550100')}`)).toBe(false);
  });

  it('exploit: a self-share pays nothing', async () => {
    const db = fakeDb({ 'referrals/new': { ...referral, referrerUid: 'new' }, 'users/new': { username: 'n' }, 'checkins/new_x': verified });
    expect((await payReferral(db, 'new', { authUser: async () => NEW_ACCOUNT })).reason).toBe('self');
    expect(db.docs.get('users/new').bonusPoints).toBeUndefined();
  });

  it('exploit: a throwaway account (email only, no visit) pays nobody', async () => {
    const db = fakeDb(base());
    expect((await payReferral(db, 'new', { authUser: async () => ({ phoneNumber: null }) })).reason).toBe('needs-phone');
    expect((await payReferral(db, 'new', { authUser: async () => NEW_ACCOUNT })).reason).toBe('needs-verified-checkin');
    expect(db.docs.get('users/new').bonusPoints).toBeUndefined();
  });

  it('exploit: the same phone number on a second account (the same person twice) pays nothing', async () => {
    const db = fakeDb({ ...base(), 'checkins/new_x': verified, [`referral_phones/${phoneKey('+13055550100')}`]: { referredUid: 'first' } });
    expect((await payReferral(db, 'new', { authUser: async () => NEW_ACCOUNT })).reason).toBe('phone-used');
    expect(db.docs.get('users/ref').bonusPoints).toBeUndefined();
  });

  it('exploit: a second new account by the same person, through the same link, pays once', async () => {
    const db = fakeDb({ ...base(), 'referrals/new2': { ...referral, referredUid: 'new2' }, 'users/new2': { username: 'n2' }, 'checkins/new_x': verified, 'checkins/new2_x': { ...verified, userId: 'new2' } });
    expect((await payReferral(db, 'new', { authUser: async () => NEW_ACCOUNT })).paid).toBe(true);
    expect((await payReferral(db, 'new2', { authUser: async () => NEW_ACCOUNT })).reason).toBe('phone-used');
    expect(db.docs.get('users/ref').bonusPoints).toEqual({ __inc: 100 });
  });
});

describe('a lookup that fails', () => {
  it('reads as "no phone", never a crash', async () => {
    const db = fakeDb({ 'referrals/new': { ...referral } });
    const out = await payReferral(db, 'new', {
      authUser: () => {
        throw new TypeError('not a function');
      },
    });
    expect(out.reason).toBe('needs-phone');
  });
});
