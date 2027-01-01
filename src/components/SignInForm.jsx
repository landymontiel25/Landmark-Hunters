import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { authErrorMessage } from '../lib/authErrors';
import { withTimeout } from '../lib/withTimeout';
import { readPersisted, writePersisted } from '../lib/usePersistentState';
// The email last used to sign in on this device, so coming back only means
// typing a password (or letting the password manager fill it). Never the
// password itself -- that's the browser's/OS's job.
import { LAST_EMAIL_KEY } from '../lib/lastSignInEmail';
import { SIGN_IN_WITH_APPLE } from '../lib/featureFlags';
import { GoBackRow } from './GoBack';
import ForwardReason from './ForwardReason';
import { onEnterAdvance } from '../lib/useEnterAdvance';
import { cooldownRemaining } from '../lib/resendCooldown';
import { useResendCooldown } from '../lib/useResendCooldown';

// Google in the iPhone app (rule, 2026-12-31): hidden by default, and only
// ever shown when Sign in with Apple is live beside it (App Store guideline
// 4.8: an app with a third-party sign-in offers Apple too) AND the app has a
// native Google sign-in. It has none: Google's popup can't open in the iOS
// web view, and the build's "Lite" plugin trait leaves the Google SDK out
// (capacitor.config.json). So turning SIGN_IN_WITH_APPLE on alone never
// brings Google to the app. The web always has it.
const NATIVE_GOOGLE_SIGN_IN = false;
const GOOGLE_SIGN_IN_AVAILABLE = !Capacitor.isNativePlatform() || (SIGN_IN_WITH_APPLE && NATIVE_GOOGLE_SIGN_IN);

// Apple's logo for the Sign in with Apple button (Apple's own glyph, drawn
// in the button's text color).
function AppleLogo() {
  return (
    <svg viewBox="0 0 17 20" aria-hidden="true" focusable="false">
      <path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2.1-.9-3.4-.9C3.5 4.8 1.9 5.8 1 7.4c-1.9 3.2-.5 8 1.3 10.6.9 1.3 1.9 2.7 3.3 2.6 1.3-.1 1.8-.8 3.4-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.2-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.8-1.1-2.9-4.4zM11.5 3c.7-.9 1.2-2.1 1.1-3.3-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.2 1.1.1 2.3-.6 3-1.5z" />
    </svg>
  );
}

// onSwitchedToExisting: a guest signing up with an email or Google account
// that already has an account here was signed into that account instead, so
// their guest progress wasn't carried over (see AuthContext).
// onGoBack: onboarding's Go Back, left of the form's main button (none on
// Profile).
// draft, onDraft (onboarding, 2026-12-14): what's typed so far (mode, name,
// email, the age box; never the password), reported as it changes and
// filled back in, so Go Back and forward again keeps it.
export default function SignInForm({ onSignedUp, onSwitchedToExisting, initialMode = 'signin', onGoBack = null, draft = null, onDraft }) {
  const { signUpEmail, signInEmail, signInWithGoogle, signInWithApple, resetPassword } = useAuth();
  const [mode, setMode] = useState(() => draft?.mode || initialMode);
  const [name, setName] = useState(() => draft?.name || '');
  const [email, setEmail] = useState(() => draft?.email || readPersisted(LAST_EMAIL_KEY) || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  // "Forgot password?" waits a growing time between emails, per address and
  // per device (lib/resendCooldown.js), shared with Settings' reset link.
  const resetCooldown = useResendCooldown('password-reset', email.trim().toLowerCase(), 'email');
  // Self-certified age gate (item 3): not proof, but it's what puts a new
  // account outside COPPA's "actual knowledge" standard -- the checkbox
  // itself is `required` too, so a browser blocks submission before this
  // check ever runs for anyone who just left it unticked.
  const [ageConfirmed, setAgeConfirmed] = useState(() => draft?.ageConfirmed === true);
  useEffect(() => {
    onDraft?.({ mode, name, email, ageConfirmed });
  }, [mode, name, email, ageConfirmed, onDraft]);

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResetSent(false);
    if (mode === 'signup' && !ageConfirmed) {
      setError('You must confirm you’re 13 or older to create an account.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      setError('Type a display name first.');
      return;
    }
    setBusy(true);
    const normalizedEmail = email.trim().toLowerCase();
    try {
      if (mode === 'signup') {
        const result = await withTimeout(signUpEmail(normalizedEmail, password, name.trim()));
        writePersisted(LAST_EMAIL_KEY, normalizedEmail);
        // signUpEmail answers { user, switchedToExisting } on every path.
        if (result.switchedToExisting) onSwitchedToExisting?.();
        else onSignedUp?.();
      } else {
        await withTimeout(signInEmail(normalizedEmail, password));
        writePersisted(LAST_EMAIL_KEY, normalizedEmail);
      }
    } catch (err) {
      // Everything typed stays in the form -- fix and resubmit.
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError('Type your email above first, then tap "Forgot password?"');
      return;
    }
    if (cooldownRemaining('password-reset', normalizedEmail) > 0) return;
    setError('');
    setResetSent(false);
    setBusy(true);
    try {
      await withTimeout(resetPassword(normalizedEmail));
      resetCooldown.markSent(normalizedEmail);
      setResetSent(true);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setResetSent(false);
    setBusy(true);
    try {
      // Only a brand-new Google account starts onboarding; signing back in
      // to an existing one just signs in.
      const { isNewUser, switchedToExisting } = await signInWithGoogle();
      if (switchedToExisting) onSwitchedToExisting?.();
      else if (isNewUser) onSignedUp?.();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // Same as Google: a new account starts onboarding, signing back in just
  // signs in, and a guest whose Apple ID already has an account switches.
  const handleAppleSignIn = async () => {
    setError('');
    setResetSent(false);
    setBusy(true);
    try {
      const { isNewUser, switchedToExisting } = await signInWithApple();
      if (switchedToExisting) onSwitchedToExisting?.();
      else if (isNewUser) onSignedUp?.();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h1 className="screen-title">
        <span>{'\u{1F6C2}'}</span> {mode === 'signup' ? 'Create Account' : 'Sign In'}
      </h1>
      <p className="screen-subtitle">
        {mode === 'signup'
          ? 'Create an account to check in, rate places, add friends, and hit the leaderboard.'
          : 'Sign in to check in, rate places, add friends, and hit the leaderboard.'}
      </p>

      {/* Return walks name -> email -> password, then submits (item 18). */}
      <form onSubmit={handleEmailSubmit} onKeyDown={onEnterAdvance}>
        {mode === 'signup' && (
          <div className="field">
            <label htmlFor="name">Display Name</label>
            <input
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="next"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={200}
              required
            />
          </div>
        )}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck="false"
            autoComplete="email"
            enterKeyHint="next"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div style={{ position: 'relative' }}>
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              enterKeyHint="go"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              style={{ paddingRight: 44 }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              title={showPassword ? 'Hide password' : 'Show password'}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              style={{
                position: 'absolute',
                right: 6,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontSize: '1.1rem',
                padding: 8,
                minWidth: 44,
                color: 'var(--color-parchment-dim)',
              }}
            >
              {showPassword ? '\u{1F648}' : '\u{1F441}\u{FE0F}'}
            </button>
          </div>
        </div>
        {resetSent && (
          <p className="tag tag-free" style={{ display: 'block', marginBottom: 14 }}>
            {'\u{1F4E7}'} If an account exists for that email, a password reset link is on its way — check your inbox
            (and spam folder).
          </p>
        )}
        {error && (
          <p className="tag tag-error" role="alert" style={{ display: 'block', marginBottom: 14 }}>
            {error}
          </p>
        )}
        {mode === 'signup' && (
          <label
            className="check-age-label"
            style={{
              fontSize: '0.78rem',
              color: 'var(--color-parchment-dim)',
              margin: '0 0 12px',
            }}
          >
            <input
              type="checkbox"
              name="age-confirmed"
              checked={ageConfirmed}
              onChange={(e) => setAgeConfirmed(e.target.checked)}
              required
            />
            <span>I am 13 years of age or older.</span>
          </label>
        )}
        {mode === 'signup' && (
          <p style={{ textAlign: 'center', fontSize: '0.72rem', color: 'var(--color-parchment-dim)', margin: '0 0 10px' }}>
            By creating an account, you agree to our{' '}
            <Link to="/legal" style={{ color: 'var(--color-parchment-dim)' }}>
              Terms of Service & Privacy Policy
            </Link>
            .
          </p>
        )}
        {/* Go Back waits while a sign-up or sign-in is in flight. In
            onboarding (it has Go Back), why the button is off then sits
            beside it; its line is always there. */}
        {onGoBack && <ForwardReason id="signin-why">{busy ? (mode === 'signup' ? 'Creating your account…' : 'One moment…') : ''}</ForwardReason>}
        <GoBackRow onBack={onGoBack} disabled={busy}>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy} aria-describedby={busy && onGoBack ? 'signin-why' : undefined}>
            {mode === 'signup' ? 'Create Account' : 'Sign In'}
          </button>
        </GoBackRow>
      </form>

      {(GOOGLE_SIGN_IN_AVAILABLE || SIGN_IN_WITH_APPLE) && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '16px 0', opacity: 0.5 }}>
            <div style={{ flex: 1, height: '1px', background: 'currentColor' }} />
            <span style={{ fontSize: '0.78rem' }}>or</span>
            <div style={{ flex: 1, height: '1px', background: 'currentColor' }} />
          </div>

          {/* Sign in with Apple, first and as prominent as any other option
              (App Store guideline 4.8). Only while the switch is on. */}
          {SIGN_IN_WITH_APPLE && (
            <button type="button" className="apple-signin-btn" onClick={handleAppleSignIn} disabled={busy}>
              <AppleLogo />
              {mode === 'signup' ? 'Continue with Apple' : 'Sign in with Apple'}
            </button>
          )}

          {GOOGLE_SIGN_IN_AVAILABLE && (
            <button
              type="button"
              className="btn btn-ghost btn-block"
              onClick={handleGoogleSignIn}
              disabled={busy}
              style={
                SIGN_IN_WITH_APPLE
                  ? { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12 }
                  : { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }
              }
            >
              <span style={{ fontSize: '1.2rem' }}>🔐</span>
              Sign {mode === 'signup' ? 'up' : 'in'} with Google
            </button>
          )}
        </>
      )}

      {mode === 'signin' && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ marginTop: 12, background: 'none', border: 'none', textDecoration: 'underline' }}
          onClick={handleForgotPassword}
          disabled={busy || resetCooldown.waiting}
        >
          Forgot password?
        </button>
      )}
      {mode === 'signin' && resetCooldown.waiting && (
        <p className="screen-subtitle" role="status" style={{ marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
          {resetCooldown.message}
        </p>
      )}

      <button
        type="button"
        className="btn btn-ghost btn-block"
        style={{ marginTop: 12 }}
        onClick={() => {
          // An error from the other form ("wrong password") means nothing here.
          setError('');
          setResetSent(false);
          setMode(mode === 'signup' ? 'signin' : 'signup');
        }}
      >
        {mode === 'signup' ? 'Already have an account? Sign In' : 'New here? Create an Account'}
      </button>

      <p style={{ textAlign: 'center', marginTop: 18, fontSize: '0.78rem' }}>
        <Link to="/legal" className="signin-legal-link" style={{ color: 'var(--color-parchment-dim)' }}>
          Privacy Policy & Terms of Service
        </Link>
      </p>
    </div>
  );
}
