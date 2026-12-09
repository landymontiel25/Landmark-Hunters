// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
});

async function setup(authMock = {}, extra = {}) {
  const fb = { auth: { currentUser: null }, firebaseEnabled: true };
  let authCb = null;
  const calls = { sendEmailVerification: vi.fn(async () => {}), recordReferralIfPending: vi.fn(async () => {}), releaseGuestPayouts: vi.fn(async () => null) };
  vi.doMock('./firebase', () => fb);
  vi.doMock('firebase/auth', () => ({
    onAuthStateChanged: (_a, cb) => {
      authCb = cb;
      return () => {};
    },
    createUserWithEmailAndPassword: async () => ({ user: fb.auth.currentUser }),
    signInWithEmailAndPassword: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    sendEmailVerification: calls.sendEmailVerification,
    reload: vi.fn(async () => {}),
    updateProfile: vi.fn(async () => {}),
    signOut: vi.fn(),
    reauthenticateWithCredential: vi.fn(async () => {}),
    reauthenticateWithPopup: vi.fn(async () => {}),
    EmailAuthProvider: { credential: () => ({}) },
    deleteUser: vi.fn(async () => {}),
    updatePassword: vi.fn(),
    GoogleAuthProvider: class {},
    signInWithPopup: vi.fn(),
    getAdditionalUserInfo: vi.fn(),
    signInAnonymously: vi.fn(),
    linkWithCredential: vi.fn(),
    linkWithPopup: vi.fn(),
    signInWithCredential: vi.fn(),
    ...authMock,
  }));
  calls.clearLocalAccountStorage = vi.fn();
  calls.deleteAccountData = vi.fn(async () => {});
  vi.doMock('./accountDeletion', () => ({ deleteAccountData: calls.deleteAccountData, clearLocalAccountStorage: calls.clearLocalAccountStorage, clearSensitiveLocalStorage: () => {} }));
  vi.doMock('./referrals', () => ({ recordReferralIfPending: calls.recordReferralIfPending }));
  vi.doMock('./friends', () => ({ touchLastActive: async () => {} }));
  vi.doMock('./openDays', () => ({ recordOpenDay: async () => {} }));
  vi.doMock('./onboardingSave', () => ({ markNewSignup: async () => {} }));
  vi.doMock('./pushSignOut', () => ({ cleanUpPushOnSignOut: async () => {} }));
  calls.markGuestPayoutsPending = vi.fn();
  calls.pending = new Set();
  calls.heldRemote = new Set();
  vi.doMock('./guestPayouts', () => ({
    releaseGuestPayouts: calls.releaseGuestPayouts,
    markGuestPayoutsPending: calls.markGuestPayoutsPending,
    guestPayoutsPending: (uid) => calls.pending.has(uid),
    hasHeldCheckins: async (uid) => calls.heldRemote.has(uid),
  }));
  Object.entries(extra).forEach(([k, v]) => vi.doMock(k, () => v));
  const { AuthProvider, useAuth } = await import('./AuthContext.jsx');
  const probe = {};
  function Probe() {
    probe.ctx = useAuth();
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    )
  );
  const signIn = (u) => {
    fb.auth.currentUser = u;
    return act(async () => authCb(u));
  };
  return { fb, probe, signIn, calls };
}

describe('refreshUser', () => {
  it('re-renders with emailVerified=true when reload() flips it on the same object', async () => {
    const cur = { uid: 'A', emailVerified: false };
    const { probe, signIn } = await setup({
      reload: async (u) => {
        u.emailVerified = true; // Firebase mutates currentUser in place
      },
    });
    await signIn(cur);
    expect(probe.ctx.user.emailVerified).toBe(false);
    await act(async () => probe.ctx.refreshUser());
    // A new object, or consumers keyed on `user` never re-render (the
    // banner read the same mutated object and stayed up).
    expect(probe.ctx.user).not.toBe(cur);
    expect(probe.ctx.user.emailVerified).toBe(true);
    expect(probe.ctx.user.uid).toBe('A');
  });

  it('keeps the same user reference when nothing changed', async () => {
    const cur = { uid: 'A', emailVerified: false };
    const { probe, signIn } = await setup();
    await signIn(cur);
    const before = probe.ctx.user;
    await act(async () => probe.ctx.refreshUser());
    expect(probe.ctx.user).toBe(before);
  });
});

describe('signUpEmail', () => {
  it('sends no verification email and still records the referral when updateProfile fails', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { fb, probe, calls } = await setup({
      updateProfile: async () => {
        throw new Error('network');
      },
    });
    fb.auth.currentUser = { uid: 'N', emailVerified: false };
    let result;
    await act(async () => {
      result = await probe.ctx.signUpEmail('a@b.co', 'pw123456', 'Ann');
    });
    expect(result).toEqual({ user: fb.auth.currentUser, switchedToExisting: false });
    // No verification email on sign-up: the account works right away.
    expect(calls.sendEmailVerification).not.toHaveBeenCalled();
    expect(calls.recordReferralIfPending).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('signUpEmail display name', () => {
  it('trims and caps the name at 200 chars (the firestore.rules userName limit)', async () => {
    const updateProfile = vi.fn(async () => {});
    const { fb, probe } = await setup({ updateProfile });
    fb.auth.currentUser = { uid: 'N', emailVerified: false };
    await act(async () => {
      await probe.ctx.signUpEmail('a@b.co', 'pw123456', `  ${'x'.repeat(300)}  `);
    });
    expect(updateProfile.mock.calls[0][1].displayName).toBe('x'.repeat(200));
  });
});

describe('guest accounts', () => {
  const guestMocks = () => {
    const markNewSignup = vi.fn(async () => {});
    return { markNewSignup, extra: { './onboardingSave': { markNewSignup } } };
  };

  it('startGuest signs in anonymously once and marks the sign-up then', async () => {
    const { markNewSignup, extra } = guestMocks();
    const anon = { uid: 'G', isAnonymous: true };
    let fbRef;
    const signInAnonymously = vi.fn(async () => {
      fbRef.auth.currentUser = anon;
      return { user: anon };
    });
    const { fb, probe } = await setup({ signInAnonymously }, extra);
    fbRef = fb;
    fb.auth.authStateReady = vi.fn(async () => {});
    let a;
    let b;
    await act(async () => {
      [a, b] = await Promise.all([probe.ctx.startGuest(), probe.ctx.startGuest()]);
    });
    expect(a).toBe(anon);
    expect(b).toBe(anon);
    expect(fb.auth.authStateReady).toHaveBeenCalled();
    // Idempotent: a later call reuses the signed-in guest.
    await act(async () => probe.ctx.startGuest());
    expect(signInAnonymously).toHaveBeenCalledTimes(1);
    expect(markNewSignup).toHaveBeenCalledTimes(1);
    expect(markNewSignup).toHaveBeenCalledWith('G');
  });

  it('startGuest marks this device as holding guest points', async () => {
    const anon = { uid: 'G', isAnonymous: true };
    let fbRef;
    const { fb, probe, calls } = await setup({
      signInAnonymously: vi.fn(async () => {
        fbRef.auth.currentUser = anon;
        return { user: anon };
      }),
    });
    fbRef = fb;
    await act(async () => probe.ctx.startGuest());
    expect(calls.markGuestPayoutsPending).toHaveBeenCalledWith('G');
  });

  it('app start: a linked account with held guest points on this device asks for them once', async () => {
    const { signIn, calls } = await setup();
    calls.pending.add('G');
    await signIn({ uid: 'G', isAnonymous: false, email: 'a@b.co' });
    await signIn({ uid: 'G', isAnonymous: false, email: 'a@b.co' });
    expect(calls.releaseGuestPayouts).toHaveBeenCalledTimes(1);
    expect(calls.releaseGuestPayouts).toHaveBeenCalledWith({ uid: 'G' });
  });

  it("app start: no marker here, but the account's own check-ins still show one held: asks once", async () => {
    const { signIn, calls } = await setup();
    calls.heldRemote.add('G');
    await act(async () => {
      await signIn({ uid: 'G', isAnonymous: false, email: 'a@b.co' });
    });
    await act(async () => {});
    expect(calls.releaseGuestPayouts).toHaveBeenCalledTimes(1);
    expect(calls.releaseGuestPayouts).toHaveBeenCalledWith({ uid: 'G' });
  });

  const guestUser = () => ({ uid: 'G', isAnonymous: true, providerData: [], getIdToken: vi.fn(async () => 't') });

  it('a guest deletes without reauthenticating: fresh token, server wipe, then sign out once the server deleted the sign-in', async () => {
    const reauthenticateWithCredential = vi.fn();
    const reauthenticateWithPopup = vi.fn();
    const deleteUser = vi.fn();
    const signOut = vi.fn(async () => {});
    const { probe, signIn, calls } = await setup({ reauthenticateWithCredential, reauthenticateWithPopup, deleteUser, signOut });
    calls.deleteAccountData.mockImplementation(async () => ({ serverWiped: true, authDeleted: true }));
    const guest = guestUser();
    await signIn(guest);
    await act(async () => probe.ctx.deleteAccount());
    expect(reauthenticateWithCredential).not.toHaveBeenCalled();
    expect(reauthenticateWithPopup).not.toHaveBeenCalled();
    expect(guest.getIdToken).toHaveBeenCalledWith(true);
    expect(calls.deleteAccountData).toHaveBeenCalledWith('G', { requireServer: true });
    expect(guest.getIdToken.mock.invocationCallOrder[0]).toBeLessThan(calls.deleteAccountData.mock.invocationCallOrder[0]);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
    expect(calls.clearLocalAccountStorage).toHaveBeenCalledWith('G');
  });

  it("a guest whose sign-in the server didn't delete deletes it itself, after the wipe", async () => {
    const deleteUser = vi.fn(async () => {});
    const reload = vi.fn(async () => {});
    const { probe, signIn, calls } = await setup({ deleteUser, reload });
    calls.deleteAccountData.mockImplementation(async () => ({ serverWiped: true, authDeleted: false }));
    const guest = guestUser();
    await signIn(guest);
    await act(async () => probe.ctx.deleteAccount());
    expect(deleteUser).toHaveBeenCalledWith(guest);
    expect(calls.deleteAccountData.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0]);
    expect(reload.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0]);
    expect(calls.clearLocalAccountStorage).toHaveBeenCalledWith('G');
  });

  it('a guest linked while the wipe ran is signed out, never deleted (the server kept its sign-in)', async () => {
    const deleteUser = vi.fn();
    const signOut = vi.fn(async () => {});
    // Linking elsewhere: reload() finds the account no longer anonymous.
    const reload = vi.fn(async (u) => {
      u.isAnonymous = false;
    });
    const { probe, signIn, calls } = await setup({ deleteUser, signOut, reload });
    calls.deleteAccountData.mockImplementation(async () => ({ serverWiped: true, authDeleted: false }));
    const guest = guestUser();
    await signIn(guest);
    await act(async () => probe.ctx.deleteAccount());
    expect(reload).toHaveBeenCalledWith(guest);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
    expect(calls.clearLocalAccountStorage).toHaveBeenCalledWith('G');
  });

  it("a guest's failed server wipe throws, signs nothing out and keeps the account, so they can retry", async () => {
    const deleteUser = vi.fn();
    const signOut = vi.fn();
    const { probe, signIn, calls } = await setup({ deleteUser, signOut });
    const err = Object.assign(new Error('down'), { userMessage: "Couldn't delete all your data. Try again." });
    calls.deleteAccountData.mockImplementation(async () => {
      throw err;
    });
    await signIn(guestUser());
    let caught;
    await act(async () => {
      caught = await probe.ctx.deleteAccount().catch((e) => e);
    });
    expect(caught).toBe(err);
    expect(signOut).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
    expect(calls.clearLocalAccountStorage).not.toHaveBeenCalled();
  });

  it("a guest's own sign-in delete failing for any reason still throws", async () => {
    const boom = Object.assign(new Error('net'), { code: 'auth/network-request-failed' });
    const { probe, signIn, calls } = await setup({
      deleteUser: vi.fn(async () => {
        throw boom;
      }),
    });
    calls.deleteAccountData.mockImplementation(async () => ({ serverWiped: true, authDeleted: false }));
    await signIn(guestUser());
    let caught;
    await act(async () => {
      caught = await probe.ctx.deleteAccount().catch((e) => e);
    });
    expect(caught).toBe(boom);
    expect(calls.clearLocalAccountStorage).not.toHaveBeenCalled();
  });

  it('a password account still reauthenticates; a recent-login error throws without signing out or clearing storage', async () => {
    const reauthenticateWithCredential = vi.fn(async () => {});
    const signOut = vi.fn();
    const deleteUser = vi.fn(async () => {
      throw Object.assign(new Error('old'), { code: 'auth/requires-recent-login' });
    });
    const { probe, signIn, calls } = await setup({ reauthenticateWithCredential, deleteUser, signOut });
    await signIn({ uid: 'R', isAnonymous: false, email: 'r@x.co', providerData: [{ providerId: 'password' }], getIdToken: async () => 't' });
    let caught;
    await act(async () => {
      caught = await probe.ctx.deleteAccount('pw').catch((e) => e);
    });
    expect(reauthenticateWithCredential).toHaveBeenCalled();
    expect(calls.deleteAccountData).toHaveBeenCalledWith('R');
    expect(caught?.code).toBe('auth/requires-recent-login');
    expect(signOut).not.toHaveBeenCalled();
    expect(calls.clearLocalAccountStorage).not.toHaveBeenCalled();
  });

  it('a Google account reauthenticates with the popup and surfaces requires-recent-login', async () => {
    const reauthenticateWithPopup = vi.fn(async () => {});
    const reauthenticateWithCredential = vi.fn();
    const signOut = vi.fn();
    const deleteUser = vi.fn(async () => {
      throw Object.assign(new Error('old'), { code: 'auth/requires-recent-login' });
    });
    const { probe, signIn, calls } = await setup({ reauthenticateWithPopup, reauthenticateWithCredential, deleteUser, signOut });
    await signIn({ uid: 'R', isAnonymous: false, email: 'r@gmail.com', providerData: [{ providerId: 'google.com' }], getIdToken: async () => 't' });
    let caught;
    await act(async () => {
      caught = await probe.ctx.deleteAccount().catch((e) => e);
    });
    expect(reauthenticateWithPopup).toHaveBeenCalled();
    expect(reauthenticateWithCredential).not.toHaveBeenCalled();
    expect(caught?.code).toBe('auth/requires-recent-login');
    expect(signOut).not.toHaveBeenCalled();
    expect(calls.clearLocalAccountStorage).not.toHaveBeenCalled();
  });

  it('app start: no call for a guest still signed in, or an account never a guest here', async () => {
    const { signIn, calls } = await setup();
    calls.pending.add('G');
    await signIn({ uid: 'G', isAnonymous: true });
    await signIn({ uid: 'R', isAnonymous: false, email: 'r@x.co' });
    expect(calls.releaseGuestPayouts).not.toHaveBeenCalled();
  });

  it('startGuest never replaces a signed-in account', async () => {
    const { markNewSignup, extra } = guestMocks();
    const signInAnonymously = vi.fn();
    const { probe, signIn } = await setup({ signInAnonymously }, extra);
    await signIn({ uid: 'R', isAnonymous: false, email: 'r@x.co' });
    let res;
    await act(async () => {
      res = await probe.ctx.startGuest();
    });
    expect(res.uid).toBe('R');
    expect(signInAnonymously).not.toHaveBeenCalled();
    expect(markNewSignup).not.toHaveBeenCalled();
  });

  it('isGuest follows user.isAnonymous', async () => {
    const { probe, signIn } = await setup();
    expect(probe.ctx.isGuest).toBe(false);
    await signIn({ uid: 'G', isAnonymous: true });
    expect(probe.ctx.isGuest).toBe(true);
    await signIn({ uid: 'R', isAnonymous: false });
    expect(probe.ctx.isGuest).toBe(false);
  });

  it('signUpEmail links a guest instead of creating a new account, keeping the uid', async () => {
    const { markNewSignup, extra } = guestMocks();
    const createUserWithEmailAndPassword = vi.fn();
    const credential = vi.fn((email, password) => ({ email, password }));
    const linkWithCredential = vi.fn(async (u) => {
      u.isAnonymous = false;
      u.email = 'a@b.co';
      return { user: u };
    });
    const updateProfile = vi.fn(async () => {});
    const { probe, signIn, calls } = await setup(
      { createUserWithEmailAndPassword, linkWithCredential, updateProfile, EmailAuthProvider: { credential } },
      extra
    );
    const guest = { uid: 'G', isAnonymous: true, emailVerified: false };
    await signIn(guest);
    expect(probe.ctx.isGuest).toBe(true);
    let result;
    await act(async () => {
      result = await probe.ctx.signUpEmail('a@b.co', 'pw123456', 'Ann');
    });
    expect(createUserWithEmailAndPassword).not.toHaveBeenCalled();
    expect(credential).toHaveBeenCalledWith('a@b.co', 'pw123456');
    expect(linkWithCredential).toHaveBeenCalledWith(guest, { email: 'a@b.co', password: 'pw123456' });
    expect(result).toEqual({ user: guest, switchedToExisting: false });
    expect(updateProfile.mock.calls[0][1].displayName).toBe('Ann');
    expect(calls.sendEmailVerification).not.toHaveBeenCalled();
    expect(calls.recordReferralIfPending).toHaveBeenCalledWith(guest);
    // Marked once at startGuest; createdAt can't be written twice.
    expect(markNewSignup).not.toHaveBeenCalled();
    // The guest's held check-in points are released once, after the link.
    expect(calls.releaseGuestPayouts).toHaveBeenCalledTimes(1);
    expect(probe.ctx.isGuest).toBe(false);
    expect(probe.ctx.user.email).toBe('a@b.co');
    expect(probe.ctx.user.displayName).toBe('Ann');
  });

  it('signUpEmail signs into the existing account when the email is taken', async () => {
    const { markNewSignup, extra } = guestMocks();
    const existing = { uid: 'E', isAnonymous: false };
    const linkWithCredential = vi.fn(async () => {
      throw Object.assign(new Error('in use'), { code: 'auth/email-already-in-use' });
    });
    const signInWithEmailAndPassword = vi.fn(async () => ({ user: existing }));
    const { probe, signIn, calls } = await setup({ linkWithCredential, signInWithEmailAndPassword }, extra);
    await signIn({ uid: 'G', isAnonymous: true });
    let result;
    await act(async () => {
      result = await probe.ctx.signUpEmail('a@b.co', 'pw123456', 'Ann');
    });
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'a@b.co', 'pw123456');
    expect(result).toEqual({ user: existing, switchedToExisting: true });
    expect(calls.releaseGuestPayouts).not.toHaveBeenCalled();
    // The guest's local leftovers (held-points marker, cache) are dropped.
    expect(calls.clearLocalAccountStorage).toHaveBeenCalledWith('G');
    expect(calls.sendEmailVerification).not.toHaveBeenCalled();
    expect(calls.recordReferralIfPending).not.toHaveBeenCalled();
    expect(markNewSignup).not.toHaveBeenCalled();
  });

  it("signing in from a guest drops the guest's local data, like the sign-up switch", async () => {
    const existing = { uid: 'E', isAnonymous: false };
    const signInWithEmailAndPassword = vi.fn(async () => ({ user: existing }));
    const { probe, signIn, calls } = await setup({ signInWithEmailAndPassword });
    await signIn({ uid: 'G', isAnonymous: true });
    await act(async () => {
      await probe.ctx.signInEmail('a@b.co', 'pw123456');
    });
    expect(signInWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'a@b.co', 'pw123456');
    expect(calls.clearLocalAccountStorage).toHaveBeenCalledWith('G');
  });

  it('signing in with no guest clears nothing', async () => {
    const signInWithEmailAndPassword = vi.fn(async () => ({ user: { uid: 'E' } }));
    const { probe, calls } = await setup({ signInWithEmailAndPassword });
    await act(async () => {
      await probe.ctx.signInEmail('a@b.co', 'pw123456');
    });
    expect(calls.clearLocalAccountStorage).not.toHaveBeenCalled();
  });

  it('a failed sign-in from a guest keeps its data', async () => {
    const signInWithEmailAndPassword = vi.fn(async () => {
      throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' });
    });
    const { probe, signIn, calls } = await setup({ signInWithEmailAndPassword });
    await signIn({ uid: 'G', isAnonymous: true });
    await act(async () => {
      await probe.ctx.signInEmail('a@b.co', 'nope').catch(() => {});
    });
    expect(calls.clearLocalAccountStorage).not.toHaveBeenCalled();
  });

  it('signUpEmail reports the original error when the existing account rejects the password', async () => {
    const inUse = Object.assign(new Error('in use'), { code: 'auth/email-already-in-use' });
    const { probe, signIn } = await setup({
      linkWithCredential: async () => {
        throw inUse;
      },
      signInWithEmailAndPassword: async () => {
        throw Object.assign(new Error('bad'), { code: 'auth/invalid-credential' });
      },
    });
    await signIn({ uid: 'G', isAnonymous: true });
    let caught;
    await act(async () => {
      caught = await probe.ctx.signUpEmail('a@b.co', 'nope', 'Ann').catch((e) => e);
    });
    expect(caught).toBe(inUse);
  });

  it('signUpEmail for a non-guest still creates the account and marks the sign-up', async () => {
    const { markNewSignup, extra } = guestMocks();
    const linkWithCredential = vi.fn();
    const created = { uid: 'N', emailVerified: false };
    const createUserWithEmailAndPassword = vi.fn(async () => ({ user: created }));
    const { probe, calls } = await setup({ linkWithCredential, createUserWithEmailAndPassword }, extra);
    let result;
    await act(async () => {
      result = await probe.ctx.signUpEmail('a@b.co', 'pw123456', 'Ann');
    });
    expect(createUserWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), 'a@b.co', 'pw123456');
    expect(linkWithCredential).not.toHaveBeenCalled();
    expect(result).toEqual({ user: created, switchedToExisting: false });
    expect(markNewSignup).toHaveBeenCalledWith('N');
    expect(calls.releaseGuestPayouts).not.toHaveBeenCalled();
    expect(calls.sendEmailVerification).not.toHaveBeenCalled();
    expect(calls.recordReferralIfPending).toHaveBeenCalledWith(created);
  });

  it('signInWithGoogle links a guest with the popup and counts it as a new account', async () => {
    const { markNewSignup, extra } = guestMocks();
    const signInWithPopup = vi.fn();
    const linkWithPopup = vi.fn(async (u) => {
      u.isAnonymous = false;
      return { user: u };
    });
    const { probe, signIn, calls } = await setup(
      { signInWithPopup, linkWithPopup, GoogleAuthProvider: class { addScope() {} } },
      extra
    );
    const guest = { uid: 'G', isAnonymous: true };
    await signIn(guest);
    let result;
    await act(async () => {
      result = await probe.ctx.signInWithGoogle();
    });
    expect(signInWithPopup).not.toHaveBeenCalled();
    expect(linkWithPopup.mock.calls[0][0]).toBe(guest);
    expect(result).toEqual({ user: guest, isNewUser: true });
    expect(calls.recordReferralIfPending).toHaveBeenCalledWith(guest);
    expect(calls.releaseGuestPayouts).toHaveBeenCalledTimes(1);
    expect(markNewSignup).not.toHaveBeenCalled();
    expect(probe.ctx.isGuest).toBe(false);
  });

  it('signInWithGoogle signs into the existing account on credential-already-in-use', async () => {
    const existing = { uid: 'E', isAnonymous: false };
    const googleCred = { providerId: 'google.com' };
    const signInWithCredential = vi.fn(async () => ({ user: existing }));
    const { probe, signIn, calls } = await setup({
      linkWithPopup: async () => {
        throw Object.assign(new Error('in use'), { code: 'auth/credential-already-in-use' });
      },
      signInWithCredential,
      GoogleAuthProvider: class {
        addScope() {}
        static credentialFromError() {
          return googleCred;
        }
      },
    });
    await signIn({ uid: 'G', isAnonymous: true });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let result;
    await act(async () => {
      result = await probe.ctx.signInWithGoogle();
    });
    errSpy.mockRestore();
    expect(signInWithCredential).toHaveBeenCalledWith(expect.anything(), googleCred);
    expect(result).toEqual({ user: existing, isNewUser: false, switchedToExisting: true });
    expect(calls.recordReferralIfPending).not.toHaveBeenCalled();
    expect(calls.clearLocalAccountStorage).toHaveBeenCalledWith('G');
  });

  it('signInWithGoogle for a non-guest still uses signInWithPopup', async () => {
    const { markNewSignup, extra } = guestMocks();
    const u = { uid: 'N' };
    const signInWithPopup = vi.fn(async () => ({ user: u }));
    const linkWithPopup = vi.fn();
    const { probe } = await setup(
      {
        signInWithPopup,
        linkWithPopup,
        getAdditionalUserInfo: () => ({ isNewUser: true }),
        GoogleAuthProvider: class { addScope() {} },
      },
      extra
    );
    let result;
    await act(async () => {
      result = await probe.ctx.signInWithGoogle();
    });
    expect(linkWithPopup).not.toHaveBeenCalled();
    expect(result).toEqual({ user: u, isNewUser: true });
    expect(markNewSignup).toHaveBeenCalledWith('N');
  });
});
