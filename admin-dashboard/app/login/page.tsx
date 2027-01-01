'use client';
import { useState } from 'react';

// Step 1 of signing in: your own email, then a one-time link by email
// (app/api/auth/email-link). The link opens /login/finish. No shared
// password (security pass, 2026-12-31).
const EMAIL_KEY = 'lh-dashboard-email';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/auth/email-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `Couldn't send the link (${r.status}).`);
      // The link comes back to this browser; finish reads the address here.
      try {
        window.localStorage.setItem(EMAIL_KEY, email.trim().toLowerCase());
      } catch {
        /* private mode: finish asks for it again */
      }
      setSent(body.message || 'Check your email for a sign-in link.');
    } catch (err) {
      setError(String((err as Error).message || err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6 space-y-4" aria-label="Sign in">
        <div>
          <h1 className="text-xl font-semibold">Landmark Hunters Admin</h1>
          <p className="text-sm secondary mt-1">Owner-only. Sign in with your own account: we email you a one-time link.</p>
        </div>
        <label className="block text-sm">
          <span className="secondary">Email</span>
          <input className="input w-full mt-1" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required aria-invalid={!!error} />
        </label>
        {error && (
          <p role="alert" className="text-sm" style={{ color: 'var(--critical)' }}>
            {error}
          </p>
        )}
        {sent && (
          <p role="status" className="text-sm">
            {sent}
          </p>
        )}
        <button className="btn btn-primary w-full justify-center" disabled={busy || !email}>
          {busy ? 'Sending…' : 'Email me a sign-in link'}
        </button>
      </form>
    </main>
  );
}
