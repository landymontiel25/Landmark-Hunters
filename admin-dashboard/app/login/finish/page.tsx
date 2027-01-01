'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

// Step 2: the emailed link lands here with its one-time code (oobCode). The
// server trades it for a verified Firebase sign-in and a session
// (app/api/auth/login). With two-step verification on the account, it asks
// for the 6-digit code from the authenticator app next.
const EMAIL_KEY = 'lh-dashboard-email';

type Mfa = { mfaPendingCredential: string; mfaEnrollmentId: string };

export default function FinishSignIn() {
  const router = useRouter();
  const [oobCode, setOobCode] = useState('');
  const [email, setEmail] = useState('');
  const [needEmail, setNeedEmail] = useState(false);
  const [mfa, setMfa] = useState<Mfa | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const send = async (payload: Record<string, string>) => {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `Sign-in failed (${r.status}).`);
      if (body.mfa === 'totp') {
        setMfa({ mfaPendingCredential: body.mfaPendingCredential, mfaEnrollmentId: body.mfaEnrollmentId });
        setBusy(false);
        return;
      }
      try {
        window.localStorage.removeItem(EMAIL_KEY);
      } catch {
        /* nothing saved */
      }
      router.replace('/dashboard');
    } catch (err) {
      setError(String((err as Error).message || err));
      setBusy(false);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const oob = params.get('oobCode') || '';
    // Drop the code from the address bar and history.
    window.history.replaceState(null, '', '/login/finish');
    let saved = '';
    try {
      saved = window.localStorage.getItem(EMAIL_KEY) || '';
    } catch {
      /* private mode */
    }
    setOobCode(oob);
    if (!oob) {
      setError('This link is missing its code. Ask for a new one.');
      return;
    }
    if (saved) {
      setEmail(saved);
      void send({ email: saved, oobCode: oob });
    } else setNeedEmail(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mfa) void send({ ...mfa, code: code.trim() });
    else void send({ email: email.trim().toLowerCase(), oobCode });
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6 space-y-4" aria-label="Finish signing in">
        <div>
          <h1 className="text-xl font-semibold">Landmark Hunters Admin</h1>
          <p className="text-sm secondary mt-1">{mfa ? 'Enter the 6-digit code from your authenticator app.' : needEmail ? 'Confirm the email address you asked for the link with.' : 'Signing you in…'}</p>
        </div>
        {needEmail && !mfa && (
          <label className="block text-sm">
            <span className="secondary">Email</span>
            <input className="input w-full mt-1" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required aria-invalid={!!error} />
          </label>
        )}
        {mfa && (
          <label className="block text-sm">
            <span className="secondary">Verification code</span>
            <input className="input w-full mt-1" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required aria-invalid={!!error} />
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm" style={{ color: 'var(--critical)' }}>
            {error}
          </p>
        )}
        {(needEmail || mfa) && (
          <button className="btn btn-primary w-full justify-center" disabled={busy || (mfa ? code.trim().length !== 6 : !email)}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        )}
        <p className="text-sm">
          <a href="/login" className="secondary underline">
            Ask for a new link
          </a>
        </p>
      </form>
    </main>
  );
}
