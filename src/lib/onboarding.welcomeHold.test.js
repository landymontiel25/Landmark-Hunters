// Attack 4 (2026-12-18): the welcome +10 pays only a real account (a
// verified email, a phone, or a Google/Apple/phone sign-in, read from the
// ID token like firestore.rules isRealAccount). Any other account finishes
// onboarding with welcomeBonusHeld and no points, and claimHeldWelcomeBonus
// pays it once it's real. The rules side is in scripts/rules-test.mjs.
import { describe, it, expect, vi, beforeEach } from 'vitest';

let claims;
let commits;
const refreshes = [];
vi.mock('./firebase', () => ({
  db: {},
  auth: {
    get currentUser() {
      return {
        getIdTokenResult: async (force) => {
          refreshes.push(!!force);
          return { claims };
        },
      };
    },
  },
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  increment: (n) => ({ inc: n }),
  serverTimestamp: () => 'ts',
  deleteField: () => 'DELETE',
  writeBatch: () => {
    const ops = [];
    return { set: (path, data) => ops.push({ path, data }), commit: async () => commits.push(ops) };
  },
}));
vi.mock('./leaderboard', () => ({
  addLeaderboardPointsToBatch: (b, uid, _name, n) => b.set(`leaderboard_entries/weekly_${uid}`, { points: { inc: n } }),
}));

const { completeOnboarding, claimHeldWelcomeBonus, realAccountFromClaims, ONBOARDING_BONUS_POINTS } = await import('./onboarding.js');

const UNVERIFIED = { email: 'made-up@example.com', email_verified: false, firebase: { sign_in_provider: 'password' } };
const VERIFIED = { ...UNVERIFIED, email_verified: true };
const bonusWritten = () =>
  commits.flat().filter((op) => op.path.startsWith('users/')).reduce((n, op) => n + (op.data.bonusPoints?.inc || 0), 0);

beforeEach(() => {
  commits = [];
  refreshes.length = 0;
});

describe('realAccountFromClaims (the rules isRealAccount, from the token)', () => {
  it('a verified email, a phone number, or Google/Apple/phone sign-in; never a guest or an unverified email', () => {
    expect(realAccountFromClaims(VERIFIED)).toBe(true);
    expect(realAccountFromClaims(UNVERIFIED)).toBe(false);
    expect(realAccountFromClaims({ ...UNVERIFIED, phone_number: '+13055550100' })).toBe(true);
    for (const p of ['google.com', 'apple.com', 'phone']) expect(realAccountFromClaims({ email_verified: false, firebase: { sign_in_provider: p } })).toBe(true);
    expect(realAccountFromClaims({ email_verified: true, firebase: { sign_in_provider: 'anonymous' } })).toBe(false);
    expect(realAccountFromClaims(null)).toBe(false);
  });
});

describe('completeOnboarding', () => {
  it('an unverified email account finishes onboarding with the +10 held: no points, no marker, no board rise', async () => {
    claims = UNVERIFIED;
    expect(await completeOnboarding('u', 'Ann')).toBe('held');
    expect(commits).toEqual([[{ path: 'users/u', data: { onboardingCompleted: true, welcomeBonusHeld: true } }]]);
  });

  it('a verified account is paid the +10 in the write that finishes onboarding, as before', async () => {
    claims = VERIFIED;
    expect(await completeOnboarding('u', 'Ann')).toBe('paid');
    expect(commits[0].map((op) => op.path)).toEqual(['users/u', 'onboarding_payouts/u', 'leaderboard_entries/weekly_u']);
    expect(commits[0][0].data).toMatchObject({ onboardingCompleted: true, bonusPoints: { inc: ONBOARDING_BONUS_POINTS } });
  });

  // The scripted burst: 50 new accounts with made-up emails each finish
  // onboarding. Before: 50 x 10 = 500 welcome points written (with the
  // first itinerary +100, 5,500; api/_lib/firstItineraryBonus.test.js).
  it('a burst of 50 new unverified accounts writes 0 bonus points (the same burst verified: 500)', async () => {
    claims = UNVERIFIED;
    for (let i = 0; i < 50; i++) await completeOnboarding(`b${i}`, 'Bot');
    expect(bonusWritten()).toBe(0);
    commits = [];
    claims = VERIFIED;
    for (let i = 0; i < 50; i++) await completeOnboarding(`v${i}`, 'Real');
    expect(bonusWritten()).toBe(500);
  });
});

describe('claimHeldWelcomeBonus', () => {
  it('asks for a fresh token, and writes nothing while the account still is not real', async () => {
    claims = UNVERIFIED;
    expect(await claimHeldWelcomeBonus('u', 'Ann')).toBe('not-real');
    expect(refreshes).toEqual([true]);
    expect(commits).toEqual([]);
  });

  it('once verified: +10 with the marker and the boards, removing welcomeBonusHeld in the same write', async () => {
    claims = VERIFIED;
    expect(await claimHeldWelcomeBonus('u', 'Ann')).toBe('paid');
    expect(commits[0]).toEqual([
      { path: 'users/u', data: { bonusPoints: { inc: 10 }, welcomeBonusHeld: 'DELETE' } },
      { path: 'onboarding_payouts/u', data: { createdAt: 'ts' } },
      { path: 'leaderboard_entries/weekly_u', data: { points: { inc: 10 } } },
    ]);
  });
});
