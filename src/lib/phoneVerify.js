import { Capacitor } from '@capacitor/core';
import { PhoneAuthProvider, RecaptchaVerifier, linkWithCredential } from 'firebase/auth';
import { auth } from './firebase';
import { API_BASE } from './apiBase';
import { authHeaders } from './apiAuth';

// Phone verification: text a code to a number, then link that number to the
// signed-in account. The web sends the text through the JS SDK with an
// invisible reCAPTCHA. The iOS app can't run reCAPTCHA reliably in its web
// view (capacitor://localhost), so there the text goes out natively through
// @capacitor-firebase/authentication with skipNativeAuth: the native side
// only hands back a verification ID, and the JS SDK does the linking either
// way, so the web SDK's auth state stays the one source of truth.

const NATIVE_TIMEOUT_MS = 60 * 1000;

// E.164 (+<country><number>, 8 to 15 digits) or null. A bare 10-digit number,
// or 11 digits starting with 1, is taken as US.
export function normalizePhone(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw || /[^\d\s()+.-]/.test(raw)) return null;
  const plus = raw.startsWith('+');
  if (raw.slice(1).includes('+')) return null;
  const digits = raw.replace(/\D/g, '');
  if (plus) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (/^\d{10}$/.test(digits)) return `+1${digits}`;
  if (/^1\d{10}$/.test(digits)) return `+${digits}`;
  return null;
}

function phoneError(code, message = code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

async function sendNative(phoneNumber) {
  if (!Capacitor.isPluginAvailable?.('FirebaseAuthentication')) {
    throw phoneError('phone/unavailable', 'FirebaseAuthentication plugin not implemented');
  }
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  return new Promise((resolve, reject) => {
    const handles = [];
    let done = false;
    let timer = null;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      handles.forEach((h) => Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {}));
      fn(value);
    };
    timer = setTimeout(() => finish(reject, phoneError('phone/timeout', 'Phone verification timed out')), NATIVE_TIMEOUT_MS);
    handles.push(
      FirebaseAuthentication.addListener('phoneCodeSent', (event) => {
        if (event?.verificationId) finish(resolve, { verificationId: event.verificationId });
        else finish(reject, phoneError('phone/unavailable', 'No verification ID came back'));
      })
    );
    handles.push(
      FirebaseAuthentication.addListener('phoneVerificationFailed', (event) => {
        finish(reject, phoneError(event?.code || 'phone/failed', event?.message || 'Phone verification failed'));
      })
    );
    FirebaseAuthentication.signInWithPhoneNumber({ phoneNumber, skipNativeAuth: true }).catch((e) => finish(reject, e));
  });
}

let recaptchaSlot = 0;

// A fresh element inside the container for one attempt, or null when there's
// no DOM or no container (then the verifier gets the ID and reports it).
function recaptchaChild(containerId) {
  const parent = typeof document !== 'undefined' && containerId ? document.getElementById(containerId) : null;
  if (!parent) return null;
  const child = document.createElement('div');
  recaptchaSlot += 1;
  child.id = `${containerId}-${recaptchaSlot}-${Math.random().toString(36).slice(2, 8)}`;
  parent.appendChild(child);
  return child;
}

async function sendWeb(phoneNumber, recaptchaContainerId) {
  // A fresh verifier every attempt: a used or failed one can't be reused.
  // Each one also gets its own element: clear() leaves an invisible widget in
  // place, and grecaptcha refuses to render twice into the same element, so a
  // reused container would fail every resend.
  const child = recaptchaChild(recaptchaContainerId);
  let verifier = null;
  try {
    verifier = new RecaptchaVerifier(auth, child || recaptchaContainerId, { size: 'invisible' });
    const verificationId = await new PhoneAuthProvider(auth).verifyPhoneNumber(phoneNumber, verifier);
    return { verificationId };
  } finally {
    try {
      verifier?.clear();
    } catch {
      /* already gone */
    }
    child?.remove();
  }
}

const PREFLIGHT_TIMEOUT_MS = 15 * 1000;

// Asks the server first (api/phone-send-check.js, docs/phone-sms.md): it
// counts code texts per account, per number and per IP, and refuses abuse,
// since the app can't limit Firebase's own send. Any answer but { ok: true }
// stops the send, a dropped connection included. Refusals map onto the
// plain messages below (phoneErrorKind).
export async function checkPhoneSend(phoneNumber, { fetchImpl = (...a) => fetch(...a) } = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), PREFLIGHT_TIMEOUT_MS) : null;
  let r;
  try {
    r = await fetchImpl(`${API_BASE}/api/phone-send-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ phone: phoneNumber }),
      ...(ctl ? { signal: ctl.signal } : {}),
    });
  } catch {
    throw phoneError('phone/preflight-network', 'Could not reach the server');
  } finally {
    if (timer) clearTimeout(timer);
  }
  const body = await r.json().catch(() => null);
  if (r.ok && body?.ok === true) return;
  if (r.status === 429) throw phoneError('auth/too-many-requests');
  if (r.status === 400) throw phoneError('auth/invalid-phone-number');
  throw phoneError('phone/unavailable', 'Phone send check refused');
}

// Texts a code to `phoneE164`. Resolves with the verification ID that
// confirmPhoneCode needs.
export async function sendPhoneCode(phoneE164, { recaptchaContainerId } = {}) {
  if (!auth) throw phoneError('phone/unavailable', 'Firebase is not configured');
  const phoneNumber = normalizePhone(phoneE164);
  if (!phoneNumber) throw phoneError('auth/invalid-phone-number');
  await checkPhoneSend(phoneNumber);
  if (Capacitor.isNativePlatform()) return sendNative(phoneNumber);
  return sendWeb(phoneNumber, recaptchaContainerId);
}

async function refresh(user) {
  await user.getIdToken(true);
  await user.reload();
  return auth.currentUser || user;
}

// Links the number behind `verificationId` to the signed-in account, then
// refreshes the ID token and profile so phoneNumber shows up right away.
export async function confirmPhoneCode(verificationId, code) {
  const user = auth?.currentUser;
  if (!user) throw phoneError('auth/no-current-user', 'Sign in first');
  const credential = PhoneAuthProvider.credential(verificationId, String(code ?? '').trim());
  try {
    await linkWithCredential(user, credential);
  } catch (e) {
    if (e?.code === 'auth/provider-already-linked' && auth.currentUser?.phoneNumber) return refresh(auth.currentUser);
    throw e;
  }
  return refresh(auth.currentUser || user);
}

const CODE_KINDS = {
  'auth/credential-already-in-use': 'used',
  'auth/account-exists-with-different-credential': 'used',
  'auth/invalid-verification-code': 'wrong-code',
  'auth/missing-verification-code': 'wrong-code',
  'auth/code-expired': 'expired',
  'auth/invalid-verification-id': 'expired',
  'auth/missing-verification-id': 'expired',
  'auth/session-expired': 'expired',
  'auth/invalid-phone-number': 'invalid-number',
  'auth/missing-phone-number': 'invalid-number',
  'auth/too-many-requests': 'too-many',
  'auth/quota-exceeded': 'too-many',
  'auth/operation-not-allowed': 'unavailable',
  'auth/captcha-check-failed': 'unavailable',
  'auth/internal-error': 'unavailable',
  'auth/app-not-authorized': 'unavailable',
  'phone/timeout': 'unavailable',
  'phone/unavailable': 'unavailable',
  UNIMPLEMENTED: 'unavailable',
  UNAVAILABLE: 'unavailable',
};

// The native plugin often passes only the iOS SDK's message, so these
// match on wording. Order matters: the first match wins.
const MESSAGE_KINDS = [
  [/already in use|already associated|already linked to another/i, 'used'],
  [/invalid verification code|verification code.*invalid|wrong code/i, 'wrong-code'],
  [/expired|verification id/i, 'expired'],
  [/invalid phone|phone number.*(invalid|incorrect)|format of the phone number/i, 'invalid-number'],
  [/too many|unusual activity|quota/i, 'too-many'],
  [/not implemented|unimplemented|unavailable|not available|app not authorized|url scheme|set-?up/i, 'unavailable'],
];

// `phase` is 'send' (texting the code) or 'confirm' (checking it). Anything
// unmapped, like a dropped connection, reads as the step that failed.
export function phoneErrorKind(err, { phase = 'send' } = {}) {
  const fallback = phase === 'confirm' ? 'confirm-failed' : 'send-failed';
  const code = typeof err?.code === 'string' ? err.code : '';
  if (CODE_KINDS[code]) return CODE_KINDS[code];
  const message = typeof err === 'string' ? err : String(err?.message || '');
  for (const [re, kind] of MESSAGE_KINDS) if (re.test(message)) return kind;
  return fallback;
}

const MESSAGES = {
  used: 'This number is already used by another account.',
  'wrong-code': "That code didn't work. Check it and try again.",
  expired: 'That code expired. Tap Resend code to get a new one.',
  'invalid-number': "That number doesn't look right. Check it and try again.",
  'too-many': 'Too many tries. Wait a few minutes, then try again.',
  unavailable: "Phone verification isn't working right now. Try again in a minute.",
  'send-failed': "We couldn't send the text. Check your connection and try again.",
  'confirm-failed': "We couldn't check that code. Check your connection and try again.",
};

export function phoneErrorMessage(kind) {
  return MESSAGES[kind] || MESSAGES['send-failed'];
}
