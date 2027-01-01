# Landmark Hunters admin dashboard

The owner-only stats dashboard, as its own Next.js app and its own Vercel
project, apart from the app users see. The app has no admin stats page or
route any more.

## How it stays private

- **Your own sign-in → session cookie.** `/login` takes your email and,
  only for an address on the list, mails a one-time Firebase sign-in link
  (the answer is the same for any address). The link opens `/login/finish`;
  the server trades its code for a Firebase ID token, verifies it (Google's
  keys, this project, signed in within 10 minutes;
  `lib/firebaseIdToken.ts`), checks the verified email against the
  allowlist or the `dashboardAdmin` claim (`lib/admins.ts`), and, with
  `DASHBOARD_REQUIRE_MFA=1`, a second factor (an authenticator app code,
  asked for on the same page). Then it sets a signed session naming that
  account (`JWT_SECRET`) in an httpOnly, Secure, SameSite=Strict cookie that
  page scripts can't read. Per IP, 5 failed tries or link requests in 15
  minutes means a 15-minute wait and 10 in an hour locks it for an hour.
  `proxy.ts` guards every `/dashboard` page and API. The old shared
  password (`ADMIN_SECRET_TOKEN`) works only as a logged, bannered
  emergency fallback while `DASHBOARD_PASSWORD_FALLBACK=1`; keep it off
  (docs/admin-access.md in the app repo).
  Who holds access: `docs/admin-access.md` in the app repo.
- **Firestore stays locked.** The browser never talks to Firestore or holds
  a Firebase key. After login it asks `/api/firestore-read` (session
  required, fixed list of collections), and the server reads Firestore over
  REST with the service-account key (`FIRESTORE_ADMIN_KEY`, server only).
  App users and the app's public Firebase key can't reach the stats.
- **Admin jobs go server to server.** The Tools page calls this dashboard's
  `/api/jobs`, which calls the app's `api/admin-jobs.js` with
  `ADMIN_JOBS_SECRET`. The secret never reaches a browser.

## Live data

Every page uses Firestore `onSnapshot` listeners (`lib/listeners.ts`): no
polling, no refresh button. The app's nightly job (`api/mapr-nightly.js`,
00:23 UTC) writes the collections; Tools → "Mapr: run now" writes them on
demand. Listener health (subscribed, last update, reads, snapshot-to-screen
time, errors) shows on the Overview page and in the sidebar.

| Page | Collections |
|---|---|
| Overview | `mapr_metrics`, `growth_metrics`, `engagement_metrics` |
| Mapr Phase 1 | `mapr_metrics`, `mapr_ncf_model/current`, `mapr_similarity_matrix/current` |
| Growth | `growth_metrics` |
| Retention | `retention_cohorts`, plus Day 1/7/30 from `app_metrics/latest` so it matches the Academy tab. Accounts created since open tracking began, founder and family (`src/lib/familyAccounts.js`) left out. |
| Engagement | `engagement_metrics` |
| Accuracy | `accuracy_by_category`, `accuracy_by_city` |
| Taste | `taste_score`, `big_misses` (review status and notes are editable) |
| App metrics | `app_metrics/latest` (the old in-app admin stats and the long study) |
| Horowitz Andreesen Academy | Five real numbers for the reviewers: Mapr match rate, retention (day 1/7/30), active and new users per week, ratings per active user per week, invite rate. Each shows how many people it is based on; missing data reads "Not measured yet". |
| Tools | Mapr run now (full job: models + Slack). The dashboard also runs a light refresh every 5 minutes while open. |

## Setup (once)

1. **Vercel project.** vercel.com/new → import `landymontiel25/Landmark-Hunters`
   → **Root Directory: `admin-dashboard`** → Framework: Next.js → Deploy.
2. **Environment variables** (Project Settings → Environment Variables, Production):
   - Optional: `FIREBASE_WEB_API_KEY`. Without it the server uses the
     app's public Web API key committed in `lib/identityToolkit.ts` (the
     same one the website ships). If that key has website restrictions in
     Google Cloud (APIs & Services, Credentials), add this dashboard's
     domain to them, or sign-in links fail (Vercel logs show
     `dashboard_login_refused` with the reason)
   - Optional: `DASHBOARD_ADMIN_EMAILS` (more people, comma-separated),
     `DASHBOARD_REQUIRE_MFA=1` (two-step verification on every sign-in)
   - `JWT_SECRET` = another random value, 32+ characters (`openssl rand -hex 32`)
   - `FIRESTORE_ADMIN_KEY` = the same service-account JSON as the app's
     `FIREBASE_SERVICE_ACCOUNT` (raw JSON or base64)
   - `APP_URL` = the app's address, e.g. `https://landmark-hunters.vercel.app`
   - `ADMIN_JOBS_SECRET` = a random value (`openssl rand -hex 32`)
3. **Main app project** (the existing Vercel project), add:
   - `ADMIN_JOBS_SECRET` = the same value as above
   - `DASHBOARD_URL` = this dashboard's address (adds a link to the Slack message)
4. **Publish the Firestore rules** from `firestore.rules` (Firebase Console →
   Firestore → Rules, or `firebase deploy --only firestore:rules`).
5. **Firebase console** (Authentication): Sign-in method → Email/Password →
   turn on **Email link (passwordless sign-in)**; Settings → Authorized
   domains → add the dashboard's domain (the link comes back there).
6. Redeploy both projects so they pick up the variables, open
   `https://<dashboard>/login`, ask for a link, open it in the same browser,
   and press Tools → "Mapr: run now" to fill every page.

If the dashboard shows "Can't connect to Firestore", the message names the
cause: no key found (it lists the Firebase-related variable names the
deployment sees), a deleted or revoked key, or Google refusing the key. Fix
`FIRESTORE_ADMIN_KEY` for the environment you are viewing (Production or
Preview) and redeploy. No browser API key or Authorized-domains setting is
involved.

## Develop and test

```bash
cd admin-dashboard
npm install
cp .env.example .env.local   # fill in
npm run dev
npm test                     # unit + route + listener + load tests (vitest)
npm run build && CHROMIUM_PATH=/opt/pw-browsers/chromium npm run e2e   # Playwright
```

Not built yet: custom date ranges, annotations on charts.

## Builds

`admin-dashboard/vercel.json` skips a build when nothing in this folder
changed (`ignoreCommand`) and never builds the `claude/*` working branches,
so app-only changes don't rebuild the dashboard. The main app's
`vercel.json` skips `claude/*` branches too: only `main` builds.

