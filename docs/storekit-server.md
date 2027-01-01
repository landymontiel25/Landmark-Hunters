# App Store purchases on the server (StoreKit 2)

Since 2026-12-31 the server, not the phone, decides who has Mapr Pro. The
phone sends the signed StoreKit 2 transactions it gets from Apple, Apple
sends App Store Server Notifications V2, and both are checked against
Apple's certificates before anything is written to `entitlements/{uid}`.

## The pieces

| File | What it does |
|---|---|
| `api/store-verify.js` | `POST` from the app, signed in. Body `{ jws: string \| string[], tripId?, tripEndsAt? }`: one JWS after a purchase, every JWS on a restore. Answers `{ entitlement }`. |
| `api/app-store-notifications.js` | `POST` from Apple, `{ signedPayload }`. No sign-in: Apple's signature is the proof. |
| `api/_lib/appStoreVerify.js` | Apple's `SignedDataVerifier` with the roots in `api/_lib/appleRoots/` (README there has the source and fingerprints). Sandbox and Production only; Xcode and LocalTesting data are refused because Apple's library skips the signature for them. |
| `api/_lib/appStore.js` | What a verified transaction or notification writes. |
| `api/_lib/entitlements.js` | The doc's fields and the rules for reading it (`entitlementPro`, `entitlementState`, `isPro`). No Apple code, so any route can use it. |
| `api/_lib/storeUpkeep.js` | The nightly pass, run from `api/mapr-nightly.js`: the trial reminder push and Pro refresh. |
| `src/lib/appAccountToken.js` | `deriveAppAccountToken(uid)`: UUID v5 of the uid in a fixed namespace, shared by the app and the server. |

The client side (paywall, calling `store-verify`, sending the token with a
purchase) is a separate PR (`pl/paywall-client`).

## What gets written

`entitlements/{uid}` (server-only writes; the owner may read it):

- `pro`, `state`: as of the last write. The server reads them through
  `entitlementPro` and `entitlementState`, which use the time now; the
  nightly pass sets `pro: false` on runs that ended so the app reading the
  doc directly sees it too.
- `state`: `none`, `trial`, `active`, `grace`, `expired`, `refunded`,
  `revoked` or `moved`.
- `productId`, `transactionId`, `originalTransactionId`, `purchasedAt`,
  `expiresAt`, `inTrial`, `trialEndsAt`, `autoRenew`,
  `gracePeriodExpiresAt`, `environment` (`Sandbox` or `Production`),
  `source: 'appstore'`, `appAccountToken`, `endedBy`, `updatedAt`.
- `tripPasses`: `[{ transactionId, tripId, purchasedAt, expiresAt, revoked? }]`.
  A Trip Pass is now kept on the account, so it comes back after a
  reinstall even though StoreKit drops a finished consumable from its list.
  It lasts until `tripEndsAt` from the phone, at least 24 hours and at most
  30 days from the purchase.
- `comp: true`: Pro set by hand before purchases existed (a doc with
  `pro: true` and no source); the store never takes it away.
- `trialReminderSentFor`: the `trialEndsAt` the reminder went out for.

`store_transactions/{originalTransactionId}` = `{ uid, productId, kind,
environment, updatedAt }`: which account a purchase is on. Server-only, no
rule matches it. Wiped with the account (`ownedData.js`), not in "Export my
data" (only ids).

`store_notifications/{notificationUUID}` = `{ type, subtype, result, at,
expireAt }`: notices already handled, so a retry from Apple is answered
once. No account in it. Server-only. Owner step: a Firestore TTL policy on
`expireAt` for this collection (90 days).

## Rules

- **Checks on every JWS**: Apple's chain to a committed root, the signature,
  the bundle id (`APPLE_BUNDLE_ID`), and in Production the app's Apple id
  (`APPLE_APP_ID`). A product that isn't ours is refused. One bad JWS in a
  restore refuses the whole request; nothing is written.
- **appAccountToken**: when a transaction carries one, it must equal
  `deriveAppAccountToken(uid)` of the signed-in account (403 otherwise).
  Notifications find the account through `store_transactions`, then through
  the token on `entitlements`.
- **One purchase, one account**: a restore on another account moves the
  purchase there; the old account's subscription gets `endedBy: 'moved'`
  and its Trip Pass leaves its list. This lets a reinstall that signed in
  fresh get Pro back, and stops one subscription from being shared across
  accounts. Only for purchases made without an appAccountToken; one made
  with a token is refused (403) on any other uid (see Guests below).
  (Decision owed by Landy: refuse instead of move? See below.)
- **Newest wins**: an older transaction sent later never rolls back a newer
  expiry, and a refunded transaction sent again unrefunded doesn't undo the
  refund. A refund (or revoke) ends Pro only when the refunded transaction
  is the latest one on the account (the same transaction, or one running at
  least as late). A refund of an older renewal leaves a later paid period
  alone.
- **Idempotent notifications**: the notificationUUID is claimed with a
  create in the same Firestore transaction that applies the change, so two
  deliveries at once apply once; the loser answers 200 `already`.
- **Notifications** handled: `SUBSCRIBED`, `DID_RENEW`, `DID_CHANGE_RENEWAL_PREF`,
  `OFFER_REDEEMED`, `RENEWAL_EXTENDED`, `REFUND_REVERSED` (the transaction is
  applied), `DID_CHANGE_RENEWAL_STATUS` (auto-renew on or off),
  `DID_FAIL_TO_RENEW` (with subtype `GRACE_PERIOD` Pro stays on until
  `gracePeriodExpiresDate`; without, Pro ends with the paid period),
  `GRACE_PERIOD_EXPIRED`, `EXPIRED`, `REFUND` and `REVOKE` (Pro off; a
  refunded Trip Pass is marked revoked), `TEST`. Any other verified notice,
  or one for an account we can't find yet, is answered 200 so Apple stops
  retrying. A bad signature is 400. Firestore trouble is 500 and Apple
  retries.
- **Trial reminder**: the nightly job (`mapr-nightly`, 00:23 UTC) sends one
  push to trials ending 48 to 72 hours from the run, so each trial gets it
  on exactly one night. Not sent when Pro is off, auto-renew is off, or it
  already went out for that `trialEndsAt` (claimed in a transaction before
  the push). Switch: `trialReminder` ("Free trial ending", under Pro in
  Settings → Notifications). Copy: "Your free trial ends in 2 days" /
  "Pro keeps going after that, and that's when you'll be charged. To
  cancel, open Settings on your iPhone, tap your name, then Subscriptions."
- **Online checks are off** (`enableOnlineChecks: false`): the chain is
  checked as of the data's own `signedDate`, with no OCSP call to Apple.
  An old transaction on a restore still verifies; a revoked Apple signing
  certificate would not be caught.
- **Guests** may buy. Signing up links a sign-in to the guest's own
  anonymous account, so the uid stays and so does the purchase. A purchase
  made with an appAccountToken is bound to the uid it was made on: a guest
  who buys and then signs in to a different, existing account gets 403
  when restoring it there. This is not supported today (the server can't
  prove the caller also owns the old anonymous uid); a guest who wants Pro
  on an existing account should sign in first and then buy. A purchase
  made without a token (older app builds) moves to the new account
  instead (above).
- **Sandbox is accepted in production.** Both routes take Sandbox and
  Production data on the live deployment, because App Review tests
  purchases with Sandbox accounts against the production build and server.
  The cost: anyone with a Sandbox tester account (free to make in App Store
  Connect, but only by someone on this developer team) could get Pro on the
  live app without paying.

## Env vars (Vercel)

| Name | Needed for | Value |
|---|---|---|
| `APPLE_BUNDLE_ID` | optional | Default `com.landmarkhunters.app`, the `appId` in `capacitor.config.json`. |
| `APPLE_APP_ID` | Production purchases | The app's numeric Apple ID (App Store Connect, App Information, Apple ID). Without it Sandbox works and Production gets 503 from both routes (Apple retries notifications). |

## App Store Connect: Server Notifications V2 (owner)

1. App Store Connect, Apps, Landmark Hunters, App Information (under
   General), App Store Server Notifications.
2. Production Server URL: `https://<prod domain>/api/app-store-notifications`,
   Version 2. Use the domain Vercel serves `main` on.
3. Sandbox Server URL: the same URL, Version 2. Both environments go to
   the same route; each notice says which environment it's from.
4. Press "Request a Test Notification" (or the App Store Server API's
   Request a Test Notification). Vercel Logs should show an
   `app_store_notification` line with `notificationType: "TEST"` and
   `test: true`.

## Rate limits

`store-verify`: signed in, `APP_CHECK_MODE` App Check, 20 calls per 10
minutes per account, at most 50 JWS per call. `app-store-notifications`:
no sign-in; after 20 bad signatures in 10 minutes from one IP, that IP gets
429 (in memory, per instance, like the secret routes). Neither calls a paid
service. Table in `docs/rate-limits.md`.

## Tests

`api/_lib/appStore.test.js`, `api/_lib/storeUpkeep.test.js`,
`api/store-verify.test.js`, `src/lib/appAccountToken.test.js`. The JWS are
signed by a chain made in the test (`api/_lib/appStoreChain.testutil.js`,
jsrsasign) whose root is handed to the real verifier in place of Apple's;
the check itself is never stubbed. Covered: purchase, renewal, refund,
revoke, expiry, grace period, billing retry, auto-renew off, reinstall
restore (Pro and the Trip Pass), restore onto another account, wrong
bundle, bad signature, another chain, unknown product, Xcode data,
Production without `APPLE_APP_ID`, signed out, notification idempotency,
trial reminder once at 2 days and not with auto-renew off.

## Not proven yet

- No real Sandbox purchase, renewal or notification has been run through
  these routes. The tests use a locally made chain shaped like Apple's;
  the first real Sandbox purchase (TestFlight) and a "Request a Test
  Notification" from App Store Connect are the proof still owed.
- The app doesn't call `store-verify` yet (the client PR does).
- Apple's notification and transaction fields are as documented by Apple
  and modelled in `@apple/app-store-server-library` 4.0.0; real payloads
  haven't been seen.

## Decisions owed by Landy

- A restore onto a different account moves the purchase (above). The
  other choice is to refuse it and keep it on the first account.
- Trip Pass length: until the trip's end, at least 24 hours, at most 30
  days.
- Sandbox in production: accepted today (App Review needs it). Option:
  an allowlist, e.g. a `APPLE_SANDBOX_UIDS` env var (or the Test tab list)
  naming the accounts whose Sandbox purchases count on the live site,
  plus Apple's review accounts. The catch is that App Review's test
  account isn't known ahead of time, so an allowlist could fail review
  unless the reviewer's account is added before submitting.
