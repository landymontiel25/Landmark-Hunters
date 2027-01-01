import { useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { sendVerifyEmail } from '../lib/verifyEmail';
import { UNVERIFIED_POINTS_MESSAGE } from '../lib/visitProof';

// Shown under "Verify your email to earn points" (D6, 2026-12-31): a button
// that sends the verification email, and "I've verified it", which re-reads
// the account (AuthContext refreshUser; it also re-checks on its own when
// the app comes back to the front). Nothing for a guest, a signed-out
// visitor or an account that's already verified, unless it just verified
// here, when it says so once.
export default function VerifyEmailPrompt({ message = UNVERIFIED_POINTS_MESSAGE, className = '' }) {
  const { user, isGuest, refreshUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [wasUnverified, setWasUnverified] = useState(false);
  const unverified = !!user && !isGuest && !!user.email && !user.emailVerified;

  useEffect(() => {
    if (unverified) setWasUnverified(true);
  }, [unverified]);

  if (!unverified) {
    return wasUnverified && user?.emailVerified ? (
      <p className={`verify-email-prompt ${className}`} role="status">
        Your email is verified. You earn points from now on.
      </p>
    ) : null;
  }

  const send = async () => {
    setBusy(true);
    const r = await sendVerifyEmail();
    setStatus(r.message);
    setBusy(false);
  };
  const recheck = async () => {
    setBusy(true);
    try {
      await refreshUser?.();
      setStatus("It isn't verified yet. Open the link in the email we sent, then try again.");
    } catch {
      setStatus("Couldn't check right now. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`verify-email-prompt ${className}`}>
      {message && <p style={{ marginBottom: 8 }}>{message}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={send} disabled={busy}>
          Send verification email
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={recheck} disabled={busy}>
          I&apos;ve verified it
        </button>
      </div>
      {status && (
        <p role="status" style={{ marginTop: 8, marginBottom: 0 }}>
          {status}
        </p>
      )}
    </div>
  );
}
