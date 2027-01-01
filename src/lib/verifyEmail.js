import { sendEmailVerification } from 'firebase/auth';
import { auth } from './firebase';
import { cooldownMessage, cooldownRemaining, noteSent } from './resendCooldown';
import { authErrorMessage } from './authErrors';

// "Send verification email" wherever the app says "Verify your email to earn
// points" (D6, 2026-12-31). Sign-up stopped asking for verification on
// 2026-12-09, so this and Settings' "Resend Verification Email" are how an
// email account becomes real (verifyAuth.js realAccountFromLookup). Shares
// Settings' growing wait ('verify-email', per account), so the two buttons
// can't be used to send more than one of them could.
// -> { ok, message } (message says what happened, in plain words).
export const VERIFY_SENT_MESSAGE = "We sent you a link. Open it, then come back here: your points start once it's verified.";
export async function sendVerifyEmail({ current = auth?.currentUser, send = sendEmailVerification, now = Date.now() } = {}) {
  if (!current || current.isAnonymous || !current.email) return { ok: false, message: 'Sign in with an email first.' };
  if (current.emailVerified) return { ok: true, message: 'Your email is already verified.' };
  const wait = cooldownRemaining('verify-email', current.uid, now);
  if (wait > 0) return { ok: false, message: cooldownMessage(wait, 'email') };
  try {
    await send(current);
    noteSent('verify-email', current.uid, now);
    return { ok: true, message: VERIFY_SENT_MESSAGE };
  } catch (e) {
    return { ok: false, message: `Couldn't send it right now: ${authErrorMessage(e)}` };
  }
}

// A toast's action for the same thing: sends, then says how it went.
export const verifyEmailToastAction = (toast) => ({
  actionLabel: 'Send verification email',
  durationMs: 12000,
  onAction: () => sendVerifyEmail().then((r) => toast?.show?.(r.message, { tone: r.ok ? 'success' : 'info', durationMs: 8000 })),
});
