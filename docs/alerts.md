# Ops alerts (D7, 2026-12-31)

Where the owner hears about something breaking, before a user reports it.
These are operator alerts, not the app's own user notifications.

## Nightly TestFlight failures

PR #1160 (open when this was written) adds a last step to
`.github/workflows/nightly-testflight.yml`: when the run fails, it opens an
issue labeled `testflight-failure` ("Nightly TestFlight failed"), or
comments on the open one, with the time in Eastern, the commit and the run
link. GitHub emails the repo's watchers about new issues and comments, so
watching the repo (or subscribing to that label) is the alert. Close the
issue once a nightly passes again.

## API errors: `ALERT_WEBHOOK_URL`

PR #1160 also adds `api/_lib/alert.js`, `reportApiError(route, err)`. With
the Vercel env var `ALERT_WEBHOOK_URL` set to a Slack or Discord incoming
webhook, a route's error posts one short line: the route path, the error
class and how many errors that route had since its last alert. Never the
error message, request data, user IDs or secrets. At most one post per
route per 10 minutes (per server instance). Unset: nothing is sent.

Owner step: create the webhook in Slack or Discord and set
`ALERT_WEBHOOK_URL` in Vercel (Production). No code change needed.

## Mapr fallback rate (to add once `api/_lib/alert.js` is on main)

Mapr chat runs on Muse Spark when `MAPR_PROVIDER` picks it, and falls back
to Claude in the same reply when Spark fails (`api/plan-ai.js`, where it
logs `fallbackLine(status)` from `api/_lib/maprSpark.js`). Users never see a
fallback, so a Spark outage is silent apart from cost. The alert to add:

- A small counter in `api/_lib/maprSpark.js`, `noteSparkFallback({ nowMs })`,
  called next to `console.info(fallbackLine(status))` in `api/plan-ai.js`.
  It keeps fallback times from the last 10 minutes in memory.
- When the count passes N (start with 5) inside 10 minutes, it calls the
  alert hook once for that window, for example
  `reportApiError('plan-ai/spark-fallback', { name: 'SparkFallback' })`, so
  the webhook line reads "plan-ai/spark-fallback threw SparkFallback (N
  since the last alert...)". Status codes only, never message text.
- Tests: no alert below N; one alert at N+1 inside the window; none again
  inside the same window; a count older than 10 minutes drops out.

It was not built in D7 because `api/_lib/alert.js` was not on main yet
(it is in PR #1160). Per-instance memory means the real rate across all
serverless instances can be higher than the count; the Test tab's "Mapr
provider" card (Spark's last error) stays the way to check by hand.

## Crashes

Crash reporting (Firebase Crashlytics) ships off; see
`docs/crash-reporting.md`. Once on, Crashlytics can email new crash issues
and regressions (Firebase console, Crashlytics, alerts settings).
