// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

afterEach(() => {
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Loads phoneVerify.js against mocked firebase/auth, Capacitor and the
// native plugin. `native` picks the platform.
// `preflight`: the server's answer to api/phone-send-check ({ status, body },
// or an Error for a dropped connection); allowed by default.
async function setup({ native = false, currentUser = null, authMock = {}, plugin = {}, preflight = { status: 200, body: { ok: true } } } = {}) {
  const fb = { auth: { currentUser }, firebaseEnabled: true };
  const fetchMock = vi.fn(async () => {
    if (preflight instanceof Error) throw preflight;
    return { ok: preflight.status >= 200 && preflight.status < 300, status: preflight.status, json: async () => preflight.body };
  });
  vi.stubGlobal('fetch', fetchMock);
  vi.doMock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
  vi.doMock('./apiBase', () => ({ API_BASE: '' }));
  const verifiers = [];
  const calls = {
    verifyPhoneNumber: vi.fn(async () => 'web-vid'),
    linkWithCredential: vi.fn(async () => ({ user: fb.auth.currentUser })),
    credential: vi.fn((id, code) => ({ id, code })),
  };
  class RecaptchaVerifier {
    constructor(a, container, opts) {
      this.args = [a, container, opts];
      this.clear = vi.fn();
      verifiers.push(this);
    }
  }
  class PhoneAuthProvider {
    constructor(a) {
      this.auth = a;
    }
    verifyPhoneNumber(...args) {
      return calls.verifyPhoneNumber(...args);
    }
    static credential(...args) {
      return calls.credential(...args);
    }
  }
  vi.doMock('./firebase', () => fb);
  vi.doMock('firebase/auth', () => ({ RecaptchaVerifier, PhoneAuthProvider, linkWithCredential: calls.linkWithCredential, ...authMock }));
  vi.doMock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native, isPluginAvailable: () => true } }));

  // A tiny event bus standing in for the plugin's listeners.
  const listeners = {};
  const removed = [];
  const FirebaseAuthentication = {
    addListener: vi.fn(async (name, fn) => {
      listeners[name] = fn;
      return { remove: vi.fn(async () => removed.push(name)) };
    }),
    signInWithPhoneNumber: vi.fn(async () => {}),
    ...plugin,
  };
  vi.doMock('@capacitor-firebase/authentication', () => ({ FirebaseAuthentication }));
  const mod = await import('./phoneVerify.js');
  const emit = (name, data) => listeners[name]?.(data);
  return { mod, fb, calls, verifiers, FirebaseAuthentication, emit, removed, fetchMock };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('normalizePhone', () => {
  it('accepts E.164 with spaces, dashes and parens', async () => {
    const { mod } = await setup();
    expect(mod.normalizePhone('+1 (305) 555-0100')).toBe('+13055550100');
    expect(mod.normalizePhone('+44 20 7946 0958')).toBe('+442079460958');
    expect(mod.normalizePhone('  +52-55-1234-5678 ')).toBe('+525512345678');
  });

  it('treats a bare 10-digit number, or 11 starting with 1, as US', async () => {
    const { mod } = await setup();
    expect(mod.normalizePhone('305 555 0100')).toBe('+13055550100');
    expect(mod.normalizePhone('(305) 555-0100')).toBe('+13055550100');
    expect(mod.normalizePhone('1 305 555 0100')).toBe('+13055550100');
  });

  it('rejects anything else', async () => {
    const { mod } = await setup();
    for (const bad of ['', '   ', null, undefined, 12345, '555-0100', '2 305 555 0100', '+0 305 555 0100', '+1234', '+1234567890123456', 'call me', '+1 305 555 0100 ext 2', '++13055550100', '305+5550100']) {
      expect(mod.normalizePhone(bad)).toBeNull();
    }
  });
});

describe('phoneErrorKind / phoneErrorMessage', () => {
  const cases = {
    used: ['auth/credential-already-in-use', 'auth/account-exists-with-different-credential'],
    'wrong-code': ['auth/invalid-verification-code', 'auth/missing-verification-code'],
    expired: ['auth/code-expired', 'auth/invalid-verification-id', 'auth/missing-verification-id', 'auth/session-expired'],
    'invalid-number': ['auth/invalid-phone-number', 'auth/missing-phone-number'],
    'too-many': ['auth/too-many-requests', 'auth/quota-exceeded'],
    unavailable: ['auth/operation-not-allowed', 'auth/captcha-check-failed', 'auth/internal-error', 'auth/app-not-authorized', 'phone/timeout', 'UNIMPLEMENTED', 'UNAVAILABLE'],
    'send-failed': ['auth/network-request-failed', 'auth/something-new'],
  };
  for (const [kind, codes] of Object.entries(cases)) {
    it(`maps ${codes.join(', ')} to ${kind}`, async () => {
      const { mod } = await setup();
      for (const code of codes) expect(mod.phoneErrorKind({ code, message: 'x' })).toBe(kind);
    });
  }

  it('matches native messages that carry no code', async () => {
    const { mod } = await setup();
    const k = (message) => mod.phoneErrorKind(new Error(message));
    expect(k('This credential is already in use by another account.')).toBe('used');
    expect(k('Invalid verification code.')).toBe('wrong-code');
    expect(k('The SMS code has expired. Please re-send the verification code to try again.')).toBe('expired');
    expect(k('Invalid phone number.')).toBe('invalid-number');
    expect(k('The format of the phone number provided is incorrect.')).toBe('invalid-number');
    expect(k('Too many requests. Try again later.')).toBe('too-many');
    expect(k('We have blocked all requests from this device due to unusual activity.')).toBe('too-many');
    expect(k('"signInWithPhoneNumber" is not implemented on ios')).toBe('unavailable');
    expect(k('Network error (such as timeout, interrupted connection or unreachable host) has occurred.')).toBe('send-failed');
    expect(mod.phoneErrorKind(undefined)).toBe('send-failed');
    expect(mod.phoneErrorKind('too many tries')).toBe('too-many');
  });

  it('reads unmapped failures as the step that failed', async () => {
    const { mod } = await setup();
    const network = { code: 'auth/network-request-failed', message: 'Firebase: Error (auth/network-request-failed).' };
    expect(mod.phoneErrorKind(network)).toBe('send-failed');
    expect(mod.phoneErrorKind(network, { phase: 'send' })).toBe('send-failed');
    expect(mod.phoneErrorKind(network, { phase: 'confirm' })).toBe('confirm-failed');
    expect(mod.phoneErrorKind({ code: 'auth/something-new' }, { phase: 'confirm' })).toBe('confirm-failed');
    expect(mod.phoneErrorKind(undefined, { phase: 'confirm' })).toBe('confirm-failed');
    // Mapped kinds stay the same on the code step.
    expect(mod.phoneErrorKind({ code: 'auth/credential-already-in-use' }, { phase: 'confirm' })).toBe('used');
    expect(mod.phoneErrorKind({ code: 'auth/invalid-verification-code' }, { phase: 'confirm' })).toBe('wrong-code');
    expect(mod.phoneErrorKind({ code: 'auth/code-expired' }, { phase: 'confirm' })).toBe('expired');
    expect(mod.phoneErrorKind({ code: 'auth/too-many-requests' }, { phase: 'confirm' })).toBe('too-many');
    expect(mod.phoneErrorKind(new Error('Invalid verification code.'), { phase: 'confirm' })).toBe('wrong-code');
  });

  it('has the exact copy for every kind', async () => {
    const { mod } = await setup();
    expect(mod.phoneErrorMessage('used')).toBe('This number is already used by another account.');
    expect(mod.phoneErrorMessage('wrong-code')).toBe("That code didn't work. Check it and try again.");
    expect(mod.phoneErrorMessage('expired')).toBe('That code expired. Tap Resend code to get a new one.');
    expect(mod.phoneErrorMessage('invalid-number')).toBe("That number doesn't look right. Check it and try again.");
    expect(mod.phoneErrorMessage('too-many')).toBe('Too many tries. Wait a few minutes, then try again.');
    expect(mod.phoneErrorMessage('unavailable')).toBe("Phone verification isn't working right now. Try again in a minute.");
    expect(mod.phoneErrorMessage('send-failed')).toBe("We couldn't send the text. Check your connection and try again.");
    expect(mod.phoneErrorMessage('confirm-failed')).toBe("We couldn't check that code. Check your connection and try again.");
  });

  it('shows the already-used copy for a number on another account', async () => {
    const { mod } = await setup();
    const err = { code: 'auth/credential-already-in-use', message: 'Firebase: Error (auth/credential-already-in-use).' };
    expect(mod.phoneErrorMessage(mod.phoneErrorKind(err))).toBe('This number is already used by another account.');
  });
});

describe('the server check before every code text (api/phone-send-check.js)', () => {
  it('asks the server with the normalized number, then sends', async () => {
    const { mod, calls, fetchMock } = await setup();
    await expect(mod.sendPhoneCode('305 555 0100', { recaptchaContainerId: 'box' })).resolves.toEqual({ verificationId: 'web-vid' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/phone-send-check');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer t');
    expect(JSON.parse(init.body)).toEqual({ phone: '+13055550100' });
    expect(calls.verifyPhoneNumber).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ status: 429, body: { code: 'phone-send-limit', error: 'x' } }, 'too-many'],
    [{ status: 400, body: { code: 'phone-invalid', error: 'x' } }, 'invalid-number'],
    [{ status: 503, body: { code: 'phone-send-unavailable', error: 'x' } }, 'unavailable'],
    [{ status: 401, body: { code: 'app-check-failed', error: 'x' } }, 'unavailable'],
    [{ status: 200, body: {} }, 'unavailable'],
    [new TypeError('Failed to fetch'), 'send-failed'],
  ])('a refusal (%o) sends nothing and reads as %s', async (preflight, kind) => {
    const { mod, calls } = await setup({ preflight });
    const err = await mod.sendPhoneCode('+13055550100', { recaptchaContainerId: 'box' }).catch((e) => e);
    expect(mod.phoneErrorKind(err)).toBe(kind);
    expect(calls.verifyPhoneNumber).not.toHaveBeenCalled();
  });

  it('a refusal on the native app never reaches the plugin', async () => {
    const { mod, FirebaseAuthentication } = await setup({ native: true, preflight: { status: 429, body: {} } });
    await expect(mod.sendPhoneCode('+13055550100')).rejects.toMatchObject({ code: 'auth/too-many-requests' });
    expect(FirebaseAuthentication.signInWithPhoneNumber).not.toHaveBeenCalled();
  });
});

describe('sendPhoneCode on the web', () => {
  it('calls verifyPhoneNumber with a new invisible verifier per attempt and clears it', async () => {
    const { mod, fb, calls, verifiers } = await setup();
    calls.verifyPhoneNumber.mockRejectedValueOnce({ code: 'auth/captcha-check-failed' });
    await expect(mod.sendPhoneCode('+1 305 555 0100', { recaptchaContainerId: 'box' })).rejects.toMatchObject({ code: 'auth/captcha-check-failed' });
    await expect(mod.sendPhoneCode('+13055550100', { recaptchaContainerId: 'box' })).resolves.toEqual({ verificationId: 'web-vid' });
    expect(verifiers).toHaveLength(2);
    expect(verifiers[0]).not.toBe(verifiers[1]);
    expect(verifiers[1].args).toEqual([fb.auth, 'box', { size: 'invisible' }]);
    expect(verifiers.every((v) => v.clear.mock.calls.length === 1)).toBe(true);
    expect(calls.verifyPhoneNumber).toHaveBeenLastCalledWith('+13055550100', verifiers[1]);
  });

  it('renders each attempt into its own child element and removes it, so resends work', async () => {
    // Like grecaptcha: an invisible widget stays in its element after clear(),
    // so a second verifier on the same element throws.
    const used = new Set();
    const made = [];
    class RecaptchaVerifier {
      constructor(a, containerOrId, opts) {
        const el = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
        if (!el) throw Object.assign(new Error('argument-error'), { code: 'auth/argument-error' });
        if (used.has(el) || used.has(el.id)) throw new Error('reCAPTCHA has already been rendered in this element');
        used.add(el);
        used.add(el.id);
        this.el = el;
        this.opts = opts;
        this.clear = vi.fn();
        made.push(this);
      }
    }
    const box = document.createElement('div');
    box.id = 'box';
    document.body.appendChild(box);
    const { mod, calls } = await setup({ authMock: { RecaptchaVerifier } });
    const seenChildren = [];
    calls.verifyPhoneNumber.mockImplementation(async (_n, v) => {
      seenChildren.push(v.el.parentNode === box);
      return `vid-${made.length}`;
    });

    // Send, Resend code, then Change number and Send again.
    await expect(mod.sendPhoneCode('+13055550100', { recaptchaContainerId: 'box' })).resolves.toEqual({ verificationId: 'vid-1' });
    await expect(mod.sendPhoneCode('+13055550100', { recaptchaContainerId: 'box' })).resolves.toEqual({ verificationId: 'vid-2' });
    calls.verifyPhoneNumber.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
    await expect(mod.sendPhoneCode('+13055550101', { recaptchaContainerId: 'box' })).rejects.toMatchObject({ code: 'auth/network-request-failed' });
    await expect(mod.sendPhoneCode('+13055550101', { recaptchaContainerId: 'box' })).resolves.toEqual({ verificationId: 'vid-4' });

    expect(made).toHaveLength(4);
    expect(new Set(made.map((v) => v.el)).size).toBe(4);
    expect(new Set(made.map((v) => v.el.id)).size).toBe(4);
    expect(made.every((v) => v.el !== box && v.el.id.startsWith('box-'))).toBe(true);
    expect(made.every((v) => v.opts.size === 'invisible')).toBe(true);
    expect(seenChildren.slice(0, 2)).toEqual([true, true]);
    expect(made.every((v) => v.clear.mock.calls.length === 1)).toBe(true);
    // Every child is gone again, and the container itself stays.
    expect(box.childNodes).toHaveLength(0);
    expect(document.getElementById('box')).toBe(box);
  });

  it('removes the child even when the verifier itself fails to build', async () => {
    class RecaptchaVerifier {
      constructor() {
        throw new Error('reCAPTCHA has already been rendered in this element');
      }
    }
    const box = document.createElement('div');
    box.id = 'box';
    document.body.appendChild(box);
    const { mod, calls } = await setup({ authMock: { RecaptchaVerifier } });
    await expect(mod.sendPhoneCode('+13055550100', { recaptchaContainerId: 'box' })).rejects.toThrow('already been rendered');
    expect(calls.verifyPhoneNumber).not.toHaveBeenCalled();
    expect(box.childNodes).toHaveLength(0);
  });

  it('refuses a bad number without sending', async () => {
    const { mod, calls } = await setup();
    await expect(mod.sendPhoneCode('12', { recaptchaContainerId: 'box' })).rejects.toMatchObject({ code: 'auth/invalid-phone-number' });
    expect(calls.verifyPhoneNumber).not.toHaveBeenCalled();
  });
});

describe('sendPhoneCode in the iOS app', () => {
  it('resolves with the verification ID from phoneCodeSent, then removes its listeners', async () => {
    const { mod, emit, FirebaseAuthentication, removed, calls } = await setup({ native: true });
    const p = mod.sendPhoneCode('+13055550100');
    await flush();
    expect(FirebaseAuthentication.signInWithPhoneNumber).toHaveBeenCalledWith({ phoneNumber: '+13055550100', skipNativeAuth: true });
    emit('phoneCodeSent', { verificationId: 'native-vid' });
    await expect(p).resolves.toEqual({ verificationId: 'native-vid' });
    await flush();
    expect(removed.sort()).toEqual(['phoneCodeSent', 'phoneVerificationFailed']);
    expect(calls.verifyPhoneNumber).not.toHaveBeenCalled();
  });

  it('rejects when phoneVerificationFailed fires', async () => {
    const { mod, emit, removed } = await setup({ native: true });
    const p = mod.sendPhoneCode('+13055550100');
    await flush();
    emit('phoneVerificationFailed', { message: 'Invalid phone number.' });
    const err = await p.catch((e) => e);
    expect(mod.phoneErrorKind(err)).toBe('invalid-number');
    await flush();
    expect(removed).toHaveLength(2);
  });

  it('rejects when the plugin call itself fails', async () => {
    const { mod } = await setup({ native: true, plugin: { signInWithPhoneNumber: vi.fn(async () => Promise.reject(Object.assign(new Error('not implemented'), { code: 'UNIMPLEMENTED' }))) } });
    const err = await mod.sendPhoneCode('+13055550100').catch((e) => e);
    expect(mod.phoneErrorKind(err)).toBe('unavailable');
  });

  it('times out after 60 seconds with phone/timeout', async () => {
    vi.useFakeTimers();
    const { mod, removed } = await setup({ native: true });
    const p = mod.sendPhoneCode('+13055550100');
    const caught = p.catch((e) => e);
    await vi.advanceTimersByTimeAsync(59_000);
    await vi.advanceTimersByTimeAsync(1_000);
    const err = await caught;
    expect(err.code).toBe('phone/timeout');
    expect(mod.phoneErrorKind(err)).toBe('unavailable');
    await vi.advanceTimersByTimeAsync(0);
    expect(removed).toHaveLength(2);
  });
});

describe('confirmPhoneCode', () => {
  const makeUser = (extra = {}) => ({ uid: 'u1', phoneNumber: null, getIdToken: vi.fn(async () => 't'), reload: vi.fn(async () => {}), ...extra });

  it('links the phone credential, refreshes the token and reloads', async () => {
    const user = makeUser();
    const { mod, calls } = await setup({ currentUser: user });
    const result = await mod.confirmPhoneCode('vid', ' 123456 ');
    expect(calls.credential).toHaveBeenCalledWith('vid', '123456');
    expect(calls.linkWithCredential).toHaveBeenCalledWith(user, { id: 'vid', code: '123456' });
    expect(user.getIdToken).toHaveBeenCalledWith(true);
    expect(user.reload).toHaveBeenCalled();
    expect(result).toBe(user);
  });

  it('treats provider-already-linked as success when the account already has a number', async () => {
    const user = makeUser({ phoneNumber: '+13055550100' });
    const { mod, calls } = await setup({ currentUser: user });
    calls.linkWithCredential.mockRejectedValueOnce({ code: 'auth/provider-already-linked' });
    await expect(mod.confirmPhoneCode('vid', '123456')).resolves.toBe(user);
    expect(user.getIdToken).toHaveBeenCalledWith(true);
  });

  it('passes other failures through without refreshing', async () => {
    const user = makeUser();
    const { mod, calls } = await setup({ currentUser: user });
    calls.linkWithCredential.mockRejectedValueOnce({ code: 'auth/credential-already-in-use' });
    const err = await mod.confirmPhoneCode('vid', '123456').catch((e) => e);
    expect(mod.phoneErrorMessage(mod.phoneErrorKind(err))).toBe('This number is already used by another account.');
    expect(user.getIdToken).not.toHaveBeenCalled();
  });

  it('refuses when nobody is signed in', async () => {
    const { mod, calls } = await setup();
    await expect(mod.confirmPhoneCode('vid', '123456')).rejects.toBeTruthy();
    expect(calls.linkWithCredential).not.toHaveBeenCalled();
  });
});
