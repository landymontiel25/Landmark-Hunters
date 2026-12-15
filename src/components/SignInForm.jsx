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
import { GoBackRow } from './GoBack';
import { onEnterAdvance } from '../lib/useEnterAdvance';

// Google sign-in uses a popup, which the iOS web view can't open.
const GOOGLE_SIGN_IN_AVAILABLE = !Capacitor.isNativePlatform();

// onSwitchedToExisting: a guest signing up with an email or Google account
// that already has an account here was signed into that account instead, so
// their guest progress wasn't carried over (see AuthContext).
// onGoBack: onboarding's Go Back, left of the form's main button (none on
// Profile).
// draft, onDraft (onboarding, 2026-12-14): what's typed so far (mode, name,
// email, the age box; never the password), reported as it changes and
// filled back in, so Go Back and forward again keeps it.
export default function SignInForm({ onSignedUp, onSwitchedToExisting, initialMode = 'signin', onGoBack = null, draft = null, onDraft }) {
  const { signUpEmail, signInEmail, signInWithGoogle, resetPassword } = useAuth();
  const [mode, setMode] = useState(() => draft?.mode || initialMode);
  const [name, setName] = useState(() => draft?.name || '');
  const [email, setEmail] = useState(() => draft?.email || readPersisted(LAST_EMAIL_KEY) || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [resetSent, setResetSent] = useState(false);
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
    setError('');
    setResetSent(false);
    setBusy(true);
    try {
      await withTimeout(resetPassword(normalizedEmail));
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
        {/* Go Back waits while a sign-up or sign-in is in flight. */}
        <GoBackRow onBack={onGoBack} disabled={busy}>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {mode === 'signup' ? 'Create Account' : 'Sign In'}
          </button>
        </GoBackRow>
      </form>

      {GOOGLE_SIGN_IN_AVAILABLE && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '16px 0', opacity: 0.5 }}>
            <div style={{ flex: 1, height: '1px', background: 'currentColor' }} />
            <span style={{ fontSize: '0.78rem' }}>or</span>
            <div style={{ flex: 1, height: '1px', background: 'currentColor' }} />
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={handleGoogleSignIn}
            disabled={busy}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
          >
            <span style={{ fontSize: '1.2rem' }}>🔐</span>
            Sign {mode === 'signup' ? 'up' : 'in'} with Google
          </button>
        </>
      )}

      {mode === 'signin' && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ marginTop: 12, background: 'none', border: 'none', textDecoration: 'underline' }}
          onClick={handleForgotPassword}
          disabled={busy}
        >
          Forgot password?
        </button>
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
        <Link to="/legal" style={{ color: 'var(--color-parchment-dim)' }}>
          Privacy Policy & Terms of Service
        </Link>
      </p>
    </div>
  );
}
