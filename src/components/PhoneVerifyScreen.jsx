import { useState } from 'react';
import { confirmPhoneCode, normalizePhone, phoneErrorKind, phoneErrorMessage, sendPhoneCode } from '../lib/phoneVerify';
import { GoBackRow } from './GoBack';
import ForwardReason from './ForwardReason';
import { onEnterAdvance } from '../lib/useEnterAdvance';
import { cooldownRemaining } from '../lib/resendCooldown';
import { useResendCooldown } from '../lib/useResendCooldown';
import './PhoneVerifyScreen.css';

// "Verify your number": a brand-new account confirms its phone (Firebase
// phone auth, lib/phoneVerify.js) before onboarding goes on
// (lib/needsPhoneVerify.js decides who sees it). Full screen, one screen
// tall, and no skip: the only way on is a confirmed code, which calls
// onVerified. Two steps: the number and "Send code", then the 6-digit code
// and "Verify", with "Resend code" and "Change number". Every error shows
// inline in plain words and nothing here throws.
// onGoBack (onboarding, 2026-12-14): Go Back, left of the main button, to
// the step before sign-up. Still no skip: forward again, this screen again.
// Sends wait a growing time between them, per number and per device
// (lib/resendCooldown.js): "Send code", "Resend code" and "Try again" are off
// meanwhile, with "You can ask for a new code in 1:20." under them.

// The web path's invisible reCAPTCHA renders into this (sendPhoneCode).
export const PHONE_RECAPTCHA_ID = 'phone-verify-recaptcha';

// Sending failed for a reason a second try can fix: "Try again" retries.
const RETRY_KINDS = new Set(['send-failed', 'unavailable', 'too-many']);

// `phase` is 'send' or 'confirm', so an unknown failure names the right step.
const kindOf = (err, phase = 'send') => {
  const fallback = phase === 'confirm' ? 'confirm-failed' : 'send-failed';
  try {
    return phoneErrorKind(err, { phase }) || fallback;
  } catch {
    return fallback;
  }
};

const SMS_SCOPE = 'sms';

const safeNormalize = (number) => {
  try {
    return normalizePhone(number);
  } catch {
    return null;
  }
};

const messageOf = (kind) => {
  try {
    return phoneErrorMessage(kind) || 'Something went wrong. Try again.';
  } catch {
    return 'Something went wrong. Try again.';
  }
};

export default function PhoneVerifyScreen({ onVerified, onGoBack = null }) {
  const [phase, setPhase] = useState('phone'); // phone | code
  const [phone, setPhone] = useState('');
  // The number the code went to (E.164), for "Resend code".
  const [sentTo, setSentTo] = useState(null);
  const [verificationId, setVerificationId] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // The last send failed with a kind worth retrying: "Try again" resends to it.
  const [retryTo, setRetryTo] = useState(null);
  const cooldown = useResendCooldown(SMS_SCOPE, phase === 'code' ? sentTo : safeNormalize(phone));

  const send = async (number) => {
    if (busy) return;
    setError(null);
    setRetryTo(null);
    const e164 = safeNormalize(number);
    if (!e164) {
      setError(messageOf('invalid-number'));
      return;
    }
    // Still waiting (the message under the buttons says how long).
    if (cooldownRemaining(SMS_SCOPE, e164) > 0) return;
    setBusy(true);
    try {
      const res = await sendPhoneCode(e164, { recaptchaContainerId: PHONE_RECAPTCHA_ID });
      if (!res?.verificationId) throw new Error('No verification ID');
      cooldown.markSent(e164);
      setVerificationId(res.verificationId);
      setSentTo(e164);
      setCode('');
      setPhase('code');
    } catch (err) {
      const kind = kindOf(err);
      setError(messageOf(kind));
      if (RETRY_KINDS.has(kind)) setRetryTo(e164);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (busy) return;
    setError(null);
    setRetryTo(null);
    setBusy(true);
    let ok = false;
    try {
      await confirmPhoneCode(verificationId, code.trim());
      ok = true;
    } catch (err) {
      // A wrong code or a dropped connection keeps everything as it is, so
      // they can fix it (or just tap Verify again).
      setError(messageOf(kindOf(err, 'confirm')));
    } finally {
      setBusy(false);
    }
    if (!ok) return;
    try {
      onVerified?.();
    } catch {
      /* the host moves on; nothing left to show here */
    }
  };

  const changeNumber = () => {
    setPhase('phone');
    setVerificationId(null);
    setCode('');
    setError(null);
    setRetryTo(null);
  };

  return (
    <div className="pv" role="dialog" aria-modal="true" aria-labelledby="pv-title">
      <div className="pv-body">
        <h1 id="pv-title" className="pv-title">
          Verify your number
        </h1>
        <p className="pv-text">We'll text you a code to confirm you're real.</p>

        {phase === 'phone' ? (
          <form
            className="pv-form"
            noValidate
            onKeyDown={onEnterAdvance}
            onSubmit={(e) => {
              e.preventDefault();
              send(phone);
            }}
          >
            <label className="pv-label" htmlFor="pv-phone">
              Phone number
            </label>
            <input
              id="pv-phone"
              className="pv-input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="send"
              placeholder="+1 305 555 0100"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            {/* In onboarding (it has Go Back), why Send code is off sits
                beside it; its line is always there. Profile is as before. */}
            {onGoBack && <ForwardReason id="pv-phone-why">{busy ? 'Sending the code…' : !phone.trim() ? 'Enter your phone number to get a code.' : ''}</ForwardReason>}
            <GoBackRow onBack={onGoBack} disabled={busy} className="pv-row">
              <button type="submit" className="pv-primary" disabled={busy || !phone.trim() || cooldown.waiting} aria-busy={busy || undefined} aria-describedby={onGoBack ? 'pv-phone-why' : undefined}>
                Send code
              </button>
            </GoBackRow>
          </form>
        ) : (
          <form
            className="pv-form"
            noValidate
            onKeyDown={onEnterAdvance}
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === 6) verify();
            }}
          >
            <label className="pv-label" htmlFor="pv-code">
              6-digit code
            </label>
            <p className="pv-sent">We sent it to {sentTo}.</p>
            <input
              id="pv-code"
              className="pv-input pv-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              enterKeyHint="done"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            {onGoBack && <ForwardReason id="pv-code-why">{busy ? 'One moment…' : code.length !== 6 ? 'Enter the 6-digit code from the text.' : ''}</ForwardReason>}
            <GoBackRow onBack={onGoBack} disabled={busy} className="pv-row">
              <button type="submit" className="pv-primary" disabled={busy || code.length !== 6} aria-busy={busy || undefined} aria-describedby={onGoBack ? 'pv-code-why' : undefined}>
                Verify
              </button>
            </GoBackRow>
            <div className="pv-links">
              <button type="button" className="pv-link" disabled={busy || cooldown.waiting} onClick={() => send(sentTo)}>
                Resend code
              </button>
              <button type="button" className="pv-link" disabled={busy} onClick={changeNumber}>
                Change number
              </button>
            </div>
          </form>
        )}

        {cooldown.waiting && (
          <p className="pv-wait" role="status">
            {cooldown.message}
          </p>
        )}
        {error && (
          <p className="pv-error" role="alert">
            {error}
          </p>
        )}
        {retryTo && (
          <button type="button" className="pv-secondary" disabled={busy || cooldown.waiting} onClick={() => send(retryTo)}>
            Try again
          </button>
        )}
      </div>
      <div id={PHONE_RECAPTCHA_ID} className="pv-recaptcha" aria-hidden="true" />
    </div>
  );
}
