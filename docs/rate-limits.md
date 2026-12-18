# Rate limits, daily quotas and App Check

Every `/api/*` route that costs money (Anthropic or Google) has three layers.
Plain Firestore writes from the app go through `firestore.rules`, not these.

## 1. Burst limit (`api/_lib/rateLimit.js`)

Per account (or per IP when signed out), in each warm serverless instance's
memory. Stops a script hammering one instance. Each route sets its own,
e.g. Mapr chat 10 per 10 minutes, address search 60 a minute (30 signed out).
Every user-facing route has one. The cron and admin routes (behind
`CRON_SECRET` / `ADMIN_JOBS_SECRET`) count only wrong secrets per IP: after
20 in 10 minutes that IP gets 429 before the secret is compared; a right
secret is never counted (security pass 6, 2026-12-03; full table in
docs/open-work.md).

Points routes also cap what they pay in their own server-only ledgers, in
the paying transaction. `itinerary-bonus` (item 19, 2026-12-18): 20 calls
per 10 minutes per account, and at most 3 itinerary bonuses (paid or held)
per account per day (`itinerary_bonus_days/{uid}_{day}`), each city once
for life solo and once for life as a group trip's owner, and only real
accounts paid (`api/_lib/itineraryBonus.js`).

The AI photo checks behind a payout (photo-bonus, community-photo-bonus,
photo missions, offline check-ins with a photo) reserve before they ask
the AI (security pass, attack 6, 2026-12-18; `api/_lib/photoClaim.js`).
Before, each call checked who could be paid, ran the AI check, and only
then paid in a transaction, so 100 calls at once could start 100 AI checks
and all slip under a daily limit. Now a transaction first creates
`photo_check_claims/{kind}_{payout id}` (the id the payout ledger uses:
`{uid}_{landmarkId}`, or `{uid}_{landmarkId}_{day}` for an offline
check-in) with status `pending`, and in the same transaction takes the
daily slot: `photo_bonus_days` (5 a day) or `offline_checkin_days` (5 a
day free, counted but uncapped for Pro). Only the caller that created the
claim runs the AI check; the others get `in-progress` ("This photo's
already being checked. Give it a minute, then try again.", shown by the
app; 409 `retry` for an offline sync) or `already` once it paid. The payout transaction pays only while that
caller still holds the claim, marks it `done`, and doesn't count the slot
again. A turned-down or failed check marks it `failed` and gives the slot
back, so the traveler can retry as before; an offline check-in saved
unverified keeps its slot, as before. A `pending` claim older than 2
minutes (a crashed call) can be taken over, keeping its slot, and so can
a `done` offline claim whose check-in is gone (deleted since). Server-only
(no rule matches it), wiped with the account (`ownedData.js`).

## 2. Daily quotas (`api/_lib/usageQuota.js`)

Counters in Firestore `usage_quota`, shared by every instance, reset at
midnight Pacific (when Google's quotas reset).

- **Per caller**: each signed-in account gets a daily allowance per feature
  (`DAILY_QUOTAS[scope].user`); signed-out callers get a smaller one per IP
  (`anon`, Google routes only; AI routes need a sign-in).
- **Global breaker**: a cap across everyone (`global`), so abuse spread over
  many new accounts still stops. Override in Vercel without a deploy, e.g.
  `AI_DAILY_GLOBAL_CAP` (Mapr chat), `GOOGLE_AUTOCOMPLETE_DAILY_GLOBAL_CAP`.
  A hit logs a `usage_quota_global_cap` line in Vercel Logs.

| Scope | Route | Per account | Signed out (per IP) | Everyone |
|---|---|---|---|---|
| ai-plan | plan-ai (Mapr chat, trip planner) | 150 | none | 20,000 |
| ai-search | smart-search | 400 | none | 40,000 |
| ai-picks | pick-reasons | 200 | none | 20,000 |
| ai-why | why-go | 200 | none | 20,000 |
| ai-classify | classify-interest | 100 | none | 10,000 |
| ai-verify | verify-landmark | 60 | none | 5,000 |
| ai-ratings | landmark-ratings | 800 | none | 60,000 |
| google-autocomplete | places-autocomplete | 600 | 150 | 20,000 |
| google-details | places-details | 300 | 60 | 10,000 |
| google-nearby | places-nearby | 150 | 30 | 5,000 |
| google-directions | directions | 200 | 40 | 8,000 |

The trip planner's Reviews order asks `landmark-ratings` for up to 200
places in one POST (2026-12-18, docs/ratings.md "Batch"); each place still
counts as one call toward its burst limit and `ai-ratings`.

Counting (2026-12-15): no transactions. Each count is a `FieldValue.increment`,
checked against this instance's copy of the doc (re-read at most every 5 s
per caller, 10 s for the global count) plus what this instance has added
since; requests that arrive together share one read and one write. A cap
can be overshot by up to the last 5 s (per caller) or 10 s (global) of the
other instances' traffic, per instance, and a fresh read misses this
instance's increments still in flight; the burst limit bounds both.
Before, each call ran a read-then-write transaction on the caller's doc, and
the app's 8 photo lookups at once aborted one another and were refused.
A 429 `daily-limit` reply carries `reason` ('user', 'global' or
'unavailable') so the app pauses only for a real cap.

If Firestore is slow or down or `FIREBASE_SERVICE_ACCOUNT` is missing, a
`usage_quota_error` line is logged. `google-photos` and `ai-ratings`
(`failOpen` in `DAILY_QUOTAS`) then serve the call (2026-12-15: every list
card asks for both; the burst limit still applies, and a count already
known to be over its cap still blocks). Every other scope fails closed
since 2026-11-23 (the billed call is refused with "isn't available right
now"). Scopes added then: `google-photos`
(api/place-photo.js, now behind guardBilledRequest) and `ai-photo` (the AI
photo checks behind the photo bonus and photo missions, 30 per account and
3,000 overall a day).

## Message and context caps (Mapr chat, `api/plan-ai.js`)

Size limits, so a pasted book can't run up a bill (security audit,
2026-12-18). Constants at the top of `api/plan-ai.js`.

- **Composer:** 500 characters (both Mapr composers; a counter from 400,
  "That's the 500 character limit." at 500; `src/components/ComposerLimit.jsx`).
- **Body:** over 200 KB (`MAX_BODY_BYTES`, by Content-Length, else the
  body's own size) is refused with 413 before the sign-in check.
- **Newest message:** over 2,000 characters (`MAX_MESSAGE_CHARS`) is
  refused with 413, never cut. Both 413s send `{ error, code: 'too-long',
  message }` with `error` and `message` both "That message is too long for
  me. Keep it under 500 characters and I'll take a look.", which the app
  shows as Mapr's reply (no Retry). Neither costs a model call.
- **History:** the last 10 turns, each older turn cut to 800 characters
  silently (already accepted), and 6,000 characters in all
  (`MAX_HISTORY_CHARS`), oldest dropped first.
- **Itineraries:** 20 itineraries, 30 stops each, then 20,000 printed
  characters in all (`MAX_ITINERARY_CHARS`): the oldest stops of the
  longest itinerary go first, then whole itineraries from the front.
- **Taste:** 60 reviews (prompt and ranking), each comment 280; project
  instructions and the taste intro 4,000 each. Replies: `max_tokens` 1600.

## 3. App Check (`api/_lib/appCheck.js`, `src/lib/appCheck.js`)

Firebase App Check with reCAPTCHA Enterprise is the app's CAPTCHA: invisible,
scored per request, no puzzles. The web app attaches its token as
`X-Firebase-AppCheck`; the server checks it per `APP_CHECK_MODE`.

## Owner steps

1. **Hard spending caps first** (the backstop if every layer above fails):
   - Anthropic Console, Settings, Limits: set a monthly spend limit.
   - Google Cloud, Billing, Budgets & alerts: a budget with email alerts.
   - Google Cloud, APIs & Services, Quotas: keep the Places caps in
     `docs/photos.md` and add a daily cap on the Routes API (ComputeRoutes).
2. **TTL on old counters**: Firestore console, TTL policies, collection
   `usage_quota`, field `expireAt`.
3. **App Check on the web**:
   - Google Cloud: enable reCAPTCHA Enterprise, create a web key for your
     domains (the Vercel domain and any custom one).
   - Firebase console, App Check: register the web app with that key.
   - Vercel: `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY=<key>` (optional: the
     registered key is the default in src/lib/firebase.js), `APP_CHECK_MODE=monitor`, redeploy.
   - Watch Vercel Logs for `app_check` lines for a few days. Web traffic
     should show none.
4. **The points endpoints first** (anti-farming item 5): every endpoint that
   pays points (verify-checkin, landmark-bonus, mission-answer, photo-bonus,
   referral-claim, first-itinerary-bonus, itinerary-bonus, both day-closes, both freezes,
   recovery mission) checks
   App Check under its own switch `APP_CHECK_POINTS_MODE` (default enforce
   since 2026-11-23; `monitor` or `off` in Vercel backs it out).
5. **Enforce**: on since 2026-11-23. The iOS app sends App Attest tokens
   through `@capacitor-firebase/app-check` (2026-11-24) once App Attest is
   registered for the iOS app in Firebase App Check (Team ID BXX99G4L3M). Then set `APP_CHECK_MODE=enforce`,
   and in Firebase App Check turn on enforcement for Firestore and Storage.
