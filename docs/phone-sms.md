# Phone code texts (SMS): limits and console steps

Phone verification texts a code with Firebase Auth and links the number to
the account (`src/lib/phoneVerify.js`: natively through
`@capacitor-firebase/authentication` on iPhone, with an invisible reCAPTCHA
on the web). It is reachable today from referral phone verification and
the phone screens; it is **off at sign-up** (`PHONE_VERIFY_AT_SIGNUP = false`
in `src/lib/featureFlags.js`, on the Test tab's Planner launch list). This
page does not change that.

Firebase bills each text, and SMS pumping (toll fraud) sends codes to
costly numbers on purpose, so sends are limited in two places.

## 1. Our preflight: `POST /api/phone-send-check`

The app can't rate-limit Firebase's own send, so `sendPhoneCode` asks the
server first and sends only on `{ ok: true }` (`api/_lib/phoneSendCheck.js`).
Checked in order:

1. Origin (`originCheck.js`) and App Check (`APP_CHECK_MODE`,
   `docs/app-check.md`).
2. A verified sign-in (guests allowed, with lower caps).
3. The number: E.164 only; North American premium-rate (900), N11 area
   codes, malformed NANP numbers and one digit repeated are refused; on the
   production deployment the fictional 555-0100 to 555-0199 range (Firebase
   console test numbers) is refused.
4. Burst: 3 sends per account per 10 minutes (in memory, then shared).
5. Daily, shared in Firestore (`usage_quota`, `api/_lib/usageQuota.js`):
   - `sms-ip`: 10 a day per IP
   - `sms-account`: 5 a day per account (3 for a guest), 2,000 a day for
     everyone (`SMS_DAILY_GLOBAL_CAP` overrides)
   - `sms-number`: 5 a day per number. The number is stored only as a keyed
     hash (`PHONE_HASH_KEY` in Vercel; set it to a random value, it is
     never committed). Until it is set, the number is counted by an
     unkeyed SHA-256 and each instance logs one `phone_hash_key_missing`
     warning; sends are never refused for it. Counter docs expire after 3
     days.

Any Firestore failure refuses the send (fails closed). Every limit answers
the same 429 "Too many code requests", and nothing is looked up, so the
answer never says whether an account or a number exists. A bad number is a
400 with the same words the app already uses. The app shows its own plain
messages (`phoneErrorMessage`): "Too many tries. Wait a few minutes, then
try again." or "That number doesn't look right."

Log line (no number, no uid): `{"type":"phone_send_check","outcome":"refused","reason":"account-user","cc":"44","platform":"ios-app"}`.
`cc` is the first two digits after the plus, to spot a country being pumped.

**What it can't do:** a script that skips the preflight and calls Firebase
directly is stopped only by Firebase's own defenses, below. The preflight
stops the app itself from being the pump.

## 2. Test phone numbers never work on production

- No code sets `appVerificationDisabledForTesting`, and the Auth emulator
  connects only behind `VITE_USE_EMULATOR`, which no committed env file
  sets (`api/_lib/phoneSendCheck.test.js` fails otherwise).
- On production the preflight refuses the fictional 555-01xx range, and a
  number in that range linked to an account never counts as a verified
  phone for a referral payout (`api/_lib/referralBonus.js`).
- Console step (Landy): Firebase console, Authentication, Sign-in method,
  Phone, **Phone numbers for testing**: delete every entry before launch.
  A test number signs in with its fixed code from any client, whatever the
  app does.

## 3. Console steps (Landy)

Menu names below are as of writing and Google moves them; if one isn't
where it says, search the console for the feature name.

1. **SMS region policy.** Firebase console, Authentication, Settings tab,
   **SMS region policy**: choose "Allow" and list only the countries users
   are in (for now the US; add others when needed). Texts to any other
   region are refused by Firebase itself.
2. **SMS toll fraud protection.** Google Cloud console, Security,
   reCAPTCHA (the project `landmark-hunters-284ab`): turn on **SMS defense**
   / SMS toll fraud protection for Identity Platform, then in Firebase
   console, Authentication, Settings, **reCAPTCHA** (or Fraud prevention):
   set the SMS fraud risk threshold (start on audit, then enforce). It needs
   Identity Platform (Firebase Authentication with Identity Platform).
3. **App Check on Authentication**, once iOS App Attest is confirmed
   (`docs/app-check.md`): Firebase console, App Check, APIs tab. If
   Authentication is listed there, set it to Enforce (watch its metrics in
   monitor first, like `docs/app-check.md`). Then only the real app can ask
   Firebase to text.
4. **Budget alert.** The Google Cloud budget in `docs/rate-limits.md`
   ("Spend alerts") covers SMS, which bills to the same account. Optionally
   add a second budget scoped to Identity Platform with a low monthly
   amount so a pumping spike emails right away.
5. **Vercel:** set `PHONE_HASH_KEY` (Production) to a random value
   (`openssl rand -hex 32`).
