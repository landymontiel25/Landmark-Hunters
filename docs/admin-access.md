# Who holds admin, and where it is checked

Every admin check is enforced on a server or in Firestore rules; hiding a
screen in the app is never the only lock. Addresses are not repeated here:
the committed lists below are the only place they live, plus Vercel env
vars that are never committed.

## The roles

| Role | Who | Where the list lives | Enforced by |
|---|---|---|---|
| App admin (Admin panel `/admin`, landmark review, banner, check-in anywhere) | the owner | `ADMIN_EMAILS` in `src/lib/admins.js`; the same address in `firestore.rules` `isAdmin()` (lines near the top) | `firestore.rules` `isAdmin()` (verified email), `api/admin-test-push.js` and `api/verify-checkin.js` (verified email + `isAdmin`) |
| Admin by uid (notifications about feature requests) | the owner's account | `admin_pointer/current` in Firestore, fallback to the owner's own email | `firestore.rules` `isAdminUid()` |
| Test tab (`/test`, PDF DROPPER, Mapr provider card) | the owner, plus anyone in `TEST_TAB_EMAILS` (Vercel, the app's project) | `api/_lib/testAccess.js` (owner from `ADMIN_EMAILS`) | `api/test-access.js`, `guideGate`, `api/mapr-health.js` on every call; the `testTab` claim for rules |
| Admin dashboard (the separate Next.js app) | the owner, plus anyone in `DASHBOARD_ADMIN_EMAILS` (Vercel, the dashboard's project) or with the `dashboardAdmin: true` custom claim | `admin-dashboard/lib/admins.ts` `DASHBOARD_OWNER_EMAILS` (must equal `ADMIN_EMAILS`; `api/dashboardAdmins.test.js`) | the dashboard's server at sign-in (`admin-dashboard/app/api/auth/login/route.ts`), then its session cookie on every page and API (`proxy.ts`) |
| Dashboard reads of Firestore | the dashboard server only | service-account key `FIRESTORE_ADMIN_KEY` (dashboard Vercel project) | never reaches a browser; `isDashboard()` rules |
| Admin jobs (`api/admin-jobs.js`) | the dashboard server, Vercel Cron | `ADMIN_JOBS_SECRET` / `CRON_SECRET` | the shared secret, server to server only, never a human login |

Every email check requires a **verified** email: an email/password
account can claim any address until its owner clicks the link.

## The app's guarded screens

- `/admin` (`src/screens/AdminPanel.jsx`): anyone but the verified admin is
  sent to the Map (`src/screens/AdminPanel.deepLink.test.jsx`). The panel's
  writes are checked again by `firestore.rules` and the admin API routes.
- `/test` and everything under it (`src/components/TestTabGuard.jsx`): the
  server decides (`api/test-access.js`); not allowed goes to the Map and the
  lab never renders (`src/components/TestTabGuard.test.jsx`).

## Dashboard sign-in (since 2026-12-31)

No shared password in normal use (the emergency fallback below is off by
default). Each person signs in with their own Firebase account by
email link; the dashboard server verifies the Firebase ID token (Google's
keys, this project, a sign-in from the last 10 minutes), checks the
verified email against its list or the `dashboardAdmin` claim, and only
then sets a 12-hour session cookie naming that account.
`admin-dashboard/README.md` has the setup. The server uses the app's
public Web API key (committed in `admin-dashboard/lib/identityToolkit.ts`,
the same key the website ships) unless `FIREBASE_WEB_API_KEY` is set; if
that key has website restrictions, the dashboard domain must be on them.
`ADMIN_SECRET_TOKEN` is read only by the emergency fallback below.

### Emergency password fallback (break-glass only)

For the gap between merging this and turning on Email link sign-in in
Firebase, or if Firebase sign-in is ever down: set
`DASHBOARD_PASSWORD_FALLBACK=1` (and `ADMIN_SECRET_TOKEN`, 16+ characters)
in the dashboard's Vercel project and redeploy. `/login` then shows an
"Emergency password" form under the email one.

- Off by default. With it off, the password is refused even when
  `ADMIN_SECRET_TOKEN` is set.
- Every password sign-in logs a `dashboard_password_fallback_login` line
  (IP and time) in the dashboard's Vercel logs, counts toward the same
  per-IP failure limits, and every dashboard page shows a banner saying
  the session came from the fallback.
- Its session names no person. Turning the switch off ends every fallback
  session at once, even ones not yet expired.
- **Turn it off (delete `DASHBOARD_PASSWORD_FALLBACK`) and delete
  `ADMIN_SECRET_TOKEN` as soon as Email link sign-in works.** It is
  emergency-only, not a second way in.

To add a person: put their address in `DASHBOARD_ADMIN_EMAILS` in the
dashboard's Vercel project (or give their account the `dashboardAdmin`
claim with the Admin SDK) and redeploy. To remove one: take it out and
redeploy; a session they already hold lasts until it expires (12 hours at
most). Rotating `JWT_SECRET` ends every session at once.

### Two-step verification (Landy)

Firebase MFA with an authenticator app (TOTP) is supported by the sign-in
page but is not turned on by this change:

1. Google Cloud console: Identity Platform must be on for the project
   (Firebase Authentication with Identity Platform).
2. Firebase console, Authentication, Sign-in method, **Advanced: SMS
   Multi-factor / Multi-factor authentication**: enable it with **TOTP**
   (TOTP is turned on through the Identity Platform API or console; follow
   Firebase's "TOTP multi-factor authentication" guide).
3. Each dashboard person enrolls an authenticator app on their account.
   Enrollment needs a Firebase client (the Firebase JS SDK's
   `TotpMultiFactorGenerator`); the dashboard doesn't have an enrollment
   screen yet.
4. Then set `DASHBOARD_REQUIRE_MFA=1` in the dashboard's Vercel project and
   redeploy. After that a sign-in without the second factor is refused.

The console's own 2FA (Google account 2-Step Verification for the Firebase,
Google Cloud, Vercel and Apple accounts) stays with Landy.
