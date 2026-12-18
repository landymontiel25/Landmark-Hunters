import { useRef, useState } from 'react';
import { onEnterAdvance } from '../lib/useEnterAdvance';
import { confirmPhoneCode, normalizePhone, phoneErrorKind, phoneErrorMessage, sendPhoneCode } from '../lib/phoneVerify';
import { cooldownRemaining } from '../lib/resendCooldown';
import { useResendCooldown } from '../lib/useResendCooldown';

// Links a phone number to the signed-in account (Firebase phone sign-in),
// the proof a referral bonus needs (anti-farming item 3). Two steps: the
// number, then the 6-digit code the text message brings. `onDone` runs once
// the number is linked. Sending and linking live in lib/phoneVerify, which
// also covers the iOS app (native text, no reCAPTCHA in the web view).
// Texts wait a growing time between them, per number and per device
// (lib/resendCooldown.js), the same as PhoneVerifyScreen.
export default function PhoneVerify({ onDone }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('number'); // number | code
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const verificationId = useRef(null);
  const boxId = useRef(`phone-captcha-${Math.random().toString(36).slice(2)}`);
  const cooldown = useResendCooldown('sms', normalizePhone(phone));

  const send = async () => {
    const number = normalizePhone(phone);
    if (!number) {
      setError('Enter your number with its country code, like +1 305 555 0100.');
      return;
    }
    if (cooldownRemaining('sms', number) > 0) return;
    setBusy(true);
    setError(null);
    try {
      const sent = await sendPhoneCode(number, { recaptchaContainerId: boxId.current });
      verificationId.current = sent.verificationId;
      cooldown.markSent(number);
      setStep('code');
    } catch (e) {
      setError(phoneErrorMessage(phoneErrorKind(e)));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await confirmPhoneCode(verificationId.current, code.trim());
      onDone?.();
    } catch (e) {
      setError(phoneErrorMessage(phoneErrorKind(e, { phase: 'confirm' })));
    } finally {
      setBusy(false);
    }
  };

  // A form so Return sends the number, then checks the code (item 18).
  return (
    <form
      className="rf-phone"
      noValidate
      onKeyDown={onEnterAdvance}
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (step === 'number') send();
        else if (code.trim().length >= 6) confirm();
      }}
    >
      {step === 'number' ? (
        <>
          <label className="rf-phone-label" htmlFor={`${boxId.current}-n`}>
            Your phone number
          </label>
          <input
            id={`${boxId.current}-n`}
            className="rf-phone-input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            enterKeyHint="send"
            placeholder="+1 305 555 0100"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <button type="submit" className="rf-btn rf-btn-primary" disabled={busy || cooldown.waiting}>
            {busy ? 'Sending…' : 'Text me a code'}
          </button>
        </>
      ) : (
        <>
          <label className="rf-phone-label" htmlFor={`${boxId.current}-c`}>
            The 6-digit code
          </label>
          <input
            id={`${boxId.current}-c`}
            className="rf-phone-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            enterKeyHint="done"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" className="rf-btn rf-btn-primary" disabled={busy || code.trim().length < 6}>
            {busy ? 'Checking…' : 'Verify'}
          </button>
        </>
      )}
      {step === 'number' && cooldown.waiting && (
        <p className="rf-phone-wait" role="status">
          {cooldown.message}
        </p>
      )}
      {error && (
        <p className="rf-phone-error" role="alert">
          {error}
        </p>
      )}
      <div id={boxId.current} />
    </form>
  );
}
