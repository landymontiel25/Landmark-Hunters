'use client';
import { useState } from 'react';
import { Page } from '@/components/Page';

// The admin tools that used to be on the app's Admin stats page. Each button
// asks this dashboard's server, which calls the app's api/admin-jobs.js with
// the shared secret.
const TOOLS = [
  { action: 'mapr-run', title: 'Mapr: run now', text: 'Runs the nightly job now, weekly models included: similarity matrix, NCF training, the daily report, every dashboard collection, and the Slack message. Takes up to a minute.' },
  { action: 'photo-bonus-backfill', title: 'Photo bonus: pay earlier photos', text: 'Pays +10 points per place to everyone who added a photo before the photo bonus existed, if the photo shows the place (an AI check, about half a cent a photo). Does about 20 places per press: press again until it says done is true. Safe to press again; nothing pays twice.' },
] as const;

// Account deletion for someone who asked by email and can't sign in
// (api/_lib/adminAccountDelete.js; steps in docs/account-deletion-requests.md).
// The same wipe as Delete Account in the app, then the sign-in. The email or
// uid is typed twice; the reply is a summary only.
function DeleteAccount() {
  const [target, setTarget] = useState('');
  const [confirm, setConfirm] = useState('');
  const [reason, setReason] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const ready = target.trim().length > 0 && confirm.trim() === target.trim() && reason.trim().length > 0 && !running;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setRunning(true);
    setResult(null);
    try {
      const r = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete-account-on-request', target, confirm, reason }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `Failed (${r.status}).`);
      setResult({ ok: true, text: `Deleted. Data wiped and sign-in removed. Audit record ${body.auditId}.` });
      setTarget('');
      setConfirm('');
      setReason('');
    } catch (err) {
      setResult({ ok: false, text: `Not deleted: ${String((err as Error).message || err)}` });
    } finally {
      setRunning(false);
    }
  };
  return (
    <form onSubmit={submit} className="card p-4 space-y-3 lg:col-span-2" aria-label="Delete an account on request">
      <h2 className="font-medium">Delete an account on request</h2>
      <p className="text-sm secondary">
        For someone who emailed from the account&apos;s own address and can&apos;t sign in. Runs the same wipe as Delete Account in the app (profile, reviews, photos, friends, streaks, Mapr chats, owned trips, tips; check-ins are kept without name or photos), then deletes the sign-in. It can&apos;t be undone. It doesn&apos;t cancel an App Store subscription.
      </p>
      <label className="block text-sm">
        <span className="secondary">Email or uid</span>
        <input className="input w-full mt-1" autoComplete="off" spellCheck={false} maxLength={254} value={target} onChange={(e) => setTarget(e.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="secondary">Type it again to confirm</span>
        <input className="input w-full mt-1" autoComplete="off" spellCheck={false} maxLength={254} value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={confirm.length > 0 && confirm.trim() !== target.trim()} />
      </label>
      <label className="block text-sm">
        <span className="secondary">Reason (kept in the audit record; no email or name here)</span>
        <input className="input w-full mt-1" autoComplete="off" maxLength={500} placeholder="Email request, 2026-12-31" value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <button type="submit" className="btn" style={ready ? { background: 'var(--critical)', borderColor: 'var(--critical)', color: '#fff' } : undefined} disabled={!ready}>
        {running ? 'Deleting…' : 'Delete account'}
      </button>
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className="text-sm" style={result.ok ? undefined : { color: 'var(--critical)' }}>
          {result.text}
        </p>
      )}
    </form>
  );
}

export default function Tools() {
  const [state, setState] = useState<Record<string, { running: boolean; text: string }>>({});
  const run = async (action: string) => {
    setState((s) => ({ ...s, [action]: { running: true, text: 'Running…' } }));
    try {
      const r = await fetch('/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error || `Failed (${r.status}).`);
      setState((s) => ({ ...s, [action]: { running: false, text: JSON.stringify(body, null, 2) } }));
    } catch (e) {
      setState((s) => ({ ...s, [action]: { running: false, text: String((e as Error).message || e) } }));
    }
  };
  return (
    <Page title="Tools" subtitle="Admin jobs. Results show below the button. The dashboard also refreshes its numbers by itself every few minutes while it is open.">
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-2">
        {TOOLS.map((t) => (
          <section key={t.action} className="card p-4 space-y-3" aria-label={t.title}>
            <h2 className="font-medium">{t.title}</h2>
            <p className="text-sm secondary">{t.text}</p>
            <button type="button" className="btn btn-primary" disabled={state[t.action]?.running} onClick={() => run(t.action)}>
              {state[t.action]?.running ? 'Running…' : 'Run'}
            </button>
            {state[t.action]?.text && (
              <pre role="status" className="text-xs whitespace-pre-wrap break-words p-2 rounded max-h-64 overflow-auto" style={{ background: 'var(--surface-2)' }}>
                {state[t.action].text}
              </pre>
            )}
          </section>
        ))}
        <DeleteAccount />
      </div>
    </Page>
  );
}
