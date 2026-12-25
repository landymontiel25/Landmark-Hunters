import { ADMIN_EMAILS } from '../../src/lib/admins.js';

// Who may open the Test tab (owner, 2026-12-25): only the owner and his
// dad, decided here on the server, not just hidden in the tab bar. The
// owner's email comes from the admin list (src/lib/admins.js), so the owner
// keeps the tab even with the env var empty. Anyone else is listed in the
// Vercel env var TEST_TAB_EMAILS (comma-separated, set by the owner in
// Vercel; no value is ever committed). Allowed only with a verified email
// on the signed-in account (verifyIdToken's account), matched without case.
export const TEST_TAB_ENV = 'TEST_TAB_EMAILS';

// The custom claim api/test-access.js puts on an allowed account, so
// Firestore and Storage rules can check the Test tab without env vars.
export const TEST_TAB_CLAIM = 'testTab';

const clean = (email) => String(email || '').trim().toLowerCase();

export function testTabEmails(env = process.env) {
  const extra = String(env?.[TEST_TAB_ENV] || '')
    .split(',')
    .map(clean)
    .filter(Boolean);
  return [...new Set([...ADMIN_EMAILS.map(clean), ...extra])];
}

export function testAccessAllowed(account, env = process.env) {
  if (!account || account.emailVerified !== true) return false;
  const email = clean(account.email);
  return !!email && testTabEmails(env).includes(email);
}
