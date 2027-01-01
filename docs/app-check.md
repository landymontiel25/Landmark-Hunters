# App Check on our own API (`api/*`)

Firebase App Check proves a request came from the real app: reCAPTCHA
Enterprise on the web, Apple App Attest in the iPhone app
(`ios/App/App/AppDelegate.swift`, handed to the web view by
`@capacitor-firebase/app-check`, `src/lib/firebase.js`). The client sends
its token as `X-Firebase-AppCheck` (`src/lib/apiAuth.js`); the server checks
it in `api/_lib/appCheck.js`. Rate limits, quotas and spend caps are in
`docs/rate-limits.md`.

This page says what the code does. It does not say what Vercel Production
is set to today: read the two switches in Vercel (Project, Settings,
Environment Variables) before relying on either.

## The two switches

| Switch | Values | Default when unset | Used by |
|---|---|---|---|
| `APP_CHECK_MODE` | `off`, `monitor`, `enforce` | `off` | `appCheckGate`: every Google-billed route (`api/_lib/billedGuard.js`), every AI route (`api/_lib/aiGuard.js`), the PDF DROPPER routes (`api/_lib/guideDropper.js` `guideGate`), the Mapr provider live check (`api/mapr-health.js`), the phone code preflight (`api/_lib/phoneSendCheck.js`) |
| `APP_CHECK_POINTS_MODE` | `off`, `monitor`, `enforce` | `enforce` | `pointsAppCheckGate`: every route that pays points or changes a streak |

- `off`: no check, no log.
- `monitor`: checks and logs, never blocks.
- `enforce`: a request without a valid token gets 401 and stops before
  sign-in, quotas, Google or a model are touched.

The test suite runs with `APP_CHECK_POINTS_MODE=monitor` (`vite.config.js`),
so endpoint tests don't need tokens. `api/appCheckEnforce.test.js` and
`api/_lib/appCheck.test.js` test enforce mode itself.

## The 401 in enforce mode

```json
{ "code": "app-check-failed", "reason": "app-check-required", "error": "This request could not be verified. Update the app or reload the page and try again." }
```

- `reason`: `app-check-required` when no token was sent,
  `app-check-invalid` when a token was sent and failed (wrong project,
  expired, forged).
- `code` stays `app-check-failed`: the app keys its "couldn't confirm this
  device" message on it (`src/lib/friendlyError.js`). `error` stays plain
  words because the app shows a server's `error` text as is.

## The log line

One JSON line per check, never the token:

```json
{ "type": "app_check", "route": "plan-ai", "mode": "monitor", "outcome": "missing", "platform": "ios-app" }
```

- `outcome`: `missing` (no header), `invalid` (a token that didn't verify)
  or `valid`. Missing and invalid are logged as warnings in both modes;
  `valid` is logged only in `monitor`, so the share of good traffic can be
  read before enforcing. Enforce mode does not log valid requests.
- `platform`: from the request's `Origin` header, a hint only (a script can
  fake it): `ios-app` (`capacitor://localhost`), `web` (an https page),
  `none` (no Origin: curl, servers, a browser's same-origin GET), `other`.
- `key` and `result` repeat `route` and `outcome` for older log searches.

Reading it: mostly `missing` from `ios-app` means an App Attest setup gap
(real users, fix the setup, don't enforce yet). `missing` or `invalid`
with platform `none` at volume is a script. A steady trickle of `invalid`
from `web` is usually expired tokens on a page left open; a burst is
someone replaying tokens.

## Every route

"APP_CHECK_MODE" and "POINTS" are the switches above. "None" means no App
Check; those routes are protected by sign-in, an allowlist or a server
secret instead (the reasons are in `docs/rate-limits.md`).

| Route | Gate | Switch | Why it matters |
|---|---|---|---|
| places-autocomplete | `guardBilledRequest` | APP_CHECK_MODE | Google Places (billed) |
| places-details | `guardBilledRequest` | APP_CHECK_MODE | Google Places (billed) |
| places-nearby | `guardBilledRequest` | APP_CHECK_MODE | Google Places (billed) |
| place-photo | `guardBilledRequest` | APP_CHECK_MODE | Google Places (billed) |
| directions | `guardBilledRequest` | APP_CHECK_MODE | Google Routes (billed) |
| travel-distances | `guardBilledRequest` | APP_CHECK_MODE | Google Routes (billed) |
| plan-ai | `guardAiRequest` | APP_CHECK_MODE | Anthropic / Muse Spark |
| smart-search | `guardAiRequest` | APP_CHECK_MODE | Anthropic |
| pick-reasons | `guardAiRequest` | APP_CHECK_MODE | Anthropic |
| why-go | `guardAiRequest` | APP_CHECK_MODE | Anthropic |
| classify-interest | `guardAiRequest` | APP_CHECK_MODE | Anthropic |
| verify-landmark | `guardAiRequest` | APP_CHECK_MODE | Anthropic |
| landmark-ratings | `guardAiAccount` / `guardAiRequest` | APP_CHECK_MODE | Google Places (billed) |
| guide-analyze | `guideGate` | APP_CHECK_MODE | Anthropic (Test tab accounts only) |
| guide-publish, guide-remove | `guideGate` | APP_CHECK_MODE | publishes a guide (Test tab accounts only) |
| mapr-health | `appCheckGate` on the live POST only | APP_CHECK_MODE | one small model call (Test tab accounts only); the GET reads status, no App Check |
| phone-send-check | `appCheckGate` | APP_CHECK_MODE | allows a Firebase SMS send (`docs/phone-sms.md`) |
| verify-checkin, offline-checkin, landing-arrival, release-guest-payouts | `pointsAppCheckGate` | POINTS | points |
| landmark-bonus, landmark-quiz, photo-bonus, community-photo-bonus, mission-answer | `pointsAppCheckGate` | POINTS | points (some with an AI photo check) |
| referral-claim, first-itinerary-bonus, itinerary-bonus | `pointsAppCheckGate` | POINTS | points |
| trivia-round-start, trivia-answer | `pointsAppCheckGate` | POINTS | points |
| close-streak-day, close-solo-streak-day, use-streak-freeze, use-solo-streak-freeze, complete-recovery-mission | `pointsAppCheckGate` | POINTS | streaks and streak points |
| ensure-solo-streak, reset-dual-streak, review-verified-visit | none | none | signed in, no money or points paid |
| account, account-export, sign-out-everywhere | none | none | signed in, own data only |
| tips, post-tip, follow, feed, community, friend-profile, regional-leaderboard, reputation-board | none | none | signed in, no money or points |
| push-test, admin-test-push | none | none | signed in (admin-test-push: verified admin email) |
| test-access | none | none | signed in, Test tab list checked on the server |
| admin-jobs, mapr-nightly, study-summary | none | none | server secret only (Vercel Cron, the admin dashboard) |

Every billed and AI route goes through a gate that can enforce;
`api/appCheckEnforce.test.js` calls each one with `APP_CHECK_MODE=enforce`
and no token and expects the 401 above with nothing spent.
`api/noAuthSweep.test.js` fails when a new route isn't classified.

## Turning on enforce for `APP_CHECK_MODE` (Landy or Muse)

Nothing in this repo changes a Vercel setting. These are console steps.

### Before (all must be true)

1. **iOS App Attest is registered.** Firebase console, project
   `landmark-hunters-284ab`, Build, App Check, Apps tab: the iOS app shows
   **App Attest** as registered (Team ID `BXX99G4L3M`). If it says "not
   registered", click it, pick App Attest, save.
2. **The App ID allows App Attest.** Apple Developer, Certificates, IDs &
   Profiles, Identifiers, the app's bundle id: App Attest is checked. The
   build people run must be one that includes the App Check plugin
   (2026-11-24 or later).
3. **The web app is registered** with reCAPTCHA Enterprise in the same Apps
   tab (the site key in `src/lib/firebase.js`).
4. **Debug tokens, only if needed.** Simulator builds use Firebase's debug
   provider (AppDelegate.swift). To test on a simulator under enforce: run
   it once, copy the debug token it prints in the Xcode console, then App
   Check, Apps, the iOS app, the three-dot menu, **Manage debug tokens**,
   Add. TestFlight and App Store builds use App Attest and need no debug
   token. Remove debug tokens you no longer use.
5. **Monitor first, for a few days.** Vercel, the app's project, Settings,
   Environment Variables: `APP_CHECK_MODE=monitor` for Production, then
   redeploy. In Vercel Logs search `"type":"app_check"`. Go on only when:
   - `outcome":"valid"` lines come from both `"platform":"web"` and
     `"platform":"ios-app"`, and
   - `outcome":"missing"` from `ios-app` and `web` is rare (a few expired
     tabs), not a steady share of traffic. If iOS shows mostly `missing`,
     stop: App Attest isn't working yet, and enforce would lock iPhone
     users out of search, Mapr and directions.

### Flip

6. Vercel, the app's project, Settings, Environment Variables, Production:
   set `APP_CHECK_MODE` to `enforce`. Redeploy (Deployments, the latest
   Production one, three-dot menu, Redeploy).
7. Check right away, signed in on the web and on an iPhone: search an
   address, open a place (photos load), ask Mapr something, get
   directions. Then in Vercel Logs, `"outcome":"missing"` lines from
   `ios-app` or `web` should stay rare.

### Rollback

8. If real users get "This request could not be verified": set
   `APP_CHECK_MODE` back to `monitor` in Vercel and redeploy. That takes
   effect on the next deploy, no code change. The points routes have their
   own switch (`APP_CHECK_POINTS_MODE`) and are not affected by this one.

Firestore and Storage App Check enforcement are separate switches in the
Firebase console (App Check, APIs tab) and are not part of these steps.
