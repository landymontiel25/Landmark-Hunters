# Rate limits, daily quotas, spend caps and App Check

Every `/api/*` route that costs money (Anthropic or Google) has these layers.
Plain Firestore writes from the app go through `firestore.rules`, not these.
Security pass 2026-12-18 ("AI in a loop all night") added the shared burst
count, atomic reservations, guest caps and the daily dollar breakers.

## 1. Burst limit (`api/_lib/rateLimit.js`, then `api/_lib/usageQuota.js`)

Per account (or per IP when signed out), two layers with the same limit:

- **In memory** in each warm serverless instance: free, stops a script
  hammering one instance without a Firestore round trip. It starts over on
  every cold start and is per instance, so on its own a loop spread over
  instances (or hitting cold starts) got through.
- **Shared, in Firestore** (2026-12-18): `usage_burst/{day}_{route}_{uid or
  ip}_w{window}`, one fixed window per doc, counted in a transaction for
  every AI route (`aiGuard.js`), the AI photo checks (`ai-photo`), and
  every Google route behind `billedGuard.js`, signed in per account, signed out per IP. A fixed window
  can let up to 2x the limit through across a window edge (10 at 9:09:59
  and 10 at 9:10:00 for Mapr); never more.

The cron and admin routes (behind `CRON_SECRET` / `ADMIN_JOBS_SECRET`)
count only wrong secrets per IP: after 20 in 10 minutes that IP gets 429
before the secret is compared; a right secret is never counted (security
pass 6, 2026-12-03; full table in docs/open-work.md).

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

Real accounts only (attack 4, 2026-12-18): a burst of throwaway accounts
(no email verification since 2026-12-09, so any made-up address signs up)
earns nothing. The welcome +10, the first itinerary +100 and check-in
points pay only an account with a verified email, a phone number, or a
Google, Apple or phone sign-in. The server reads it from the account
record (`verifyAuth.js realAccountFromLookup`; `holdReasonFor` says
'unverified'), the rules from the token (`firestore.rules isRealAccount`).
Anything else is held, not refused: the check-in and the onboarding still
save, and `api/release-guest-payouts.js` (or, for the +10, the app's
`claimHeldWelcomeBonus`) pays it once the account is real. A scripted
burst of 50 new unverified accounts each finishing onboarding used to be
paid 50 x 110 = 5,500 points; now 0 (tests:
`api/_lib/firstItineraryBonus.test.js`, `src/lib/onboarding.welcomeHold.test.js`,
`scripts/rules-test.mjs`).

## 2. Daily quotas (`api/_lib/usageQuota.js`)

Counters in Firestore `usage_quota`, shared by every instance, reset at
midnight Pacific (when Google's quotas reset).

- **Per caller**: each signed-in account gets a daily allowance per feature
  (`DAILY_QUOTAS[scope].user`); a guest (anonymous account, before sign-up)
  gets the lower `guest` one (2026-12-18); signed-out callers get `anon` per
  IP (Google routes only; AI routes need a sign-in).
- **Global breaker**: a cap across everyone (`global`), so abuse spread over
  many new accounts still stops. Override in Vercel without a deploy, e.g.
  `AI_DAILY_GLOBAL_CAP` (Mapr chat), `GOOGLE_AUTOCOMPLETE_DAILY_GLOBAL_CAP`.
  A hit logs a `usage_quota_global_cap` line in Vercel Logs.

### Atomic reservation (2026-12-18)

The per-caller count is reserved in ONE Firestore transaction (read, check
the cap, write count + 1) before the paid call starts, so parallel calls
can't all pass: with N left, exactly N get through, however many instances
serve them (`api/plan-ai.caps.test.js`, `usageQuota.test.js`). Nothing is
refunded when the paid call then fails (only `account-export` gives one
back, `releaseDailyQuota`).

Requests for the same doc that arrive together on one instance share one
transaction, which reserves as many of them as still fit. That keeps what
the 2026-12-15 change fixed: the app's 8 photo lookups at once used to run
8 transactions on one doc, abort one another and get refused.

The global count is not a transaction (every call everywhere would fight
over one doc): it is `FieldValue.increment` on one of 10 shards
(`usage_quota/{day}_{scope}_all_{0-9}`, picked per caller), checked against
the sum of the shards as this instance last read it (at most 10 s old)
plus what this instance has added since. So a global cap can be overshot
by what OTHER instances let through in the last 10 s: at R calls a second
across the app, at most 10 x R calls (at 10 Mapr calls a second, 100 calls,
about $300 at Mapr's worst $3 a reply). The dollar breaker below caps
that in dollars.

A 429 `daily-limit` reply carries `reason` ('user', 'global' or
'unavailable') so the app pauses only for a real cap.

If Firestore is slow or down or `FIREBASE_SERVICE_ACCOUNT` is missing, a
`usage_quota_error` line is logged and the call is refused ("isn't
available right now"; fail closed since 2026-11-23), except `google-photos`
and `ai-ratings` (`failOpen` in `DAILY_QUOTAS`): they still serve the call
(2026-12-15: every list card asks for both; the in-memory burst limit still
applies, a cap this instance already saw reached still blocks, the caller's
count falls back to memory at the same cap, and the Google spend is still
recorded; "Assumptions and fallbacks" below). The
2026-12-18 pass kept that exception because `usageQuota.test.js` pins it
("fails open for photos and ratings ..."); flip `failOpen` off and that
test to make them fail closed too.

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

## 3. Daily dollar breakers (`api/_lib/spendCap.js`)

Call counts can't tell a one-line Haiku answer from a Sonnet reply with 4
tool rounds and 3 web searches, so every paid call also adds its cost to
`usage_spend/{day}_{0-9}` (Pacific day, 10 shards summed on read):

- `aiUsd`: after EACH Anthropic response, from `response.usage` (input,
  output, cache write and cache read tokens at `AI_PRICES`, plus
  `web_search_requests` x $0.01). Every AI route records it (plan-ai,
  smart-search, pick-reasons, why-go, classify-interest, verify-landmark
  and its enrichment, the AI photo checks).
- `googleUsd`: each Google call let through adds its SKU's estimated price
  (`GOOGLE_PRICES`); Mapr's own Google lookups (route, hours, best order)
  add `GOOGLE_TOOL_PRICES` per lookup.

Before each paid call, once today's total is at `AI_DAILY_SPEND_CAP_USD`
(default **$200**) or `GOOGLE_DAILY_SPEND_CAP_USD` (default **$150**), the
call is refused: Mapr chat answers in plain words, as a normal reply,
"Mapr's taking a break for the rest of today. Try again tomorrow."; every
other feature gets its existing 429 "paused for everyone for the rest of
today" (reason 'global'). Mapr's Google tools say the lookup is paused. A
hit logs `usage_spend_cap`. The doc is read at most every 5 s per instance;
if it can't be read the call is refused (fail closed; photos and ratings
excepted as above). Writes that arrive together go out as one increment.

| SKU estimate (`GOOGLE_PRICES`) | Per call |
|---|---|
| Autocomplete Requests | $0.00283 |
| Place Details Pro (address pick) | $0.017 |
| Nearby Search Pro | $0.032 |
| Compute Routes Pro (directions) | $0.010 |
| Place Details Pro + Place Photo (photos) | $0.024 |
| Route Matrix Pro, 25 elements (travel distances) | $0.25 |
| Place Details Enterprise + Atmosphere (ratings) | $0.025 |
| Mapr route_between / place_hours / best_order | $0.074 / $0.035 / $1.098 |

## The limits in force (2026-12-18)

Burst is per account, or per IP signed out (in brackets); in memory and in
Firestore, same numbers. "Heavy use" is what a keen real traveler does in a
day, to show the headroom.

| Scope | Route | Burst | Per account / day | Guest / day | Signed out / IP / day | Everyone / day | Breaker | Heavy use |
|---|---|---|---|---|---|---|---|---|
| ai-plan | plan-ai (Mapr chat, trip planner) | 10 / 10 min | 150 | 15 | none | 20,000 | AI $ | ~40 messages (3.7x) |
| ai-search | smart-search | 40 / 10 min | 400 | 40 | none | 40,000 | AI $ | ~60 searches (6x) |
| ai-picks | pick-reasons | 20 / 10 min | 200 | 20 | none | 20,000 | AI $ | ~30 sheets (6x) |
| ai-why | why-go | 20 / 10 min | 200 | 20 | none | 20,000 | AI $ | ~30 trip cards (6x) |
| ai-classify | classify-interest | 30 / 10 min | 100 | 10 | none | 10,000 | AI $ | ~10 interests (10x) |
| ai-verify | verify-landmark | 15 / 10 min | 60 | 0 (guests can't add places) | none | 5,000 | AI $ | ~5 places (12x) |
| ai-photo | photo bonus / community photo / mission photo / offline check-in checks | photo-bonus 30 / 10 min, community 20 / 10 min, mission 30 / 10 min, offline 40 / hour | 30 | refused | none | 3,000 | AI $ | 5 photo bonuses (6x) |
| ai-guide | guide-analyze (PDF DROPPER, Test tab accounts only, owner 2026-12-25) | 10 / 10 min | 40 | 0 (refused at the Test tab check) | none | 200 | AI $ | ~5 PDFs (8x) |
| ai-ratings | landmark-ratings (Google) | 300 / 10 min | 800 | 300 | none | 60,000 | Google $ | ~200 places (4x) |
| google-autocomplete | places-autocomplete | 60 / min (30) | 600 | 150 | 150 | 20,000 | Google $ | ~150 keystrokes (4x) |
| google-details | places-details | 60 / min (20) | 300 | 60 | 60 | 10,000 | Google $ | ~20 picks (15x) |
| google-nearby | places-nearby | 20 / 10 min (10) | 150 | 30 | 30 | 5,000 | Google $ | ~20 lookups (7x) |
| google-directions | directions | 30 / min (10) | 200 | 40 | 40 | 8,000 | Google $ | ~30 routes (6x) |
| google-photos | place-photo | 300 / 10 min (120) | 1,500 | 450 | 400 | 60,000 | Google $ | ~400 cards (3.7x) |
| route-distances | travel-distances | 60 / 10 min (20) | 60 | 20 | 20 | 2,000 | Google $ | ~15 list views (4x) |
| account-export | account-export (not billed) | 3 / day, in memory | 3 | 3 | none | 5,000 | none | 1 |

Signed out, each Google call counts twice against the per-IP cap
(`ANON_QUOTA_WEIGHT` in `api/_lib/billedGuard.js`, attack 9, 2026-12-18),
so a signed-out IP really gets half the "Signed out / IP / day" column (75
address searches, 30 details, 15 nearby, 20 directions, 200 photos, 10
distance lookups a day). It also counts twice toward the "Everyone / day"
cap and the Google dollar breaker; the shared burst count takes it once.

`ai-ratings` batches (trip planner Reviews order, up to 200 places in one
POST, docs/ratings.md "Batch") count each place as one call toward the
burst limit and `ai-ratings`.

### Worst-case daily bills with the caps on

**One Mapr reply, worst case.** A reply is not one model call: the first
call plus up to 4 tool rounds, then up to four backstops (missing lookup or
"no data", search claimed or not in the results, another place named,
wrong format), each asking again with up to 4 more tool rounds. That is up
to 25 calls in the code; inside the 60 s `maxDuration` (vercel.json) about
15 fit. Per Sonnet 5 call (prices in `spendCap.js`):

| Part | Tokens | Cost |
|---|---|---|
| Cached prefix read (instructions, APP_HELP ~48k, Park City guides ~15k, catalog) | ~90,000 | $0.018 |
| Uncached input (profile, history capped by #1061, tool and search results piling up) | ~40,000 avg | $0.080 |
| Output (max_tokens) | 1,600 | $0.016 |
| Web searches (max_uses 3) | 3 | $0.030 |
| **Per call** | | **~$0.144** |

15 calls x $0.144 + one cache write of the prefix (90,000 x $2.50/M =
$0.225) = **~$2.40**; with heavier search results (60,000 uncached a call)
**~$3.00**. The math below uses **$3 per reply**. A typical reply (one or
two Haiku or Sonnet calls) costs a few cents.

**Before** (count caps only): Mapr alone could reach 20,000 x $3 =
**~$60,000** a day (the audit's $0.70-a-reply figure gave ~$14,000).

**Now** the dollar breaker sets the bill, plus what it can't see in time:
replies already running when it trips (each checked the breaker before it
started) and up to 5 s of other instances' spend.

- **AI**: $200 + (replies in flight x $3) + (5 s x spend rate). A reply
  runs at most 60 s, so at R Mapr replies a second at most 60 x R are in
  flight. R = 1/s: $200 + 60 x $3 + 5 x $3 = **~$395**. R = 10/s (an
  attack: needs thousands of accounts or guests, since each is held to 10
  per 10 minutes): $200 + $1,800 + $150 = **~$2,150**. At normal traffic
  (well under 1 a second, a few cents a reply) it stays about $200. The
  Anthropic console's monthly spend limit is the hard stop above this.
- **Google**: $150 + calls in flight + 5 s of other instances' spend.
  Google calls are short (~1 s; Mapr's lookups ride inside its 60 s): at
  50 calls a second of the dearest SKU (route matrix, $0.25): $12.50 in
  flight + 5 s x $12.50/s = $62.50, so **~$215**; with photos and address
  search (cents or less a call) it stays within a few dollars of $150.

Guests are free to make, so guest caps alone don't bound a script that
makes many guests; the global count caps and the two dollar breakers do.
The estimates are list prices; the hard backstops are the owner's spending
limits below.

### Assumptions and fallbacks

- **Request batching needs Fluid compute.** Requests for the same counter
  that arrive together share one transaction only when one instance
  serves them at once (Vercel Fluid compute, the default for new
  projects; check Project Settings, Functions). With one request per
  instance, each runs its own transaction: still exact (Firestore
  serializes them), but photo bursts contend again.
- **Contention fallback** (photos and ratings only): when the caller's
  transaction fails or times out, the caller's count goes on in that
  instance's memory at the same daily cap, starting from what the doc last
  said, and is added to the doc by the next transaction that works
  (`usageQuota.test.js`: 500 photo calls at once with the transaction
  timing out, exactly 400 served). That bound is per instance; the global
  count and the Google dollar breaker (spend is recorded either way) bound
  the rest. Every other scope refuses instead.
- **Spend writes**: sharded over `usage_spend/{day}_{0-9}`, summed on read.
  A write that fails for a passing reason (timeout, UNAVAILABLE, ABORTED,
  ...) is retried after 200 ms, 600 ms and 1.8 s, then dropped with a
  `usage_spend_error` line (`droppedUsd`). Every AI route waits up to 1 s
  for its spend to be written before it answers, since Vercel may freeze
  the function after (`@vercel/functions` `waitUntil` isn't a dependency).

## 4. App Check (`api/_lib/appCheck.js`, `src/lib/appCheck.js`)

Firebase App Check with reCAPTCHA Enterprise is the app's CAPTCHA: invisible,
scored per request, no puzzles. The web app attaches its token as
`X-Firebase-AppCheck`; the server checks it per `APP_CHECK_MODE`.

Every route's gate and switch, the 401 body, the `app_check` log line and
the steps to turn on enforce: `docs/app-check.md` (2026-12-31).

## 4. Origin check (`api/_lib/originCheck.js`)

The six Google-billed routes refuse a request whose `Origin` header isn't
ours with 403 `bad-origin`, before App Check, sign-in or Google (attack 9,
2026-12-18). Allowed: `https://landmarkhunters.com`,
`https://www.landmarkhunters.com`, `capacitor://localhost` and
`https://localhost` (the native app), `https://landmark-hunters.vercel.app`,
the deployment's own Vercel domains (`VERCEL_URL`, `VERCEL_BRANCH_URL`, so a
preview build can call its own API), and `http://localhost:<port>` only off
Vercel or in `vercel dev`. No `Origin` header is let through (browsers leave
it off same-origin GETs, and servers send none).

This only stops browser-based abuse: another website can't spend our Google
quota through its visitors' browsers. A script can send any `Origin` it
likes, or none. **App Check in enforce mode is the real control** against
scripts (`APP_CHECK_MODE=enforce`, owner step 5 below). CORS (`cors.js`) is
not access control either: it only decides which pages may read a reply.

## Every route (attack 9 audit, 2026-12-18)

Sign-in: a verified Firebase ID token (`verifyAuth.js`). App Check:
`APP_CHECK_MODE` (off when unset), or `APP_CHECK_POINTS_MODE` for the points
routes (enforce when unset). Guests: anonymous accounts (the iPhone app's
first run). Limits: burst limit per account (per IP signed out), then the
daily scope above. `api/noAuthSweep.test.js` calls every route below with no
sign-in and fails if one that costs money or grants points answers 2xx (or
if a new route isn't in its lists); `api/billedRoutes.test.js` covers the
six billed routes.

| Route | Sign-in | App Check | Costs money / grants | Guests | Limits |
|---|---|---|---|---|---|
| places-autocomplete | optional (see below) | APP_CHECK_MODE | Google Places | yes | 60/min (30 signed out), google-autocomplete |
| places-details | optional (see below) | APP_CHECK_MODE | Google Places | yes | 60/min (20 signed out), google-details |
| places-nearby | optional (see below) | APP_CHECK_MODE | Google Places | yes | 20/10 min (10 signed out), google-nearby |
| directions | optional (see below) | APP_CHECK_MODE | Google Routes | yes | 30/min (10 signed out), google-directions |
| place-photo | optional (see below) | APP_CHECK_MODE | Google Places | yes | 300/10 min (120 signed out), google-photos |
| travel-distances | optional (see below) | APP_CHECK_MODE | Google Routes (boat free) | yes | 60/10 min (20 signed out), route-distances |
| plan-ai | required | APP_CHECK_MODE | Anthropic | yes | 10/10 min, ai-plan |
| smart-search | required | APP_CHECK_MODE | Anthropic | yes | 40/10 min, ai-search |
| pick-reasons | required | APP_CHECK_MODE | Anthropic | yes | 20/10 min, ai-picks |
| why-go | required | APP_CHECK_MODE | Anthropic | yes | 20/10 min, ai-why |
| classify-interest | required | APP_CHECK_MODE | Anthropic | yes | 30/10 min, ai-classify |
| landmark-ratings | required | APP_CHECK_MODE | Google Places | yes | 300/10 min, ai-ratings |
| verify-landmark | required | APP_CHECK_MODE | Anthropic | refused | 15/10 min, ai-verify |
| verify-checkin | required | POINTS | points | held until sign-up | 30/hour |
| landing-arrival | required | POINTS | points (the landing +10) | held with the check-in | 20/hour |
| offline-checkin | required | POINTS | points (AI photo check, ai-photo) | refused | 40/hour |
| release-guest-payouts | required | POINTS | points (real accounts) | refused | 10/hour |
| landmark-bonus | required | POINTS | points | refused | 30/10 min |
| landmark-quiz | required | POINTS | points (first 3 completions per place) | refused | 30/10 min |
| photo-bonus | required | POINTS | points (AI photo check, ai-photo) | refused | 30/10 min |
| community-photo-bonus | required | POINTS | points | refused | 20/10 min |
| mission-answer | required | POINTS | points (AI photo check, ai-photo) | refused | 30/10 min |
| referral-claim | required | POINTS | points | refused | 20/10 min |
| first-itinerary-bonus | required | POINTS | points | held | 10/10 min |
| itinerary-bonus | required | POINTS | points (real accounts) | held | 20/10 min, 3 a day |
| close-streak-day | required | POINTS | streak points | refused | 30/10 min |
| close-solo-streak-day | required | POINTS | streak points | refused | 30/10 min |
| use-streak-freeze | required | POINTS | streak | yes | 10/10 min |
| use-solo-streak-freeze | required | POINTS | streak | yes | 10/10 min |
| complete-recovery-mission | required | POINTS | streak | yes | 10/10 min |
| ensure-solo-streak | required | none | streak | yes | 20/10 min |
| reset-dual-streak | required | none | streak | yes | 5/10 min |
| review-verified-visit | required | none | verified-visit stamp | yes | 60/hour |
| trivia-round-start, trivia-answer | required | POINTS | points | yes (answer says `guest`) | per account |
| post-tip, follow, tips (writes) | required | none | public content | refused | per account |
| tips (reads), feed, community, friend-profile, regional-leaderboard, reputation-board | required | none | no | yes | 120-600/hour |
| safety (report, held-review, hold-reply; docs/moderation.md) | required | none | moderation queue + alert (ALERT_WEBHOOK_URL) | refused | 30/hour reports, 60/hour held-review, 20/hour hold-reply |
| safety (GET: the hidden list) | required | none | no | yes | 600/hour |
| account, account-export | required | none | no | yes | 5/hour, 3 a day |
| taste-reset (Profile's "Reset what Mapr learned", 2026-12-31) | required | none | no (clears only the caller's own taste) | yes | 5/hour |
| admin-test-push | required + verified admin email | none | push | no | per account |
| push-test | required | none | push | yes | 5/10 min |
| test-access | required + verified email on the Test tab list | none | testTab claim | no | 20/10 min |
| guide-analyze | required + Test tab list checked on the server (`testAccessAllowed`, never the claim alone) | APP_CHECK_MODE | Anthropic (one call per PDF) | no | 10/10 min, ai-guide |
| mapr-health | required + Test tab list checked on the server (`testAccessAllowed`) | APP_CHECK_MODE on the live POST (2026-12-31) | GET none; POST `{live:true}` one small Muse Spark call (MODEL_API_KEY) | no | 30/10 min read, 5/10 min live check |
| guide-publish, guide-remove | required + Test tab list checked on the server | APP_CHECK_MODE | publishes or retires a city guide (docs/guides.md); no money or points | no | 10/10 min publish, 20/10 min remove |
| phone-send-check | required | APP_CHECK_MODE | allows one Firebase SMS send (docs/phone-sms.md) | yes (lower cap) | 3/10 min, sms-ip 10/day, sms-account 5/day (guest 3), sms-number 5/day |
| admin-jobs, mapr-nightly, study-summary | server secret | none | Anthropic / jobs | n/a | 20 wrong secrets/10 min per IP |
| store-verify | required | APP_CHECK_MODE | Pro (only for a transaction Apple signed, docs/storekit-server.md) | yes | 20/10 min, at most 50 JWS a call |
| app-store-notifications | none: Apple's signature on the body | none | Pro changes from Apple's notices | n/a | 20 bad signatures/10 min per IP |

**Why the six billed routes still allow signed out** (audit 2026-12-18):
the website is used signed out and only the iPhone app signs visitors in
as guests (`FirstRunGate`, native only). Signed-out web callers today:
place-photo (photos on the Map and the Landmarks list, owner 2026-11-16),
travel-distances (card distances, trip legs), places-nearby (the "Where am
I" line's fallback after OpenStreetMap), directions (Map and Itinerary
turn-by-turn), places-autocomplete and places-details (trip setup and the
trip planner's start box). Each route passes `allowSignedOut: true` with
that reason next to the call; a billed route without it requires a sign-in
(401 `Sign in first.`). To require sign-in on all six, the website would
first have to sign visitors in anonymously (a product change: every
visitor, crawlers included, becomes a guest account). Note that Firebase
anonymous sign-in is itself scriptable, so a per-account limit is not
stronger than a per-IP one unless App Check is enforced.

## Owner steps

1. **Hard spending caps first** (the backstop if every layer above fails):
   set every alert in "Spend alerts" below.
2. **TTL on old counters**: Firestore console, TTL policies, field
   `expireAt` on collections `usage_quota`, `usage_burst` and
   `usage_spend` (the last two since 2026-12-18).
   Optional Vercel env: `AI_DAILY_SPEND_CAP_USD` (default 200) and
   `GOOGLE_DAILY_SPEND_CAP_USD` (default 150) change the dollar breakers
   without a deploy.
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

## Spend alerts (owner steps, attack 8, 2026-12-18)

The backstop if every limit above fails. Four consoles; set all four. A
budget alert only emails, it never stops anything; the Maps quotas and the
Anthropic and Vercel limits do stop spending.

1. **Google Cloud budget** (Firebase, Storage, Firestore, Maps all bill
   here). console.cloud.google.com, top-left menu (three lines) > Billing
   > pick the billing account for `landmark-hunters-284ab` > left menu
   **Budgets & alerts** > **Create budget**.
   - Scope: Name "Landmark Hunters monthly"; Time range Monthly; Projects:
     `landmark-hunters-284ab`; Services: all. **Next**.
   - Amount: Budget type "Specified amount"; Target amount: your monthly
     ceiling. **Next**.
   - Actions: thresholds 50%, 90% and 100% of Actual, plus 100% of
     Forecasted; tick "Email alerts to billing admins and users". **Finish**.
2. **Google Maps Platform daily quotas** (these do stop calls).
   console.cloud.google.com > top-left menu > **Google Maps Platform** >
   left menu **Quotas** > pick the API in the dropdown at the top > the
   "...per day" row > pencil (**Edit quota**) > untick "Unlimited" > type the
   cap > **Save**. (Same page: APIs & Services > Enabled APIs & services >
   the API > **Quotas & System Limits** tab.) The APIs the server calls:
   - **Places API (New)**: SearchTextRequest, GetPlaceRequest,
     GetPhotoMediaRequest, AutocompletePlacesRequest,
     SearchNearbyRequest. Current caps and what to raise are in
     `docs/photos.md` ("Daily Places API (New) caps").
   - **Routes API**: ComputeRoutes and ComputeRouteMatrix per day
     (`api/` directions and the trip planner's travel times).
3. **Vercel spend management.** vercel.com > your team (top-left switcher)
   > **Settings** > **Billing** > **Spend Management** > turn it on > set
   the monthly amount > tick the email/web notifications at 50%, 75% and
   100% > choose whether to **pause production deployments** when it's
   reached (pausing takes the site down until the next billing cycle or
   until you raise it; leave it off for alerts only) > **Save**. Covers
   bandwidth and function time past the plan's included usage.
4. **Anthropic spend limit** (Mapr and the AI routes).
   console.anthropic.com > **Settings** > **Billing** > **Spend limits**
   (on some accounts the page is **Settings** > **Limits**) > **Change
   limit** > set the monthly limit > **Save**. Same page: add an email
   notification at about 75% of that limit. Past the limit every AI call
   fails, so Mapr and the AI routes show their error until the limit is
   raised or the month turns.


## API error alerts (`api/_lib/alert.js`, 2026-12-31)

`reportApiError(route, err)` posts one line to a chat webhook when a route
throws: the route path (query string dropped), the error class (TypeError,
FirebaseError) and how many errors that route had since its last alert.
Never the error message, request data, user ids or any secret. The body is
`{ text, content }`, so a Slack incoming webhook (`text`) and a Discord
webhook (`content`) both take it. At most one post per route per 10
minutes, counted in each warm instance's memory, so a cold start can post
again sooner. It never throws and gives up after 3 seconds.

- **`ALERT_WEBHOOK_URL`** (Vercel env, Production): the webhook URL. Unset,
  the helper does nothing. It is a secret (anyone with it can post to the
  channel): add it in Vercel > the project > **Settings** > **Environment
  Variables**, never in git.
- No route calls it yet (PR 2026-12-31 added the helper only); later PRs
  wire it into each route's error path.

The nightly TestFlight workflow (`.github/workflows/nightly-testflight.yml`)
has its own alert: a failed run opens a GitHub issue labeled
`testflight-failure`, or comments on the open one, using the workflow's
built-in token.
