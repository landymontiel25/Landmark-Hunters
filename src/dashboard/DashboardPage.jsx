import { useId, useState } from 'react';
import { addEmail, removeEmail, normalizeEmail, MAX_EMAILS } from './dashboardAccess';

const ERRORS = {
  'invalid-email': "That doesn't look like an email.",
  duplicate: "That email's already on the list.",
  'self-remove': "You can't remove yourself.",
  'too-many': `The list's full. It holds ${MAX_EMAILS} accounts.`,
  'not-listed': "That email's not on the list anymore.",
  'permission-denied': "You don't have permission to change this list.",
};
const errorText = (err) => ERRORS[err?.code] || "That didn't save. Try again.";

export default function DashboardPage({ user, emails, onEmailsChange }) {
  const me = normalizeEmail(user?.email);
  const inputId = useId();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const run = async (write, done) => {
    setBusy(true);
    setNote(null);
    try {
      onEmailsChange(await write());
      setNote({ ok: true, text: done });
      return true;
    } catch (err) {
      setNote({ ok: false, text: errorText(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onAdd = async (e) => {
    e.preventDefault();
    if (await run(() => addEmail(draft, user), 'Added.')) setDraft('');
  };

  return (
    <main className="dash-page">
      <h1 className="dash-title">Dashboard</h1>
      <p className="dash-meta">You're signed in as {me}.</p>

      <section className="dash-section" aria-labelledby="dash-access-heading">
        <h2 id="dash-access-heading" className="dash-heading">
          Who can open this page
        </h2>
        <ul className="dash-list">
          {emails.map((email) => (
            <li key={email} className="dash-row" data-testid="dash-row">
              <span className="dash-email">{email}</span>
              {email === me ? (
                <span className="dash-you">You</span>
              ) : (
                <button
                  type="button"
                  className="dash-btn"
                  aria-label={`Remove ${email}`}
                  disabled={busy}
                  onClick={() => run(() => removeEmail(email, user), 'Removed.')}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>

        <form className="dash-add" onSubmit={onAdd} noValidate>
          <label htmlFor={inputId} className="dash-label">
            Add an account
          </label>
          <div className="dash-add-row">
            <input
              id={inputId}
              className="dash-input"
              type="email"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="name@example.com"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-describedby={note ? `${inputId}-note` : undefined}
            />
            <button type="submit" className="dash-btn-primary" disabled={busy}>
              Add
            </button>
          </div>
          <p id={`${inputId}-note`} className="dash-note" role="status" aria-live="polite">
            {note?.text || ''}
          </p>
        </form>
      </section>
    </main>
  );
}
