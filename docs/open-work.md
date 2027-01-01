# Open work

Unfinished work and the decisions behind it, newest first. Remove an item in
the PR that finishes it.

## B13 follow-ups: Landmarks row fit, Settings toast over the check-in sheet (2027-01-01, NOT verified on a phone)

- **What:** from the live emulator test. (1) The Landmarks tab's gold
  "Check in again" no longer wraps (`LandmarkCards.css`: nowrap, 10 side
  padding, its column sizes to it via `:has(.checkin-again)`; still 32 tall
  with the 6 tap overlay, 44 in all). The "..." line's buttons each size to
  their words and the line wraps instead of cutting "Check In Again"
  (`new-ui-live.css`, beats the fixed shares in `apple-live.css`). The
  spacer under the list is at least the room the "Plan your visit" bar
  takes (`--plan-bar-room`, measured in `LandmarkSelection.jsx`; `ux-3.css`),
  so a lone search result with its "..." open scrolls clear. (2) The photo
  bonus "Settings" and every outbox notice button close the check-in sheet,
  the love-reason ask, the level-up/badge popup and the synced check-in
  blast first (`src/lib/closeCheckInOverlays.js`, event
  `lh:close-checkin-overlays`), then change the hash (HashRouter). Toasts
  sit at z-index 10060, above the full-screen celebrations (10050), and the
  planner's lower `body.itin-building .toast-stack` rule is gone. Tests:
  `src/styles/landmarkRowFit.test.js`, `src/lib/closeCheckInOverlays.test.jsx`.
  Also: the two flaky photo lookup tests in
  `LandmarkSelection.cards.test.jsx` run on fake timers now.
  Review fixes: the sheet is closed by `CheckInReview` and waits out a Post,
  a tip or a trivia answer still in flight, then closes; a check-in posting
  when the close came never opens the love-reason ask (`CheckInContext`
  counts closes). Retake uses `navigateClear` too. `AchievementCelebration`,
  `FirstItineraryCelebration` and `LandmarkQuiz` close on the event
  (`useCloseOnNavigate`); `CelebrationOverlay` drops every queued badge.
  With "Check in again" on one line, "Rated · Edit" no longer fits beside
  it on a phone and ran under the +: the rest of that row now goes on the
  line under it (only when it doesn't fit; `:has(.checkin-again)`). Checked
  on the emulator build at 320 and 375, light and dark
  (`~/dev/lh-b13-proof/followups/`, `row-fit.mjs`): nothing reaches the +
  column, the "..." line is whole, and it scrolls clear of the bar.
- **Left to do:** check on an iPhone (light and dark), and Settings from the
  toast while "Checked in!" and a level-up are showing. Note the owner's
  2026-12-24 "Rate level with Check in" now gives way when "Check in again"
  and "Rated · Edit" can't both fit.
## Map: My Places chip, Add a landmark back, long press, search (2027-01-01, branch b13/my-places-map, NOT verified on a phone)

- **What:** the Map's "My Itinerary" chip and its numbered-stops mode are
  gone; a "My Places" chip (`MapCategoryBar.jsx`, value `'my-places'`) in
  its place shows only your own private places (`PrivatePlacesLayer.jsx`,
  fed by one `usePrivatePlaces` in `MapExplore.jsx`) and hides every
  landmark pin and highlight. Empty: "No places yet — hold down on the map
  or tap + to add one." A pin shows its photo or initial with a lock badge;
  its card has name, kind, photo, "Open in My Places"
  (`/my-places?place=<id>`, state `focusId`) and Directions. A stored
  `'itinerary'` (old session) opens on Select All, and so does a stored
  My Places once signed out. The itinerary's View in Map / Edit route flows
  are untouched. The + dial has exactly "Draw an area" and "Add a landmark"
  (crosshair, Done, `/add-landmark` with `{lat, lng}`); `SHOW_ADD_LANDMARK`
  and its Planner list entry are gone. Long press: `PinDropHandler` runs its
  own 500 ms / 10 px touch hold (Leaflet's `tapHold` only runs for a
  mobile-Safari user agent, which the iOS WebView doesn't send, so it's off),
  plus right-click; a guest's pin asks to sign in. The search bar reads
  "Search landmarks or places." and matches your places by name (pans to
  the pin, no gold focus pin).
- **Left to do:** on an iPhone (the WebView build) in light and dark mode:
  the hold drops a pin without the iOS callout or a stray tap, a drag or
  pinch doesn't, the photo pin on both tile sets, the chip's on state and
  the empty note over the map and in the sheet. The private-place form
  behind `/add-landmark` with `{lat, lng}` is its own branch (AddLandmark /
  MyPlaces). Old comments in `Itinerary.jsx` and `useItineraryOrder.js`
  still mention the Map's My Itinerary chip (outside this branch's files).
## Itinerary map numbers, Edit route organize and go-to (2027-01-01, NOT verified on a phone)

- **What:** every itinerary number pin (Map's View in Map / Edit route /
  navigation / My Itinerary, the Itinerary's map, the planner's PlanMap and
  its first check-in map, OnboardingFirstStopMap) is
  the number only, blue (#0a84ff) until checked in and green (#30d158)
  after (`tripLegs.js` `stopPinState`, CSS in `new-ui-live.css`). Lines are
  one blue; `legColor`/`LEG_COLORS` are gone. The user dot is in its own
  Leaflet pane at z 640 (`lib/userDot.js`), above the marker pane (600),
  under tooltips/popups, non-interactive, used only while numbers show.
- **Order:** the itinerary sort is exactly Optimized route / Custom order
  (`ItinerarySort.jsx`, `routing.js orderStops`); old 'nearest'/'reviews'
  read as optimized. Reviews stay in the planner (pick cards, Reviews
  order) and on StopCards. In Edit route a stop put back goes to its
  cheapest insertion point in Custom order (`cheapestInsertIndex`) or the
  optimizer re-runs in Optimized route; Save writes the chosen sort.
- **Go to a stop:** a row's name is a "Go to <name>" button: the panel
  folds, the map flies to the pin and a callout offers View landmark. The
  unsaved edit is parked in sessionStorage (`lib/routeEditDraft.js`, one
  use, 30 min) rather than saved before leaving, so Cancel and Undo keep
  their meaning. The Map's history entry is tagged with the draft's token;
  only a Back (POP) to that entry restores it (folded on that stop). Any
  other Map entry, directions or focus state clears it.
- **Editor order:** opens in exactly the order the itinerary passed (its
  list's numbers); re-optimizes only on Optimized route or a stop put back.
  A stop dropped in this edit goes back to its old slot in Custom order.
  Picking an organize mode counts as a change; Save writes the sort even
  when the order is the same (order write skipped then).
- **Same numbers everywhere:** Itinerary's and GroupTrip's Directions pass
  every stop in the list's displayed order (checked-in ones too, green on
  the Map); the line, leg distances, Google Maps links and Start run only
  through the stops still to go (all of them once every stop is checked in). The parked edit
  is saved and the history entry tagged only inside openFromMap's `onGo`,
  i.e. when the landmark page really opens. An organize-only Save toasts
  "Saved: Optimized route" / "Saved: Custom order". OnboardingFirstStopMap's
  dot is in the userDot pane too.
- **Ratings:** `lib/useStopRatingsPreload.js` batch-loads the stop cards'
  Google lines on Itinerary and GroupTrip (one request, cards share it).
- **Left to do:** light/dark screenshots on an iPhone; the Itinerary's map
  still shows the dot only while navigating. On the plain Map (no trip
  numbers) the dot stays in the marker pane with its "You are here" card.
## Drinks renamed Nightlife; restaurant-bars join it (2027-01-01, NOT verified on a phone)

- **What:** the `local-life` chip reads Nightlife on the Landmarks and Map
  tabs (`src/data/categoryLabels.js`; the id stays, nothing migrates).
  Nightlife is bars, pubs, beer gardens, clubs and party places; Food stays
  separate. `APP_HELP` says so.
- **Why it looked empty (checked, 2027-01-01):** the filter path is sound.
  `passesMapCategories` and the Landmarks list match on any category, every
  `public/places/*/local-life.*.json` pack is in the manifest, and both
  screens re-filter when packs load (`usePlacePacksVersion`). No bar, pub
  or nightclub is moved out by `nightlifeSort.js` (only North Bowl, a bar
  with bowling lanes, goes to Attractions). The real gaps: the Drinks label
  didn't say Nightlife, thin data in Cape Town 1, Frankfurt 1, Switzerland
  1, Villanova 3, and imported restaurants that are also bars filed Food
  only, because the evidence list (`secondCategories.js`) only reached
  hand-written Park City places.
- **Fix:** `registerPlaces` now applies the evidence list to imported
  places too, and five Miami imports whose own recorded source calls them a
  bar were added (Mary Mary Bar and SwitchPoint Station Bar, Sipsip Rum Bar,
  Wynwood Smoke and Lounge, Semilla Eatery & Bar, Española Cigar Bar &
  Lounge). Miami Nightlife (any category) 74 -> 79; every other region
  unchanged.
- **Left to do:** Cape Town, Frankfurt, Switzerland and Villanova still
  need a curated, researched bar pick (no new data invented here). Other
  restaurant-bars whose sources don't call them a bar outright stay Food
  (Soul Tavern, Drafts Burger Bar, El Pub) unless the owner widens the rule.
- **Checked live (2027-01-01, emulator build):** Nightlife is populated in
  Park City (about 14 map pins, 17 list cards) and Miami (about 35 pins, 79
  cards).
- **Left to check on a phone:** that the place packs load on the native app
  (Nightlife in Park City, El Escorial, Lake Como and the Abacos depends on
  them), the Map sheet's "A night out" mood, and the Nightlife chip in light
  and dark mode.
## Top bar: check-ins count and profile picture (2027-01-01, NOT verified on a phone)

- **What:** `src/components/Header.jsx`. The top bar runs logo, streak,
  points, check-ins (📍, `BadgesContext` `stats.checkins`, a dash until
  it loads, not a button), then the profile picture at the top right
  (`UserAvatar` with `fallback="person"`: your `avatarURL`, or a gray
  person; no @username, no caret). It opens the same account menu.
  At 400 pt and narrower the header tightens (`new-ui-live.css`, after
  section 10) and 1,000+ shows as "1.2k" (`headerCount`, rounded down).
  Checked in the sim build at 320, 375 and 390 in light and dark with
  9,999 points and check-ins and a 3-digit streak: all five fit (5 px
  spare at 320), and `probe.mjs overflow-sweep` passes.
- **Left to do:** check it on a real iPhone (SE and a 390) in light and
  dark mode.
## Checked-in places: pictures never green, white-on-green "Checked in" pill (2027-01-01, NOT verified on a phone)

- **What (B13):** a checked-in place's photo and card are never green
  anywhere: the green card border, fill and inset shadow (`theme.css`
  `.card.visited` / `.landmark-row.visited`), the 3 px photo ring
  (`new-ui-live.css`) and the green borders in `apple-live.css` and
  `AppleScreens.css` are gone. "Checked in" is a small pill, white words
  and a check on solid green (`--nl-done-fill` / `--nl-done-on`): under
  the name on itinerary and group trip stops (`StopCard.jsx`), and a real
  element beside where it is on the Landmarks tab (`LandmarkSelection.jsx`,
  replacing the gold CSS `::after`). "Check in again" is solid green with
  white words everywhere (`.checkin-again`, set by `CheckInButton.jsx` and
  `WhereAmI.jsx`). The itinerary number circle stays green.
  `src/styles/checkedInNotGreen.test.js` fails if any stylesheet paints a
  `.visited` card or photo green again.
- **Left to do:** check the Itinerary, a group trip, the Landmarks tab, a
  place's page and Where am I on an iPhone in light and dark mode.
## Check-in photo on the landmark page; Mapr AI off banner once (2027-01-01, NOT verified on a phone)

- **What:** checking in with a photo at Saddleback Express (no stored image,
  Google's photo on the denylist) left the landmark page on "No photo yet",
  and the Mapr AI off photo-bonus banner stacked three times.
  `LandmarkDetail.jsx` read the check-in doc when the check-in was committed,
  before CheckInReview uploaded its photo, and never again; its hero used its
  own list only (and loadMyReview replaced that list with the rating's
  photos). Now the hero merges that list with MyPhotosContext (which
  CheckInReview reloads once its upload lands) and photos saved without a
  check-in, each URL once, and a MyPhotosContext change re-reads the
  check-in doc so "My Photos" has it too. Cards and thumbnails (Landmarks
  list, map, itinerary StopCard, Mapr) already read MyPhotosContext.
- **Banner:** `ToastContext` never stacks a toast already showing (the same
  `key`, or the same message on a toast with no button; a Retry toast
  dedupes only by key), and a repeat stretches its timer. The ai-off photo
  bonus message is said once per place per 10 minutes (`tellAiOffOnce` in
  `src/lib/photoBonus.js`, kept in localStorage, canonical place id) across
  the check-in popup, the landmark page and the outbox, all with the toast
  key `photo-bonus-ai-off` and a Settings button. New words: "Photo saved. Want the photo bonus? Turn on
  Mapr AI in Settings so it can check your photo."
- **Reused photos:** checked, nothing to change: since 2026-12-31 a
  duplicate never blocks a photo save or a GPS-verified check-in
  (`api/_lib/photoGuard.js` verifiedVisit, `api/offline-checkin.js`); only
  a photo that is itself the proof (offline, too far for GPS; a mission)
  still wants a new one.
- **Left to do:** check on an iPhone, light and dark: check in at a
  no-photo place with a photo and Mapr AI off, see the photo on the page and
  one banner; tap Settings.

## UGC moderation: filter, reports queue, block both ways (2026-12-31, NOT verified live or on a phone)

- **What:** `docs/moderation.md`. One word filter (`src/lib/textFilter.js`)
  on ratings, replies, tips, bios, names, @usernames, shared trip titles,
  added landmarks and group trip / Mapr project names, with a generated
  copy in `firestore.rules`. A flagged rating saves `held: true` (hidden);
  a flagged reply waits in the queue. Reports from every surface (comment,
  rating photos, reply, tip, added landmark, a place's shared picture,
  profile, shared trip link) go to the server-only `reports` collection
  (`api/safety.js`) with an alert (`api/_lib/alert.js`,
  `ALERT_WEBHOOK_URL`), and the admin dashboard's Content page has a
  Reports list with Dismiss / Remove content / Eject user
  (`api/admin-jobs.js` `reports-queue`, `report-decide`). Blocks hide both
  ways in comments, replies, a place's picture, friends lists and the
  leaderboards (`GET /api/safety`). The Feed's tips got Report and Block.
- **Decisions owed:** (1) who staffs the 24-hour queue, and the escalation
  contact for threats (both `[OWNER TO SUPPLY]` in docs/moderation.md).
  (2) Set `ALERT_WEBHOOK_URL` in the app's Vercel env (no alerts until
  then). (3) A reporter's `reports` docs, and queue docs about a deleted
  account's content, go with that account (ownedData.js), like
  `tip_reports`. (4) Old text saved before the filter is not re-checked.
- **Left to do:** check every new Report button and the held messages on an
  iPhone in light and dark mode; check `firestore.rules` deploy (the rules
  tests pass with the emulator). Mapr chat messages in a shared project are
  not filtered. If `api/_lib/alert.js` lands from pl/ci-hardening, keep one
  copy (this one is call-compatible: `sendAlert({ route, kind, text })`).

## Nightlife (then called Drinks) is bars and clubs; empty cities filled from OpenStreetMap (2026-12-31)

- **What:** Nightlife (category id `local-life`; its chip read Drinks until
  2027-01-01, see "Drinks renamed Nightlife" above) stays separate from Food
  and means bars, pubs, beer gardens and nightclubs. Park City's was empty
  (its hand-written bars sit in the owner's Eating group, so Food), as were
  El Escorial, Lake Como and the Abacos. A bars-only OpenStreetMap import
  (`scripts/osm-import/regions.js` `parkcity`, `elescorial`, `aranjuez`,
  `lakecomo`, `abacos`; `isDrinksPlace`) now packs their bars into
  `public/places/<region>/local-life.*.json`. No restaurant, café, coffee bar
  or shop comes along (by OSM tag and name; Lake Como keeps a plain "Bar"
  only when its name says pub, wine, beer, lounge or club, because there it
  usually means a coffee bar). `node scripts/count-category.mjs` prints every
  region's Nightlife count after load-time normalization (hand data plus packs).
- **Second category (owner-approved rule):** a place that is genuinely both
  a restaurant and a bar shows under Food and Nightlife, only from the evidence
  list in `src/data/secondCategories.js` (OSM amenity=bar/pub or the
  place's own recorded source, per place). Park City: No Name Saloon, High
  West Saloon, Old Town Cellars, Pig Pen Saloon, Alpine Distilling, Umbrella
  Bar, Après Pendry. Butcher's Chop House, Baan Thai, Sterling Steak &
  Lounge and Legends stay Food only. `landmarks.test.js` allows a second
  category only for listed places.
- **Counts before -> after (any category):** Park City 0 -> 17 (10 OSM bars
  plus the 7 above), El Escorial 0 -> 21,
  Aranjuez 2 -> 10, Lake Como 0 -> 31, Abacos 0 -> 2; every other region
  unchanged then. Current counts are in the entry above (run
  `node scripts/count-category.mjs`).
- **Left to do:**
  - The new pack places have few or no facts (only what OSM tags say) and
    no photos (listed in `src/data/photoless.json`). They need the web
    research pass (`scripts/osm-import/research/README.md`) and a Commons
    photo search.
  - Thin cities and the phone check: see "Drinks renamed Nightlife" above.
    Cape Town, Frankfurt and Switzerland have hundreds of OSM bars, so they
    need a curated pick with researched facts, not a raw pull. Some
    hand-written Nightlife places are venues rather than bars (Accor Arena,
    Beacon Theatre, Hallenstadion, Navigli District).
## Mapr AI permission, privacy labels, Legal additions (2026-12-31, NOT verified on a phone)

- **What:** before anything of a person's goes to an AI provider, the Mapr
  tab asks once (`src/components/MaprAiConsentSheet.jsx`): what is sent
  (messages and pictures, precise location, taste, trips, photos for photo
  checks) and to whom (Meta Platforms' Muse Spark, Anthropic's Claude, plus
  their web search). Allow / Not now. The answer is kept on the phone
  (`lh.aiConsent`) and on `users/{uid}/private/main.aiConsent`
  (rules whitelist updated). Every client AI call goes through
  `aiFetch` / `aiFetchJson` in `src/lib/aiConsent.js` and stops there while
  Mapr AI isn't allowed; pick reasons, why-go, smart search, interest
  matching, the habit place suggestion, Add Landmark's check, photo bonuses,
  community photo bonus, photo missions, offline check-in photo checks
  (saved unverified, reason 'ai-off') and the PDF DROPPER fall back or
  say Mapr AI is off. The photo bonus back-pay skips accounts with it off. Settings, Privacy has a "Mapr AI" switch. The server
  refuses with 403 `ai-consent-required` when the account's flag is false
  (`api/_lib/aiConsent.js`, in `guardAiAccount`, guide-analyze, photo-bonus,
  community-photo-bonus and the mission photo path; 30 s cache, fails open
  on a read error). Mapr replies carry an "AI" tag; replies that used an
  app guide name it ("Guides I read for this", `guideSources` from
  `api/plan-ai.js`).
- **Privacy:** `PrivacyInfo.xcprivacy` adds PhoneNumber. Purchase History
  and Search History were checked and are not collected (on-device only);
  `docs/privacy-labels.md` has the side-by-side table and the App Store
  Connect answers. Info.plist: the Always location string is gone, the
  When In Use string no longer says the app confirms you're at a landmark
  (the radius is off), and `ITSAppUsesNonExemptEncryption` is false.
- **Legal:** effective date December 31, 2026; adds phone number, Mapr AI
  (what each feature sends, Meta and Anthropic), cookies and device
  storage, accessibility, purchases and refunds (Apple, reportaproblem.apple.com).
- **Left to do:**
  - Landy: enter the App Privacy answers in App Store Connect exactly as in
    `docs/privacy-labels.md` (Phone Number is new).
  - Existing users are asked the first time they open Mapr after this
    ships; until then AI pick reasons and why-go lines show their plain
    fallbacks.
  - The crash-reporting PR must add CrashData / PerformanceData to the
    manifest, Legal and App Store Connect.
  - Check the sheet, the Settings switch and the AI tag on an iPhone in
    light and dark mode, with VoiceOver.
## Check-in honesty, fair play page, points for real accounts only, upload cap (2026-12-31, D3/D6/G2, NOT verified on a phone)

- **Owner decision still owed: the check-in radius.** `CHECKIN_RADIUS_ON`
  (`src/lib/maprConstants.js`) is still `false`. Both states are now
  correct, so flipping it needs no copy change: every "verified" word
  comes from `src/lib/visitProof.js` (`VISITS_PROVEN`). Off (ships today):
  check-ins are on the honor system. Badges that said "Verified visit"
  (ratings, reviews, tips, Feed, Found by people like you, check-in list,
  check-in screen) say "Checked in"; Help, Terms ("Points and badges"),
  Mapr's guide (APP_HELP), Mapr's ranking prompt, the nearby-find push,
  offline sync messages and the planner list say there is no location
  proof. On: the old words come back. A check-in's own label reads its
  `presence.radiusOff` / `adminAnywhere`, so old honor-system check-ins keep
  "Checked in" after a flip; ratings and tips only carry `verifiedVisit`,
  so after a flip those made while it was off would show "Verified visit"
  (a backfill would be needed; not done).
- **Leaderboard rules and fair play:** `/leaderboard/rules`
  (`src/screens/LeaderboardRules.jsx`), a button at the bottom of Profile's
  Leaderboard and Full Leaderboard. Text from `fairPlaySections()` for
  whichever state ships. Not checked in light and dark mode on a phone.
- **Points for real accounts only (D6):** photo bonus, community photo
  bonus, missions (answer and photo), landmark quiz and a place's own bonus
  refuse an account that isn't real (verified email, phone, Google or
  Apple) with 403 `code: 'unverified'` before any work
  (`verifyAuth.js refuseUnverified`). City trivia and streak days play and
  count but pay 0 (`paysPoints`); a dual streak pays only its real members
  (partner looked up with `adminAuth`; if that lookup fails the day still
  closes and the count advances, nobody is paid for that day, and the
  server logs "account lookup failed; closing the day unpaid"). Check-ins and itinerary bonuses keep their hold and
  release. Not held, so points refused while unverified never come back.
  **Behavior change Landy must confirm:** email verification at sign-up
  has been off since 2026-12-09, so most email sign-ups are unverified and
  now earn 0 from photos, missions, trivia, streak days and place bonuses
  (only check-in and itinerary points are held and paid later) until they
  verify. They can verify from inside the app: every place that says
  "Verify your email to earn points" offers "Send verification email"
  (the photo bonus and community photo toasts, the mission panel, the city
  quiz result, the Leaderboard rules page; `src/lib/verifyEmail.js`,
  `src/components/VerifyEmailPrompt.jsx`), as does Settings' existing
  "Resend Verification Email" (same cooldown). The prompt's "I've verified
  it" re-reads the account, and the app re-reads it on its own whenever it
  comes back to the front (`AuthContext.jsx`), so points start without
  signing out. Not tried on a phone with a real inbox.
- **Leaderboard read needs a sign-in:** `firestore.rules`
  `leaderboard_entries` read was `if true`; now `request.auth != null`
  (guests still read). Nothing in the app, Help, Terms or docs promised a
  public board. Full Leaderboard signed out shows "Sign in to see the
  leaderboard." Owner to confirm (no web plan site copy found in this repo).
- **Upload cap, in two phases:** 60 photo uploads per account per rolling
  day (`src/lib/uploadQuota.js`, `upload_quota/{uid}` in `firestore.rules`,
  `uploadAllowed()` in `storage.rules`; avatars and guide PDFs not
  counted). The window starts at the server's time. Size caps unchanged.
  - **Phase 1 (now, the default):** `storage.rules` takes an upload with a
    reservation OR a legacy one without, because `app_config/upload_quota`
    doesn't exist (or `enforce` isn't `true`). Builds people are testing
    now (TestFlight, the owner's dad) keep uploading. New builds reserve
    first and fail open: if the reservation can't be made (rules not
    deployed, a timeout, no signal) the photo uploads anyway; only a
    quota doc showing 60 paths in a window under a day old stops it.
  - **Phase 2, owner step (NOT done):** once a build with reservations is
    on TestFlight AND the App Store and testers have updated, set
    `app_config/upload_quota` to `{ enforce: true }` in the Firebase
    console (Firestore). From then on an upload without a reservation is
    refused. To undo, set `enforce` to `false` or delete the doc. No
    client can write that doc (`firestore.rules` app_config allows only
    `announcement`).
  - Rules tests for both phases in `scripts/rules-test.mjs`.
- **Orphan photo cleanup:** `scripts/cleanup-orphan-photos.mjs`, a dry run
  unless `--apply`; keeps any file whose path appears in any top-level doc
  and anything under 7 days old. Not a cron on purpose. Never run here
  (needs the service account; production).
## CI hardening: Eastern test leg, coverage, iOS compile, TestFlight gate, API alert hook (2026-12-31, NOT verified in CI runs yet)

- **What:** `ci.yml` runs the suite in UTC and again in America/New_York,
  plus a coverage job (artifact `coverage`, no threshold, can't fail the
  run: instrumented, the timing tests time out); PR runs cancel their older
  run, main runs never cancel. `ios-compile.yml` builds
  the app unsigned for the simulator (same xcode-27 image and Xcode 27.2 as
  the nightly) when `ios/**` or `capacitor.config.json` changes. The nightly
  TestFlight run tests first (a red suite never uploads), runs one at a
  time, and opens or comments on a `testflight-failure` issue when it
  fails. `api/_lib/alert.js` posts API errors to `ALERT_WEBHOOK_URL`
  (docs/rate-limits.md), but no route calls it yet.
- **Fixed for the Eastern leg:** `leaderboard.test.js` (periodKeys) and
  `streaks.test.js` (msUntilStreakLapse) built UTC instants for code that
  is local time on purpose; they now use local dates.
- **Left to do:** wire `reportApiError` into the routes; set
  `ALERT_WEBHOOK_URL` in Vercel; watch the first nightly with the test gate
  and the first iOS compile run. Zones east of UTC (e.g. Asia/Tokyo) still
  fail several `streaks.test.js` tests, the same on main; CI does not run
  one.
## App Check inventory, phone code limits, dashboard sign-in by account (2026-12-31, owner steps open)

- **What:** `docs/app-check.md` lists every API route's App Check gate and
  switch; the 401 in enforce mode now says why (`reason`
  `app-check-required` or `app-check-invalid`), and the `app_check` log
  line carries route, outcome (missing / invalid / valid) and a platform
  hint, never the token. The Mapr provider live check is gated too.
  Phone code texts go through a server preflight first
  (`POST /api/phone-send-check`, `docs/phone-sms.md`): per account, per
  number (keyed hash) and per IP limits, premium and test numbers refused
  on production. Phone verify at sign-up stays off. The admin dashboard
  signs in by each person's own Firebase account (email link, ID token
  verified on the server, allowlist or `dashboardAdmin` claim, optional
  TOTP); the shared password only works as an emergency fallback, off by
  default (`docs/admin-access.md`).
- **Left to do (Landy):** App Check: the monitor-then-enforce steps in
  `docs/app-check.md` (enforce is NOT on for `APP_CHECK_MODE` because of
  this change). Phone: delete Firebase console test numbers, set the SMS
  region policy, turn on SMS toll fraud protection, set `PHONE_HASH_KEY`
  in Vercel (`docs/phone-sms.md`). Dashboard: turn on Email link sign-in
  and add the dashboard domain to Authorized domains (and to the Web API
  key's website restrictions if it has any), then turn off
  `DASHBOARD_PASSWORD_FALLBACK` and delete `ADMIN_SECRET_TOKEN`; optional TOTP and `DASHBOARD_REQUIRE_MFA=1`. The
  dashboard uses the app's public Web API key unless
  `FIREBASE_WEB_API_KEY` is set, so it needs no new setting to deploy.
  Until Email link sign-in is on, `DASHBOARD_PASSWORD_FALLBACK=1` with
  `ADMIN_SECRET_TOKEN` lets the old password in (emergency only, logged,
  bannered; turn it off afterwards, docs/admin-access.md). `PHONE_HASH_KEY`
  unset only means an unkeyed hash, never refused sends.
## My Places: private places only you see (2026-12-31, NOT verified on a phone)

- **What:** `users/{uid}/private_places/{placeId}` (`src/lib/privatePlaces.js`,
  rules beside favorites: owner-only, guests allowed like favorites, key
  whitelist, plain text, size caps, point and address fixed after create).
  Screen `/my-places` (`src/screens/MyPlaces.jsx`), linked from Itinerary >
  Favorites, a Map pin and a shared-place notification. Add from GPS (street
  address label) or by address (Nominatim only; a failed lookup saves
  nothing). Edit, delete with Undo, private 1 to 5 rating, private check-in
  (within 150 m, a `visits` entry, 0 points, never `checkins`), Add to trip as
  a `private: true` stop that `shareDocFor`, the shared-list text,
  `createGroupTrip` and `addGroupPlace` all leave out. Map layer
  `src/components/PrivatePlacesLayer.jsx` (dark lock pin, `ownPrivatePins`).
  Share: notice type `place_share` (friends only, no block either way, not a
  guest, day allowance like rating tags; fixed message; `place` copy checked
  by `placeShareOk`), filtered with `filterTipText` before sending and again
  before the friend sees it.
- **Left to do:** check on an iPhone in light and dark mode (the Map pin on
  both tile sets, VoiceOver on the star buttons and kind chips). Account
  export of `private_places` lands in the separate pl/deletion-export PR; the
  recursive `users/{uid}` delete already removes it. No per-user cap on the
  number of private places yet (rules can't count docs).
- **Data layer for edit, pin, photo and live sharing (2027-01-01, branch
  b13/my-places, NO UI yet):** source `'pin'`; editable description, photo
  (`photoURL`/`photoPath`, storage `private_place_photos/{uid}/{placeId}/`),
  exact pin and address; kinds add cafe, nightlife, attraction,
  art-culture, nature, shopping. `sharedWith` (up to 50 uids) gives live
  read access (collection group query, index in firestore.indexes.json);
  a recipient's saved copy is `sv_{creatorUid}_{placeId}` (no duplicates).
  Group trips take the creator's place as a `private:{uid}:{placeId}` stop
  (`addPrivateGroupStop`, rules check shape and sharing). `sharedWith`
  isn't limited to friends in the rules (rules can't loop); recipients'
  client filters words, and notices stay friends only.
- **UI (2027-01-01, branch b13/my-places):** `PrivatePlaceForm` (create and
  edit: name, description, photo, category, draggable pin on a small
  Leaflet map loaded lazily from `PrivatePinMap`, notes; create dedupes with
  "Updated your existing place"). `/add-landmark` now saves a PRIVATE place
  through it (no `custom_landmarks` write, no AI verify, no points; the
  public submit path is gone from the screen, `customLandmarks.js` stays for
  reading old ones). My Places: inline Rename, Edit, photo thumbnails,
  live Share / Unshare per person or all, Remove (also unshares; Undo keeps
  the words, not the photo or sharing), "Shared with me" (save once to the
  sv_ copy; check in and rate go on your copy), Add to group trip, and
  `?place=<id>` / `state.focusId` focus. GroupTrip: private stops under
  "Private places" in Your Route for every member (`PrivateGroupStop`),
  creator-only Edit, members check in and rate on their own copy,
  `syncPrivateStopSharing` on load for the creator. Left to do: private
  stops aren't in the route's drag order or sort (they aren't in
  `landmarkIds`); dead code from the old public add path
  (`api/verify-landmark`, `duplicateLandmarkCheck`, `adoptResolvedName`)
  could be removed once nothing else uses it. Mapr chat's "make a landmark
  here" (`create_landmark_here`) now saves a private place too. Still
  public: `landmarkForRating` (Mapr's rate card, Profile's Rate a Landmark)
  makes a custom landmark for a place the app has never seen; not changed
  here, needs an owner call.
- **Review fixes (2027-01-01, PR #1178):** `tripSharedWith` (in the rules:
  a subset of `sharedWith`) marks readers who have a place only through a
  group trip stop; `syncPrivateStopSharing(trips, uid, places)` adds late
  joiners and takes off anyone on no trip with that stop any more (left,
  removed, stop or trip gone). It runs from the creator's client only
  (GroupTrip load and stop removal, My Places load), so revocation waits
  until the creator next opens one of those; a rule can't do it. "Shared
  with me" is filtered on the client to friends and trip co-members,
  never blocked people (`allowedSharedRows`); the rules still let a
  creator list any uid in `sharedWith` (rules can't check friendships in
  a list). Shared saves only dedupe to the same origin (`findSharedCopy`)
  and keep the recipient's name, note and own photo. Copies can't be
  shared. A creator's rename/move rewrites the stop on their trips
  (`refreshPrivateStopsOnTrips`, best effort; members prefer the live doc).
  Re-review: the sync only runs from a server read of all your trips and
  places (`syncMyPrivateStopSharing`, `getDocsFromServer`; offline it skips),
  uses arrayRemove then arrayUnion, and caps only adds. Unshare for a
  trip reader explains and offers taking the stop off that trip; Unshare
  all ends only direct shares. Saved copies record `localEdits` (rules:
  name, kind, description, note, pin, photo) that Update my copy leaves.
## App Store purchases checked on the server (2026-12-31, NOT verified with a real Sandbox purchase)

- `api/store-verify.js` and `api/app-store-notifications.js` check StoreKit 2
  JWS and App Store Server Notifications V2 with Apple's
  `SignedDataVerifier` and write `entitlements/{uid}` (Pro, trial, grace,
  expired, refunded, Trip Passes on the account). The nightly job sends the
  trial reminder push 2 days before a free trial ends (switch "Free trial
  ending"). Details, env vars and owner steps: `docs/storekit-server.md`.
- **Open: the app doesn't call `store-verify` yet**; the client PR
  (`pl/paywall-client`) does. Until it lands, the "server doesn't check App
  Store purchases yet" sentence in APP_HELP's offline check-ins line and the
  "Open: server-side verification" and "Trip Pass is device-local" items
  under "Mapr Pro purchases (StoreKit 2)" below stay true; that PR removes
  them.
- **Owner steps:** set `APPLE_APP_ID` in Vercel (Production purchases get
  503 without it); set both Server Notifications V2 URLs in App Store
  Connect to `https://<prod domain>/api/app-store-notifications` and send a
  test notification; Firestore TTL on `store_notifications.expireAt`.
- **Decisions owed:** a restore onto another account moves a purchase
  made without an appAccountToken (the old account loses it); one made
  with a token gets 403 there, including a guest who bought and then signed
  in to a different existing account; Trip Pass length 24 hours to 30
  days; Sandbox purchases count on the live site (App Review needs it),
  or an allowlist (docs/storekit-server.md).
- **Not verified:** no real Sandbox purchase or notification yet; rules
  tests for `store_transactions` / `store_notifications` and the
  `trialReminder` switch run only in CI here (no Java on this Mac).
## Pre-launch sweep: Settings, Guides, notifications, permission asks (2026-12-31, NOT verified on a phone)

- **What shipped:** branch `pl/settings-guides-notify`.
  - Settings' "Send test notification" shows for the admin only. Neighborhoods'
    Restaurants Price row is hidden until a neighborhood has a Price score
    (no "Coming soon"). Swept Settings, Profile, Neighborhoods, Map, Guides
    and Help for other test, debug, lab or "coming soon" rows a non-admin
    sees: none left (the Test tab and Admin Mode were already gated).
  - Guides: a city with no guides offers "See guides for <nearest city>"
    and (signed in) "Request a guide for <city>", sent as a
    `feature_requests` doc, not `city_requests` (why: docs/guides.md).
    docs/guides.md lists the guide PDFs in the code and flags both Park
    City PDFs: no author, source or license recorded.
  - Notifications: switches grouped Friends, Streaks, Your tips, Places and
    cities, Check-ins; a line says they show in the app only while Push
    Notifications is off. The app no longer asks iOS for notifications on
    open (`usePushNotificationsSync` only registers when already allowed);
    Settings offers "Allow on this phone" when the account has push on but
    the phone doesn't.
  - Location (reworked after review): the app still asks on open exactly as
    on main (the approved onboarding flow relies on it). `LocationPrimer`
    shows one line above the tab bar only when location is denied (Not now,
    Open Settings via `app-settings:`) or unavailable (Not now, Try again);
    Not now stays away 30 days (`lh.locationPrimerDismissedAt`). Hidden
    during onboarding. On resume, GeoProvider restarts the watch once
    location reads granted after an error. With no fix, CheckInButton and
    the map's LocateControl (now `src/components/LocateControl.jsx`) stay
    tappable and call refresh.
  - Camera and photo library: checked, every `Camera.getPhoto` runs from a
    tap (AddLandmark, LandmarkDetail, CheckInReview, MissionPanel). No change.
- **Decisions owed (Landy):**
  - **Trips notifications:** there is no server-side trip push or reminder.
    Trip invites are a Notifications row written by the inviter's app, so a
    recipient's switch can't gate it without a rules change that reads the
    recipient's private prefs. No Trips switch was added. Say if trip
    pushes or reminders should be built.
  - **Quiet hours:** none exist; not built.
  - **Park City guide PDFs:** record who compiled them and on what terms.
- **Left to do:** on an iPhone, light and dark: the location card above the
  tab bar at the largest Dynamic Type size (buttons wrap, nothing clipped),
  VoiceOver reading "Location" region, its line, then its two buttons; Settings' notification groups; the Guides next-step pills. A
  fresh install: no notification prompt on first open (location still asks,
  as on main). "Open Settings" on the denied card opening the app's iOS
  Settings page (`app-settings:` through the WebView) is not verified on a
  phone.
## Map: My Itinerary chip, Back to the itinerary map, categories hide highlights (2026-12-31, NOT verified on a phone)

- **What:** (A9) a "My Itinerary" chip after Select All on the Map's
  category bar (`MapCategoryBar.jsx`, value `'itinerary'`) shows only the
  itinerary's stops for the city, numbered pins in the Itinerary's own
  order. Both screens order through one hook, `src/lib/useItineraryOrder.js`
  (stops, Sort by, entered start, origin), so the numbers can't drift.
  Exclusive with Select All and categories (a list of places, not a kind of
  place). On is ink with a check, not gold. Empty: a note with Add places.
  (A10) Details on an itinerary map stop saves the map's spot, zoom and stop
  for that history entry (`src/lib/itinMapReturn.js`); Back reopens the Map
  view there with the stop's card open. The List path is unchanged.
  (A11) the focus pin (a landmark you just viewed) and its label hide when
  it isn't in the picked categories; "See it on the Map", Mapr's Show on
  map and a tapped search result show as asked until the categories change;
  the navigation destination always stays; nothing picked keeps the
  Select All callout (catUrgent) flow.
- **Replaced (2027-01-01):** the A9 chip left the Map for My Places (see
  "Map: My Places chip" above); A10 and A11 stay.
- **Left to do:** check on an iPhone in light and dark mode: Back from a
  stop's page landing on the itinerary map with its card open.
## Account deletion by email request: admin tool (2026-12-31, NOT run against production)

- **Done:** the admin dashboard's Tools page has "Delete an account on
  request" for someone who can't sign in. It goes through
  `api/admin-jobs.js` (`delete-account-on-request`,
  `api/_lib/adminAccountDelete.js`): email or uid typed twice, a reason,
  the same wipe as Delete Account (`accountWipe.js`), then the sign-in is
  deleted, and an audit record goes to `account_deletion_audit` (server
  only; admin uid, a hash of the deleted uid, time, reason, outcome). The
  reply is a summary only. Steps: `docs/account-deletion-requests.md`.
- `account_deletion_audit` is in `ownedData.js` NOT_OWNED.
- **Left:** when the launch docs PR (support-replies.md,
  incident-runbook.md) is merged, point the "Delete my account" reply's
  owner note at `docs/account-deletion-requests.md` (it says there's no
  admin tool yet).

## Check-in Download the App link and green checked-in stops (2026-12-31, NOT verified on a phone)

- **What (A15):** the check-in Congratulations screen is Share (gold), Done
  (white, always), then a "Download the App" link (`AchievementCelebration.jsx`).
  It goes to `APP_STORE_URL` in `src/lib/appLinks.js`, empty until the app is
  live, so it goes to the new public page `/download` (`download.html`, built
  by Vite, rewrite in `vercel.json`) that says "Coming soon to the App Store"
  and links to the web app. The share picture is unchanged.
- **What (A16):** checked-in itinerary and group trip stops are done green
  (`--nl-done` tokens): "Checked in" with a check under the name, the green
  number circle and a green "Check in again" (restyled by B13 above: a
  white-on-green pill, a solid green button, no green photo or card).
- **Left to do:** set `APP_STORE_URL` when the App Store page is live (the
  download page then shows the link; consider Apple's official badge art
  there). Decide whether "Download the App" should hide inside the iPhone app
  itself. Check both screens on an iPhone in light and dark mode, and
  /download on the deployed site.
## Account deletion and data export cover every collection (2026-12-31, NOT verified live or on a phone)

- **What:** `api/_lib/ownedData.js` now also wipes and exports
  `landmark_quiz_scores`, `tip_reports` (the reporter's own),
  `influence_events` and `photo_bonus_checks`, and lists every other
  collection in `NOT_OWNED` with the reason it isn't an account's.
  `ownedData.test.js` fails on a collection in `firestore.rules` (or one
  the server writes with no rule, or a Storage folder) that is in no
  list. The wipe also deletes your replies on other people's ratings,
  your live location in trips you joined, and invites to you. The export
  reads `users/{uid}` at every depth (private places and their visits,
  and anything added later; `place_scores`, `open_days`, `taste_history`
  and `my_reports` flat), place
  photo galleries and a `photos` list. The Delete Account dialog says
  an App Store subscription keeps billing until cancelled, with a link to
  https://apps.apple.com/account/subscriptions (the MaprStore plugin has
  no manage-subscriptions call yet).
- **Decisions owed:** (1) a reporter's `tip_reports` doc now goes with
  their account; the tip keeps its reportCount, but the owner's review
  queue loses that report's reason. Say if reports should be kept and
  scrubbed instead. (2) Reports on a deleted author's tip held for review
  stay as moderation evidence (as before).
- **Left to do:** check the dialog on an iPhone in light and dark mode,
  that the link opens the App Store's subscriptions page, and run a real
  delete on a throwaway emulator account. No `store_transactions`
  collection exists today; add it to `ownedData.js` if one is added.
## Mapr chat time budget, typing dots and progress line (2026-12-31, NOT verified live or on a phone)

- **What:** a Park City Banksy question sat on the typing dots and never
  answered. `api/plan-ai.js` now runs on one ~45 s budget per reply
  (`api/_lib/maprBudget.js`): each model call gets the time left (first call
  35 s at most, later ones 30 s), a guard's retry is skipped with under 15 s
  left, another tool round with under 10 s, and a retry that times out keeps
  the draft it had. Spark's Claude fallback runs only for a fast failure
  (4xx, billing, a reply with no content list) with 20 s or more left, never
  after a Spark timeout; a timeout answers in Mapr's words with a "Try
  again" quick reply. One `mapr timing ...` log line per reply or timeout
  (provider, model, each call's ms, total ms; no keys).
- **Spark search cap:** Spark's web_search now carries `max_uses: 3`
  (`SPARK_SEARCH_MAX_USES` in `api/_lib/maprSpark.js`, 0 turns it off).
  Nothing in the repo proves Meta accepts that field: a 400 on a capped
  request is retried once without it (time allowing), and once that retry
  works the instance stops sending it. Check the Vercel logs for
  `retry:spark-no-search-cap` in the reply timing after deploy.
- **Prompt weight:** published guide text is left out for small talk,
  distance, travel time and hours questions, and app questions that name no
  city or place (`guideTextNeeded`). Park City's own guides are unchanged.
- **App:** the typing dots are `src/components/MaprTyping.jsx`; they keep
  pulsing with Reduce Motion (theme.css overrides the one-run rule for
  them) and after 8 s add "I'm checking the guides and the web…". The app
  now gives up on a Mapr reply at 55 s (was 65 s).
- **Left to do:** watch the `mapr timing` lines live (how often
  outcome=timeout shows), confirm Meta's answer to `max_uses`, and check the
  dots and line on an iPhone in light and dark mode, with and without
  Reduce Motion, and with VoiceOver.
## Ski pictures: only the place itself, designed "No photo yet" (2026-12-31, A13/A14, NOT verified on a phone)

- **What:** runs no longer borrow their lift's photo (`photoFrom` removed);
  16 Park City places never show a Google photo
  (`src/data/googlePhotoBlocked.json`: 6 lifts whose Google photo showed
  another place or no lift, and the 10 runs with no stored photo); a place
  with no photo of itself shows `NoPhotoTile` (kind icon, "No photo yet",
  name on big tiles) instead of the grey box, everywhere. docs/photos.md has
  the audit.
- **Left to do:** no free-licensed replacement photo was verified for any of
  the 16; try Flickr CC through Openverse (its anonymous search limit was
  spent) or take photos on the mountain. Check the tile on an iPhone in
  light and dark mode (Landmarks list, a run's page, a pick card). The audit
  covered Park City ski records only, not every region's places.
- **Decision owed:** the 2026-12-16 rule was "a correct photo or delete the
  place"; these 16 now stay with an honest "No photo yet" instead.

## Guide cards with topic pictures, no "Download" word (2026-12-30, NOT verified on a phone)

- **What:** each PDF guide under a trip and on the Guides home is now a
  photo card (`CityGuides.jsx`) with a CC0 Commons picture for its topic
  (`src/data/guideCovers.js`, files in `public/guides/covers/`), its title
  in white on the gradient, a round download icon, and a "Photo: <author>, CC0 1.0" caption under
  the card linking to the Commons page and the license.
  No visible "Download" word there or on Mapr's chat buttons
  (`MaprGuideDownloads.jsx`); a still progress ring shows while downloading.
  docs/guides.md has the topic-to-picture table.
- **Left to do:** check the cards on an iPhone in light and dark mode (two
  cards side by side on wide screens, one per row with larger text), and
  that VoiceOver reads "Download the Park City City Guide, PDF".
## App open logo 30% bigger again (2026-12-30, NOT verified on a phone)

- **What:** the opening animation's mark is now 174 px tall (was 134,
  owner: "Make it 30% bigger. I want it to basically take up the entire
  middle of the screen."; `--li-mark` in `src/components/LaunchIntro.css`).
  The 27 px centering offset does not depend on the mark size. At
  320 x 568 the column is 174 + 16 + 38 = 228 px tall, the mark is about
  135 px wide (159 px at the landing squash), and the fall still starts
  with the mark's bottom 87 px above the top edge.
- **Left to do:** check on an iPhone, including a small screen
  (320 x 568); `public/logo.png` is 240 px tall, under 1.4x for 174 px, so
  check it looks sharp enough or ask for a larger export.

## App open logo 40% bigger, system colors (2026-12-30, NOT verified on a phone)

- **What:** the opening animation's mark is 134 px tall (was 96, owner
  asked for 40% bigger; `--li-mark` in `src/components/LaunchIntro.css`),
  and the cover now follows the phone's light or dark setting instead of
  the app's theme choice: white with black words in light, black with white
  words in dark (`--li-bg`, `--li-text`, `prefers-color-scheme: dark`). The
  stage offset is now (gap + name line) / 2 = 27 px (was a fixed 24 px), so
  the mark's center is on the screen's center line. The Test tab's
  Animation preview renders the same component with no overrides.
- **Left to do:** check on an iPhone in both system modes, including with
  the app's theme set opposite to the phone, and on a small screen
  (320 x 568); `public/logo.png` is 240 px tall, a little under 2x for
  134 px, so check it looks sharp.

## App open logo slam (2026-12-30, NOT verified on a phone)

- **What:** on every cold launch the Landmark Hunters mark falls from the
  top, slams into the middle with a squash, "Landmark Hunters" fades up
  under it, then (2026-12-30, owner) the mark shoots back up off the top
  while the name drops off the bottom (380 ms), and the cover fades away
  by about 2.06 s (`src/components/LaunchIntro.jsx`,
  `LaunchIntroHost.jsx`, flag in `src/lib/launchIntro.js`; design-language
  §8 "App open logo slam"). Tap skips. Reduce Motion: a 150 ms fade, no
  fall. The Test tab's new "Animation" bubble (`src/screens/AnimationLab.jsx`)
  plays the same component on demand, with Replay.
- **Longer, with a breath (2026-12-31, owner, NOT verified on a phone):**
  the hold is 2 s longer: the exit starts at 3,500 ms (was 1,500), so the
  app is there by about 4.06 s (was 2.06). Meanwhile the mark takes one
  slow breath (1 to 1.04 and back, 2.2 s, once). Reduce Motion holds 2 s
  longer too (fades out at 2,850 ms, was 850), with nothing moving. Tap
  still skips at once; a return from the background never replays it.
  Check on a phone that the breath reads as calm, not as a loading pulse,
  and that 4 s does not feel like a wait (tap to skip).
- **Still to do:** screenshot it in light and dark mode on a phone and in
  Safari; check the exit (mark up, name down, then the fade; and a tap
  mid-fall, which freezes the pieces and plays the exit fast) on a phone,
  NOT verified there yet; check how it reads right after the native iOS launch screen
  (the static "Splash" image, left unchanged) hands over to the web view.

## Mapr reply formatting: lists, place links, emoji, comparisons, plan my day, plan my trip (2026-12-29, NOT verified on a phone)

- **What:** Mapr chat replies now come as lines the app renders: a numbered
  list or bullets for several options, a numbered itinerary in best_order's
  order from your location for plan my day, a "## heading" per thing in a
  comparison with matching bullets and "Good to know" extras last, and one
  fitting emoji per list item (ski runs: green circle, blue square, black
  diamond, double black). Prompt rules in `api/_lib/maprReplyStyle.js`
  (appended to INSTRUCTIONS) and the Park City ski rule. Line shapes shared
  by server and app in `src/lib/maprReplyFormat.js`.
- **Server:** `conciseReply` keeps lists and headings (8 items a list,
  1,400 characters, whole items); the fact guard and the unbacked-place
  pass run line by line (`throughLines`, `api/_lib/maprFormat.js`) so a
  list keeps its lines; `linkPlaceNames` links each place once per line
  (every list item and heading), and a long name also by its short form
  ("Canyons Village" for "Canyons Village at Park City Mountain", shown as
  the full name). A planning ask with 2+ stops puts the cards and the
  numbered list in best_order's order (`orderPlan`). A comparison whose
  sections don't match is logged (`[mapr] comparison sections differ`),
  never blocked. New action `open_planner`. A real place Mapr names with
  no card is written `{{placeq:<name>|<area>}}`: the server unwraps it to
  the bare name for every pass (fact guard, open-now filter, unbacked
  places) and wraps it back at the end only for apps with `placeLinks`,
  adding `|<region/id>` when exactly one catalog place in the chat's cities
  has that exact name. The app links it to Google Maps (name, area), and to
  the Landmark Hunters map (a catalog place directly, any other place
  after the same on-tap lookup web stops use, with the "couldn't pin" note
  when it fails). Review fixes: a list item whose first sentence a pass
  drops goes whole; a long reply is cut at a whole line; plan-my-day times
  stay with their position and the "Your location to" line is rewritten
  from best_order's first leg or dropped; noDashes keeps line breaks; "plan
  my trip" only takes over a message that is just that command, and an
  edited Plan Your Trip message still goes to Mapr. Re-review: one shared
  sentence splitter (`api/_lib/sentences.js`, moved from plan-ai.js, now
  also aware of "Ave.") so "St. Augustine Pier" is never split; word times
  ("9 a.m.", "noon") stay with their position; when the open-now filter
  drops a stop from a best_order plan, the old total travel time goes.
- **App:** `src/components/MaprReplyText.jsx` renders real `<ol>`/`<ul>`/
  headings (plain replies unchanged). A place name is a button that opens a
  glass sheet: Show on Landmark Hunters map (Map tab with
  `state.focusPlace`, centered at zoom 17 with its named pin), Open in
  Google Maps (`google.com/maps/search/?api=1`, place id when known, else
  lat,lng), and its page or source. "plan my trip for me" (typed, from Mapr
  home, or Mapr's open_planner action) opens Plan Your Trip with the line
  "Opening Plan Your Trip for you." and no AI call; Plan Your Trip's own
  "Plan a trip for me. ..." message still goes to Mapr.
- **Left to do:** check on a phone, light and dark: a list reply and a
  comparison in the bubble, a place name tap (sheet, Google Maps opens the
  right place, the Map tab centers with the pin), "plan my trip for me"
  scrolling to Plan Your Trip, and a real plan-my-day reply in best_order
  order. Watch the logs for `comparison sections differ` to see how often
  the model breaks the shape. Cards still cap at 4, so a list of places is
  told to stay at 4.
## All quizzes hidden behind QUIZZES_ON (2026-12-29, NOT verified on a phone)

- **What:** the owner asked to hide every quiz for now. One switch,
  `QUIZZES_ON = false` in `src/lib/featureFlags.js`, hides every entry
  point for everyone, the admin included: Take quiz (LandmarkQuizButton:
  Landmarks tab cards, a place's page, itinerary stop cards), "Test your
  knowledge" (QuizHub: the Itinerary tab and open solo and group trips),
  the city quiz buttons (CityTriviaEntry, CityQuizBubble), the arrival card
  (CityQuizPrompt), /trivia/:cityId (TriviaQuiz goes to the Map) and the
  trivia question missions after a check-in (`missionOf` in
  `src/lib/missions.js` drops trivia missions; photo missions still run).
  `canPlayCityTrivia` needs it too, so it wins over CITY_TRIVIA_ON. Each
  component renders nothing, so no empty heading or gap is left. Mapr:
  `api/_lib/appHelp.js` has its own `QUIZZES_ON`; off, APP_HELP says
  quizzes are turned off for now (QUIZZES_OFF_HELP) and leaves out the quiz
  entries, kept word for word in QUIZ_HELP_CITY, QUIZ_HELP_LANDMARK and
  QUIZ_HELP_ITINERARY; the trivia mission lines in the mission entries
  switch the same way (word for word when the switch is on). The landmark
  page shows its mission section only for a mission `missionOf` returns,
  so a trivia mission leaves no blank gap. "quiz" now also opens the app guide in Mapr chat
  (ABOUT_THE_APP in `api/plan-ai.js`).
- **Still running:** the quiz endpoints (`api/landmark-quiz.js`,
  `api/trivia-round-start.js`, `api/trivia-answer.js`,
  `api/mission-answer.js`) were not gated; nothing in the app calls them
  while the switch is off. All questions, answers and scores are untouched.
- **Turning it back on:** set `QUIZZES_ON` to true in both
  `src/lib/featureFlags.js` and `api/_lib/appHelp.js`, and take the entry
  off `src/screens/plannerList.js`.
- **Left to do:** check on a phone that no Take quiz, Test your knowledge,
  city quiz button or arrival card shows anywhere, that a trivia mission
  place shows no mission after a check-in while a photo mission still
  does, that an old /trivia link opens the Map, and that Mapr says quizzes
  are off when asked.
## Mapr open-now / no-wait restaurant lists (2026-12-29, NOT verified on a phone)

- **What:** for "restaurants with no wait right now", "where can I eat right
  now", "any bars still open" (`asksOpenNowList` in
  `api/_lib/routeLookup.js`), Mapr chat shows only places Google Maps says
  are open right now. After the AI answers, `api/_lib/openNowFilter.js`
  checks every card with place_hours (the AI's own lookups reused, the rest
  looked up in parallel through the Google spend cap), keeps only
  `openNow === true`. The AI's own lookup is reused only for the exact name
  at the same street address; otherwise it's looked up again. In the words,
  a sentence or numbered item (with its detail lines) stays only when every
  place it names is an open card, or it names none; any capitalized
  multi-word name that isn't an open card, a region or area name, or words
  the traveler used counts as another place. Closed, failed, unmatched or
  capped lookups are dropped, and a reply with no open card never keeps
  the AI's words. Only food and drink asks count (restaurant, food, eat,
  meals, cafe, coffee, bar, pub, diner), not "places" or "spots". None open: "I couldn't
  find any restaurants open right now near you." with no cards. All
  unknown (for example the spend cap): "I couldn't confirm what's open
  right now, so I won't guess." The prompt asks for place_hours on every
  place too. The fact guard's "open now" check now uses the lookup for the
  place the sentence names, not any lookup.
- **Limitation:** nothing the app reads has wait times (Google Places API
  (New) has no popular times or live busyness), so Mapr never promises no
  wait. A no-wait ask gets "I can't see live wait times, so call ahead if
  you're in a rush." Real wait data would need a new source.
- **Other surfaces:** the Map tab's "Picked for you" rows and the trip
  planner take no "right now" ask; they already drop places their own data
  says are closed (`isClosedNow` in `src/lib/nearbyPicks.js`,
  permanentlyClosed and closed-for-season in `src/lib/maprRank/surfaces.js`),
  with unknown hours counted as open. Not changed here.
- **Left to do:** check on a phone that a no-wait ask at dinner time shows
  only open places, that a late-night ask with everything closed says so
  plainly with no cards, and how long the extra lookups add to a reply.
  One-word names count too when bold or italic, possessive ("Joe's") or
  capitalized mid-sentence. Known gap: a plain one-word name as a
  sentence's first word ("Mandolin is nice too.") next to open cards isn't
  caught; how often the AI does that is worth watching.
  "Restaurants open now" also matches asksHours, which forces place_hours
  on the first round before the AI has picked places; worth checking
  whether that should skip list asks.
## Mapr provider visibility: Muse Spark health on the Test tab (2026-12-29, NOT verified live or on a phone)

- **What:** every Mapr chat request logs one line, `mapr provider=<spark|claude>
  model=<id> raw=<MAPR_PROVIDER cleaned> keyPresent=<bool>`, and a Spark
  failure adds `mapr provider=claude reason=spark-fallback status=<n>`
  before Claude answers in the same reply (api/plan-ai.js,
  api/_lib/maprSpark.js). Error text is redacted first (MODEL_API_KEY and
  ANTHROPIC_API_KEY values, bearer tokens, sk- keys) and never includes
  the key. `MAPR_PROVIDER` is now read without case or stray spaces
  (" Spark " counts), and a blank key keeps Claude.
- **Last Spark error:** written fire-and-forget to `diagnostics/mapr_spark`
  (status, redacted message up to 300 characters, server time, model), so
  it survives serverless instances. The last success time is written at
  most once per 10 minutes per warm instance, never a write per request.
  `firestore.rules` denies every client; only the Admin SDK reads it.
- **Test tab:** the "Mapr provider" bubble (src/components/MaprHealthCard.jsx,
  api/mapr-health.js, Test tab list checked on the server) shows the
  provider, model, whether the switch and key are set, the last Spark error
  and success, and "Run live Spark test": one "Reply with OK" call with
  Mapr chat's client settings, 15 s timeout, 256 max tokens, 5 per 10
  minutes per account. The live call is not counted in the AI spend cap
  (tiny and Test tab only).
- **Left to do:** open the bubble on a phone in light and dark mode, run
  the live test against the real key, and check a Vercel log shows the
  provider line on a Mapr reply. The live check does not write to
  `diagnostics/mapr_spark`; only Mapr chat failures do.

## Major airports in every region (2026-12-26, NOT verified on a phone)

- **What:** 21 major airports added as landmarks (src/data/landmarks.airports.js,
  appended to their home regions in src/data/regions.js), so every current
  city, state and region has the airports a traveler would land at for it:
  Fort Lauderdale-Hollywood and President Donald J. Trump International
  (formerly Palm Beach International) for Miami, San Francisco International
  and Oakland San Francisco Bay, San Jose Mineta, JFK, LaGuardia and Newark
  Liberty, Cape Town International, Madrid-Barajas, Milan Linate and Bergamo,
  Salt Lake City International for Park City, Philadelphia International,
  Frankfurt-Hahn, Paris Charles de Gaulle, Orly and Beauvais, and Zurich,
  Geneva and EuroAirport Basel-Mulhouse-Freiburg. Miami International, Milan
  Malpensa, Leonard M. Thompson and Frankfurt Airport already existed and
  were not duplicated. Scope, counts before and after, and the Nominatim
  query and OpenStreetMap feature behind every pin: docs/airports.md.
- **Shared airports:** one entry each, in the home region, with
  `servesRegions` naming the neighbors (Madrid-Barajas for El Escorial and
  Aranjuez, the Milan airports for Lake Como, Philadelphia International for
  Villanova). Ids are looked up alone for check-ins, so no duplicates.
- **Check-in:** like other landmarks, 1500 m radius on the entry, verified
  presence capped at 1000 m from the aerodrome pin (src/lib/presence.js),
  usual 100, 20, 10 points. The landing notification and plus 10 are piece 2
  of the same job and are not in this change.
- **Left to do:** check on a phone that the new airports show on the map and
  in search, that a check-in at a big airport terminal verifies within
  1000 m of the aerodrome pin, and that Mapr answers airport questions from
  the updated APP_HELP.

## Landing notification at major airports: in-app card plus server push on open, no closed-app detection yet (2026-12-26, NOT verified on a phone)

- **What:** landing at a major airport in the catalog (airports category,
  airport/aerodrome topic, or airport in the name or id; seaplane bases
  and heliports excluded) shows one card, "You landed in Utah. Check in
  at Salt Lake City International Airport for its points plus 10
  extra.", with Check in and Not now (`src/components/LandingPrompt.jsx`,
  `src/lib/landing.js`). The phone reports the transition into the
  airport radius to `POST /api/landing-arrival`; the server re-judges
  the evidence (fresh fix inside the airport radius, prior fix far or
  fast enough to be a flight, saved-home radius, 24 hour per-airport
  cooldown), creates one pending +10 in `landing_bonuses/` (12 hour
  claim window), and sends one inbox row plus push under the
  `airportLanding` switch. Only a server-confirmed landing shows the
  card. The +10 pays inside `payVerifiedCheckin`
  (`api/_lib/checkinPayout.js`) in the same transaction as the airport
  check-in's own points, on top of the 100/20/10/0 ladder, and the
  pending doc flips to claimed there, so repeat check-ins pay no
  second 10. Held guest or unverified points hold the bonus too
  (extended to 7 days); an offline check-in is judged at capture time.
- **Not a landing:** driving in (the per-airport approach fix follows
  the road and freezes 12 km out, so the entry speed reads as a drive),
  living next to the airport (no far prior fix, and the home radius),
  sitting in the terminal, reopening the app there, and GPS jitter at
  the edge (exit is past the greater of 8 km or 3x the radius). A first
  ever open at an airport with no earlier fix does not ask. The prior
  fix is the phone's stored last fix from before the trip; the server
  stores only the distances it judged, no location history. A spoofed
  GPS can still fake a fix, the same limit verified check-ins have.
- **SLC fallback:** Salt Lake City International Airport is not in the
  catalog yet, so `FALLBACK_AIRPORTS` in `src/lib/landing.js` carries
  one descriptor (OpenStreetMap way 33005585, park-city region) for
  detection, the prompt, the check-in and its points
  (`api/_lib/loadPlace.js`). It never shows in lists or on the map and
  steps aside automatically once a catalog airport with the same id,
  name, or a matching name within 5 km exists. Remove the fallback in
  the merge that adds SLC to the catalog; check-ins made under the
  fallback id keep their own points ladder if the catalog id differs.
- **Blocker, closed app:** nothing detects a landing while the app is
  closed. There is no `@capacitor/local-notifications` plugin, no
  native geofencing, and background location is off
  (`ALWAYS_LOCATION_ON` false, the background plugin is not installed),
  so the card and the push only fire when the app is open or returns
  to the foreground at the airport. Owed for a real closed-app
  notification: the same native work as the city quiz prompt below
  (local notifications, `CLCircularRegion` monitoring per airport,
  Always location permission and its Info.plist strings, an App Store
  review note), or a server push on a fresh foreground location
  report, which is what this build does.
- **Left to do:** check on a phone, light and dark, with simulated
  location (arrive at SLC from a far prior fix, card once, check in
  pays airport points plus 10, second check-in pays no extra 10), and
  confirm the push reaches a TestFlight build with notifications on.
  Rules tests for the new `landing_bonuses` collection and the
  `airportLanding` preference key ran only in CI if Java is missing
  here.

## Guides format: Global/World and Cities tabs (2026-12-26, NOT verified on a phone)

- **What:** the Itinerary tab's Guides section matches "Test your
  knowledge": a search box that suggests city names as each letter is
  typed (tap a suggestion, or Enter, to go to that city), then a
  Global/World | Cities switch opening on Cities. In Cities a dropdown
  chooses the city and its guides show below; Global/World holds guides
  that are not for one city. Full write-up: `docs/guides.md`.
- **Decision:** Global/World is a scope id, `global-world`
  (`GLOBAL_GUIDE_ID`, `src/data/cityGuides.js`), riding the same `cityId`
  pipeline as city guides (published doc, `guides/global-world/` storage,
  download buttons, the merge). It is not a region: no trip shows it and
  Mapr's per-city download line never offers it. The PDF DROPPER picker is
  "City or Global/World" and Mapr's suggestion can name Global/World.
- **Left to do:** check on a phone, light and dark (search suggestions,
  the switch, the dropdown, a Global/World download). Guides already
  published under a city do not move on their own: any global or world PDF
  published before this under a city needs Replace or a republish to
  Global/World in the dropper to land on that tab. Mapr chat does not read
  Global/World guide text yet (its guide text is per city); wire that in
  if the owner wants world guides in Mapr's knowledge.

## Park City category quizzes (2026-12-26, NOT verified on a phone, answers NOT uploaded yet)

- **What:** five Park City category quizzes (Quiz 1 Art & Culture, 19
  places; Quiz 2 Sports, 34; Quiz 3 Food, 65; Quiz 4 Parks & Nature, 5;
  Quiz 5 Attractions, 7), 10 sourced questions each, on the owner design
  of 2026-12-26 (cream page, hero cover photo, serif title, teal to gold
  score card with ring, two-column photo cards in distinct colors,
  category named and pictured place unnamed, best/stars/new, gold
  progress, Friends this week strip, dark adaptation). Categories left
  out (0 Park City places each): Nightlife, Stadiums, Formula 1 Circuits,
  Airports, 10/10 Benches, Shopping, Tech & Startups, Campus Life.
  Miami and the regular Park City slots are unchanged. Detail:
  `docs/trivia.md`.
- **Bank:** its own city-quiz bank, `park-city-categories`, so progress
  and paid bests stay separate from the regular Park City slots. Same
  server judging, points and streak rules. Entry points: the City side
  of "Test your knowledge" and the top of an open Park City trip.
- **Left to do, in order:** (1) upload the answers from the private file
  outside the repo (`node scripts/trivia/upload-answers.mjs
  ~/.landmark-hunters/trivia-answers/park-city-categories.answers.json`,
  dry run first; until then rounds refuse with "This quiz isn't ready
  yet"); (2) check on a phone, light and dark, that the picker matches
  the design, a category quiz plays and pays, the score card and Friends
  strip show real numbers, and the regular Park City and Miami quizzes
  still play as before.

## Quiz results: standings among friends (2026-12-25, NOT verified on a phone)

- **What:** both quiz results screens (landmark quiz overlay, city quiz)
  show "Your standing" under the points (`src/components/QuizStandings.jsx`).
  The server reads it after the paying transaction commits
  (`api/_lib/quizStandings.js`) and returns it as `standings` from
  `POST /api/landmark-quiz` and the completing `POST /api/trivia-answer`
  (not for guests). The app sends `period` (useMyPoints' Week / Month /
  Year) so it is on the same board as "Total points"; anything else is
  treated as weekly, never a failed save.
- **Friends:** you plus friends (your `friend_edges`) with an entry for the
  period, competition rank like Profile's Friends board; a friend with no
  `users` doc is left out like Profile's list. Neighbors are the friend just
  above and just below you (you sort first among ties). Names: live
  username, else the edge's friendName, else the board name; never an email.
- **Overall:** used when no friend has an entry for the period (a board of
  just you says nothing). Count aggregations on the existing
  period + periodKey + points index: rank = count(points > yours) + 1.
- **"Before":** landmark quiz, your points minus this run's server delta;
  city quiz, your entry read inside the paying transaction and kept on the
  round (`trivia_rounds.standingsBase = { period, periodKey, pointsBefore,
  delta }`). Either way placed against everyone else's CURRENT points
  (nothing stores the board as it was).
- **Streak day refresh (city quiz):** the streak day a city quiz secures
  pays +20 (close-solo-streak-day) right after, so the first standings
  were behind Total points (live proof, 2026-12-25). When that call pays,
  the app asks `POST /api/trivia-answer { standingsFor: roundId }` (your
  own finished round only) for standings recounted from the stored base,
  and shows "with today's streak" only when quiz delta + the streak's
  pointsAwarded (+ milestone) equals pointsGained, else "since this quiz
  started". Loading or a failed refresh hides the standings. The landmark
  quiz closes no streak day, so it has no refresh. movement = rankBefore - rank. Overall rankBefore takes your
  own entry back out of count(points > before) when the run paid.
- **Best effort:** any failure, or reads over 1.5 s, gives null and the
  screen shows nothing there. No entry of your own for the period also
  gives null.
- **Left to do:** check on a phone, light and dark, for a friends board and
  an overall one, and that Add friends closes the landmark quiz and opens
  Profile's Friends screen. Confirm in production logs that the count
  queries use the existing index (no missing-index error).

## City quiz prompt on arrival: in the app only, no closed-app notification yet (2026-12-25, NOT verified on a phone)

- **What:** arriving in a city with a city quiz shows "You're in <City>.
  Test your <City> knowledge?" once (`src/components/CityQuizPrompt.jsx`,
  `src/lib/cityEntry.js`, radii in `src/lib/cityRadius.js`: Miami 25 km,
  Park City 15 km). Only Park City has a quiz file, so only Park City asks;
  everyone sees it (`CITY_TRIVIA_ON` on, 2026-12-25).
- **Works only while the app is open** or when it comes back to the
  foreground (Capacitor App `resume`). The app has no local-notifications
  plugin and no background location (`backgroundLocation.js` registers a
  plugin that isn't installed), and the server (`api/_lib/push.js`) never
  knows where a phone is while the app is closed.
- **Owed for a real notification with the app closed:** add
  `@capacitor/local-notifications`; native region monitoring
  (`CLLocationManager.startMonitoring(for: CLCircularRegion)`, through a
  geofence or background-geolocation plugin) with a region per quiz city;
  the Always location permission and its Info.plist strings; an App Store
  review note explaining the use. Or a server push sent on a fresh
  foreground location report, which only works once the app has been
  opened there.
## PDF DROPPER: publish city guides from the Test tab (2026-12-25, NOT verified live or on a phone)

- **What:** the Test tab's PDF DROPPER (owner and dad only) uploads a PDF,
  Mapr suggests its city, title and type, a person confirms and publishes,
  and the guide shows in the Itinerary's Guides home, under trips, in
  Mapr's download line and in Mapr's knowledge for that city. Full write-up:
  `docs/guides.md`.
- **Decisions:** Remove deletes the public file and keeps the retired doc as
  the record (a PDF published by mistake stops downloading). The routes use
  `APP_CHECK_MODE` (not the points switch) so the iPhone app works before
  App Attest. Park City's hand-tuned guide path is unchanged; every other
  city goes through one generic path (`api/_lib/cityGuideText.js`).
- **Left to do:** depends on PR #1097 (Test tab lock, `testTab` claim)
  merging first. Rules tests ran only in CI (no Java here). Not tried
  against the real bucket: an upload, analyze, publish and download on the
  web and the iPhone (light and dark). Optional owner step: a CORS rule on
  the Storage bucket for landmarkhunters.com would let the web save the PDF
  by its name instead of opening the URL.

## Landmark trivia: a 10-question quiz per place (2026-12-20, NOT verified on a physical iPhone)

- **What:** a trivia icon (question mark in a speech bubble) on a place's
  card on the Landmarks tab and in its page's top bar
  (`src/components/LandmarkQuizButton.jsx`, shown only when
  `hasTriviaQuiz(id)`) opens a 10-question multiple-choice quiz about that
  place (`src/components/LandmarkQuiz.jsx`), very easy to very hard. A tap
  flashes green or red and moves straight on; the summary lists every
  question, right or wrong, the right answer, a one-line why, the run's
  score and the best score.
- **Points:** 2, 3, 5, 7, 10, 13, 15, 15, 15, 15 per question, 100 max
  (`src/lib/landmarkQuizScoring.js`). Three paid completions per place
  (owner, 2026-12-25): runs 1, 2 and 3 each pay their score, the 4th and
  later pay 0 (`paidRuns` on the ledger; a legacy doc counts its `runs`,
  capped at 3). The quiz says before question 1 whether the run pays.
  Signed-in accounts only; guests can play and see "Sign in to
  earn points".
- **Server:** `POST /api/landmark-quiz` (`api/_lib/landmarkQuiz.js`):
  App Check gate, real account (guests refused), 30 runs per 10 min. It
  re-grades the answers itself and, in one transaction on
  `landmark_quiz_scores/{uid}_{landmarkId}` (server only), pays a paid
  run's score to `users.bonusPoints` and the weekly, monthly and yearly
  leaderboard entries on the caller's day.
- **Decision, answers in the app:** unlike city trivia (docs/trivia.md,
  answers only on the server), the quiz files carry their answers
  (`src/data/landmarkQuiz/<region>.json`) so a run grades instantly and
  offline. Anyone can read them; the 3 paid runs cap bounds what that's
  worth (300 per place at most). Mapr knows the feature (APP_HELP, tied to
  the scoring constants in `api/_lib/appHelp.test.js`).
- **Park City (2026-12-25):** 25 of 27 Park City landmarks have quizzes
  (`src/data/landmarkQuiz/parkcity.json`, 250 sourced questions). Missing:
  `resort-center-ice-rink` and `snowed-inn-sleigh-company` (not enough
  sourced facts for 10 questions).
- **Miami (2026-12-25):** `src/data/landmarkQuiz/miami.json` has 223
  quizzes (2230 sourced questions): 220 of Miami's 331 landmarks (129 of
  131 hand-written, Miami, Coral Gables and Key Biscayne, plus 91 of 200
  place pack landmarks, ids `osm-...`) and 3 shopping places (Lincoln
  Road, Bayside Marketplace, Brickell City Centre). Pack places register
  at runtime, so the hub lists their quizzes once the pack has loaded;
  `miami.content.test.js` checks their ids against the Miami pack files.
- **Left to do:** 245 of the job's 358 landmarks have quizzes (Miami 220
  of 331, Park City 25 of 27). The 113 missing: 15 duplicates of another
  entry, 92 without enough reliable sources (many city park pages block
  fetches), 1 closed (Museum of Illusions) and 5 commercial with only
  operating details. Per-landmark reasons are in the job tally. Other
  regions need theirs written, one key per landmark in the region's JSON.
  Not checked on a physical iPhone yet (light and dark, largest text size,
  the icon on the card and top bar).

## Mapr message length caps (2026-12-18, security audit attack 2, NOT verified on a phone)

- **What:** a whole book pasted into Mapr chat. `api/plan-ai.js` now
  refuses a newest message over 2,000 characters or a body over 200 KB with
  413 and "That message is too long for me. Keep it under 500 characters
  and I'll take a look." before any model call; history is capped at 10
  turns and 6,000 characters, itineraries at 20,000 characters, and
  `taste.reviews` at 60 for the ranking too. Caps: docs/rate-limits.md.
- **App:** both composers (Mapr.jsx, MaprHome.jsx) show "450 of 500" from
  400 and "That's the 500 character limit." (role="status") at 500
  (`ComposerLimit.jsx`); a 413 shows as Mapr's reply bubble, no Retry.
- **Left to do:** check on a phone in light and dark and at the largest
  text size (the counter line wraps under the composer).
## Billed Google routes: Origin check, half the signed-out cap (2026-12-18, attack 9, owner actions open)

- **Audit:** no AI, Places or Routes secret ships in the client.
  `VITE_GOOGLE_MAP_TILES_KEY` ships by design (the browser draws the map
  with it). The six Google-billed routes (places-autocomplete,
  places-details, places-nearby, directions, place-photo,
  travel-distances) accepted signed-out callers with per-IP limits only.
  Every one has a real signed-out caller on the website (the web app only
  signs visitors in as guests in the iPhone app), so all six keep
  signed-out use, each with `allowSignedOut: true` and the reason next to
  its guard. Full route table: docs/rate-limits.md "Every route".
- **Done:** `api/_lib/billedGuard.js` now requires a verified sign-in
  unless a route passes `allowSignedOut` (401 `Sign in first.`), counts a
  signed-out call twice against the per-IP daily cap (half the cap,
  without touching `usageQuota.js`'s table), and runs an Origin check
  first (`api/_lib/originCheck.js`, 403 `bad-origin` for a browser Origin
  that isn't ours). The Origin check only stops browser-based abuse:
  scripts can send any Origin. Tests: `api/billedRoutes.test.js`,
  `api/noAuthSweep.test.js` (every route, no sign-in, must not answer 2xx
  if it costs money or grants points), `api/_lib/billedGuard.test.js`.
- **Owner actions (the real controls):**
  1. Vercel: set `APP_CHECK_MODE=enforce` (unset means off, so today the
     billed and AI routes check no App Check token at all). First make
     sure the iOS app's App Attest is registered (docs/rate-limits.md
     owner step 5) or the iPhone app gets 401 on these routes.
  2. Google Cloud, Credentials: restrict the Map Tiles key
     (`VITE_GOOGLE_MAP_TILES_KEY`) to the Map Tiles API only, HTTP
     referrers `https://landmarkhunters.com/*`,
     `https://www.landmarkhunters.com/*`,
     `https://landmark-hunters.vercel.app/*` (plus the native app's origin
     if the iPhone app draws Google tiles), and set a daily quota on the
     Map Tiles API. It ships in the page, so the restriction is its only
     protection.
- **Follow-up:** once `sec/ai-caps` (which edits `usageQuota.js`) is
  merged, fold the halving into `DAILY_QUOTAS[*].anon` and drop
  `ANON_QUOTA_WEIGHT`, so a signed-out call stops counting twice toward the
  global cap. Requiring sign-in on all six would need the website to sign
  visitors in anonymously first (a product change, not done).
## Upload caps cut to what the app makes (2026-12-18, attack 5, rules NOT run in the emulator here)

- **What:** `storage.rules` takes only `image/jpeg` (every path's name
  already has to end in `.jpg`) and only as big as the app's own resize
  makes, with room to spare. Was 8 MB (5 MB tips and avatars), any of
  jpeg/png/webp/gif/heic/heif, so an SDK caller could skip the resize and
  post full originals that everyone else then downloads.

  | Path | Name | Client makes | Cap now | Was |
  |---|---|---|---|---|
  | `avatars/{uid}.jpg` | fixed | 512 px crop, q 0.88 (under 0.3 MB) | < 1 MB | < 5 MB |
  | `tip_photos/{uid}/{name}.jpg` | unique | 1600 px, q 0.82 | < 3 MB | < 5 MB |
  | `landmark_photos/{id}/{uid}.jpg` | fixed | 1600 px, q 0.82 | < 3 MB | < 8 MB |
  | `checkin_photos/{id}/{uid}_{n}.jpg` | unique | 2000 px, q 0.85 | < 3 MB | < 8 MB |
  | `review_photos/{id}/{uid}_{n}.jpg` | unique | 2000 px, q 0.85 | < 3 MB | < 8 MB |

  Measured with `sips` on synthetic worst cases: a busy 2000 x 2000 photo
  at q 0.85 is 2.7 MB, pure noise 4.3 MB; real phone photos at 2000 px
  land around 0.5-1.5 MB. So the resize now steps down (q 0.72, then
  1600 px q 0.70; pure noise at that last step is 2.2 MB) instead of
  ever sending something over the cap.
- **Client:** caps and messages in `src/lib/photoLimits.js`. A photo the
  browser can't turn into a JPEG under the cap (HEIC on desktop Chrome)
  is refused before upload, never sent as the original: over the cap
  "That photo's too big. Try a different one.", under it the existing
  "That photo's format can't be shown everywhere..." line.
  Check-in, rating and tip uploads (unique names) now carry
  `Cache-Control: public, max-age=31536000, immutable`; avatars (keep
  `max-age=3600`) and landmark photos (fixed name, rewritten) don't.
- **Tests:** `scripts/rules-test.mjs` (each path: 2.9 MB ok, 3.1 MB
  refused, 0.9 / 1.1 MB for avatars, 8 MB refused, png/heic/webp/svg/html
  refused, non-.jpg names refused). Needs Java + the emulator (CI's
  `rules` job); not run on this Mac (no Java). Client:
  `src/lib/photoLimits.test.js`, `src/lib/imageUtils.pickPhoto.test.js`.
- **Owner decision: server-side thumbnails** (Firebase "Resize Images"
  extension). It makes a ~400 px copy of each upload in a Cloud Function,
  so lists and galleries load ~50-150 KB instead of ~1 MB, and the full
  photo only opens on tap. Cost: one function run per upload (the free
  tier is 2M runs a month; past it, about $0.40 per million plus a few
  seconds of compute each), the extra stored copies (about 10-15% more
  Storage), and app changes to read the thumbnail URL. Buys: most of the
  photo download bandwidth, the biggest Storage bill line once people
  browse other people's photos.
- **Per-user upload count: built 2026-12-31 (D6)** as the Firestore
  counter below (60 a day; see the top entry). The original note:
  Rules can't count objects.
  Today a rating holds 3 photos and a check-in 9 (Firestore doc caps), but
  a caller can upload files and never attach them. A count needs either a
  Firestore counter doc the rules read on each upload (one more read per
  upload; uploads don't use the 2-lookup budget the photo reads do) plus a
  write to bump it, or uploads moved behind an API that signs one upload
  at a time. Cost: an extra read and write per photo and a day's work.
  Buys: a ceiling on how much Storage one account can fill (at 3 MB a
  file, 1,000 files is 3 GB, about $0.08 a month stored).
## Static files cached (2026-12-18, attack 8, NOT verified live)

- **What:** `vercel.json` now sends Cache-Control on the big files in
  `public/`. Before, only `/places` and `/covers` (hashed names, cached for
  good) had one; everything else got Vercel's default (`public,
  max-age=0, must-revalidate`), so every open re-checked the intro photos
  and every guide tap re-checked a 13 MB PDF.
  - `/guides/(.*)`: `public, max-age=86400, s-maxage=31536000,
    stale-while-revalidate=604800`. Not immutable: the guide names are
    stable season names (`Park-City-Winter-2026-27-City-Guide.pdf`), not
    hashed, and links in `missions.parkcity.js` and Mapr point at them, so
    an updated PDF keeps its name. A day in the browser; a year at
    Vercel's edge, which every deploy clears.
  - `/intro/(.*)`, `/brand/(.*)`, `/icons/(.*)`, and image files directly
    under `/onboarding/` and `/landmarks/`: `public, max-age=604800,
    stale-while-revalidate=86400` (names not hashed, so a week, not
    forever). `/onboarding` and `/landmarks/:region/:id` are app routes, so
    those two rules only match `name.jpg|jpeg|png|webp` one level down;
    a plain `(.*)` would have cached the app page (index.html) for a week
    on a reload of a landmark page. `public/icons/` doesn't exist yet (the
    rule is there for when it does); the root icons (`icon-512.png` etc.)
    keep the default.
  - `/places` and `/covers` unchanged.
- **Test:** `scripts/vercelHeaders.test.js` (each prefix's header, every
  current file in those folders, and no rule on app routes).
- **Replacing an intro, onboarding or landmark photo:** give it a new name,
  or phones that saw the old one keep it up to a week.
- **15 largest files in public/ and what they're sent with now:**

  | File | Size | Cache-Control |
  |---|---|---|
  | /guides/Park-City-Winter-2026-27-City-Guide.pdf | 12.9 MB | public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800 |
  | /guides/Park-City-Canyons-2026-Ski-Guide.pdf | 6.1 MB | public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800 |
  | /places/miami/food.a988fa0d9c.json | 699 KB | public, max-age=31536000, immutable (unchanged) |
  | /intro/nyc-central-park.jpg | 440 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /landmarks/the-10-10-bench-1.jpg | 413 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /intro/nyc-times-square.jpg | 355 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /landmarks/the-10-10-bench-2.jpg | 327 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /landmarks/san-giorgio-1.jpg | 313 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /intro/play-times-square.jpg | 305 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /onboarding/onboarding-see-you-tomorrow.jpg | 270 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /onboarding/onboarding-infographic.png | 260 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /landmarks/the-10-10-bench-3.jpg | 254 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /intro/nyc-central-park-friends.jpg | 252 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /intro/nyc-statue-clear-sky.jpg | 240 KB | public, max-age=604800, stale-while-revalidate=86400 |
  | /places/philly/local-life.0f0c7cc4d5.json | 236 KB | public, max-age=31536000, immutable (unchanged) |

- **Left to do:** after deploy, `curl -sI
  https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf`
  and an intro photo, and check the header; set the spend alerts in
  `docs/rate-limits.md` ("Spend alerts").
## Real accounts for points: attack 4, 10,000 fake accounts (2026-12-18, NOT verified on a phone; rules tests run only in CI)

- **What:** email verification has been off since 2026-12-09, so any
  made-up email signs up. Such an account was paid the welcome +10, the
  first itinerary +100 and check-in points at once. Now those pay only a
  real account (verified email, phone number, or Google/Apple/phone
  sign-in), the same rule as itinerary points (item 19). Everyone else is
  held, never refused, and paid once on verification. A scripted burst of
  50 new unverified accounts finishing onboarding: 5,500 points before, 0
  now.
- **Welcome +10 (client-written):** `firestore.rules isRealAccount` (token
  `email_verified`, `phone_number`, or `firebase.sign_in_provider` in
  google.com/apple.com/phone) guards `onboarding_payouts` create and the
  +10 in `bonusDeltaOk`. `completeOnboarding` (`src/lib/onboarding.js`)
  reads the token claims: not real, it writes `onboardingCompleted: true,
  welcomeBonusHeld: true` and no points (onboarding still finishes).
  `welcomeBonusHeld` can only be set by the write that finishes onboarding,
  so an old account can't use it for a second +10. `useHeldWelcomeBonus`
  (`HeldWelcomeBonusSync` in App.jsx) pays it once the app sees a real
  account: a forced token refresh, then +10, the marker, the boards, and
  `welcomeBonusHeld` removed in one batch.
- **First itinerary +100:** `firstItineraryBonus.js` holds it with
  `holdReason: 'unverified'`; the celebration still shows and says "Your
  100 points are waiting for you. They're yours once you verify your
  email." (`firstItineraryCopy.js verifyEmailPoints`).
- **Check-ins:** `verify-checkin.js` holds an unverified account's points
  like a guest's (`payoutHeld`, `holdReason: 'unverified'`); the check-in
  and its verified visit are saved. The panel says "Verify your email to
  collect your points."
- **Release:** `release-guest-payouts.js` now pays nothing (check-ins,
  first itinerary, itinerary bonuses) until `realAccount`; it answers
  `unverified: true`. This includes a guest that links an unverified
  email: its held points now wait for verification too. Held check-ins
  and the first itinerary bonus don't expire (only item 19's itinerary
  bonuses do, after 7 days).
- **Done 2026-12-31 (D6):** photo bonus, mission and the other point
  routes no longer pay unverified accounts (see "Check-in honesty, fair
  play page..." at the top).
  The rules suite (`npm run test:rules`) needs Java and runs in CI.
## AI and Google spend caps (2026-12-18, security pass, NOT verified live)

- **What:** "AI in a loop all night". `docs/rate-limits.md` has the limits
  table and the worst-case math. Burst limits now also count in Firestore
  (`usage_burst`), per-account daily counts are reserved in a transaction
  before the paid call (exactly N of 100 parallel calls get through), the
  global counts are sharded increments, guests get their own lower daily
  caps, and `api/_lib/spendCap.js` adds daily dollar breakers
  (`usage_spend/{day}_{0-9}`; AI $200, Google $150 by default).
- **Owner steps:** TTL policies on `usage_burst` and `usage_spend`
  (`expireAt`); optionally `AI_DAILY_SPEND_CAP_USD` /
  `GOOGLE_DAILY_SPEND_CAP_USD` in Vercel.
- **Check after deploy:** the photo burst test (8 and 40 at once from one
  caller) against `/api/place-photo` still shows no 429s (each photo now
  runs two batched transactions: burst and daily); `usage_spend/{today}`
  tracks the Anthropic console and Google billing within reason.
- **Not done:** `google-photos` and `ai-ratings` still serve when
  Firestore is down (pinned by `usageQuota.test.js`; owner to decide),
  now with the caller's count kept in memory at the same cap and the
  Google spend recorded. Check Vercel Fluid compute is on (request
  batching assumes it; docs/rate-limits.md "Assumptions and fallbacks").
  Guests are free to make, so only the global caps and dollar breakers
  bound a script making many guests; a per-IP cap on new guests would
  close that.
## SMS sending: app-side waits, and what really protects the bill (2026-12-18, security audit attack 10, NOT verified on a phone)

**Verdict: turning SMS verification on today (`PHONE_VERIFY_AT_SIGNUP = true`)
is NOT safe until:**

1. The SMS region policy allows only the countries we serve (US only, or the
   owner's list). Step 1 below.
2. reCAPTCHA SMS defense (toll fraud protection) is on, has run in AUDIT for
   a few days, and is switched to ENFORCE. Step 2 below.
3. A Google Cloud budget alert is set on the billing account. Step 4 below.
4. Someone has sent a real code on the web AND in the iPhone app after steps
   1 and 2, so we know the settings didn't break our own sign-up.

App Check for Auth (step 3) would help too, but can't be enforced until the
iOS app has App Attest; enforcing it today breaks phone sign-in on iPhone.

**Today's exposure, even with the switch off:** ReferralCard's "Verify your
phone number" (`src/components/ReferralCard.jsx`, `PhoneVerify`) is live for
anyone who joined with a friend's link, so the SMS path is reachable now.
Texts go straight from the app to Firebase (`src/lib/phoneVerify.js`
`sendWeb`: an invisible `RecaptchaVerifier` and
`PhoneAuthProvider.verifyPhoneNumber`; iOS: the native plugin's
`signInWithPhoneNumber`). Our server never sees a send, so it can't count
or cap them. Firebase's own limits are the only brakes there: 5 SMS per
number per 4 hours, 50 per minute and 500 per hour per IP, 3000 per day per
project (https://firebase.google.com/docs/auth/limits). 3000 texts a day to
high-cost countries is the toll-fraud bill the steps below stop.

**Done in this PR (the app's own brake):**

- `src/lib/resendCooldown.js` (math and storage) and
  `src/lib/useResendCooldown.js` (the hook): after each send the wait grows:
  30 s, 1 min, 2 min, 5 min, then one an hour. It starts over after a whole
  day with no send. Every send counts for the target (the number or email,
  stored only as a short hash) AND for the device, and the longer wait wins,
  so changing numbers doesn't reset it. Saved in localStorage
  (`lh.cooldown.v1.*`), so closing the app doesn't reset it either. Only a
  send that went out counts; a failed one starts no wait.
- Where: `PhoneVerifyScreen` ("Send code", "Resend code", "Try again"),
  `PhoneVerify` on ReferralCard ("Text me a code"), SignInForm's "Forgot
  password?", and Settings' "Resend Verification Email" and "Email me a reset
  link" (the reset one shares its wait with "Forgot password?"). While
  waiting the button is off and a plain line says "You can ask for a new code
  in 1:20." ("a new email" for the email buttons).
- This only slows honest taps and scripts that drive our UI. Anyone calling
  Firebase directly (or clearing site data) skips it. It is not the control.
- Tests: `src/lib/resendCooldown.test.js` (steps, reset after a day, m:ss,
  per-target vs per-device, no number in storage),
  `PhoneVerifyScreen.test.jsx` ("the wait between texts"),
  `SignInForm.test.jsx` ("Forgot password?" wait).

**Why no server-side per-account daily cap:** there's no route of ours in
the send path. A cap would need our own `/api/send-sms-code` that checks a
per-uid / per-number counter in Firestore and then sends through Identity
Platform's REST `accounts:sendVerificationCode` with a reCAPTCHA token, and
the iOS native path would have to move to it too. That's a bigger change;
until then the Console settings below are the real control.

**Owner steps in the Firebase / Google Cloud console (the real control).
Project: `landmark-hunters-284ab`. Do them in this order; none were done by
this PR:**

1. **SMS region policy (allow US only).**
   Firebase console, Authentication, Settings tab, "SMS region policy":
   https://console.firebase.google.com/project/landmark-hunters-284ab/authentication/settings
   Pick "Allow", add "United States" (and any country the owner wants),
   Save. Texts to every other country are then refused before they're sent.
   Same thing from the Firebase MCP server: `auth_set_sms_region_policy`
   with `policy_type: "ALLOW"` and `country_codes: ["US"]`. Docs:
   https://firebase.google.com/docs/auth/web/phone-auth (SMS region policy
   section).
2. **reCAPTCHA SMS defense (toll fraud protection), AUDIT then ENFORCE.**
   Needs Firebase Auth with Identity Platform (upgraded project) and the
   reCAPTCHA Enterprise API on. Docs:
   https://docs.cloud.google.com/identity-platform/docs/recaptcha-tfp
   a. Enable the API:
      https://console.cloud.google.com/apis/library/recaptchaenterprise.googleapis.com?project=landmark-hunters-284ab
   b. Turn on SMS defense in AUDIT mode for phone auth (the doc's Admin SDK
      / REST `projectConfig` update: `recaptchaConfig.phoneEnforcementState
      = "AUDIT"`, `useSmsTollFraudProtection = true`).
   c. Watch the scores for a few days in Cloud Logging / reCAPTCHA metrics
      (https://console.cloud.google.com/security/recaptcha?project=landmark-hunters-284ab),
      set a `tollFraudManagedRules` block threshold, then set
      `phoneEnforcementState = "ENFORCE"`.
   d. Check the doc's supported SDK list first: the web JS SDK we ship and
      the iOS native plugin must both be on versions that send the
      reCAPTCHA Enterprise token, or ENFORCE refuses our own texts.
3. **App Check for Authentication (only once iOS has App Attest).**
   Firebase console, App Check, APIs tab:
   https://console.firebase.google.com/project/landmark-hunters-284ab/appcheck/apis
   "Authentication" can be set to Enforce. The web already runs App Check
   (reCAPTCHA Enterprise, `src/lib/firebase.js`), but the iOS app has none
   yet ("Anti-farming 5" below), so enforcing now would break iPhone sign-in.
   Leave it on "Unenforced" and watch the verified/unverified metrics.
4. **Budget alert.** Google Cloud console, Billing, Budgets & alerts:
   https://console.cloud.google.com/billing/budgets?project=landmark-hunters-284ab
   Create budget, scope it to this project (optionally the "Identity
   Platform" / "Identity Toolkit" service), set an amount, alerts at 50%,
   90%, 100%. An alert doesn't stop spending; it tells the owner fast.
5. While testing, use Firebase's test phone numbers (same Settings tab,
   "Phone numbers for testing"): no real text, no charge.
## Data exposure: who can read what about other people (2026-12-18, security audit attack 13, rules NOT run locally)

**What was open:** `users/{uid}` is readable by any signed-in account,
guests included (`firestore.rules`). Old accounts may still hold `email`,
`homeAddress`, `homeCoords` or `lastKnownLocation` on that public doc until
their own app moves them (`migratePrivateProfile`, friends.js) or the
nightly `privateProfileBackfill` does (it did 400 a night). And
`shared_itineraries` are readable by anyone with the link, no sign-in, and
could carry `start {name, lat, lng}`.

**Done in this PR:**

- **Rules:** `users/{uid}` `get` by anyone but the owner is refused while
  the doc has any of `email`, `homeAddress`, `homeCoords`,
  `lastKnownLocation` (`legacyPrivateFields`). Rules can't hide single
  fields, so the whole doc is refused until it's migrated. The owner always
  reads their own; a missing doc still reads as missing. `list` queries by
  others are refused too (they can't prove the keys are absent); the app ran
  one, `findUserByEmail` (the old admin lookup), which now answers null.
- **The app handles the refusal:** `getUserProfile` and
  `findUserByUsername` (friends.js) read a refused OTHER user's profile as
  `null` ("no profile"), so FriendProfile, FriendCheckins, FriendCities,
  FollowsPanel, FollowButton, FriendPopoverName, FriendsStrip and the
  leaderboard show "This user" / skip it instead of an error. `listFriends`
  already used `allSettled` and keeps the stored name. Your own doc still
  throws on a refusal (callers retry).
- **Backfill:** 2000 a night (was 400), 25 at a time, stopping at a 25 s
  time budget in the nightly job (it shares 60 s); what's left goes the next
  night. On demand: `POST /api/admin-jobs { action:
  'private-profile-backfill' }` (45 s budget, counts only). Owner step: run
  it a few times from the dashboard until `checked` is 0, then the rules
  guard stops refusing anyone.
- **Shared itineraries:** `shareDocFor` drops the start when it is your
  current location ("Your Current Location", a GPS or home start), within
  250 m of your saved home, its name is your home address, or within 250 m
  of where you are right now (Itinerary passes `myProfile` home and the live
  fix). The rules need name + lat + lng together, so the whole start goes;
  a named place you picked (a hotel) is still shared. Old links already
  written are unchanged.
- **API names:** `api/_lib/publicName.js`: a name shown to others that looks
  like an email or a phone number reads as "Explorer" (or "A verified
  visitor"). Old accounts' names could be their whole email, and check-ins
  and tips copied it.

**What each API route returns about other users:**

| Route | Fields about other users | Email / phone / location? |
| --- | --- | --- |
| `GET /api/regional-leaderboard` | `id`, `userId`, `userName`, `points` (only people the viewer may see: self, friends, public profiles, no block) | None. `userName` now through `publicName`. |
| `GET /api/feed` | tip `authorUid`, `authorName`, tip `text`, `why` (a label like "Taste match: High", "your friend") | None. `authorName` now through `publicName`. Tip text is what the author wrote publicly. |
| `GET /api/community` | per place `finder: { uid, name, relation, match (a label), levelLabel? }`, `likeYou`, `finders` count, `lift` | None. `name` now through `publicName`. |
| `POST /api/friend-profile` | `solo-streak`: `count`, `lastCompletedDay`, `frozenDays` (friends only, public profiles only); `unfriend`: `{ ok }` | None. |
| `POST /api/admin-jobs` (owner's dashboard only, shared secret) | `tips-queue`: `authorUid`, `authorName`, tip text, report reasons (never who reported); `landmarks-queue`: `createdBy` uid and the place's own `lat`/`lng`; every other action: counts only | No email or phone. The landmark lat/lng is the submitted place, not a person. Owner-only, so left as is. |

**Rules tests (`scripts/rules-test.mjs`, "attack 13: other users' data").**
Each row is checked for four readers: a stranger (normal signed-in account),
a test user with an unverified email, a guest (anonymous) and signed out.
Expected results, which CI's `rules` job checks on the PR (not run locally:
no Java on this machine):

| Collection / path | Stranger | Test user | Guest | Signed out | Owner |
| --- | --- | --- | --- | --- | --- |
| `users/{other}` with email / homeAddress / homeCoords / lastKnownLocation (each tested alone) | refused | refused | refused | refused | reads |
| `users/{other}` migrated (no private fields) | reads | reads | reads | refused | reads |
| `users/{missing}` | reads as missing | | | | |
| `users` list `where email ==` | refused | refused | refused | refused | |
| `users/{other}/private/main` | refused | refused | refused | refused | reads |
| `users/{other}/place_scores`, `favorites`, `my_reports`, `taste_history`, `open_days` | refused | refused | refused | refused | |
| `mapr_chats`, `mapr_projects` (get and list by member) | refused | refused | refused | refused | reads |
| `entitlements` (get and list) | refused | refused | refused | refused | reads |
| `mapr_taste`, `mapr_user_models`, `mapr_neighbors` | refused | refused | refused | refused | |
| `notifications` (get and list by uid), `notify_gates` | refused | refused | refused | refused | reads |
| Ledgers: `checkin_payouts`, `onboarding_payouts`, `first_itinerary_bonuses`, `referral_stats`, `photo_bonuses` (get and list), `itinerary_bonuses`, `landmark_bonuses`, `mission_answers`, `streak_day_payouts`, `referral_phones` | refused | refused | refused | refused | reads (own-uid ones) |
| `planning_events`, `recommendation_log` | refused | refused | refused | refused | |
| Admin: `admin_settings`, `ai_errors`, `mapr_metrics`, `growth_metrics`, `app_metrics`, `dashboard_access/admins`, `presence_state`, `follow_log`, `alert_log` | refused | refused | refused | refused | |
| `shared_itineraries/{id}` | reads | reads | reads | reads (by design: the link) | |
| `shared_itineraries` list (anyone's but your own) | refused | | | refused | |

**Left open:**

- Until the backfill finishes, a friend whose doc is still legacy shows as
  "This user" with no name or photo on your screens (their own app fixes it
  the next time they open it).
- `shared_itineraries` stay readable by anyone with the link (that's the
  feature). Links made before this PR may still hold a home or GPS start;
  a one-off server script could null those `start` fields.
- Firestore rules aren't run locally (no Java); CI's `rules` job is the
  check.
## Sessions: revoked tokens, "Sign out of all devices" (2026-12-18, security audit attack 15, NOT verified live)

**What was open:** a Firebase refresh token lives until the password or
email changes or the account is disabled; Sign Out was this device only
(`signOut(auth)`); nothing called `revokeRefreshTokens`; and
`api/_lib/verifyAuth.js` looked the token up with Identity Toolkit
(`accounts:lookup`) on every request without comparing it to the account's
`validSince`, so a revoked session's unexpired ID token still worked on our
API.

**Done in this PR:**

- **Server check:** `verifyIdToken` refuses (null, so 401) a token whose
  `iat` (seconds) is before the account's `validSince` from the same lookup
  (`tokenRevoked`). With a `validSince` and no readable `iat`, refused too.
  No `validSince`: as before. Tests: `api/_lib/verifyAuth.test.js`
  ("revoked tokens").
- **`POST /api/sign-out-everywhere`** (`api/sign-out-everywhere.js`):
  signed in, not a guest (a guest signed out could never get back in), 5 an
  hour per account (a failure gives the try back). It calls
  `adminAuth().revokeRefreshTokens(uid)` (new in `api/_lib/firebaseAdmin.js`:
  the REST `accounts:update` with `validSince` = now, the same call
  firebase-admin makes). Tests: `api/sign-out-everywhere.test.js` (the same
  token is refused on the next call), `api/_lib/firebaseAdmin.test.js`.
- **Settings:** Account, Sign-in: "Sign out of all devices" (not for
  guests), with a confirm ("Sign out of all devices? You'll be signed out on
  every phone, tablet and computer, this one too.", "Sign out everywhere" /
  "Cancel"). On success this device signs out and goes to the start screen;
  a failure shows the server's plain message and stays open.
- **After a password change** (`AuthContext.changePassword`): the server
  call runs automatically, then this device signs back in with the new
  password a second later (`reauthenticateWithCredential`), so only the
  OTHER devices are signed out. If the server call fails the password is
  still changed, and Settings says to use Sign out of all devices.
- APP_HELP mentions the new row.

**How long a stolen session stays dangerous:**

| | Before this PR | After this PR |
| --- | --- | --- |
| Refresh token (makes new ID tokens) | Until a password or email change, or the account is disabled. Sign Out on your phone did nothing to it. | Ends the moment you tap Sign out of all devices or change your password. |
| ID token on our API (`/api/*`) | Up to 1 hour after it was made, even after a password change. | 0: refused on the very next request after Sign out of all devices or a password change. |
| ID token on Firestore / Storage (the app reads and writes these directly) | Up to 1 hour. | Still up to 1 hour. Firebase's rules check the token's signature and expiry only; they can't see `validSince` (a Firebase limit, no fix on our side short of a custom-claim check in every rule). |

**Sensitive actions, and what each requires (no new checks needed):**

- Change email: there's no change-email flow in the app.
- Change password: the app asks for the current password and reauthenticates
  (`reauthenticateWithCredential`) first; Firebase also refuses
  `updatePassword` on a sign-in that isn't recent.
- Delete account: `api/account.js` refuses a sign-in older than 10 minutes
  (`auth_time`, `RECENT_SIGN_IN_MS`), and the app reauthenticates first.
- Sign out of all devices: no recent-sign-in rule on purpose. It can't hurt
  the account; a stolen session that calls it only throws itself out too.

**Left open:**

- Firestore / Storage up to 1 hour (above).
- Sign Out on one device still ends only that device (as before); the new
  row is the "everywhere" one.
- Not verified on a phone or against production Identity Toolkit: the
  `accounts:update` `validSince` call is what firebase-admin sends, but
  nobody has tapped the button on a real account yet. Check: sign in on two
  devices, tap Sign out of all devices on one, and the other should be
  refused by the API at once (Mapr chat, check-in) and signed out within the
  hour.
## Security pass attack 7: invite spam limits (2026-12-18, NOT verified live)

- **Audit:** our code sends no email or SMS (only Firebase Auth's own
  templates and Firebase phone verification); push goes only to yourself
  or a streak partner. Sharing (Share invite, Share image, item 20's share
  your achievements and share-for-points) only opens the phone's share
  sheet; no server sends anything (checked: `AchievementCelebration.jsx`,
  `achievementCard.js`, `shareStories.js`, `share.js` make no server
  writes or calls). The spam channel was in-app notices: a group-trip or
  Mapr-project invite could go from any account (guests too) to any uid,
  no friendship needed, with 500 characters of the sender's own text,
  limited only by `notify_gates` (30 an hour, so about 720 a day), and no
  per-person limit. Rating tags (200 characters, friends only) were in the
  hourly gate only.
- **Now (`firestore.rules`, `inviteSent`/`tagSent`):** an invite (group
  trip or Mapr project) or a rating tag goes only to a friend
  (`friend_edges/{me}_{them}`), never from a guest, counts in a day
  allowance in `notify_gates/{uid}` (`dayStart`, `dayCount`, `dayLastAt`:
  20 in 24 hours from the first, invites and tags together, beside the
  hourly 30), and an invite also stamps `invite_pairs/{me}_{them}`
  (`lastAt`; one a day to the same person; no delete, no early rewrite).
  The trip/project change, the gates and the notice are one write
  (`sendInvite` in `notifications.js`), so the rules see them together
  and the app can show "You've sent the most invites for today. Try again
  tomorrow." / "You already sent them an invite today. Try again
  tomorrow." / "You can only invite friends..." instead of a half-done
  invite. Words are fixed: "You were invited to a group trip: <stored trip
  name>", "Shared a Mapr project with you: <stored project name, plain
  text>", "@<username from usernames/> tagged you in their rating."
  (Notifications adds "of <place>" from the landmarkId).
- **Worst case per account per day:** before, about 720 notices of 500
  characters of its own text to anyone (plus 720 tags to friends, sharing
  the hourly 30). After, 20 invites and tags in all, each only to a
  friend, at most one invite per friend a day, in fixed words; a guest
  sends none. While the LEGACY branch below is in: up to 720 group-trip
  invites a day, still only to friends, in the old fixed words.
- **Behavior changes:** group-trip create carries at most one invitee
  (the first, in the same write); `createGroupTrip` invites the rest one
  by one and reports refusals through `onInviteError` (TripSetup toasts who
  wasn't invited). `shareProject` adds one person per write. Add a friend
  (AddMemberSheet) and Mapr's add_member refuse non-friends in plain words
  (username search still finds friends). Tags need a username.
- **Older app builds (LEGACY branch, remove after the next App Store
  release):** installed iPhone builds carry the old web code (trip update
  and notice in separate writes, no day/pair stamp). `firestore.rules`
  still accepts that shape (`legacyInviteOk`, `legacyCreateInviteesOk`,
  `legacyGroupNoticeOk`), only to a friend, never from a guest, with the
  hourly 30, and only the old fixed words with the stored trip name ("👥
  You were invited to a group trip: <name>" or "👥 <your name on the trip
  or A friend> invited you to..."). A trip made there may carry up to 5
  friends. Until it's removed, someone using that shape can skip the 20 a
  day and one-a-day limits (still friends only, 30 an hour, fixed words).
  Old builds' Mapr project shares and rating-tag notices are refused (the
  share shows an error; the rating still saves).
- **Account deletion:** `invite_pairs` is wiped by id prefix and by `to`
  (`ownedData.js`; the `to` side isn't exported).
- **Tests:** "attack 7" in `scripts/rules-test.mjs` (guest, non-friend,
  21st in a day, second to the same person in 24 hours, free text, normal
  friend invite, Mapr project, tags). Left to do: check on a phone.

## Share your achievements (2026-12-18, item 20, NOT verified on a phone)

- **What:** after every check-in (once `CheckInBlast` is done) and every
  new itinerary, `src/components/AchievementCelebration.jsx` covers the
  screen: "Congratulations", the headline, "+N points" (only what the
  server paid), "Total: X points" and a 4:5 share card made at once
  (`src/lib/achievementCard.js`, 1080 x 1350; the 9:16 story in
  `shareImage.js` stays for Stories). Share opens the phone's share sheet
  with the PNG attached (`shareStories.js` `shareImage`) plus the text and
  `referralLink(username)` (the app's link for a guest); Not now closes it.
  Nothing is ever shared without that tap, and no server sends anything
  (item 7's invite limits are untouched). Words: `src/lib/achievementCopy.js`.
- **Total points:** `serverTotalPoints` (`src/lib/achievements.js`) reads
  `getUserStats` (profile.bonusPoints plus every check-in's points) after
  the award: the check-in waits for verify-checkin's payout, so the read
  includes it. Left off for a guest or a failed read; "Total: adding it
  up…" while reading.
- **Itineraries:** `celebrateItinerary({ kind, regionId, cityName, stops,
  awarded })` fires `lh:itinerary-celebrate`; `ItineraryCelebrationHost`
  (App.jsx) shows it. Called from Itinerary's `startBuiltTrip` (solo, just
  before `claimSoloItineraryBonus`), TripSetup's group trip, Itinerary's
  solo-to-group conversion, and Mapr's group itinerary and solo-to-group
  (`maprActions.js`). Mapr's new solo itineraries don't celebrate (they're
  made a stop at a time in chat).
- **With item 19 (#1059):** the host listens to `lh:itinerary-bonus`
  (`ITINERARY_BONUS_EVENT`, re-exported from `itineraryBonus.js`; detail is
  the server's answer). A paid answer (`itineraryBonusNotice(...).pop`)
  shows "+N points" in the open celebration, reads the total again (after
  the award) and redraws the card. While the celebration is open,
  `ItineraryPointsPop` doesn't pop (`isItineraryCelebrationOpen()`), so it's
  one celebration, not two; its held and daily-limit toasts still show. A
  group trip is paid later (once a friend joins), usually after the
  celebration has closed, so the pop shows then.
- **Itinerary card layout (2026-12-18 fix):** the collage fills only the
  top 58% (less, never under 46%, when a long title needs the room), fades
  into a solid near-black band (`#0A0A0A`) that holds every word, so no
  line crosses a seam or bright snow. Stops and points share one line; the
  credit is short ("Photos: A, B, C (CC BY-SA 4.0)"), one line at 26 px or
  two at 24. The check-in card is unchanged.
- **Card:** full-bleed stored photo (or up to 3 stop photos as a collage)
  credited on the image, dark gradient, white Inter text, the dark
  wordmark file on a black plate top left, a short gold bar over the
  kicker. No photo, a failed one or a tainted canvas: the dark branded
  card. Inter, not a serif (design-language.md says Inter only).
- **Copy:** contractions, as the app talks; no em or en dashes (tested).
- **Screenshot harness:** `npm run dev`, then
  `/scripts/share-harness/?view=cards` (all three cards),
  `?view=checkin`, `?view=solo`, `?view=group`, with `&theme=dark` and
  `&calm=1` (Reduce Motion). Dev only, not in the build.
- **Left to do:** check on a phone (WhatsApp gets the picture and the
  text, light and dark).
## Your First Trip: the start field looks required (2026-12-18, item 18, NOT verified on a phone)

- **What:** on Your First Trip (`firstTrip` in `PlanBuilder.jsx`) the
  "Where are you starting from?" field reads as a required web field left
  unfilled until a start is set (a picked suggestion, "Use My Current
  Location" or "Start at my first stop"): a 2 px red ring (an inset
  shadow, so the field never resizes) and "Required" in red beside the
  label. Typed-but-not-picked text (and the ignored blur pick) stays red.
  Once a start is set the ring fades out (200 ms color change, no shake,
  so Reduce Motion needs nothing) and "Required" turns black. The input
  carries `aria-required="true"` on Your First Trip, plus
  `aria-invalid="true"` and `aria-describedby="pb-start-why"` (the reason
  line under Start Your Visit) while unfilled; the visible "Required" is
  `aria-hidden` since the field says it. `LocationAutocomplete` gained
  `required`, `invalid` and `describedBy` props for this. Gate logic is
  unchanged. The Itinerary's + planner is never red or required.
- **Color:** `--pb-required` (`--nui-required` in design-language.md),
  light `#D70015` (5.38:1 on white, 4.94:1 on the `#F5F5F5` field), dark
  `#FF6961` (7.45:1 on black, 6.53:1 on the `#141414` field).
- **Left to do:** check on a phone in light and dark mode.
## Trip planner Reviews order is fast, without storing counts (2026-12-18, item 17, NOT verified on a phone)

- **Ask:** sorting "Pick the landmarks you want to visit" by Reviews took
  up to 20 s for 200 places (one request per place, 6 at a time). The
  owner asked to store each place's review count so the order is instant.
- **Decision:** not stored. Google Maps Platform's terms allow storing only
  the place ID, never `rating` or `userRatingCount` (docs/ratings.md "What
  the terms allow"; `src/data/parkcity.test.js` and the endpoint's
  `no-store` enforce it).
- **What we did instead:** a batch mode on the same endpoint
  (`POST /api/landmark-ratings`, up to 200 places, 25 Google calls at once
  on the server, 6 s per call, answers within 20 s; the function's
  `maxDuration` is 30 s). Same gates, each place counted once toward the
  burst limit and the daily allowance, as before. The picker calls it once
  when Reviews goes on (`usePickerReviews` in `src/lib/useTopRatings.js`),
  shows "Ordering by Google reviews…" on the current list, and applies the
  order once; a limit that stops it is shown in plain words, and the places
  already answered are still ordered. Google cost per place is unchanged
  (one Place Details call per place not already answered this session).
  The Landmarks tab and other lists keep the per-place path.
- **To check:** time a Reviews tap on a real phone with a 130 to 200 place
  list (`data-order-ready-ms` on `ul.pb-picks`, or the `lh-reviews-order`
  performance measure); expect a few seconds. Still open: lists over 200.
## City trivia, Park City first (2026-12-18, item 21, ON for everyone since 2026-12-25, NOT verified on a phone)

- **What:** one regular quiz per city, no Easy or Hard, split into slots
  of 10, "Quiz 1" ... "Quiz 10" (owner, 2026-12-25; was three rounds, easy
  to hard) (`src/screens/TriviaQuiz.jsx`, `/trivia/:cityId`, a slot picker,
  the landmark quiz's layout). Opened from "Play the Park City quiz" at the
  top of the open Park City trip (solo and group) and the "City" side of
  "Test your knowledge" (QuizHub). The server judges every answer and only
  then sends the right one with a fact and its source
  (`api/trivia-round-start`, `api/trivia-answer`,
  `api/_lib/triviaGame.js`). Finishing a slot counts toward today's solo
  streak (`streak_activity/{uid}_{dayId}.quiz`, read by
  `closeSoloStreakDay.js`), records slot progress
  (`trivia_progress/{uid}_{cityId}`, read-own) and pays the improvement
  over that slot's best (up to 100, `bonusPoints` and the boards). How it
  works and what a new city needs: `docs/trivia.md`. Miami's question file
  and Park City's bigger bank come in their own PRs.
- **On for everyone, guests too** (owner, 2026-12-25): the answers are in
  production, `CITY_TRIVIA_ON = true` in `src/lib/featureFlags.js`, and the
  entry is off the Planner launch list.
- **Owner actions, in order:**
  1. Upload the answers (never committed, the repo is public):
     `node scripts/trivia/upload-answers.mjs ~/.landmark-hunters/trivia-answers/park-city.answers.json --dry-run`,
     then the same without `--dry-run` with `FIREBASE_SERVICE_ACCOUNT`
     set to the production service account JSON.
  2. Play a few quizzes as the admin on a phone, light and dark, at the
     largest text size, and check the streak turns green, the picker marks
     the quiz completed with its best, and Points earned matches the total.
  3. Done (2026-12-25): `CITY_TRIVIA_ON` is true and the entry is off
     `src/screens/plannerList.js`. Step 1 is done (owner, 2026-12-25); the
     phone check in step 2 is still open.
- **Rules** for `trivia_answers`, `trivia_rounds` and `streak_activity`
  (server only) and `trivia_progress` (read-own) deploy with the merge (`.github/workflows/deploy-firestore-rules.yml`).
## Itinerary points: +100 per new itinerary, and it counts toward the streak (2026-12-18, item 19, NOT verified on a phone)

- **What:** making an itinerary earns 100 points, judged by the server
  (`api/itinerary-bonus.js`, logic in `api/_lib/itineraryBonus.js`), and a
  paid day counts as the solo streak day. The app shows "+100 points" (the
  server's amount, `src/components/ItineraryPointsPop.jsx`, the first
  itinerary celebration's gold pill on one line, mounted in `App.jsx`);
  nothing for 0; a plain toast for a held bonus or the day's limit.
- **The anti-farming rule, exactly (after the security review, 2026-12-18):**
  1. Solo: once per account and city for life. Ledger
     `itinerary_bonuses/{uid}_r_{regionId}`, created (`t.create`) in the
     paying transaction, so delete and recreate never pays again. City ids
     are canonical (`key-biscayne` and `coral-gables` are `miami`).
  2. Group: once per owner and city for life, ledger
     `itinerary_bonuses/{ownerUid}_gr_{regionId}` (apart from the solo one:
     a real solo trip and a real group trip in a city are 200 at most).
     Paid only to the trip's `ownerUid`, only when the `group_trips` doc has
     a second member who joined (`memberUids` holds 2 or more different
     uids; the rules let only an invited person add themselves, never the
     owner add anyone, rules-test cases added) and is a real account too
     (not anonymous and `realAccount`, from one `adminAuth().getUsers`
     lookup of the members; the trip is re-read in the paying transaction
     and a real member must still be on it), so a guest or unverified alt
     doesn't unlock it; and only within 24 h of
     `createdAt`, which firestore.rules now require to be `request.time`
     on create. City and stops come from the trip doc, never the request.
     Any member may ask (the app asks when a friend accepts, from the
     Itinerary's invite answer, and when stops are added, and when the
     owner opens a trip that qualifies); the owner is the one paid, and a
     member who asks sees nothing (`forOwner: true`). A script making trips
     alone gets `no-member` and 0.
  3. Both need at least 2 distinct stop ids that are real places in that
     city's catalog: bundled data plus the place packs (loaded server side
     with `ensureServerPlacePacks`; `vercel.json` ships `public/places/**`
     with `itinerary-bonus` and `first-itinerary-bonus`). Custom places
     and made-up ids don't count. If the packs fail to load, only bundled
     ids count (a refusal, never a payout).
  4. At most 3 per account per server day (`userDayKey`), paid or held,
     counted in `itinerary_bonus_days/{uid}_{day}` in the same transaction.
     The first itinerary bonus reads and keeps the same cap (there,
     `daily-limit` is a 409, not a last word: the app asks again later).
     A capped city has no ledger and can pay another day.
  5. Real accounts only: paid when the Auth record (Identity Toolkit
     lookup, `verifyAuth.js realAccountFromLookup`) shows a verified email,
     a phone, or a Google/Apple provider. A guest or an unverified account
     is held (ledger `held: true`, `holdReason` 'guest' or 'unverified',
     counted toward the day, no points, no streak day). A group trip
     checks its owner's record (`adminAuth().getUsers`) when a member asks.
  6. Held ones are paid by `api/release-guest-payouts.js` once the caller
     is a real account (asked after sign-up, on launch while one is held,
     `hasHeldCheckins`, and right after the email is verified,
     `AuthContext refreshUser`), each once, onto the day it was earned (the
     ledger's `dayId` drives the boards' week, month and year; the day cap
     was counted when it was held, so a release never counts again). Held
     over 7 days (`createdAt`): expired unpaid (`expired: true`), and its
     city or trip stays used. `more` is true while a full page (20) of held
     itinerary bonuses was released.
  7. No double pay with the first itinerary bonus (#1051): its ledger keeps
     `regionId`, and its transaction also creates that city's `_r_` ledger
     (points 0, `source: 'first-itinerary'`); if `_r_` already exists it
     answers `already`. A trip whose city can't be found is refused
     (`no-city`, a last word), so it never pays without the city ledger;
     but when the place packs failed to load (`ensureServerPlacePacks` now
     resolves false), it's `packs-unavailable` (503, asked again later).
     The kept trip now keeps its city (`firstItineraryTrip: { stops,
     regionId }`, rules allow an optional regionId string of 1 to 64
     characters), so the city is known without the packs.
     **Migration:** a first itinerary ledger from before this (no
     `regionId`) is filled in on the next solo claim: the city from the
     user doc's onboarding trip if it's still there (that city's `_r_` is
     created at 0), else the city of that claim itself, which then pays
     nothing, once. Documented gap: with no trace left, the city covered
     may not be the one the first trip was in.
- **Transaction:** ledger create + day count + `users.bonusPoints` +100 +
  `leaderboardPointWrites` + `streak_activity/{uid}_{day}` `{ itinerary:
  true }`.
- **Streak:** new server-only `streak_activity/{uid}_{dayId}`
  (`api/_lib/streakActivity.js`), generic: `itinerary` now, `quiz` ready
  for the trivia quiz (item 21). `closeSoloStreakDay.js` accepts it as one
  more way to finish the day. The app calls `close-solo-streak-day` right
  after a paid bonus (also after a paid onboarding first itinerary). The
  day key is `userDayKey` (the streak's pinned zone, else UTC); a streak
  with no pinned zone yet could disagree for the first day.
- **Where the app asks:** the Itinerary's + planner "Start Your Visit",
  Mapr (a solo itinerary Mapr made, once it has 2 stops, even a message
  later; stops Mapr adds to a group trip), a group trip getting stops
  (`GroupTrip.jsx`, the landmark page's itinerary sheet), a friend
  accepting an invite (`Itinerary.jsx answerInvite`), and the owner
  opening a trip that qualifies. Turning a solo itinerary into a group trip
  doesn't ask by itself.
- **Rules:** `itinerary_bonuses` owner read, no writes;
  `itinerary_bonus_days` and `streak_activity` no reads, no writes;
  `group_trips` create needs `createdAt == request.time`. Rules-test cases
  added in `scripts/rules-test.mjs`, not run here (needs the emulator).
  All three collections are in `api/_lib/ownedData.js` (wiped and exported).
- **Left:** check the pop on a phone in light and dark mode; run the
  rules tests on the emulator. Not done: the first itinerary bonus itself
  still pays an unverified account (it's once per account, #1051's rule).

## Onboarding never shrinks to the top of the screen (2026-12-16, item 2, NOT verified on a phone)

- **Symptom:** on the owner's dad's iPhone, light mode, onboarding sat in
  the top of the screen: the logo tiny and washed out, the content small,
  the bottom half blank white.
- **Root cause:** the fit-to-screen net (`src/lib/useFitToScreen.js`)
  shrank any step taller than its room with CSS `zoom` (down to 0.5) and
  locked it after 600 ms, and a zoomed box is only as tall as its shrunken
  content, so a step much taller than the screen (a larger iPhone Text
  Size, up to 1.6x via `textZoom.js`) drew small at the top with a blank
  band below it. A tester reproduced it in Chromium at 390x844 (zoom 0.78,
  the bottom ~25% blank). In dark mode the band is black on black, so it
  was hardly seen there.
- **Fix:** the zoom never goes below `FIT_MIN_ZOOM` (0.92: text and logo
  still read at full size, and it still absorbs about 8% of overflow, so
  a long name or an extra line still fits without scrolling, #1035). A
  step that doesn't fit at 0.92 keeps zoom 1: the box is set to the full
  room's height and scrolls (`.oo-fit-box[data-fit-scroll]`,
  `OfficialOnboardingFlow.css`), the steps' one-screen caps let go, and
  the button row (`.oof-foot`, the pitch's `.go-back-row`; the planner's
  `.pb-foot` was already sticky) is pinned to the bottom on the page
  colour. The decision is the pure `fitDecide`. After the lock a step that
  grows past the floor switches to scrolling; one already scrolling keeps
  its scroll position. A theme switch (`html[data-theme]`) or text size
  change (`html.text-zoomed`) now re-fits a locked step.
- **Second cause, short steps (tester, 2026-12-16):** at zoom 1 and normal
  text, short steps left the bottom blank (390x844 light: hometown 514 px,
  summary 404, "How did you hear" 216, pitch 191; 375x667 hometown 337,
  summary 277) because the step was only as tall as its content. **Fix:**
  `useFitToScreen` sets the box's `min-height` to the room after measuring
  (room / zoom when zoomed), and `OfficialOnboardingFlow.css` makes the box
  and each last child down to the button row (`.go-back-row`, `.oof-foot`)
  growing columns, with `margin-top: auto` on the row (or the `.oo-why`
  reason line over it; on the pitch, whatever follows its picture). The
  planner (`.oof-plan`) is left out (it already fills its room;
  `PlanBuilder.css` untouched). Turning those containers into flex columns
  stops their children's vertical margins collapsing, so a few steps may
  be a few px taller than before: re-measure that no step that fit before
  now zooms.
- **Third pass (tester, 2026-12-18):** with the button at the bottom the
  blank moved to the middle (390x844: hometown ~502 px, summary ~413,
  reminder ~336, trial ~270, paywall ~238, "How did you hear" ~214, pitch
  ~192). Now the column holding the foot has `::before` / `::after`
  spacers (flex 2 and 3, `order`), so the content sits about 40% down the
  spare room; `.oof-top` stays on top. Heroes grow from `--oo-avail-h`
  (not at `html.text-zoomed`, not while scrolling): the pitch photo
  (phones 760 pt and taller) to `min(room - 200px, 560px)`, the pitch map
  to `clamp(380px, room - 280px, 480px)`, the reminder bell (701 pt and
  taller) to `clamp(96px, room - 500px, 176px)`, the trial timeline's gaps
  up to 28 px. Sign-up's form stays top-aligned. Your First Trip and the summary
  are `NO_FIT_STEPS` (#1053, `data-fit-off`): no min-height, never centred,
  their own scrolling layouts.
  Re-measure the gaps and that no step that fit now zooms.
- **Open:** check on a real iPhone in light and dark at the default Text
  Size (most steps should look exactly as before) and at the largest sizes
  (steps scroll, button pinned, logo full size, no blank band). Check the
  sticky button row's top edge looks right over scrolled content. The
  First Trip plan and summary steps opt out of the fit separately on
  `feat/first-trip-map-cards`; this change is in `useFitToScreen`/`FitStep`
  only, so the two compose.

## High West bullets no longer repeat its name; 5 places held for review (2026-12-16)

- **Done:** "High West Distillery & Saloon" bullets started with "High West
  Saloon" or "High West", which the name check missed. `nameVariants` in
  `src/lib/factBullets.js` adds the shorter forms of an "&"/"and" name
  (matched only with the name's own capitals), and the guard
  (`src/data/bulletNames.test.js`) checks every place and pack against them.
  "Park Avenue" no longer counts as Park City in the rewrite. One stored fact
  was reworded to "High West's whiskey is distilled in Wanship, not at the
  Park Avenue saloon in Park City." (shown as "Its whiskey is ..."; the Park
  City trivia mission cites the same text).
- **Owner to review:** the owner asked for High West only, so 5 places whose
  bullets also open with a shorter form show as before. They are in
  `VARIANT_HOLD` (factBullets.js) and the guard's allow-list. Taking one off
  both lists lets the rewrite drop its name:
  - miami:new-world-center (New World Center and SoundScape)
  - abacos:tranquil-turtle-beach-bar (Tranquil Turtle Beach Bar & Restaurant)
  - abacos:abaco-beach-resort (Abaco Beach Resort & Boat Harbour Marina)
  - park-city:no-name-saloon (No Name Saloon & Grill)
  - miami:osm-n14190528506 (Mary Mary Bar and SwitchPoint Station Bar, Miami pack)
## Onboarding logo 20% bigger (2026-12-18, NOT verified on a phone)

- **What:** the onboarding wordmark only (owner, 2026-12-18; the app
  header and the other logos keep their 2026-12-16 sizes). `.oo-logo-mark`
  (`OfficialOnboardingFlow.css`) 37.5 to 45 pt tall, its plate padding
  4x7.5 to 4.8x9 and corner 12.5 to 15, the plate 45.5 to 54.6, the row
  (`--oo-logo-h`) 56.5 to 65.6. Same two files, same plate (`--nl-bg`:
  white in light mode, black in dark, with the dark twin file), never
  filtered.
- **Fit:** the steps' room (`--oo-avail-h`) is the screen less the row, so
  the 9.1 extra comes out of their flexible parts (the maps, the tour's
  phone, the closing photo); past that the fit floor (`FIT_MIN_ZOOM` 0.92,
  the logo then about 41.4 pt) and the scroll fallback take over. Nothing
  else hardcodes the row height. Reasoned, not measured: check 375x667 and
  390x844, light and dark, for any step that now zooms or scrolls.
- **Open:** still no larger original than the 272x90 files in
  `public/brand/`, so at 45 pt on a 3x phone the bitmap is drawn 1.5x (90
  to 135 pixels tall) and may look soft. When the owner has a bigger
  original, make a 408x135 light file and its dark twin from it and update
  the SHA-256 pins in `src/screens/onboardingLogo.test.js`.

## Logo 25% bigger everywhere (2026-12-16, NOT verified on a phone)

- **What:** the Landmark Hunters logo is 25% bigger wherever it shows
  (owner, 2026-12-16). Onboarding wordmark (`.oo-logo-mark`,
  `OfficialOnboardingFlow.css`) 30 to 37.5 pt tall, its plate padding 3x6
  to 4x7.5 and corner 10 to 12.5, the row (`--oo-logo-h`) 47 to 56.5. The
  plate still follows the theme (`--nl-bg`: white in light mode, black in
  dark, with the dark twin file). App header mark (`.app-header
  .brand-mark`, `theme.css`) 34 to 42.5 tall, inside the 56 pill, so the
  header height is unchanged. Hometown notification pin (`.oo-notif-icon
  img`, `ux-3.css`) 20 to 25 wide, still inside its 38 tile. Test tab's
  intro lab logo (`.intro-logo`) 26 to 32.5, its end card 56 to 70.
- **Fit:** the onboarding steps get the screen less the logo row
  (`--oo-avail-h`), so the 9.5 extra comes out of their flexible parts
  (the pitch's map, the planner's map, the tour's phone, the closing photo),
  and the fit-to-screen net zooms anything still too tall. Reasoned, not
  measured: check 375x667 and 390x844, light and dark, for any step that
  now zooms more or scrolls.
- **Open:** the wordmark files are 272x90 and no larger original is in the
  repo, so at 37.5 pt on a 3x phone the file is scaled up slightly (90 to
  about 113 pixels tall). When the owner has a bigger original, make a
  340x113 light file and its dark twin from it and update the SHA-256 pins
  in `src/screens/onboardingLogo.test.js`. On a 320 pt phone the bigger
  header mark is about 7 pt wider; the middle of the header gives it up.
- **Left at their size on purpose:** Mapr's tab icon and placeholders,
  not the brand logo. Using `public/logo.png`: `MaprTabIcon` (the bottom
  nav and the tab tour), `.nl-mapr-logo` on the planner pick line
  (`NewUI.jsx`), the two placeholder background images in
  `new-ui-live.css` (the loading landmark thumbnail, line 1106, and the
  big grid tile, line 1263) and the share image's `LOGO_SIZE`
  (`src/lib/shareImage.js`). The favicon and apple-touch-icon (their own
  files, `index.html`) too.
## Levels by landmarks visited: the official ranking (2026-12-16, item 13, NOT verified on a phone)

- **What:** the owner's dad's ranking is the main progression. Your level is
  unique landmarks visited (CheckInContext `claimedMap`, the same number as
  Profile's Landmarks count; a friend's is their unique real check-ins):
  L1 Explorer 1 ... L7 Voyager 75 ... L20 Legendary Landmark Hunter 10,000.
  One list, `src/lib/ranks.js` (`RANKS`, `rankFor`); 0 visited is level 0,
  "Not ranked yet". The rank badges `rank-1`..`rank-20` (kind `landmarks`)
  are generated from it into `ALL_BADGES` (`src/lib/streaks.js`).
- **Shown:** Profile and a friend's profile (`RankBar` in
  `ProfileParts.jsx`: "Level 7 · Voyager", gold bar, "25 more to
  Navigator", points as points), Full Stats, the profile share image
  ("Level 7 · Voyager" on its own line). The points-based `src/lib/level.js`
  is deleted (nothing used it any more). The Level Up popup
  (`CelebrationOverlay.jsx`) follows the rank, with a new key
  `lh-last-rank-<uid>` so the old points-level baseline can't misfire; the
  first level seen is only recorded, and a still-loading or failed check-in
  read is never taken as the baseline. Rank badges never also pop up as a
  "Badge Earned" (that popup is off anyway, `SHOW_BADGES`).
- **Retired:** the check-in ladder (First Steps, Explorer, Adventurer,
  Legend, Expedition, Cartographer) is `RETIRED_BADGES`: never earned or
  targeted again; someone whose `badgeEarnedAt` has one still sees it,
  earned and marked Retired (`badgesForDisplay`). Grandfathered so nobody
  loses one (the old ladder counted as earned from the live check-in count
  and only saved its date when the badge writer ran): a retired badge also
  counts as earned when the real check-ins (one per place per day, as the
  old count) made before `RANKS_CUTOVER` (2026-12-17 00:00 Eastern,
  `streaks.js`) reach its bar (`preCutoverCheckinCount`,
  `retiredBadgesEarned`). BadgesContext then saves `badgeEarnedAt.<id>`
  once through the usual writer, with no popup and no points, and shows it
  meanwhile; a friend's profile applies the same rule from their check-ins.
  Check-ins after the cutover never earn one. Small known difference: the
  old count deduped on the stored landmark id, this one on the canonical id
  (`getUserCheckins`), so a same-day visit logged under both an old and a
  new id of one place counts once here. The old 5 and 10 check-in
  ones are labeled Check-in Explorer / Check-in Adventurer so no two badges
  share a name. `cities-3` is renamed City Collector (Globetrotter is
  level 10). No new points: levels and badges pay none.
- **Test tab:** "Ranks" (`RanksLab.jsx`): the real rank card and badge
  grid for any number of landmarks (75 by default), with a switch to show
  the retired badges as earned.
- **Open:** screenshot Profile and the Ranks tab at 75 visited, light and
  dark, on a phone; watch a real level-up popup once.
## Trip names are just the city (2026-12-16, NOT verified on a phone)

- **Rule:** a trip's automatic name is its city (`region.city`), else its
  state (a region with no city), else its name; the worldwide Formula 1
  catalog keeps its name (`autoTripName` in `src/lib/tripNames.js`). The
  planner's `tripName` returns it in every mode; the plan screen's heading
  ("Your First Trip" in onboarding, "{city} trip" from the Itinerary +,
  `PlanBuilder.jsx`) is unchanged. The planner city cards moved to
  `src/data/planCities.js` (re-exported by `officialOnboardingSteps.js`)
  so lib code reads them without a screen.
- **Stored names are yours:** an automatic solo name is not stored
  (`saveTripToItinerary` passes `''`); `itineraryName` falls back to it.
- **One-time migration** (`TripContext` load, `namesV`, now 2): a save
  without `namesV` 2 runs `migrateItineraryNames` once, then is marked.
  It drops a stored name that is "Your First Trip · <anything>" (any
  case), "<label> trip" for that region's city, name or planner card
  ("Villanova / Philly"), or the region's city or name. An empty
  itinerary (no stops or places) exists by its name, so it keeps one, the
  new automatic name. Anything else stays, and after the marker any name
  you give, even "Park City Trip", stays. Names that aren't text are
  dropped on load. Solo names live only in localStorage; nothing syncs
  them to Firestore (Spotlight reads `itineraryName`).
- **Group trips:** new ones (TripSetup, Mapr) are created with the city
  name. Old "<region name> Trip" names stay in Firestore and are shown as
  the city (`groupTripName`).
- **Duplicates** (`allTripLabels` over ALL your solo and group trips, so a
  trip reads the same in every view; `disambiguateTripNames` does the
  work): names equal in any case each get their date (" · Dec 16": a
  group trip's `startDate`, else `createdAt`; solo trips have none and
  keep the plain name); labels still equal are numbered oldest first
  (undated solo first, then by date, a group trip with no created date
  yet last, then list order), the first unchanged, then " (2)", " (3)".
  Used on: the Itinerary cards and the open solo trip's title, the
  Save-to sheet (`SaveLandmarkButton.jsx`), the group trip page (title,
  invite, move, remove and delete text, share title, route name; it
  loads your group trips for this), what Mapr is told
  (`itinerarySummary`) and Mapr's replies (`findItinerary`'s name). Invite
  notifications (`groupTrips.js`) use `groupTripName`. Invitations and join toasts use `groupTripName`
  (the trip isn't yours yet). The editable title still edits the plain
  name (`EditableTitle` `display`).
- **Mapr lookup** (`findItinerary`): id, then the shown label, then a
  plain name (own, old stored name, or city); a plain name a solo and a
  group trip share means the solo one.
- **Open:** Switzerland's `city` is Kandersteg, so its trips say
  "Kandersteg"; change `regions.js` if the owner wants "Switzerland".
  Check both themes on a phone.
## Planner pick step: Near Me / Reviews order and numbered pages (2026-12-16, NOT verified on a phone)

- **What:** "Pick the landmarks you want to visit." (`PlanBuilder.jsx`, in
  onboarding, the Itinerary + and the Test tab) has a two-part control
  above the list: Near Me (default, nearest first from the fix) and
  Reviews (most Google reviews first, stars break a tie, the unanswered
  A to Z after; `useTopRatings` + `topLandmarksOrder`). The order is a
  pure helper, `src/lib/pickerOrder.js` (`orderPicker`, `pageSlice`,
  `pageCount`, `pageNumbers`). 20 cards a page, with Previous, numbers
  and Next under the list (replaces the infinite scroll and "Show more
  places"); a new page scrolls the list's top into view. Page 1 again on a
  new city, category, search or order. The search spans every page in the
  order shown. Picks are kept by id and `picks` keep the recommended order,
  so the trip never depends on the order shown.
- **No fix:** with location off or a fix more than 50 km from every option
  (`isNearTrip`), Near Me keeps the recommended order and a `role="status"`
  line says so ("Your location's off, so these are in my recommended
  order." / "You're not near <city>, ..."). While locating: recommended,
  no line. Lines under the control are neutral, not Mapr's ("the
  recommended order"): the banner is the screen's one Mapr line.
- **Late fix / late counts:** before you touch the list (a page, a pick, a
  search), a fix that lands late silently puts page 1 nearest first, and
  Reviews' counts landing apply too. After that the order shown is held
  (`hold` in `PlanBuilder.jsx`): nothing reshuffles and the page stays; the
  line says "Your location's on now. Tap Near Me to put the closest first."
  or "Google's review counts are in. Tap Reviews to sort by them.", and a
  tap on the order lets go. Leaving the step lets go too.
- **Signed out:** Google is never asked (`landmarkRatings.js` SIGNED_OUT),
  so Reviews keeps the recommended order and says "Sign in to sort by
  Google reviews, so these are in the recommended order." Guests
  (anonymous accounts, onboarding) send an ID token and
  `api/landmark-ratings.js` doesn't refuse them, so they get the counts. The fix is held with `useSteadyOrigin` (250 m) and rounded, so
  GPS jitter never reshuffles. Mapr's banner names what's on top for the
  order actually shown.
- **Ratings:** Google's line is now looked up per page shown (a page is one
  batch); the IntersectionObserver is gone.
- **Reviews ranks every option** (fix/picker-reviews-all, 2026-12-16): the
  50 cap (`TOP_RANK_MAX`) put Park City Food's most-reviewed place (No Name
  Saloon & Grill, #60 of 65 in the recommended order) first on page 4. The
  planner ranks up to `PICKER_RANK_MAX` (200), since 2026-12-18 in one
  batch request (`usePickerReviews`, see the item above); the Landmarks
  tab, Map sheet, Mapr and the list ratings keep 50 and 6 s. Cost: one Place Details
  (Enterprise fields: rating, userRatingCount) call per place, only once
  Reviews is tapped; ratings are never cached server-side (Google's
  terms), only in the app's memory for the session, and the pages' own
  lookups share them. A list of 130 (Park City, every category) is 130
  calls, inside the per-account burst limit (`RATINGS_LIMIT`, 300 in 10
  minutes) and the daily 800 (`ai-ratings`), but two or three long lists
  in 10 minutes can reach the burst limit: the batch then orders what it
  got and says so in plain words. Still open:
  a list over 200 (possible in Miami once its place packs load; none of
  the bundled lists is over 200) ranks its first 200
  (hand-picked first), the rest after, A to Z.
- **To verify on a phone:** the control and page buttons at the largest
  text size, light and dark, and that a page change lands at the list's
  top in onboarding (its step body scrolls) and in the Itinerary.
## Planner city tiles load fast: pinned covers (2026-12-16, NOT verified on a phone)

- **Cause:** each "Where are you going?" tile (`PlanBuilder.jsx` CityCard)
  loaded its city's most popular place's Commons photo through
  `Special:FilePath?width=1200` (a 302 and a 301, never cached, then a
  ~1280 px JPEG of 180 to 390 KB for a ~180 x 112 tile), lazily, at
  default priority, with the 260 ms wipe. `cityCover` ran again when the
  place packs loaded, which could swap the photo (a second download). On
  slow 4G the Park City tile (387 KB) hit the 12 s stall timeout and fell
  back to Google's photo.
- **Fix:** one pinned cover per city in `public/covers/<city>-<hash>.jpg`
  (480 x 320, Philly's 480 x 319, 3:2 center crop, under 40 KB, the same
  photo as before), listed with its Commons credit in
  `src/data/cityCovers.js` (`pinnedCityCover` in
  `src/lib/planBuilder.js`). Tiles load it eagerly at high priority with
  no wipe (`priority`, `reveal={false}`), never time out to Google
  (`storedOnly`: an erroring file falls to the place's Commons photo, else
  the loading tint stays), and never swap. `/covers/` is cached for a
  year, immutable (`vercel.json`); onboarding (`preloadOnboardingChunks`)
  and the planner preload the six as they open. The Itinerary warms the
  lazy planner chunk as it mounts (`warmLazy`): before, every page load's
  first + showed the skeleton and React held it for at least 300 ms, so
  the tiles appeared together ~0.3 s (in the timing harness ~0.8 s) after
  the tap even with every cover cached; now ~90 ms. JPEG, not WebP: no
  WebP encoder on the build Mac (`sips` reads WebP only); a WebP set would
  be smaller.
- **Left:** check on a phone (light and dark) that the tiles paint at
  once on a repeat visit. A new listed city needs its own cover
  (`cityCovers.test.js` fails without one).
## First itinerary celebration, +100, and the 100-point share reward (2026-12-16, NOT verified on a phone)

- **What:** after "Start Your Visit" on the first trip planned in
  onboarding, a full-screen celebration (`src/components/FirstItineraryCelebration.jsx`,
  words in `firstItineraryCopy.js`): "Congratulations on making your
  first itinerary", "+100 points", Mapr's share push, "Share my trip"
  (`src/lib/share.js` with `referralLink(username)`; a guest shares the
  app's link) and "Not now". A big animation by owner exception
  (`docs/design-language.md`, Motion); Reduce Motion fades the end state
  in over 150 ms. A tap on a button before the buttons have faded in
  (400 ms) only skips the animation.
- **Points (server):** `api/first-itinerary-bonus.js` (`api/_lib/firstItineraryBonus.js`)
  pays +100 once per account. It needs an Auth account made from launch
  on (2026-12-16 00:00 Eastern; older accounts rerunning onboarding, or a
  hand-written trip, get `not-eligible`, no ledger), a saved trip
  (`users/{uid}.onboardingProgress.trip`, or `firstItineraryTrip` kept
  after onboarding ended) of 1 to 50 stops with sane string ids, and
  creates `first_itinerary_bonuses/{uid}` in the paying transaction
  (second or concurrent call: `already`). A guest's ledger is
  `held: true` and `api/release-guest-payouts.js` pays it once after
  sign-up. Firestore rules: owner read, no client write; rules-test cases
  added, not run here (needs the emulator). The ledger is in
  `api/_lib/ownedData.js` (wiped and exported).
- **When it shows (Onboarding.jsx):** only when the claim (sent once the
  trip's save lands) answers paid or held within 1.5 s of "Start Your
  Visit", and once. Without a last word (paid, held, already,
  not-eligible) the next entry asks again. Finishing waits for the ask
  (8 s fetch timeout); still unanswered, `endOnboardingFlow` keeps the
  stop ids in `users/{uid}.firstItineraryTrip`, a device marker is set,
  and the next app start asks again and then drops it
  (`retryPendingFirstItineraryBonus`, AuthContext; after 3 'no-trip'
  answers it gives up). The server drops `firstItineraryTrip` in the bonus
  transaction on every last word. firestore.rules allow it only as
  `{ stops: [{ id }] }` (1 to 10 stops, ids 1 to 200 characters; 10 keeps the profile rule under the 1,000-expression limit) or removed.
  The Test tab's lab shows it once a run and awards nothing.
- **Referrals:** the referrer now gets 100 per friend (`REFERRER_BONUS_POINTS`,
  server and client); the friend keeps 50 (`REFERRED_BONUS_POINTS`). New:
  only a genuinely new account pays (`old-account` when its Auth creation
  time is more than 10 minutes before `referrals/{uid}.createdAt`, or
  unknown), so a guest who existed before opening a share link and signs
  up later doesn't pay the sharer. A self-referral pays nothing (`self`).
  The app records a referral only for a new account: a new sign-up, a new
  guest (`startGuest`), or a guest linking; never a Google or Apple
  sign-in into an account that existed. Friends still a guest are left
  out of the invite card's "joined" count (now the server's, from
  `api/referral-claim`; no count line when it's unknown), of that route's
  50-per-call cap, and of the admin referral coefficient
  (`api/_lib/statsData.js`, by Auth lookup). The route's work is bounded:
  paid referrals are only counted, and only the newest 100 unpaid ones are
  looked up (new composite index on referrals: referrerUid,
  referrerClaimed, createdAt desc; until it's built the route falls back
  to the same bound in id order).
- **Left to do:** check on a phone in light and dark mode (the burst, the
  headline spring, Reduce Motion), and run `npm run test:rules`.
## Your First Trip: big map, full screen maps, start gate, summary cards (2026-12-16, NOT verified on a phone)

- **Map layout (final pass):** on Your First Trip the map comes right
  after the title, then the start field and its two buttons, then the
  summary line, Mapr's line and the stops (the Itinerary's planner keeps
  its order). Height: `max(280px, --oo-avail-h - 184px)`, about 61% of the
  screen as it opens at 390x844 (512px) and 375x667 (404px), with Start
  Your Visit in view (estimated from the CSS, not measured). The "Bayside"
  report was real: LocationAutocomplete takes the top suggestion when the
  field loses focus (`how: 'blur'`); Your First Trip now ignores that pick
  (tap or Enter only). The grey map after a start: not reproduced; likely
  the zoom to the start running while the keyboard resized the box, so
  PlanMap now calls `invalidateSize` before that zoom and the tap-a-stop
  fly, and on `visualViewport` resize. Recheck on a phone.
- **Map (item 6):** in onboarding the plan step scrolls (the pick step's
  pattern: `.oof-plan .pb[data-step='plan']` is `--oo-avail-h` tall and its
  body scrolls). The fit-to-screen net is switched off for it and for the
  summary (`NO_FIT_STEPS` in `OfficialOnboardingFlow.jsx`, FitStep's
  `enabled`; the box carries `data-fit-off`), since measuring still zoomed
  the route step to 0.783 at 390x844. The map is `58dvh`,
  280px at least: 489px of 844 (58%) on a 390x844 phone. The Itinerary's
  + planner keeps its 260px map. Scroll trap: on a coarse pointer the
  plan's map moves with two fingers while it's in the page and one finger
  scrolls the page (Leaflet dragging off, `touch-action: pan-x pan-y`); a
  one-finger drag on it shows "Use two fingers to move the map" for 1.5 s.
  Full screen turns one-finger dragging back on. Chosen over "keep
  dragging" because the map is most of the screen and the strip outside it
  is too thin to scroll by. Each stop row is a button that flies the map
  to it (`focusStop`, `FocusStop` in `PlanMap.jsx`, 0.4 s, instant with
  Reduce Motion) and counts as a pan of yours, so auto-fit never fights
  it; #1038's start zoom still works.
- **Start gate:** "Start Your Visit" is `aria-disabled` until a starting
  point is given: a suggestion picked in "Where are you starting from?"
  (always shown on Your First Trip, no 4 s location grace there), "Use My
  Current Location" (shown only with a fix near the trip), or "Start at my
  first stop" (always, so no location plus a failed address search never
  strands anyone; the field reads "Starting point: <name>"). Typed but not
  picked: the reason reads "Pick an address from the list to start your
  visit." The reason sits under the button (`ForwardReason`), a tap goes to the field. Your First
  Trip only (modes onboarding and lab, `firstTrip` in `PlanBuilder.jsx`),
  as are the two-finger map and the 58dvh map: the Itinerary's + planner
  (mode 'itinerary') keeps no gate, its 4 s location grace and one-finger
  dragging. Full screen and tap-a-stop-to-zoom are on every host.
  "Use My Current Location" follows the Itinerary's rule
  (`lib/startSource.js`): it orders the stops but is never a numbered stop
  and the map doesn't zoom to it.
- **Full screen (item 7):** `src/components/FullScreenMap.jsx` on PlanMap
  (Your First Trip, the Itinerary's +, the Test tab) and the Itinerary's
  map. The map's DOM node moves to `<body>` (same Leaflet map, no
  remount), so no transformed screen or fit zoom traps it; no addition to
  `motion-focus.css` was needed since the overlay never sits inside
  `.app-main`. Opening fits every pin and the start; closing restores the
  map view, page and step-body scroll, and focus. Escape is caught first
  (capture), so it doesn't also close the Test tab's full screen. It's a
  modal: every other child of `<body>` gets `inert` and `aria-hidden` while
  it's open (restored after), and Tab and Shift-Tab cycle Exit and the
  map's controls. Also on onboarding's first check-in map
  (`OnboardingFirstStopMap.jsx`, its numbered stops and you). Not on the
  Map tab (already full screen) or `RouteMap.jsx` (the pitch screens and
  the Test tab intro): that map is deliberately still (no pan, no zoom,
  `STILL` options) so a swipe moves between the pitch screens, and it's a
  picture of a sample route, not your trip.
- **Summary (item 8):** the Commit step's stops are square cards
  (`.oof-cards`, `aspect-ratio: 1`): the photo (LandmarkThumb, tinted while
  loading or missing) fills the top 60% with the number top-left, the name
  (2 lines) and time and length under it inside the square; 2 columns, 1 at
  `html.text-zoomed` (where the card may grow taller and nothing clamps) or
  past 9.5rem a column. The start is card 1, "Starting point", on a
  tinted pin tile. Where the flow is full screen the step's body scrolls
  above Next, so the cards are never zoomed down.
- **Open:** check on a real iPhone, light and dark, at 390x844 and
  320x568: the two-finger map and its hint, full screen under the notch
  and the home indicator, scroll position after Exit, the summary cards
  with 12 stops. No screenshots were taken here.

## Onboarding holds still: GPS drift, offline, forward buttons (2026-12-16, NOT verified on a phone)

- **Cause:** near a landmark the fix drifts 15 to 40 m a second and its
  accuracy comes and goes. "At the place" was a hard cut (`isNearEnough`),
  so the check-in block mounted and unmounted, Mapr's line flipped, the
  first-stop map re-framed on every fix, and its pins, blue dot and route
  were drawn again each render (new icon objects). The fit-to-screen net
  (`useFitToScreen.js`) re-zoomed on every text or DOM change and sent a
  pretend window resize that asked it to measure again. Offline, a map's
  file failing to download (React `lazy`) unmounted the whole flow.
- **Fix:** `src/lib/steadyPresence.js` holds "at the place" steady: arrive
  inside the radius with a usable fix; leave only after a clear move away
  (radius + 20 m, or accuracy + 25 m) lasting 3 s. The check-in slot
  (`TripCheckinStep.jsx`) is always there with its height kept; Check In
  stays in place, off, with the reason under it. Mapr's line no longer
  changes ("You're at ..." is the slot's line). The route is asked again
  only after 250 m (`useSteadyOrigin`), as is the plan's origin
  (`PlanBuilder.jsx`). Maps (`OnboardingFirstStopMap.jsx`, `PlanMap.jsx`)
  frame once per step and when the stops change, never on a fix; icons,
  points and lines are kept. `useFitToScreen` locks the zoom after 600 ms
  or once pictures settle; after that only the window, orientation, text
  size, the room under the step or a new (sub-)step re-fits, and a step
  that outgrew its room only steps down. Maps re-read their box on
  `FIT_ZOOM_EVENT`, not a window resize. Lazy pieces load through
  `src/lib/retryChunk.js` (3 tries, growing wait), are preloaded as
  onboarding opens (`onboardingChunks.js`), and a failure shows "Try
  again" in place (`LoadPiece.jsx`). Hometown Finish with no connection
  queues the save and says "No connection. We'll save this once you're
  back online. Keep the app open until then." (Firestore's queue is in
  memory only, `firebase.js`.) Disabled forward buttons say why beside
  them (`ForwardReason.jsx`): planner Next, hometown Finish, Send code,
  Verify, Check In (its line gives CheckInButton's own block reason when
  it has one), and the busy sign-up, reminder and plans buttons. The first
  fix arriving after the map framed without you re-frames it once.
- **Onboarding only:** the flow passes `steady` to `TripCheckinStep`,
  `PlanBuilder` and the first-stop map; reason lines on the shared forms
  (`PhoneVerifyScreen`, `SignInForm`, `HomeAsk`) show only with Go Back.
  The Itinerary's planner and + check-in, Profile and the Test tab's other
  labs behave as before.
- **Open:** check on a real iPhone, light and dark: standing near a
  landmark (drift), location denied, Airplane Mode after the first step.
  Screens at 390x844 and 320x568 were not screenshotted here: check that
  no overlay or the safe area covers any forward button, and that the new
  reason lines fit without the zoom dropping.
## Park City: a correct, credited photo or no place (2026-12-16, NOT verified live)

- **What:** owner decision: every Park City place shows a correct, credited
  photo, or it is deleted. Six got stored photos: Ski Beach and Jordanelle
  State Park, Hailstone (Commons), McConkey's Bowl, Blueslip Bowl and Tycoon
  (Flickr, CC BY / CC BY-SA), Homerun (Unsplash). 22 were deleted: lifts
  Bonanza Express, McConkey's Express, Pioneer, Tommyknocker Carpet, Hot
  Shot Carpet, Canyons Village Skyway; runs Bonanza, Shortline, Flat Iron,
  Jonesy's, Muckers, Powder Monkey, Mid-Mountain Meadows, Black Forest,
  Belmont; Mountain Village Plaza & Eagle Statue, Flying Eagle Zipline,
  Canyons Village Forum, Build-A-Bear Workshop (Canyons Village), Snowglobe
  Stroll, A Pantheon of Muses, Deer Valley East Village. Park City has 130
  places. `src/data/parkcityPhotos.test.js` fails for any Park City place
  with no credited stored photo, no production-verified Google photo
  (`src/data/parkcityGooglePhotos.json`) and no lift that has one
  (docs/photos.md, "Park City: a correct, credited photo or no place").
- **Owner to confirm:** Homerun's photo is an Unsplash License photo of the
  trail sign, a manager decision pending the owner (docs/photos.md,
  "Exception"). If vetoed, delete Homerun the same way.
- **Jordanelle State Park, Hailstone:** the 2026-12-14 audit had passed over
  its Commons photo because the file name doesn't say "Jordanelle State
  Park, Hailstone" in order; its description names the Hailstone Recreation
  Area of Jordanelle State Park, and it is now stored.
- **The ski guide still names the deleted runs and lifts:** Mapr answers
  from the guide text (`api/_lib/parkCityGuide.js`, unchanged), and guide
  facts on the remaining places still mention them ("ride Bonanza
  Express"), which stays true on the mountain. The five-run plans' steps on
  deleted runs are no longer on a catalog place.
- **Not checked:** the six new photos and their credits on a phone, light
  and dark.

## City guides under each trip on the Itinerary tab (2026-12-16, NOT verified on a phone)

- **What:** a trip in a city with PDF guides (today Park City) shows a
  small "Park City guides" label and two big full-width buttons,
  "Download City Guide" and "Download Ski Guide", under its card in My
  Itineraries (solo and group trips), inside the open trip above Members,
  and under an open group trip's name (`GroupTrip.jsx`)
  (`src/components/CityGuides.jsx`). Labels break between words only; with
  larger text the "PDF" tag goes and the button grows taller. A city without guides shows
  nothing. Solo cards: the section sits under the swipe row, not in it.
- **One list:** `src/data/cityGuides.js` (`guidesFor(regionId)`, `[]` when
  none). `api/_lib/cityGuides.js` builds Mapr's list from it;
  `api/_lib/cityGuides.test.js` checks they match and that each PDF is in
  `public/guides/`. Busy and error states are shared with Mapr's buttons
  (`src/lib/useGuideDownload.js`).
- **Check on a real iPhone, light and dark, at the largest text size:**
  the buttons wrap cleanly, the share sheet opens with the PDF, and a
  swipe on a Park City card still deletes only the card.

## Mapr recommends the Park City guides once (2026-12-15, NOT verified on a phone)

- **What:** the first Park City question gets Mapr's full answer, then one
  line offering the City Guide and Ski Guide PDFs, with download buttons
  under that reply only (`api/_lib/cityGuides.js`,
  `src/components/MaprGuideDownloads.jsx`, `src/lib/guideDownload.js`).
  Once per city: `guideRecommended.<cityId>` in users/{uid}/private/main
  (a transaction), or `lh.guidesShown` on a device with no account. Only
  for an app that sends the `guideDownloads` cap, never for a group.
- **Rules:** `firestore.rules` now allows `guideRecommended` on the private
  doc. It must be live before the server writes the flag, or the owner's
  next private write (push tokens, alerts) is refused; merging deploys
  both together. `scripts/rules-test.mjs` has a check, not run locally.
- **Check on a real iPhone, light and dark:** the share sheet with the PDF
  (Save to Files, Books), the 44 pt buttons, and the error line with no
  connection. The bundled `/guides/*.pdf` is read first, then the full URL
  natively.
- **Replays:** Plan Your Trip's "show that plan again" repeats that same
  reply, line and buttons included (its cache keeps `guide`).
- **Another city's guide:** add the PDF to `public/guides/` and the city
  to `CITY_GUIDES` in `src/data/cityGuides.js` (Mapr's list in
  `api/_lib/cityGuides.js` is built from it, with its line made from the
  titles). The Itinerary buttons follow by themselves; Mapr's offer also
  needs `guideCityOf` taught to spot the city.

## Photos: quota contention fix (2026-12-15, NOT verified live)

- **What:** `docs/photos.md` "Blank tiles" item 6. The daily-quota check
  no longer runs one transaction per request (since 2026-12-18 requests
  arriving together share one; "AI and Google spend caps" above) and fails
  open for `google-photos` and `ai-ratings`; the app pauses photos only for a real cap, for 10 minutes,
  and retries anything else per request.
- **Check after deploy:** re-run the production burst test (8 and 40 at
  once from one caller) against `/api/place-photo`; expect no 429s, and no
  `usage_quota_error` lines under normal load in Vercel Logs.
- **Not done, needs a decision:** keeping Google photo URLs on the device
  between visits. Google Maps Platform terms (docs/photos.md) don't allow
  storing photoUris, and `placePhoto.persist.test.js` enforces it; the
  in-memory cache stays at 2 h. A compliant option would be our own stored
  photo (Commons, community) for more places.
- **Other scopes still fail closed** on a Firestore outage (AI routes,
  account export, the Google search routes). Widen `failOpen` only by
  decision.
## Itinerary start is stop 1 everywhere (2026-12-15, NOT verified on a phone)

- **Done:** on an Itinerary, the start you entered is row 1, pin 1, the
  point the visit order runs from, and the origin of Start trip on the Map
  (`directionsFrom`), the Map's route editor ("Get directions": a fixed row
  1 and pin 1, `tripRoute.start`, never saved as a stop) and the "All stops
  in Google Maps" link. Every number comes from one `orderedStops` result.
  Picking a start (a point, not keystrokes) clears only the planned entry
  (a start, or `null` for planned with none) of the city it's in
  (TripContext `updateTrip`); other cities keep theirs. A typed address is
  stop 1 with no pin while it's looked up.
- **Kept on purpose:** the 80 km check (`START_ON_MAP_KM`). A home address
  or a start in another city stays off the trip.
## Sorts that actually sort (2026-12-15, branch fix/sorts-actually-sort)

The owner's 2026-12-15 rule replaced 2026-11-11's "50 nearest, most reviewed
first": every sort and filter must visibly change the order or the set.
Near Me is pure nearest first, no sort is A to Z, Popular re-sorts when a
late Google answer lands, and Mapr chat's Closest and Top rated cards now
reorder (Closest from GPS or the trip start; Top rated by Google stars).

- **Signed-out Popular still can't rank (owner's call):**
  `api/landmark-ratings.js` answers 401 signed out, so there are no Google
  numbers to sort by, and the app's own ratings are ruled out (owner,
  2026-11-08: Google only). The list says "Sign in to rank by Google
  reviews. Showing A to Z for now." Making it rank signed out needs either a
  signed-out ratings path (cost and abuse limits) or a different signal.
- **For Me (Test tab only):** still re-sorts its first 50 by review count
  (the 2026-11-11 behavior). Decide whether it keeps that.
- **Not checked on a phone:** the bolder selected sort segment and the dark
  hairline (`new-ui-live.css`) need a light and dark screenshot.

## UI feel follow-ups (2026-12-15, PRs #1017-#1025, NOT verified on a phone)

- **Check on a real iPhone:** none of the feel is verified by feel. Check
  the sheet drag and rubber band, the card to page morph in WKWebView, the
  Lightbox flight, pulses and their haptic pairing, the mask reveal, the
  stage dim and recede, the icon crossfade, and the 200 ms hero wait.
- **Quick Rate:** on the phone a permission refusal retries for about 13 s
  before it queues (existing `submitReview` behavior), and the pill stays
  pending that whole time. Consider treating permission-denied as an
  immediate refusal.
- **Ratings drafts (low):** a successful save clears the stored draft even
  if a second form stored a newer edit meanwhile (pre-existing on main). An
  edit that's reverted during an in-flight save can come back as a restored
  draft if that save fails.
- **Select All zoom:** it takes about 1.4 s with the owner's springs.
  Getting it to about 0.8 s needs shorter springs (owner's call).
- **Picked for you sheet:** its shrink snaps, since a slide-down would show
  the map under it.
- **Back navigation:** keeps the plain fade (no reverse morph) because the
  list's scroll restores after paint.
- **Morph warming:** the card to page morph's first-open warming uses
  React.lazy internals (`_init`/`_payload`) in a try/catch. Recheck it on
  React upgrades.
- **Onboarding rate step:** `OnboardingRateStep` isn't imported anywhere, so
  its pulse doesn't show.
- **Itinerary confirms:** delete itinerary and remove stop are still
  centered dialogs. They could become glass sheets.
- **Small tap targets, on purpose:** photo credit links on the photo and map
  pins. Pre-existing `.btn-sm` overlays overlap by up to 2 px in rows with
  gaps under 12 px.
- **User-location dot:** keeps its infinite pulse, since it's a live
  indicator. It stops under Reduce Motion.

## APP_HELP disagrees with itself on ratings and streaks (2026-12-15)

- **What:** `api/_lib/appHelp.js` says two different things. The "Rating"
  entry says a rating made without a check-in "does not count as a visit:
  not for check-in counts, streaks, the leaderboard, cities". The "Solo
  Streak" entry says ratings from "the check-in sheet or Rate a Landmark"
  count toward the day's 3 engagements. Found while writing the Help
  screen's answers (`src/screens/helpFaq.js`).
- **Left as is:** APP_HELP's rule text wasn't changed. The Help screen's
  ratings answer only says a rating without a check-in doesn't count for
  check-ins, cities or the leaderboard, and says nothing about streaks.
- **To do:** check which is true in the streak code
  (`src/lib/soloStreaks.js`, `api/_lib/closeSoloStreakDay.js`), fix the
  wrong APP_HELP line, and add streaks to the Help ratings answer if it
  applies.
## Tab bar pill: stretch then snap (2026-12-15, NOT verified on a phone)

- **What:** the bottom tab bar's active highlight is one pill
  (`.bottom-nav-pill` in `.bottom-nav-track`) that springs to the tapped
  tab, stretching toward it on the way and snapping back as it lands
  (`src/lib/useSlidingPill.js`, shared with the New UI lab). The owner's
  exception to "no overshoot" is written in `docs/design-language.md` §8.
- **Left to do:** check it on an iPhone in light and dark mode, with
  reduced motion on, and with a pinch-zoomed page. Item 22 (a press
  "bend" on the same bar) builds on `.bottom-nav-track`.
## Sign in with Apple, built and off (2026-12-15)

- **What:** Sign in with Apple through Firebase Auth, next to the existing
  options. `signInWithApple()` in `src/lib/AuthContext.jsx`: in the iPhone app
  Apple's own sheet through `@capacitor-firebase/authentication`
  (`signInWithApple({ skipNativeAuth: true })`), whose ID token and raw nonce
  sign in through the JS SDK (`OAuthProvider('apple.com').credential` then
  `signInWithCredential`); on the web the Apple popup (scopes email, name). A
  guest is linked instead (uid and progress carry over); an Apple ID that
  already has an account signs into it, like Google. Delete Account
  reauthenticates an Apple account with Apple (the sheet natively, the popup
  on the web). Errors get their own copy (`apple/cancelled`,
  `apple/popup-blocked`, `apple/not-configured` in `src/lib/authErrors.js`).
  The button (`SignInForm.jsx`, `.apple-signin-btn` in `theme.css`) follows
  Apple's rules: black in light mode, white in dark, the Apple logo, "Sign in
  with Apple" / "Continue with Apple", above Google.
- **Switch:** `SIGN_IN_WITH_APPLE = false` in `src/lib/featureFlags.js` (on the
  Test tab's Planner launch list). Off, the form renders exactly as before
  (`SignInForm.test.jsx` snapshots, recorded before the button existed), and
  Google, email, phone and guest sign-in are untouched.
- **Why off:** the Apple provider isn't enabled in Firebase and the Apple
  Developer side isn't set up, so the button would only fail.
- **Not changed yet, on purpose:** `capacitor.config.json` (providers still
  `["phone"]`) and `ios/App/App/App.entitlements`. Adding the entitlement
  before the "LH" profile has it gets it stripped (or the export fails) in the
  nightly build.
- **`APP_HELP` not updated:** `api/_lib/appHelp.js` doesn't mention Apple, so
  Mapr doesn't advertise a button nobody can see. Add it when the switch goes
  on.
- **Owner steps, Apple Developer** (https://developer.apple.com/account >
  Certificates, IDs & Profiles):
  1. **Identifiers** > App IDs > `com.landmarkhunters.app` > tick **Sign in
     with Apple** (Enable as a primary App ID) > Save.
  2. **Profiles** > the "LH" App Store profile > Edit > Generate (it now
     carries Sign in with Apple) > Download. Base64 it
     (`base64 -i LH.mobileprovision | pbcopy`) and update the GitHub secret
     `IOS_APPSTORE_PROFILE`.
  3. **Identifiers** > + > **Services IDs** > identifier
     `com.landmarkhunters.web` (description "Landmark Hunters web") >
     Register. Open it, tick **Sign in with Apple** > Configure: primary App
     ID `com.landmarkhunters.app`; Domains `landmarkhunters.com` and the
     Firebase auth domain (the value of `VITE_FIREBASE_AUTH_DOMAIN`, e.g.
     `<project-id>.firebaseapp.com`); Return URL
     `https://<firebase-auth-domain>/__/auth/handler` (Firebase shows the
     exact URL on its Apple provider page) > Save.
  4. **Keys** > + > name "Landmark Hunters Sign in with Apple" > tick **Sign in
     with Apple** > Configure > primary App ID `com.landmarkhunters.app` >
     Register. **Download the `.p8` now (once only)** and note the **Key ID**.
- **Owner steps, Firebase Console:** Authentication > Sign-in method > Add new
  provider > **Apple** > Enable. Services ID `com.landmarkhunters.web`; under
  OAuth code flow configuration: Apple Team ID `BXX99G4L3M`, the Key ID, and
  the `.p8` private key. Save. (Settings > User account linking stays "one
  account per email"; an Apple email that matches an email or Google account
  shows "An account already uses that email".)
- **Then turn it on (one PR):**
  1. `export const SIGN_IN_WITH_APPLE = true;` in `src/lib/featureFlags.js`,
     and remove the "Sign in with Apple" entry from `src/screens/plannerList.js`
     (`plannerList.test.js` fails until you do). Flip the "the switch is off
     in the code" case in `SignInForm.test.jsx`.
  2. `capacitor.config.json`: `"providers": ["phone", "apple.com"]` under
     `FirebaseAuthentication`, then `npx cap sync ios`. The SPM `"Lite"`
     trait is fine: it only drops the Google and Facebook SDKs; the plugin's
     Apple handler (`AppleAuthProviderHandler.swift`) uses Apple's own
     AuthenticationServices and is built with every trait. Check it is still
     so in the installed plugin version's `Package.swift`.
  3. `ios/App/App/App.entitlements`: add
     `<key>com.apple.developer.applesignin</key><array><string>Default</string></array>`.
  4. `.github/workflows/nightly-testflight.yml`, "Match the entitlements to
     the App Store profile": add `com.apple.developer.applesignin` to the
     `for KEY in ...` list, and an export check like the Push one
     (`grep -q com.apple.developer.applesignin`).
  5. Add Sign in with Apple to `APP_HELP` (`api/_lib/appHelp.js`).
  6. Test on a real iPhone (TestFlight) and on the web in light and dark
     mode: new account, existing account, a guest linking, a guest whose Apple
     ID is already an account, and Delete Account for an Apple account.
- **Not checked:** nothing live (the provider isn't on). Unit tests only.

## Sign in with Apple, ready to switch on (2026-12-31)

Follows "Sign in with Apple, built and off" above. The code, the entitlement
and the plugin config are now in, so turning it on is the console steps below
plus the switch. `SIGN_IN_WITH_APPLE` stays `false`.

- **Done in code (2026-12-31):**
  - `ios/App/App/App.entitlements` has `com.apple.developer.applesignin`
    (`Default`). The nightly ("Match the entitlements to the App Store
    profile") now checks it like Push and data protection: while the "LH"
    profile lacks it, the build drops it with a warning and keeps shipping.
    Checked by running that loop against a profile without the key (dropped,
    the rest kept, plist valid) and with it (kept).
  - `capacitor.config.json`: `FirebaseAuthentication` providers are
    `["phone", "apple.com"]` (`npx cap sync ios` copies it in). The plugin's
    Apple handler is built under the `Lite` trait (checked in the installed
    plugin's `Package.swift`: only Google and Facebook are trait-gated).
  - Native sign-in: the plugin makes a random nonce per request and sends
    Apple its SHA-256; the ID token and raw nonce sign in (or link a guest,
    so the uid and progress carry over) through the JS SDK. A guest whose
    Apple ID is already an account signs into it, like Google.
  - Delete Account for an Apple account: reauth with Apple, the data wipe,
    then the Apple tokens are revoked before `deleteUser`
    (`src/lib/appleTokenRevoke.js`, App Review Guideline 5.1.1(v)). Web: the
    popup's access token through `revokeAccessToken`. iPhone app: the sheet's
    authorization code to Identity Toolkit `accounts:revokeToken` (tokenType
    `CODE`, the call the Firebase iOS SDK makes). Best effort: a failed
    revoke never stops the deletion.
  - Google in the iPhone app (rule in `SignInForm.jsx`): hidden by default,
    and shown only when Sign in with Apple is live AND a native Google
    sign-in exists (`NATIVE_GOOGLE_SIGN_IN`, false: the popup can't open in
    the web view and the `Lite` trait leaves the Google SDK out). Turning
    Apple on does not bring Google to the app.
- **Owner steps, Apple Developer** (https://developer.apple.com/account >
  Certificates, IDs & Profiles), team `BXX99G4L3M`:
  1. **Identifiers** > App IDs > `com.landmarkhunters.app` > Capabilities >
     tick **Sign in with Apple** > Edit > "Enable as a primary App ID" >
     Save > Confirm.
  2. **Profiles** > the "LH" App Store profile > Edit > Save/Generate (Apple
     marks it Invalid after step 1 until it's regenerated) > Download. Then
     `base64 -i LH.mobileprovision | pbcopy` and paste it into the GitHub
     secret `IOS_APPSTORE_PROFILE`. The next nightly log says "LH profile
     includes com.apple.developer.applesignin".
  3. **Identifiers** > + > **Services IDs** > Continue > description
     "Landmark Hunters web", identifier `com.landmarkhunters.web` > Register.
     Open it > tick **Sign in with Apple** > Configure > Primary App ID
     `com.landmarkhunters.app`; Domains: `landmarkhunters.com` and the
     Firebase auth domain (the value of `VITE_FIREBASE_AUTH_DOMAIN`);
     Return URLs: `https://<that auth domain>/__/auth/handler` (copy the
     exact URL from Firebase's Apple provider page) > Next > Done >
     Continue > Save. (Web sign-in only; the iPhone app uses the App ID.)
  4. **Keys** > + > name "Landmark Hunters Sign in with Apple" > tick **Sign
     in with Apple** > Configure > Primary App ID `com.landmarkhunters.app` >
     Save > Continue > Register. **Download the `.p8` (only once)** and note
     the **Key ID**. Keep the file out of the repo.
  5. **Services** > Sign in with Apple for Email Communication > Configure >
     + > add the Firebase sender (`noreply@<that auth domain>`) and any
     domain the app sends mail from, so password-reset and other mail
     reaches "Hide My Email" relay addresses.
- **Owner steps, Firebase Console** (Authentication > Sign-in method):
  1. Add new provider > **Apple** > Enable.
  2. Services ID: `com.landmarkhunters.web`.
  3. OAuth code flow configuration: Apple Team ID `BXX99G4L3M`, the Key ID
     from step 4, and the contents of the `.p8` private key > Save. This is
     also what lets Firebase revoke Apple tokens on Delete Account.
  4. Authentication > Settings > Authorized domains: confirm
     `landmarkhunters.com` is listed.
- **Then turn it on (one PR):** `SIGN_IN_WITH_APPLE = true` in
  `src/lib/featureFlags.js`; remove its entry from `src/screens/plannerList.js`;
  flip "the switch is off in the code" in `SignInForm.test.jsx`; add Sign in
  with Apple to `APP_HELP` (`api/_lib/appHelp.js`); optionally add an export
  check for `com.apple.developer.applesignin` in the nightly's Export step
  like the Push one. Then test on a real iPhone (TestFlight) and the web,
  light and dark: new account, existing account, guest linking, a guest
  whose Apple ID is already an account, Delete Account (and that the app
  leaves Settings > Apple ID > Sign in with Apple).
- **Not checked:** nothing live (the provider isn't on). Unit tests and the
  entitlement loop run locally only.

## Tab bar press bend (2026-12-15, NOT verified on a phone)

- **What:** pressing a tab bends the bar's background surface
  (`.bottom-nav-surface`, behind `.bottom-nav-track`) toward the finger and
  springs it back on release (`src/lib/useBarBend.js`); the tabs never
  move. The bar's background, hairline and shadow moved from the nav to
  that surface. Owner's exception written in `docs/design-language.md` §8.
- **Left to do:** on an iPhone, check that the bar looks the same at rest
  in light and dark mode, that taps never miss, that a drag starting on the
  bar still scrolls the page, and that it is off with reduced motion and
  behaves with a pinch-zoomed page.
## iPhone Spotlight (2026-12-15, item 19, NOT verified on a phone)

- **What shipped:** `ios/App/App/SpotlightPlugin.swift` (local plugin `Spotlight`,
  registered in `MainViewController.swift`; methods `index`, `removeDomain`,
  `removeAll`) puts items in `CSSearchableIndex` under the domains `screen`,
  `landmark`, `itinerary` and `favorite`. Each item's uniqueIdentifier is
  `<domain>|<landmarkhunters:// url>`; `SceneDelegate.swift` opens that url
  through `ApplicationDelegateProxy` when a result is tapped (warm start, and
  cold start once `capacitorViewDidAppear` fires plus 0.3 s), so JS
  `appUrlOpen` routes it (`installNativeDeepLinks`). Other user activities
  still go to `SceneDelegateProxy`. No new entitlements.
- **JS:** `src/lib/spotlight.js` builds the items (key screens always; the
  browsed city's catalog, else the nearest city by GPS, first 200 in catalog
  order; signed in with a real account, not a guest: own itineraries and
  favorites) and syncs only domains whose hash in localStorage
  (`lh-spotlight.<domain>`) changed. `src/lib/useSpotlightSync.js` (mounted as
  `SpotlightSync` in `App.jsx`) runs it 2 s after the last change. Sign-out
  (`signOutUser`) removes `itinerary` and `favorite`; account deletion calls
  `removeAll`. Screen links: `landmarkhunters://map|landmarks|mapr|itinerary|
  favorites|profile|settings|help` (`SCREEN_ROUTES` in `deepLinks.js`,
  scheme only; Help opens Mapr like Settings' Help row). A parallel branch
  (feat/icon-shortcuts-2) adds `mapr`, `itinerary` and `plan` to
  `parseAppLink` too: the same names, so merging keeps one of each.
- **Itinerary results** link to `landmarkhunters://itinerary?city=<id>`,
  which `parseAppLink` routes to `/itinerary?city=<id>`; `Itinerary.jsx` then
  switches to the itineraries section and opens that city (if you have an
  itinerary there; otherwise the overview).
- **Not built:** group trips aren't indexed.
- **Not checked:** a phone or simulator (search, tap warm and cold, sign-out
  removal). Only a simulator compile check was run.
## Share image and Stories (2026-12-15, direct Stories NOT on yet)

- **What shipped (item 20):** a "Share image" button on the Trip Recap card
  (`TripRecapCard.jsx`), the "Checked in!" panel (`CheckInReview.jsx`),
  Profile and My Explorer Profile (`profile/ShareProfileImageButton.jsx`).
  `src/lib/shareImage.js` draws a 1080 x 1920 PNG on a canvas (the place's
  own stored photo with its "Photo: <author>, <license>" credit drawn on
  it, else a dark gradient card; white text, logo, wordmark);
  `ShareImageSheet.jsx` previews it; `src/lib/shareStories.js` `shareImage`
  sends it (iPhone: a cache file through `@capacitor/share`, deleted after;
  web: Web Share with the file, else a download plus `shareLink`).
- **Which photos (decision, 2026-12-15):** only a place's stored photo
  (`images[0]`, Wikimedia Commons and the like) whose author and license are
  on file (`IMAGE_CREDITS` or the place's `imageCredits`), credited on the
  image. Never a Google Places photo (Google Maps Platform terms don't allow
  sending Places content out of the app) and never a community photo; those
  places, and stored photos with no credit on file, get the gradient card.
- **Photo CORS:** the image only uses a photo that loads with
  `crossOrigin='anonymous'`; anything else gives the gradient card.
  Commons' Special:FilePath redirect has no CORS header, so
  `src/lib/commonsUpload.js` builds the direct upload.wikimedia.org URLs
  (MD5 path; 1920px then 1280px thumbnails, then the original; SVGs as PNG
  thumbnails) and FilePath is tried last. Only Wikimedia's standard widths
  are served (1080px answers 400). Checked live 2026-12-15 with Crandon Park:
  the thumbnail loads with `access-control-allow-origin: *` and the trip
  image draws the photo and its credit.
- **Direct Stories buttons: owner steps.** Built but off
  (`STORIES_DIRECT = false` in `src/lib/featureFlags.js`; on the Test tab's
  Planner launch list). The native half is in the build:
  `ios/App/App/StoriesSharePlugin.swift` (JS name `StoriesShare`, registered
  in `MainViewController.swift`) and `LSApplicationQueriesSchemes`
  (`instagram-stories`, `facebook-stories`) in Info.plist. To turn it on:
  1. developers.facebook.com > My Apps > Create App (type: Business or
     Consumer, any name, e.g. "Landmark Hunters"). No review is needed just
     to share to Stories.
  2. Copy the app's **App ID** (App settings > Basic).
  3. In the app settings, add the iOS platform with bundle ID
     `com.landmarkhunters.app`.
  4. Set `META_APP_ID = '<the App ID>'` and `STORIES_DIRECT = true` in
     `src/lib/featureFlags.js`, and take the "Share to Instagram Stories and
     Facebook Stories (direct)" entry off `src/screens/plannerList.js`.
  5. Build to a phone with Instagram (and Facebook) installed, open a
     check-in's Share image: the sheet should show "Share to Instagram
     Stories" (and "Share to Facebook Stories"); tapping it should open the
     story editor with the picture as the background.
- **Not checked:** a phone (share sheet with a file, Stories), the website's
  download path in Safari and Chrome, and screenshots of the sheet in light
  and dark mode.
## App icon shortcuts (2026-12-15, NOT checked on a phone yet)

- **What shipped (item 10):** long-pressing the app icon offers "Plan a
  trip", "Open Mapr" and "My itineraries" (static
  `UIApplicationShortcutItems` in `ios/App/App/Info.plist`, SF Symbols
  `map`, `sparkles`, `list.bullet`). Each carries a `landmarkhunters://`
  link in its userInfo (`plan`, `mapr`, `itinerary`). `SceneDelegate.swift`
  hands that link to Capacitor's `ApplicationDelegateProxy` (warm: in
  `windowScene(_:performActionFor:)`; cold: on the bridge's first
  `capacitorViewDidAppear`), so the App plugin's `appUrlOpen` (kept until
  the web app listens) and `getLaunchUrl` both carry it. `parseAppLink`
  maps `plan` to `/itinerary?plan=1` (the Itinerary tab opens the + planner
  for that), `mapr` to `/mapr`, `itinerary` to `/itinerary`.
- **Still to do:** try all three on a phone, from a cold start and with the
  app in the background. Simulator build compiles; nothing was run on a
  device. No signing or entitlement change was needed.

## Links that open the right screen (2026-12-15, universal links NOT on yet)

- **What shipped (item 8):** share URLs `https://landmarkhunters.com/l/<region>/<id>`
  (a landmark) and `https://landmarkhunters.com/i/<shareId>` (a shared
  itinerary). `src/lib/deepLinks.js` turns those, old `/#/...` links and
  `landmarkhunters://...` links into the app's # route. `vercel.json`
  rewrites `/l/:region/:id` and `/i/:id` to `index.html`; `main.jsx` swaps
  the path for its # route before the router starts. Shared itineraries are
  public copies in `shared_itineraries/{shareId}` (`src/lib/sharedItinerary.js`,
  rules in `firestore.rules`, read-only screen `/shared/:shareId`,
  `src/screens/SharedItinerary.jsx`, with "Add to my trips"). The iPhone app
  has the `landmarkhunters` URL scheme (Info.plist) and follows `appUrlOpen`
  and the launch URL (`installNativeDeepLinks`).
- **Share buttons (item 4, done 2026-12-15):** every share goes through
  `src/lib/share.js` `shareLink` (the iPhone app's sheet via
  `@capacitor/share`, else Web Share, else the link copied with "Link
  copied", else copied by selecting it). A landmark shares
  `buildLandmarkLink`; an open solo itinerary and its Trip Recap make a
  `createShare` copy and share `buildItineraryLink` when signed in (not a
  guest), else the plain-text list with "Sign in to share a link". A group
  trip's Share (`itineraryShare.js` `shareItinerary`) sends its text through
  `shareLink` too (no link yet). A place whose city isn't known shares text
  only (`buildLandmarkLink` returns null, never `/l/undefined/...`). Not on
  `shareLink` yet: ReferralCard and ShareProfileButton. Each tap makes a new
  share document (no reuse of an unchanged one yet).
- **Rules tests not run locally** (no Java on the Mac); CI's `rules` job runs
  `scripts/rules-test.mjs`, including the new `shared_itineraries` block.
- **Universal links (https links opening the installed app): owner steps.**
  The website half is done: `public/.well-known/apple-app-site-association`
  (app `BXX99G4L3M.com.landmarkhunters.app`, paths `/l/*` and `/i/*`) is
  served as `application/json`. The entitlement was left out on purpose
  because the nightly build pins a profile without it. To turn them on:
  1. After this deploys, check
     `https://landmarkhunters.com/.well-known/apple-app-site-association`
     loads as JSON with no redirect (and `https://www.landmarkhunters.com/...`
     too if links use `www`).
  2. developer.apple.com > Certificates, Identifiers & Profiles > Identifiers
     > `com.landmarkhunters.app` > tick **Associated Domains** > Save.
  3. Profiles: regenerate the App Store profile named **LH** (Edit > Save),
     download it, and set the GitHub secret `IOS_APPSTORE_PROFILE` to its
     base64 (`base64 -i LH.mobileprovision | pbcopy`). Regenerate the
     development profile too, for Xcode builds to a phone.
  4. Then (a code change, ask for it): add `com.apple.developer.associated-domains`
     = `applinks:landmarkhunters.com` (and `applinks:www.landmarkhunters.com`
     if links use `www`) to `ios/App/App/App.entitlements`, and add that key
     to the entitlement loop in `.github/workflows/nightly-testflight.yml`
     ("Match the entitlements to the App Store profile") so a build whose
     profile lacks it drops it with a warning instead of failing export.
  5. Build to a phone, then tap a `https://landmarkhunters.com/l/...` link in
     Notes or Messages: it should open the app on that landmark. Apple's CDN
     caches the file, so a fresh install may take a while to pick it up.
  No app code change is needed: `scene(_:continue:)` already hands the link
  to Capacitor, which sends it to `appUrlOpen`.
- **Not checked:** a phone (custom scheme and cold start) and the live site.
## Export my data (2026-12-15, NOT verified live)

- **What:** Settings > Account > "Export my data" downloads one JSON file of
  the account's own data (`api/account-export.js`,
  `api/_lib/accountExport.js`, `src/lib/exportData.js`). What's wiped and
  what's exported come from one list, `api/_lib/ownedData.js`; a collection
  added there is exported unless `EXPORT_SKIP` says why not
  (`api/account-export.test.js` fails otherwise).
- **Index:** your replies on other people's ratings need the new
  `replies.uid` collection-group index (`firestore.indexes.json`). Until it
  builds, the file leaves them out and says so in `leftOut`.
- **Big files:** an export over 4 MB (Vercel caps a response at 4.5 MB)
  goes to Storage at `account_exports/{uid}/` and the app gets a 15-minute
  signed link (signed with the service account's own key, no extra role).
  Each big export replaces the last, and the account wipe deletes the
  folder.
- **Owner step, not done:** add a Storage lifecycle rule that deletes
  `account_exports/` objects after 1 day, so a big export doesn't sit in
  the bucket until the next one. Google Cloud console > Cloud Storage >
  the app's bucket > Lifecycle > Add a rule: Delete object, Age 1 day,
  object name prefix `account_exports/`. (Or `gsutil lifecycle set` with
  `{"rule":[{"action":{"type":"Delete"},"condition":{"age":1,"matchesPrefix":["account_exports/"]}}]}`.)
- **Profile depth:** the export reads `users/{uid}` and each subcollection
  under it with one query each. Docs inside those subcollections aren't
  searched for deeper ones (firestore.rules has none); a deeper one added
  later needs adding to `profileTree` in `api/_lib/accountExport.js`.
## Text size follows the iPhone (item 11, 2026-12-15, NOT verified on a device)

- **What:** the iOS app reads the iPhone's Text Size with
  `@capacitor/text-zoom` at startup and on every return to the app
  (`src/lib/textZoom.js`) and applies it, clamped to 0.8..1.6 (AX1 is 1.65,
  AX5 about 3.1). The web viewport dropped `maximum-scale`, so browser and
  pinch zoom work; inputs stay 16px on iOS so focusing one never zooms.
  `html` has `text-size-adjust: 100%`. The tab bar opts out
  (`text-size-adjust: 100%` on `.bottom-nav`), as iOS tab bars do.
- **Layout:** 163 px line-heights became the same ratio unitless (no change
  at the default size), so wrapped lines no longer overlap at large sizes.
  Targeted fixes in the "Large text" block at the end of
  `src/styles/new-ui-live.css` (Landmarks segmented controls, full-width
  buttons, the Mapr top bar).
- **Checked:** signed out, in mobile Chromium at 1.6x (which applies
  `-webkit-text-size-adjust` as iOS does): Map, Landmarks list and detail,
  Itinerary, Mapr home, Profile sign-in, Settings.
- **Not checked:** signed-in screens (Profile, a trip's stops, Mapr chat
  replies, the check-in sheet, the Map's picks sheet), the onboarding steps
  (since 2026-12-16 a step zooms at most to 0.92 and otherwise scrolls,
  and re-fits when `html.text-zoomed` changes; see "Onboarding never
  shrinks" above), and a real iPhone at each Text Size.

## Park City city guide places (2026-12-14)

- **What:** the winter city guide's places in the catalog. 44 added
  (`src/data/landmarks.parkcity.villages.js`: 26 in Mountain Village and
  Canyons Village; `src/data/landmarks.parkcity.town.js`: 18 on Main Street
  and at Ecker Hill), 15 existing places enriched in place with guide facts
  (`src/data/parkcityEnrich.test.js`), 13 duplicates of existing places
  avoided. Park City had 152 places; 130 since six of these and 16 other
  places were deleted on 2026-12-16 (above).
- **Unverified pins (3):** Bluebird Après Café, Ski Beach and Murdock's
  Café & Pizzeria carry a `pinNote` (DERIVED or UNVERIFIED). Check each against the resort
  map or an official listing before the note comes off.
- **Owner's table disagreements:** the Viking Yurt table point is wrong; the
  existing Mountain Village pin is kept. Snowed Inn: the existing base pin is
  kept; the table's point is the on-mountain lodge (OSM way 963534635), owner
  to decide. Handle (20 m off), Grappa (86 m), Yuki Yama (73 m) and the Bridge
  Cafe (36 m) keep their existing pins.
- **Bluebird Après Café has 4 facts:** the guide gives four distinct lines
  and no web page names it. Needs a fifth sourced fact.
- **Banksy "must check in":** `firstTimerPriority: 'High'` is set on Camera
  Man and Flower, but no app code reads `firstTimerPriority` (the only
  ordering field is the hand-typed `popularity` the owner turned down on
  2026-11-06). Surfacing it is the owner's decision. Mapr chat already has
  the guide's MUST CHECK IN text.
- **Photos:** Ski Beach has its Commons photo (2026-12-16); the rest have
  a production-verified Google photo and stay in `src/data/photoless.json`
  as "City guide 2026-12-14, photo pending" until a stored one is found.

## Park City city guide in Mapr (2026-12-14, NOT verified live)

- **What:** the owner's "Park City, Utah, Winter Edition" city guide (Winter
  2026-27, 17 pages) is in Mapr's knowledge next to the ski guide:
  `public/guides/Park-City-Winter-2026-27-City-Guide.pdf` and `.txt`,
  `api/_lib/parkCityTownGuide.js`. How it's read: `docs/how-mapr-learns.md`,
  "Park City guides".
- **Extracted with macOS PDFKit** (no pdftotext). Tables were checked against
  page images and written as rows; icons dropped, four written as words.
- **Season end:** after April 19, 2027 the city guide's values are a past
  season. Replace it with the next edition or retire it then.
- **Not checked:** a live Mapr answer on a phone.
## Ratings retried until they load (2026-12-15, NOT verified live)

- **What shipped:** branch `fix/ratings-reliable` (docs/ratings.md, "Failed
  or paused lookups"). The cause: the server's Firestore quota transaction
  (`api/_lib/usageQuota.js`) answers 429 "isn't available right now" under
  concurrent requests, and the app paused every lookup and gave up. Now a
  transient failure is retried per place with backoff until it loads, only
  a genuine cap pauses everyone, at most 6 run at once, and a line still
  being retried keeps its placeholder. The server side of the contention is
  a separate branch (`fix/photos-quota-contention`).
- **Not done:** ratings saved on the device (asked for, a 24 h localStorage
  cache). Google's terms forbid storing ratings (docs/ratings.md, "What the
  terms allow"), so it needs the owner's call before it's built.
- **Park City IDs added (same branch):** 16 more Google place IDs in
  `src/data/ratingSourceIds.json` (13 within 155 m of the pin; 3 the same
  business or lift pinned elsewhere, accepted on review: viking-yurt,
  snowed-inn-sleigh-company, thaynes-lift-park-city). Left out: Bonanza
  Express (1.6 km off, unverified) and Deer Valley East Village (its
  candidate is a Heber City hotel listing, not the village; it stays on
  `photoGuard.pending.json`). They feed the photo route too (`knownPlaceId`
  in `api/place-photo.js`), so 20 places left `photoGuard.pending.json` (14
  of the 16, plus 6 runs that borrow a lift's photo). The "Places still
  without a known Google ID" counts below are from 2026-12-14 and don't
  include these.
- **Not checked:** a live run on a device under load.

## Google ratings that wouldn't load (2026-12-14, NOT verified live)

- **What shipped:** branch `fix/google-ratings-always-load` (docs/ratings.md,
  "Ratings that wouldn't load"). A failed or missing Google rating shows
  nothing. The app retries within 20 s. Ski runs skip Google. A Text Search
  that Google refuses with a 429 or 5xx is marked and not tried again for 6
  hours (`markSearchFailed`, `SEARCH_FAILED_RETRY_MS`).
- **Owner action:** raise the Places API (New) **SearchTextRequest** daily
  cap in the Cloud console (APIs & Services, Places API (New), Quotas). It is
  100 a day (docs/photos.md "Owner setup"), and every place with no known
  Google ID spends one search the first time it is looked up.
- **Places still without a known Google ID** (`src/data/ratingSourceIds.json`,
  after the 2026-12-14 seed), 430 of 3,625. 23 of them are Park City ski runs,
  which never search now, so **407 can still search**: philly 119, miami
  117, park-city 57 (23 runs), silicon-valley 38, el-escorial 18,
  san-francisco 12, milan 11, lake-como 10, abacos 8, villanova 8,
  aranjuez 7, cape-town 7, switzerland 6, nyc 4, frankfurt 4, madrid 3,
  f1-circuits 1. Seeding their IDs
  (`scripts/match-rating-sources.mjs`, or more verified IDs from production
  `place_ids`) takes them off the cap.
- **Images branch:** `fix/images-load-and-coverage` will be rebased onto
  this one and reuse `markSearchFailed` and `SEARCH_FAILED_RETRY_MS`
  (`api/_lib/placeLookup.js`, `api/_lib/placeIdConstants.js`) for its own
  failed searches, dropping its duplicate.
- **Not checked:** live Vercel logs of a real 429 line, and the screens on a
  phone in light and dark mode.
## Blank photo tiles: client cache fix and photo source guard (2026-12-14, NOT verified live)

- **What:** `docs/photos.md` "Blank tiles in Park City". The client keeps
  only a definite "no photo", one place's failure no longer pauses or blanks
  others, a failed Text Search leaves a 6-hour `search-failed` marker, and
  the photo guard requires every catalog landmark to have a stored photo or
  a verified Google place ID.
- **Left to do:** `src/data/photoGuard.pending.json` lists 55 catalog
  places with neither a stored photo nor a verified Google place ID, none
  in Park City since 2026-12-16 (each got a photo source or was deleted,
  above). The owner decided (2026-12-14) to ship with them listed; the list
  may only shrink. Full list by region in `docs/photos.md` ("Places still
  without a photo source").
  - Other regions (55): Silicon Valley 21, El Escorial 7, Abacos 4,
    San Francisco 4, Aranjuez 3, Milan 3, Cape Town 2, Lake Como 2,
    Madrid 2, Miami 2, Philly 2, Villanova 2, Switzerland 1.
- **Owner:** raise the `SearchTextRequest` daily cap (100 now).

## Park City ski guide (2026-12-14, NOT verified live)

- **What:** the Park City ski guide, 2026 Winter Ski Edition (its one-day
  December 12 report came out on 2026-12-31). It lives at
  `public/guides/` and `api/_lib/parkCityGuide.js`.
- **Google Place IDs still needed:** Miners Camp, Mid-Mountain Lodge, Red
  Pine Lodge, Summit House and Grand Summit Hotel (and check High West
  Saloon). Run `GOOGLE_PLACES_API_KEY=... node
  scripts/match-rating-sources.mjs --region=park-city --dry-run`; the API key
  was not available to the agent.
- **Not yet confirmed on the official trail map:** Ecstasy (the resort site
  blocked automated fetch).
- **Derived pins:** Bonanza Access and McConkey's Bowl have no OSM piste, so
  their pins are derived.
- **Places with 4 facts (need a fifth):** first-time-run-park-city,
  snow-dancer-canyons, ecstasy-canyons.
- **Photos:** every run, lift and lodge has a stored photo, a
  production-verified Google photo, or its lift's (2026-12-16).
- **Mid-Mountain Lodge year conflict:** the guide says 1898, the resort page
  says built 1896. Settle on a sourced year.
- **Not checked:** a live Mapr answer on a phone.
- **Onboarding:** the onboarding day builder can now pick Quicksilver Gondola
  and route a car to an on-mountain terminal; a one-line filter in `buildDay`
  (`src/screens/officialOnboardingSteps.js`) excluding `skiRun`, `lift` and
  lift-only places would fix it. Left out of this PR's scope.

## Phone verification at sign-up turned off (2026-12-11)

- **Why:** the owner is testing onboarding with fake accounts: any email +
  password must sign up, go through onboarding to the map and use the app
  (check in, rate, build trips) with no phone number and no text-message code.
- **Switch:** `PHONE_VERIFY_AT_SIGNUP = false` in `src/lib/featureFlags.js`
  (on the Test tab's Planner launch list). Off, `needsPhoneVerify`
  (`src/lib/needsPhoneVerify.js`) is always false and `phoneGateOn`
  (`src/screens/OfficialOnboardingFlow.jsx`) never shows the gate, so
  `PhoneVerifyScreen` never mounts (no phone field, no code, no reCAPTCHA)
  on Profile's sign-up, `Onboarding.jsx`, or the guest run after sign-up.
  Accounts that were sitting on the phone screen go straight on.
- **Not touched:** the "Verified visit" badge (from verified check-ins, never
  phone numbers), the referral bonus's phone check
  (`api/_lib/referralBonus.js`, ReferralCard's own PhoneVerify), and admin /
  dashboard access (verified email, unchanged).
- **Rules:** no change. No `firestore.rules` condition reads a phone number
  (`phone_number`) or the `phone` sign-in provider, so nothing ever blocked an
  account without one. `scripts/rules-test.mjs` ("no phone needed") checks a
  no-number, unverified-email account can save its profile, a check-in, a
  rating and a group trip, and that a number never stands in for a verified
  email for admin or the dashboard. Not run locally (no Java on this
  machine); CI's `rules` job runs it on the PR.
- **Turning it back on before launch:**
  1. Set `export const PHONE_VERIFY_AT_SIGNUP = true;` in
     `src/lib/featureFlags.js`.
  2. Remove the "Phone verification at sign-up" entry from
     `src/screens/plannerList.js` (`plannerList.test.js` fails until you do).
  3. Put back the "Verify your number" paragraph in `APP_HELP`
     (`api/_lib/appHelp.js`; the December 10 text is in PR #961) in place of
     the "Verify your number is off" one.
  4. In the onboarding tests, the switch-on cases pass `phoneVerify: true`
     (`Onboarding.test.jsx`, `Profile.guest.test.jsx`); the "switch off"
     describes will fail and should be removed or flipped.
  5. Firestore rules: nothing to change (no rule ever required a number). If
     launch should also require a number for writes, that would be new rules
     work (`request.auth.token.get('phone_number', null) != null`), not a
     flip back.
  6. Check the Firebase console's Phone provider and the open items under
     "Phone verification after sign-up" below.

## Onboarding pitch map: four stops in order (2026-12-11, NOT verified live)

- **Why:** screen 3's map ("We'll build your day from what you like") drew
  buildDay's three stops, and stop 2 (News Café) sat past stop 3 (Colony
  Hotel), so the route doubled back.
- **Done in code:** `IntroMap` now draws `introDay()`, four Miami Beach
  catalog places (South Beach and Lummus Park, Colony Hotel, The Villa Casa
  Casuarina, Española Way) about 455, 555 and 775 m apart along real roads.
  Stop 2 was News Café until the Miami photo audit took its only photo off
  (2026-12-11); Colony Hotel's first photo was verified OK. A stop with no
  photo now gets a plain filled circle (`.no-photo`), not an empty ring.
  The two new legs came from `scripts/build-onboarding-routes.mjs` (the
  FOSSGIS walking router); OpenStreetMap credit unchanged. The Test tab's
  Official Onboarding shows the same component. `onboardingRoutes.test.js`
  checks 4 stops numbered 1 to 4, each farther along the route, no gap over
  twice another.
- **Also fixed:** `RouteMap` now redraws its tiles and refits when its box
  changes size (the Test tab's Full screen left a gray band down the right
  edge, on main too), and an untangled pin's name that would run past the
  map's edge goes on the pin's other side.
- **Checked** on a local dev server (Playwright) at 390x844 and 375x667,
  inline and full screen, light and dark. **Open:** not checked on the
  deployed site or a device.
## Logo on the onboarding screens (2026-12-11)

- **What:** the Landmark Hunters logo (gold pin + "LANDMARK HUNTERS") sits
  at the top of every official onboarding screen and the Test tab's
  simulation: the pitch's three screens, the planner's four, the check-in,
  the summary, sign-up (form, tour, photo), hometown, "How did you hear",
  Mapr Pro's three screens and the lab's end card. Not on "Verify your
  number" (a fixed full-screen sheet of its own) or the lab's coach preview.
- **Fit:** checked in Chromium at 375x667 and 390x844 (light and dark),
  on the real route and the Test tab's Full screen: no screen scrolls and
  nothing spills out of its box. The logo row is 40 pt (12 below it). The
  steps that were already zoomed to fit zoom a little more: at 375x667
  "Pick landmarks" 0.912 to 0.873 and "Your First Trip" with 12 stops 0.77
  to 0.741; the sign-up form (1 to 0.982, now uncapped so the fit net zooms
  it instead of it spilling) and a 12-stop summary (1 to 0.969) zoom
  slightly. At 390x844 only the 12-stop "Your First Trip" zooms (0.954 to
  0.931). Not yet checked on a phone.

## Status bar hidden in onboarding (2026-12-11, NOT verified on a phone)

- **What:** the time/signal/battery row on the onboarding screens is the
  real iOS status bar (no fake one is drawn in the onboarding or its
  scenes). It's now hidden while the official onboarding shows, and in the
  Test tab's Official Onboarding Full screen, and shown again when either
  ends (`src/lib/statusBarHold.js`, `@capacitor/status-bar` added and
  synced into `ios/App/CapApp-SPM/Package.swift`). The web does nothing.
- **Open:** checked in unit tests with the plugin mocked only. Needs a
  native build (`npm run ios:sync`) and a look on a real iPhone: the bar
  hides with a fade, the onboarding's top gap (`--oo-pad-top`, the safe
  area) still clears the notch or Dynamic Island, and the bar is back on
  the Map after finishing or quitting with the X.
## Itinerary "Add landmarks" button (2026-12-11)

- **What shipped:** an open solo itinerary has a full-width secondary
  "Add landmarks" pill (44 pt, plus icon, no gold) under the Members card,
  just above the List/Map switch and Edit List. It opens the existing
  Landmarks list (`LandmarkSelection.jsx`) on that trip's city: the
  itinerary navigates to `/landmarks` with `state: { city: regionId }`,
  and the list starts on that city as if picked by hand (GPS and the Map's
  city don't move it). A card's + adds to the itinerary through the same
  `toggleLandmark` / `byRegion` path as before; "Plan your game" goes back
  to the trip with the new stop count. An empty itinerary's "Pick
  Landmarks" passes the same city state.
- **Open:** group trips keep their own "Add Landmarks" card. Not yet
  checked on a real phone.
## Go Back in onboarding (2026-12-11)

- **What shipped:** a "Go Back" button left of the main button on every
  official onboarding screen but the first (`src/components/GoBack.jsx`),
  real flow and Test tab alike. It goes to the previous screen with what
  was picked there kept.
- **Left out on purpose (owner to confirm):** the first check-in, all its
  phases (Start Your Visit already saved the trip; starting it again would
  add stops on top, never remove), the tour's first tab and "Verify your
  number" (the account exists), the hometown's "I'll remember it" (saved),
  and Mapr Pro's three screens (the reminder ask is the system permission
  prompt; each already has "Not now" and the X). The tour's existing
  "Back" from tab 2 on stays as it was.
- **Open:** checked at 375x667 and 390x844, light and dark, in the Test
  tab's Full screen (no screen zooms more than before, nothing scrolls); not
  yet on a real phone.
## Wrong landmark photos: street fallbacks removed, photo guard (2026-12-11, NOT verified live)

- **Cause:** 2,146 of 3,581 places (282 catalog, 1,864 pack) had no stored
  photo and showed their `fallbackImage` (3 more catalog landmarks carried
  one next to a stored photo), a Commons photo of the street or
  neighborhood, as if it were the place: University Metrorail Station for
  Neil Schiff Tennis Center and Peet's Coffee, the Permuy House for two
  Coral Gables parks, BankUnited Center for Vicky Cafe.
  Secondary: the Commons matcher took a file that only named the area or
  was only taken near the place, and the runtime Google lookup had a loose
  second try (`namesMatchLoose`, any place within 600 m sharing two words)
  that could show a different nearby place's photo.
- **Fix:** `fallbackImage` and its credits are gone from every catalog
  landmark and pack (packs rehashed), no tile or preload reads it, and
  `find-fallback-photos.mjs` / `apply-fallback-photos.mjs` are deleted. A
  place with no stored photo shimmers, then shows Google's photo (known
  place ID, else strict `namesMatch` within 250 m; the loose second try is
  removed from `api/place-photo.js` and `api/_lib/placeLookup.js`), else
  "No photo yet". `place_ids` docs now record `match` (`strict`, `hinted`,
  `known`, or `rating` from `catalogRatingMatch.js`) and `origin` (`photo`
  or `rating`). Only `strict`/`hinted`/`known` IDs give a photo directly.
  Every other `ok` doc (a rating match, or any older doc) keeps its
  `placeId` for the Google ratings; the photo route checks it strictly on
  its own and stores only a verdict beside it (`photoMatch`, 30-day retry
  for `none`, 365 days for `strict`). The route deletes or writes a no-match
  only over its own docs, the ratings ignore its no-match docs, and neither
  writer replaces the other's no-match (each carries the photo verdict), so
  an unmatched landmark costs at most one Text Search per writer per window.
  Known limitations (one verdict slot per doc; a kept doc's obsolete
  `placeId` stays) are in docs/photos.md. Each
  older doc costs one Text Search once, under the daily quota. `src/lib/commonsMatch.js`
  (`matchEvidence`) now takes a file only when it names the place exactly
  and is geotagged within 150 m, or, with no geotag, its title or
  description names it exactly and it names the area; the by-eye review is
  mandatory (docs/photos.md).
- **Guard:** `src/data/photoGuard.test.js` fails on a shared photo between
  two places, a photo-less place not in `src/data/photoless.json`, or any
  `fallbackImage`. Baselines: `photoless.json` 2,146 places ("not yet
  audited"), `photoDupes.pending.json` 94 shared-photo groups (236 places).
  The dupes list may only shrink. `photoless.json` may also grow, but only
  with a reviewed reason that no correct free photo exists (a new import,
  or a wrong photo taken off a place).
- **To do (per-city audit):** for each city, review its stored photos by
  eye (wrong ones out), fix every group in `photoDupes.pending.json`, find
  real photos for the `photoless.json` places with the strict matcher, and
  give the rest a real reason. Regenerate `docs/photos-missing.md`. Check on
  a phone that the owner's examples (Neil Schiff Tennis Center, Peet's
  Coffee, Betsy Adams and the Coral Gables Garden Club Park, Enrique
  "Henry" Cepero Memorial Park, Vicky Cafe) show Google's photo or "No photo yet".
- **Villanova audit (2026-12-11, wrong photos out; no photo added):** every
  stored photo of the Villanova catalog (`landmarks.villanova.js`) was
  reviewed by eye. WRONG photos came off their place with their credits;
  places left with none are in `photoless.json` ("Photo audit 2026-12-11:
  ..."). Replacements come in a later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Villanova | 12 | 8 | 4 | 0 | 4 | 2 (the-villanova-grotto, villanova-stadium) |

  Two shared-photo groups were resolved and left `photoDupes.pending.json`:
  `Villanova Church.jpg` stays only on st-thomas-of-villanova-church, and
  `Villanova alumni hall.JPG` only on alumni-hall.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:villanova:kennedy-hall` (name): the id says kennedy-hall but the
    name is Vic Maggitti Hall (built on the former Kennedy Hall site); its
    photo is a non-Commons image with no Commons metadata.
- **Miami audit (2026-12-11, wrong photos out; no photo added):** every
  stored photo of the Miami region (catalog `landmarks.miami.js`,
  `landmarks.coralgables.js`, `landmarks.keybiscayne.js`, and the Miami
  packs) was reviewed by eye in four batches. WRONG and UNSURE photos came
  off their place with their credits; places left with none are in
  `photoless.json` ("Photo audit 2026-12-11: ..."). Replacements come in a
  later PR after a by-eye review. Fewer photos changed which stops the
  onboarding days pick, so `scripts/build-onboarding-routes.mjs` was re-run
  (`onboardingRoutes.json`: only the new legs added; stored legs unchanged).

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Miami (incl. Coral Gables, Key Biscayne) | 413 | 255 | 125 | 33 | 160 (118 catalog, 42 packs) | 58 (16 catalog, 42 packs) |

  Eight shared-photo groups were resolved and left `photoDupes.pending.json`.
  Two of them the review had marked right for both places; decided after
  it (one photo shows one place): `Crandon_Beach.jpg` stays on the pack's
  Crandon Beach (`pack:miami:osm-w300186528`, the beach in the photo) and
  came off `catalog:miami:crandon-park` (it keeps its 3 other photos);
  `El_Palacio_de_los_Jugos_-_May_2021_Coral_Terrace.jpg` stays on
  `catalog:miami:el-palacio-de-los-jugos` (Coral Terrace coordinates) and
  came off `pack:miami:osm-n6059013271` (a different branch, now photo-less).

  `news-cafe` is now photo-less, so it left the onboarding intro map:
  stop 2 is Colony Hotel (verified photo), and `RouteMap` draws a plain
  filled circle for any stop with no photo instead of `<img src="">`.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:miami:calle-ocho` (location): 25.766425,-80.193117 is SW 8th St
    at Brickell Ave, not Little Havana (core around -80.215 to -80.22).
  - `catalog:miami:boaters-grill` (location): same coordinates as No Name
    Harbor; plausible but not distinct.
  - `catalog:miami:rubell-museum` (photos): coordinates fit the Allapattah
    site; the old photos showed the former Wynwood building.
  - `pack:miami:osm-n13767195648` (location): Versailles coordinates are
    near MIA airport, not the Versailles on SW 8th St; likely the airport
    outlet.
  - `pack:miami:osm-n4661308690` (category): El Nuevo Siglo is a
    supermarket/cafeteria, not an international restaurant.
  - `pack:miami:osm-n12158613704` (category): Half Moon Empanadas tagged
    crêpe restaurant.
  - `pack:miami:osm-n1707834630` (category): Hooters tagged burger
    restaurant; it is a wings/sports bar.
  - `pack:miami:osm-n4232482001` (category): Clay Hotel tagged café; it is
    a hotel.
- **Abacos audit (2026-12-11, wrong photos out; no photo added):** every
  stored photo of the Abacos catalog (`landmarks.abacos.js`) was reviewed by
  eye. WRONG and UNSURE photos came off their place with their credits;
  places left with none are in `photoless.json` ("Photo audit 2026-12-11:
  ..."). Replacements come in a later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Abacos | 14 | 11 | 2 | 1 | 3 | 2 (joes-studio, great-guana-cay-atlantic-beach) |

  No shared-photo groups were left for Abacos. No place-level flags.
- **Philadelphia audit (2026-12-11, wrong photos out; no photo added):**
  every stored photo of the Philadelphia catalog (`landmarks.philly.js`) and
  the Philadelphia packs was reviewed by eye in four batches. WRONG and
  UNSURE photos came off their place with their credits; places left with
  none are in `photoless.json` ("Photo audit 2026-12-11: ..."). Replacements
  come in a later PR after a by-eye review. Fewer photos changed which stops
  the onboarding days pick, so `scripts/build-onboarding-routes.mjs` was
  re-run (`onboardingRoutes.json`: only the 28 new legs added; stored legs
  unchanged).

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Philadelphia | 227 | 177 | 43 | 7 | 50 (29 catalog, 21 packs) | 37 (16 catalog, 21 packs) |

  Two shared-photo groups were resolved and left `photoDupes.pending.json`:
  `Franklin_Court_314-322_Market_Street.jpg` stays only on
  `pack:philly:osm-w352987980`, and the Joseph Plumb Martin Trail photo only
  on `catalog:philly:valley-forge-national-historical-park`.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:philly:laurel-hill-west-cemetery` (location): 39.9847,-75.2196
    is in Wynnefield/Fairmount Park, not Bala Cynwyd (about 40.010,-75.216),
    where Laurel Hill West is.
  - `pack:philly:osm-w268536664` (location): Battleship New Jersey is in
    Camden, New Jersey (its coordinates are right for Camden). It may be in
    the Philadelphia region on purpose.
  - `pack:philly:osm-w363048993` (location): Walt Whitman House is in
    Camden, New Jersey. It may be in the region on purpose.
  - `pack:philly:osm-r14390914` (location): Adventure Aquarium is in Camden,
    New Jersey. It may be in the region on purpose.
  - `pack:philly:osm-w435981433` (category): Divine Lorraine is a historic
    hotel/apartment building, categorized as a café.
  - `pack:philly:osm-w246698955` (category): Merion Tribute House is a
    building/event venue, not a monument.
- **San Francisco audit (2026-12-11, wrong photos out; no photo added):**
  every stored photo of the San Francisco catalog
  (`landmarks.sanfrancisco.js`) and the San Francisco packs was reviewed by
  eye in four batches. WRONG and UNSURE photos came off their place with
  their credits; places left with none are in `photoless.json` ("Photo
  audit 2026-12-11: ..."). Replacements come in a later PR after a by-eye
  review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | San Francisco | 256 | 190 | 51 | 15 | 67 (25 catalog, 42 packs) | 47 (6 catalog, 41 packs) |

  Two shared-photo groups were resolved and left `photoDupes.pending.json`.
  `Garden_Court_at_the_Palace_Hotel,_San_Francisco_1.jpg` was marked right
  for both `catalog:san-francisco:palace-hotel` and the pack's Garden Court
  restaurant (`pack:san-francisco:osm-n4343745977`); it shows the Garden
  Court dining room, so it stays on the restaurant and came off the hotel
  (which keeps its exterior photo). The Salesforce Tower photo from Ina
  Coolbrith Park stays only on `salesforce-tower` (WRONG on `salesforce-hq`).

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:san-francisco:salesforce-hq` (location): a duplicate of
    salesforce-tower, with identical coordinates; the HQ is inside the tower.
  - `catalog:san-francisco:reddit-hq` (location): coordinates are near
    Market/New Montgomery, about 2 km from 1455 Market in the photo; verify
    Reddit's current HQ address.
  - `catalog:san-francisco:corgi-cafe` (location): the photo says Church and
    Market (about 37.768,-122.429), but the coordinates are downtown near
    Kearny/Sutter, about 3 km off.
  - `pack:san-francisco:osm-n4534900789` (category): Rich Table is a
    Californian/New American restaurant, not Italian.

  Also fixed: `scripts/find-pack-photos.mjs`'s San Francisco area words had
  "fisherman's wharf", which could never match because `norm` strips
  apostrophes from Commons text; it is "fishermans wharf" now, as in
  `find-commons-photos.mjs` (`commonsMatch.test.js` checks both lists).
- **Silicon Valley audit (2026-12-11, wrong photos out; no photo added):**
  every stored photo of the Silicon Valley catalog
  (`landmarks.siliconvalley.js`) and the Silicon Valley packs was reviewed by
  eye in two batches. WRONG and UNSURE photos came off their place with
  their credits; places left with none are in `photoless.json` ("Photo
  audit 2026-12-11: ..."). Replacements come in a later PR after a by-eye
  review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Silicon Valley | 136 | 109 | 13 | 14 | 27 (17 catalog, 10 packs) | 13 (3 catalog, 10 packs) |

  No shared-photo groups were left for Silicon Valley, and no photo was
  marked right for two places.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:silicon-valley:genentech-founding-site` (name): the founding
    lab building can't be identified; its photos and pin showed the current
    HQ campus, not a specific founding site.
  - `catalog:silicon-valley:atari-hq` (name): the Atari HQ building was
    demolished in 2020 and the site is now a Google office, so the name
    describes a building that no longer exists.
- **Aranjuez audit (2026-12-11, wrong photos out; no photo added):** every
  stored photo of the Aranjuez catalog (`landmarks.aranjuez.js`; Aranjuez
  has no packs) was reviewed by eye. WRONG and UNSURE photos came off their
  place with their credits; places left with none are in `photoless.json`
  ("Photo audit 2026-12-11: ..."). Replacements come in a later PR after a
  by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Aranjuez | 148 | 89 | 53 | 6 | 59 | 10 |

  All 10 Aranjuez groups in `photoDupes.pending.json` were resolved and
  removed (none left): the generic food photos shared by the restaurants and
  an industrial-estate panorama shared by `mar-de-ontigola` and
  `reserva-el-regajal` came off every place, the four market photos stay
  only on `mercado-de-abastos-aranjuez`, the Fuente de Narciso photo only on
  `fuente-de-narciso`, and the bodega photo only on
  `bodega-del-real-cortijo`. No photo was marked right for two places.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:aranjuez:freson-de-aranjuez` (category): a strawberry variety
    (food), not a place; its coordinates point at the market.
  - `catalog:aranjuez:tren-de-la-fresa` (location): its coordinates are
    identical to Estacion de Aranjuez; it is a seasonal train, not a fixed
    place.
- **Cape Town audit (2026-12-11, wrong photos out; no photo added):** every
  stored photo of the Cape Town catalog (`landmarks.capetown.js`; Cape Town
  has no packs) was reviewed by eye in two batches. WRONG and UNSURE photos
  came off their place with their credits; places left with none are in
  `photoless.json` ("Photo audit 2026-12-11: ..."). Replacements come in a
  later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Cape Town | 257 | 167 | 77 | 13 | 91 | 11 |

  All 11 Cape Town groups in `photoDupes.pending.json` were resolved and
  removed (none left). The neighborhood photos stay only on the place they
  show: the four Bo-Kaap photos on `bo-kaap` (off `bo-kaap-museum`), the
  Camps Bay photos on `camps-bay-beach` and `lions-head` (off
  `codfather-camps-bay`), the Groot Constantia homestead on
  `groot-constantia` (off `jonkershuis-constantia`), the Kalk Bay harbour
  on `kalkys` (off `harbour-house-kalk-bay`), and the Old Biscuit Mill
  photos on `woodstock-biscuit-mill` (off `pot-luck-club`). One photo was
  marked right for two places: "Signal Hill and Ferris wheel from Victoria
  Wharf balcony" stays on `cape-wheel` (the wheel is its subject) and came
  off `va-waterfront`, which keeps its three other Waterfront photos.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:cape-town:rhodes-memorial` (location): lng 18.459 is about
    0.8 km west of the memorial (about -33.9525, 18.4683).
  - `catalog:cape-town:hout-bay` (category): a bay and harbour town tagged
    history-culture; parks-nature fits better.
- **F1 circuits audit (2026-12-11, wrong photos out; no photo added):**
  every stored photo of the F1 circuits catalog (`landmarks.f1.js`, region
  `f1-circuits`; no packs) was reviewed by eye. The WRONG photo (an indoor
  room at Circuit de Barcelona-Catalunya) and the UNSURE one (a satellite
  view of central Baku with no track visible, on baku-city-circuit) came off
  with their credits; both places are now in `photoless.json`.
  Replacements come in a later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | F1 circuits | 18 | 16 | 1 | 1 | 2 | 2 |

  No shared-photo groups, no conflicts, no place-level flags.
- **El Escorial audit (2026-12-12, wrong photos out; no photo added):**
  every stored photo of the El Escorial catalog (`landmarks.elescorial.js`,
  region `el-escorial`; no packs) was reviewed by eye, and a second reviewer
  re-checked the WRONG verdicts (all upheld; one, asador-del-rey's first
  photo, downgraded to UNSURE, so removed either way). Paintings and
  engravings count as WRONG (the owner wants photos). WRONG and UNSURE
  photos came off their place with their credits; places left with none
  are in `photoless.json` ("Photo audit 2026-12-11: ..."). Replacements
  come in a later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | El Escorial | 217 | 65 | 145 | 7 | 152 | 32 |

  All 28 El Escorial groups in `photoDupes.pending.json` (30 places) were
  resolved and removed (none left). Most were town, street, forest and
  mountain views shared by several restaurants, parks and buildings; those
  came off every place. Seven stay on the one place they show: two Abantos
  photos on `monte-abantos`, the Casa de la Compaña photo on
  `casa-de-la-compana`, the monastery view on `monasterio-el-escorial`, and
  three Primera Casa de Oficios photos on `primera-casa-de-oficios`. No
  photo was marked right for two places.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:el-escorial:monasterio-de-prestado` (location): the Monasterio
    de Prestado was in El Escorial (the villa) near San Bernabé, but its
    coordinates and photos pointed to the San Lorenzo church.
  - `catalog:el-escorial:casita-del-infante` (location): its longitude
    (-4.165) looks about 1 km west of the Casita de Arriba; verify.
- **Frankfurt audit (2026-12-12, wrong photos out; no photo added):** every
  stored photo of the Frankfurt catalog (`landmarks.frankfurt.js`; no packs)
  was reviewed by eye. The 3 WRONG photos came off with their credits: a
  world map and an airliner in flight on `frankfurt-airport` (it keeps its
  other photos), and the one photo on `european-central-bank` (the Euro sign
  sculpture at Willy-Brandt-Platz), which is now in `photoless.json`. Replacements come in a later PR after a
  by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Frankfurt | 34 | 31 | 3 | 0 | 3 | 1 |

  No shared-photo groups, no conflicts, no place-level flags.
- **Lake Como audit (2026-12-12, wrong photos out; no photo added):** every
  stored photo of the Lake Como catalog (`landmarks.lakecomo.js`, region
  `lake-como`; no packs) was reviewed by eye. WRONG and UNSURE photos came
  off their place with their credits; places left with none are in
  `photoless.json` ("Photo audit 2026-12-11: ..."). Replacements come in a
  later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Lake Como | 93 | 62 | 26 | 5 | 31 | 13 |

  All 8 Lake Como groups in `photoDupes.pending.json` were resolved and
  removed (none left); each photo now stays only on the place it shows:
  Argegno on `argegno-waterfront`, the Broletto and Piazza San Fedele on
  `como-historic-center`, San Lorenzo church on
  `chiesa-di-san-lorenzo-tremezzo`, Lenno's Piazza XI Febbraio on
  `piazza-xi-febbraio-lenno`, Menaggio's Piazza Garibaldi on
  `piazza-giuseppe-garibaldi-menaggio`, Villa Erba on `villa-erba`, and the
  Isola Comacina banner on `isola-comacina-viewpoint`. No conflicts, no
  place-level flags.
- **Madrid audit (2026-12-12, wrong photos out; no photo added):** every
  stored photo of the Madrid catalog (`landmarks.madrid.js`; no packs) was
  reviewed by eye in two batches. WRONG and UNSURE photos came off their
  place with their credits; places left with none are in `photoless.json`
  ("Photo audit 2026-12-11: ..."). Replacements come in a later PR after a
  by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Madrid | 283 | 204 | 56 | 23 | 79 | 9 |

  All 4 Madrid groups in `photoDupes.pending.json` were resolved and removed
  (none left): four generic ice-cream stock photos shared by
  `heladeria-mistura` and `heladeria-veneta` were WRONG for both and came
  off both, leaving both photo-less. No conflicts, no place-level flags.
- **Milan audit (2026-12-12, wrong photos out; no photo added):** every
  stored photo of the Milan / Monza catalog (`landmarks.milan.js`; no packs)
  was reviewed by eye in two batches; a second reviewer spot-checked
  milan-2 and confirmed it (one photo, curva-parabolica-monza's fourth,
  downgraded from WRONG to UNSURE, so removed either way). WRONG and UNSURE
  photos came off their place with their credits; places left with none are
  in `photoless.json` ("Photo audit 2026-12-11: ..."). Fewer photos changed
  which stops the onboarding days pick, so
  `scripts/build-onboarding-routes.mjs` was re-run (`onboardingRoutes.json`:
  only the 13 new Milan legs added; stored legs unchanged). Replacements
  come in a later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Milan / Monza | 322 | 172 | 124 | 26 | 150 | 18 |

  All 18 Milan groups in `photoDupes.pending.json` were resolved and removed
  (none left). Nine photos stay on the one place they show: the two Piazza
  del Duomo views on `piazza-del-duomo`, the cathedral from the piazza on
  `duomo-di-milano`, `Autodromo_Monza.jpg` on `autodromo-nazionale-monza`,
  the Monza circuit satellite view on `monza-park`, the Iron Crown on
  `cappella-di-teodolinda-corona-ferrea`, and the four Via Italia house
  photos on `via-italia-monza` (off `antica-trattoria-delluva-monza`). The
  other nine (the Galleria interiors shared by the restaurants and cafés
  inside it, generic gelato photos, and two Villa Reale photos shared with
  `derby-grill-monza`) came off every place. No photo was marked right for
  two places.

  Flagged, not changed (place-level problems seen during the review):
  - `catalog:milan:the-last-supper` (category): an artwork, not a place; the
    real place is the Santa Maria delle Grazie refectory, which is listed
    too.
  - `catalog:milan:duomo-rooftops` (location): 45.4643,9.1901 is west of the
    cathedral in the piazza, not on the roof.
  - `catalog:milan:via-italia-monza` (location): 45.6094,9.2738 is in Monza
    Park, about 2.7 km north of Via Italia in the center (about
    45.584,9.274).
- **Paris audit (2026-12-12, wrong photos out; no photo added):** every
  stored photo of the Paris catalog (`landmarks.paris.js`; no packs) was
  reviewed by eye. The 1 WRONG and 2 UNSURE photos came off with their
  credits; each was its place's only photo, so `fondation-louis-vuitton`,
  `musee-du-quai-branly` and `philharmonie-de-paris` are now in
  `photoless.json`. Replacements come in a later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Paris | 51 | 48 | 1 | 2 | 3 | 3 |

  No shared-photo groups, no conflicts, no place-level flags.
- **NYC audit (2026-12-13, wrong photos out; no photo added):** every
  stored photo of the NYC catalog (`landmarks.nyc.js`; no packs) was
  reviewed by eye in two batches. WRONG and UNSURE photos came off their
  place with their credits; places left with none are in `photoless.json`
  ("Photo audit 2026-12-11: ..."). Replacements come in a later PR after a
  by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | NYC | 411 | 268 | 123 | 20 | 143 | 2 (birdland-jazz-club, raos) |

  The 1 pending NYC group in `photoDupes.pending.json` was resolved and
  removed: the Battery Park/Staten Island Ferry NARA photo was WRONG for
  `staten-island-ferry` (the boat shown is the Circle Line, not the ferry)
  and stays only on `the-battery`. No conflicts, no place-level flags.
- **Switzerland audit (2026-12-13, wrong photos out; no photo added):**
  every stored photo of the Switzerland catalog (`landmarks.switzerland.js`;
  no packs) was reviewed by eye. The 2 WRONG and 1 UNSURE photos came off
  with their credits; each was its place's only photo, so `bear-park-bern`,
  `pilatus-kulm` and `swiss-museum-of-transport` are now in
  `photoless.json`. Replacements come in a later PR after a by-eye review.

  | City | Checked | OK | Wrong | Unsure | Photos removed | Now photo-less |
  | --- | --- | --- | --- | --- | --- | --- |
  | Switzerland | 58 | 55 | 2 | 1 | 3 | 3 |

  No shared-photo groups, no conflicts, no place-level flags.

- **Photo replacements (2026-12-13):** for nine cities (Frankfurt, Madrid,
  Miami, Milan, Park City, Philadelphia, San Francisco, Silicon Valley,
  Switzerland; Villanova had no candidates), every Commons candidate found
  for a `photoless.json` place was reviewed by eye and only the APPROVEd
  ones were added, each with its credit (`imageCredits.js` for catalog
  places, inline `imageCredits` for packs). 30 places gained at least one
  photo and came off `photoless.json`. Three places had more approved
  candidates than the 4-photo cap and were capped to 4 well-spread ones:

  | City | Candidates approved | Places now with a photo | Capped from |
  | --- | --- | --- | --- |
  | Frankfurt | 1 | 1 | - |
  | Madrid | 0 | 0 | - |
  | Miami | 6 | 6 | - |
  | Milan | 2 | 1 | - |
  | Park City | 15 | 1 (Utah Olympic Park) | capped from 15 to 4 |
  | Philadelphia | 35 | 14 | Carpenters' Hall capped from 9 to 4, Franklin Square capped from 11 to 4 |
  | San Francisco | 5 | 3 | - |
  | Silicon Valley | 2 | 2 | - |
  | Switzerland | 9 | 4 | - |

  Dropped (capped) files, all REJECTed on nothing but the 4-photo limit:
  Carpenters' Hall (`pack:philly:osm-w261314259`) kept the front facade, the
  cupola close-up, the courtyard entrance and the historic B&W facade;
  dropped the panoramio front view, the second Reading Tom park view,
  CarpentersHall01, the 2015 evening view and the Bestbudbrian front view
  (all near-duplicate front-on shots). Franklin Square
  (`pack:philly:osm-w705322048`) kept the general park/fountain/carousel
  view, the mini-golf (Independence Hall replica), one carousel figure and
  the fire department memorial; dropped the NRHP plaque, the burial plaque,
  two more carousel figures and three more carousel/fountain wide shots
  (duplicating the kept angles). Utah Olympic Park
  (`catalog:park-city:utah-olympic-park`) kept an overview (pool, ski jumps,
  Psicobloc wall together), the bobsled/luge track, the entrance with the
  ski-jump towers and the zipline/ropes course tower; dropped the other 11
  (mostly more ski-jump-tower and bobsled-track shots of the same features).
  No new shared-photo groups; `photoDupes.pending.json` untouched. Ran
  `node scripts/rehash-packs.mjs` for the touched packs (miami, philly,
  san-francisco, silicon-valley).

## City picker flicker in onboarding (2026-12-10)

- **Cause:** the where-am-i row (`WhereAmI.jsx`) sits in the page above
  the onboarding step, and onboarding hid only its "At ..." chip. Near a
  landmark, GPS drift crossed the 30 m Check in line
  (`QUICK_CHECKIN_METERS`), so the "Check in" pill came and went, the row
  went 42px to 6px and back, the step moved 36px each time, and the
  fit-to-screen net (`useFitToScreen.js`) re-zoomed it (0.949 to 0.997):
  the Mapr line rewrapped, the tiles resized and taps missed.
- **Fix:** the row isn't rendered at all (no `--whereami-h`) while the
  onboarding flow shows or the Test tab's Official Onboarding is open,
  inline or full screen (`src/lib/whereAmIHold.js`, held by `Onboarding.jsx`
  and `OfficialOnboardingLab.jsx`). The `body.onboarding-open` CSS rule now
  hides the whole `.where-am-i-row` too. The quick check-in elsewhere and
  the onboarding's own check-in step (`TripCheckinStep`) are unchanged.
- **Open:** checked in jsdom (no DOM change above the step, no zoom change)
  and A/B in the iPhone 17 Simulator before the fix; not yet re-checked on
  a real phone.

## "Verified visit" badge on ratings (2026-12-10)

- **What shipped:** a review shows "Verified visit" only when the server has
  confirmed its author has a verified check-in at that place: the place
  page's reviews list (verified reviews listed first), your own rating line
  on a place page, Landmarks tiles next to "Rated", and My Mapr Ratings.
  Unverified ratings still show, without the badge.
- **How:** `api/_lib/verifiedVisit.js` stamps `verifiedVisit` (+
  `verifiedVisitAt`) on `reviews/{uid}_{landmarkId}`, called from
  `api/verify-checkin.js` after a verified check-in and from
  `api/review-verified-visit.js` after the app saves a rating, so either
  order works. `firestore.rules` stops clients from setting or changing the
  two fields.
- **Open:** the `verifiedVisit` rules tests in `scripts/rules-test.mjs` run
  in CI only; they weren't run locally because this machine has no Java for
  the Firestore emulator.
- **Open:** `CHECKIN_RADIUS_ON` is off, so a check-in from anywhere is
  verified. Until the radius comes back, "Verified visit" means a real
  check-in at a catalog place, not GPS-proven presence there.

## Phone verification after sign-up (2026-12-10, NOT verified live)

- **What:** a brand-new account verifies its phone number (Firebase Phone
  Auth) before onboarding goes on: "Verify your number"
  (`src/components/PhoneVerifyScreen.jsx`), no skip. Who sees it is
  `src/lib/needsPhoneVerify.js`: signed in, not a guest, no `phoneNumber` on
  the Firebase Auth record, and a new account in onboarding. Accounts that
  finished onboarding are never asked.
- **Where:** web sign-up (Profile shows it before `<Onboarding>`, also when
  the flow auto-starts for a 'new' account, so a relaunch mid-flow asks
  again); the iPhone guest run right after the sign-up step links the
  account, and on a restart at or past sign-up (`OfficialOnboardingFlow`,
  real mode only). The Test tab's lab has no phone step.
- **Open:** the **Phone** sign-in provider must be enabled in the Firebase
  console (Authentication > Sign-in method) or every send fails with
  "Phone verification isn't working right now". Check the web's reCAPTCHA
  domain list and the iOS native path on a device, light and dark mode.
- **Open:** a number confirmed this session is remembered in memory only
  until the auth user refreshes; a relaunch reads `phoneNumber` from Firebase
  Auth again.
## Mapr taste simulation (2026-12-10)

- **Done:** `scripts/mapr-taste-simulation.mjs` runs fake users with a
  hidden taste through the real Mapr ranker (`rankPlaces`, the real taste
  profile, aspect tally and item similarity) on the real Miami and Philly
  catalogs. Results and the wiring are in
  `docs/mapr-taste-simulation/README.md` (`results.csv` has every number).
  No app code changed.
- **Finding (random 20% held-out set per user, fake users with a kind
  preference):** pairwise accuracy rises from 69% at 5 own ratings to
  73.5% at 50, then falls to 69% at 200; precision@10 peaks near 37% at
  15-50 ratings and falls to 26% at 200 (random 10%). 90% is never
  reached (pure feature ceiling 95% pairwise). The scorer-parts ablation
  shows why: the kind boost's spread overtakes the tag scores' at 75
  ratings and is about 3x larger by 200; without it (tag + aspect only)
  pairwise keeps rising to 77.6% at 75 and is 74.8% at 200 (+6 points),
  though its precision@10 also falls after 30 ratings. Other users help
  a new user (+5.5 pairwise, +8 precision@10 at 10 ratings with 1,000
  others); a clone of 50 users x 30 ratings came within 2 points of our
  pairwise plateau. With tiers cut against each user's own visits
  (instead of their whole city, where ~80% of ratings are "highly
  recommend") the curve no longer falls (77% at 200).
- **Open:** whether to cap or normalize the kind boost is an owner
  decision; no app changes were made. Place qualities and users are
  synthetic; NCF, exploration and community picks were left off and are
  not measured.

## Email verification removed for new accounts (2026-12-09)

- **Why:** the owner wanted fake test accounts to run onboarding.
- **Done in code.** Sign-up sends no verification email, and onboarding has
  no "Verify your email" step or "Check your inbox" note. Tips (share,
  react, report), follows, adding a landmark, a rating that creates a
  landmark and community photo uploads need only a signed-in account that
  isn't a guest: the verified-email checks became not-a-guest checks in
  `api/post-tip.js`, `api/tips.js`, `api/follow.js`,
  `api/verify-landmark.js` and the `community_photos` / `custom_landmarks`
  create rules. Guests are still refused. Admin checks are unchanged (still
  a verified email). Settings still shows whether the email is verified,
  with the resend button, for information only.
- **Open:** spam and abuse protection now relies on the guest checks (and
  the existing rate limits) only. Revisit if fake-account abuse shows up.

## Mapr Pro purchases (StoreKit 2) (2026-12-09, NOT verified live)

- **Done in code.** Mapr Pro: $9.99/month or $59.99/year (each with a 7-day
  free trial when Apple says the user is eligible), and a Trip Pass $4.99
  per trip (consumable, no subscription). Purchases go through the Swift
  plugin MaprStore (`ios/App/App/MaprStorePlugin.swift`, registered in
  `MainViewController.swift`) and `src/lib/purchases.js`.
- **No Lifetime (owner, 2026-12-09):** the owner dropped the Lifetime
  purchase. The paywall has three plans (Monthly, Annual, Trip Pass) and
  there are three products.
- **Offer after onboarding:** after the last onboarding step and before the
  Map, three screens: "Try Mapr Pro free for 7 days" (trial timeline),
  "Don't lose your free trial" (notification ask, skipped if notifications
  are already on), "Unlock Mapr Pro" (plan picker, annual pre-selected,
  Restore purchases, Terms, Privacy Policy). Every screen has X / "Not now"
  straight to the Map. Shown once per account
  (users/{uid}/private/main.monetizationOnboardingSeen,
  `src/lib/monetizationOnboarding.js`; rules test in
  `scripts/rules-test.mjs`) and never to Pro users. The Test tab's Official
  Onboarding simulation shows them too and buys and saves nothing.
- **Pro on the phone** = server entitlements/{uid}.pro OR a verified
  StoreKit entitlement, cached in localStorage `lh.storePro.{uid}` and
  re-checked with the store at sign-in, on coming back to the front and on
  every transaction update (`src/lib/useStoreEntitlementsSync.js`, a store
  answer with no Pro clears it); `isProCached` (in `src/lib/offlineCheckins.js`)
  reads both, and also counts an active Trip Pass. `src/lib/proStatus.js`
  `userHasPro` is the account check the offer uses. Restore purchases is on
  the paywall; cancelling is in iOS Settings. APP_HELP updated.
- **Products that don't load:** the three screens still show, but the
  paywall loads them again and its button never buys until they load (it
  tries once more on the tap, shows the store's plain error if they still
  don't, and if the trial words were wrong it fixes them and waits for
  another tap).
- **Open: nothing sends the trial-end reminder yet.** The trial screens
  promise one ("Day 5 — We'll remind you before your trial ends", "We'll
  remind you 2 days before your trial ends"). It needs a server job (App
  Store Server Notifications, or a scheduled push from the trial start
  date) before or right after launch. App Review risk if it's missing.
- **Open: server-side verification of App Store purchases.** The server
  (`api/offline-checkin.js`, `api/_lib/entitlements.js` isPro) still reads
  only entitlements/{uid}. A StoreKit-only Pro user gets unlimited offline
  check-ins on the phone, but the server's 5-a-day limit still applies at
  sync until an endpoint verifies the signed transaction (JWS, e.g. with
  `@apple/app-store-server-library`) and writes entitlements/{uid}.
- **Open: prices on screen are fixed USD strings**, not the App Store's
  localized prices.
- **Trip Pass** is recorded on the phone only (localStorage
  `lh.tripPass.{uid}`, `[{ id, until }]`). The trip has no id, so the id is
  the city plus the first stop's start (`tripPassFor` in purchases.js); the
  app has no "active trip" either, so a pass counts as Pro on the phone
  (`isProCached`: no offline check-in limit) until the trip's last stop
  ends, or the end of the day it was bought if that's later. Buying one
  without a trip is refused before the App Store is asked. Ask to Buy: a
  pending Trip Pass is kept in `lh.tripPassPending.{uid}` (`[{ id, until, at }]`)
  and recorded when a Trip Pass "transactionUpdated" arrives
  (`settlePendingTripPass`, called from useStoreEntitlementsSync); one
  older than 7 days is dropped. **Open:** the server doesn't know about it
  (same as store Pro, above).
- **Open: Trip Pass is device-local** (localStorage), not synced to the
  server or the account's other devices, and a JS crash between the native
  finish and the recording can lose it (a consumable isn't in Restore).
- **Open: MaprStore is only compiled by the nightly TestFlight workflow**,
  not PR CI, so a Swift break shows up there first.
- **App Store Connect checklist (owner):**
  - [ ] Subscription group "Mapr Pro".
  - [ ] Auto-renewable `com.landmarkhunters.app.pro.monthly`, $9.99, with a
    7-day free trial introductory offer.
  - [ ] Auto-renewable `com.landmarkhunters.app.pro.annual`, $59.99, with a
    7-day free trial introductory offer.
  - [ ] Consumable `com.landmarkhunters.app.trippass`, $4.99.
- **Not verified:** a sandbox purchase, trial, restore and cancel on a real
  iPhone, and the three screens in light and dark mode.

## Park City facts (2026-12-09)

- **The owner's 34 places** (`src/data/landmarks.parkcity.js`) re-checked
  against their sources. Lines a source confirmed stay, the rest were
  rewritten to what the page says or dropped (unconfirmed), and new sourced
  lines were added. Before: 64 places, 158 facts (56 on the 34). After: 64
  places, 217 facts (130 on the 34, 87 on the 30 restaurants). Every fact names its place and cites
  an https page; no coordinate changed (Matilda and Cortona keep their OSM
  pins).
- **Sundance:** no Park City line presents the festival as current. The
  Egyptian Theatre's "venue of the Sundance Film Festival" line went: no
  source dates its festival years (Wikipedia says only "almost as long as
  the festival has existed"; the Historic Park City Alliance says the 2026
  festival was the last in Park City). A dated line ("was a Sundance Film
  Festival venue from <year> until 2026") can come back with a source.
- **Deer Valley East Village** (deleted 2026-12-16, no photo): the expansion was announced in August 2023,
  as Deer Valley's own Expanded Excellence page on East Village says
  (expandedexcellence.deervalley.com). The trail-map release the
  research cited does not give that date.
- **Dropped as unconfirmed:** Park City Mountain's halfpipes, Miner's
  Park's Holiday Lights line, and both Lookout Cabin lines.
- **Dropped under the rules:** Handle's Michelin line (awards), Kimball Art
  Center's free-admission line (price), and the closure lines for Guardsman
  Pass and Swaner (hours). Guardsman's `seasonalClosure` stays, still
  citing skysync.
- **Summaries:** no meals, "free" or closures. The Eating Establishment,
  High West (whiskey saloon; it distills in Wanship), Royal Street Café,
  Lookout Cabin, Guardsman Pass and Kimball Art Center were reworded.
  Five5eeds' founding line lost its current-owner half.
- **Restaurant rulings (coordinator, 2026-12-09):** dropped Nelson Cottage's
  "run by High West" line (parent company), Ruth's Chris's three Ruth
  Fertel / New Orleans lines (chain history) and Sammy's owner-biography
  line; The Hirsch's line lost "an Auberge Collection hotel" (chain).
  Lookout Cabin's address is now OpenStreetMap's (way 1072075417, Lift
  Road, Summit County) instead of the unconfirmed "Mid-station of the
  Orange Bubble Express".
- **Review fixes (2026-12-09):**
  - Swaner's transfer line now says USU and the Swaner board announced the
    transfer in January 2010. Its acreage is "more than 1,000 acres" (it
    cites Wikipedia, which gives 1,200).
  - Opinion and marketing words removed or their lines dropped: Firewood
    "freshest", Royal Street "creative", Main Street "sip and stroll",
    Viking Yurt "fine dining experience" (summary too), Tupelo "artisanally
    sourced", The Hirsch "signature dishes", KANEO "celebrates the roots",
    Woodward "for all ages", High West's pot-still line.
  - Owner and biography detail dropped: Sammy's Mileti's line, Nosh's
    founders, Bridge Cafe's founder background (the 2008 opening stays),
    Big Dipper's 2018 buyer, Bartolo's family recipe, Hearth and Hill's
    founders (the 2018 opening stays).
  - Padding dropped: Riverhorse's second patio line, Glitretind's lodge
    lines (only restaurant lines stay), Fireside's repeated four-course
    lines, Woodward's and Snowed Inn's extra lines, and the lines that only
    restated the summary (Saltbox, Hearth and Hill, Kuchu Shabu, Bartolo's,
    Tupelo).
  - Utah Olympic Park, Snowed Inn and Main Street lines now name their
    place. Riverhorse's summary is "An American restaurant on Main Street."
- **Tests:** `src/data/parkcityFacts.test.js` runs `checkPlace` on all 64
  places, checks https sources both ways, the 5-fact floor with a named
  SHORT list (count and reason per place), and that no line calls Sundance
  current. `parkcity.test.js` now expects exactly Miner's Park and Lookout
  Cabin to have no facts.
- **Still open:** 45 places are under 5 facts (the SHORT list): Miner's
  Park and Lookout Cabin have none; Resort Center Ice Rink, Matilda and
  Bartolo's have one.
  They need new research.
## Abacos facts (2026-12-09)

- **Shared rules:** every Abacos fact and summary (32 built-in landmarks,
  no packs, no tips) now passes `src/data/factRules.js` `checkPlace`, and
  every fact cites an https page. `src/data/abacosFacts.test.js` checks
  both, the 5-fact floor (9 listed exceptions, each with its reason), the
  Powell Cay correction, and that the Wyannie Malone Historical Museum has
  no closure or hours line. `src/data/abacos.test.js` drops its own
  "3 facts each" check for the shared `checkPlace` and fails on any en or
  em dash.
- **Facts (`src/data/landmarks.abacos.js`):** every old fact was checked
  against a page. 96 facts -> 153, all on https pages (2 old sources were
  http). Of the 96: 36 kept as written, 48 reworded to name the place or
  match the page, 1 corrected, 11 dropped because no page states them
  (lighthouse's 101 steps, the Commissioner's house under the Byrle
  Patterson garden, Hope Town Inn's 50 slips, the Sail Shop's
  third-generation seamstress, Joe Albury's Cacique Award and Joe's
  mahogany half-models, Willard Albury building "by eye", Nipper's owners,
  Grabbers' Fisher's Bay dock, the Green Turtle Club's 2004 buyers, Bluff
  House's "first and oldest resort" claim). 76 new facts added, and one
  more on review (Abaco Beach Resort's two pools and tennis courts,
  Southern Boating).
- **Dropped on review (9):** marketing: Hope Town Inn's "wide selection of
  rums". Current status that goes stale: the Albert Lowe Museum's "main
  room has since reopened", Gillam Bay's 2014 erosion line, Abaco Inn's
  "residents arrive by boat to eat". Repeats and padding: Nipper's "long
  stretch of sand" (a teaser on the Grabbers page), Grabbers' beachfront
  line, Coco Bay's "shallow, sheltered and warm", Tahiti Beach's
  knee-deep crescent (two of its three sandbar lines stay), Tranquil
  Turtle's "island food on a patio deck". Great Guana Cay's boat line no
  longer names the Albury's Ferry operator. Man-O-War's "no liquor"
  (Wikipedia) and Joe's Studio's shed line stay.
- **Count:** 23 places have 5 or more (19 with 5, 3 with 6, 1 with 7);
  none did before.
- **Short (9):** Tahiti Beach 4, Hope Town Inn & Marina 4, Abaco Inn 4,
  Joe's Studio 3, Nippers 4, Grabbers 2, Gillam Bay 4, Coco Bay 4,
  Tranquil Turtle Beach Bar 4. No other page found states more about them.
- **Correction:** Powell Cay lies about three miles northeast of Coopers
  Town on Great Abaco (Sail Abacos), not "about 2 nautical miles" across
  the Sea of Abaco (Waterway Guide). Fact and summary both say so.
- **Loyalist Memorial Sculpture Garden:** its sources differ on the two
  central bronzes (bahamas.com: two girls; Abaco Sun: two Loyalist
  women), so its facts and summary say "two life-size bronze Loyalist
  figures". The trivia question ("one bronze child holds a conch shell")
  is unchanged. New Plymouth's own line, from Wikipedia, still says "two
  Loyalist women".
- **Summaries:** all 32 rewritten as one plain sentence naming the place.
  Each states only what a fact on the same place states: no opinion or
  marketing words ("quiet", "recognizable", "destination"), no "largest
  marina in the Bahamas (200 slips)", private beach or pickleball on Abaco
  Beach Resort, no "red and white" on the lighthouse, no routes on the
  airport, no subject-less fragments. Facts that opened with "The garden",
  "The museum", "The bar" or "The groundbreaking" now name their place.
  Missions are unchanged. Coordinates unchanged.
- **Museums and Hurricane Dorian:** the Wyannie Malone Historical Museum
  keeps no line about closures, reopening or hours (owner's rule for this
  pass); its facts stop at the 1999 Hurricane Floyd damage and the new
  building's 2001 opening. The Albert Lowe Museum's line that Hurricane
  Dorian damaged it in 2019 and its main room has since reopened
  (altonloweart.com) was dropped as a current-status line that goes
  stale. Re-check both museums' status before adding any visit line.
- **Open:** Grabbers' one source on its pool is Uncommon Caribbean's
  "Gone too soon for Grabbers" post. OpenStreetMap has no Grabbers element
  near Great Guana Cay (Nominatim and Overpass, 2026-12-09, including
  `disused:` and `was:` names), so OSM neither shows it open nor tags it
  closed; it stays. Whether it is still open is unconfirmed.
- **APP_HELP:** `api/_lib/appHelp.js` now says each Abacos page has
  "quick facts" (was "3 quick facts").
- **Not verified live** on a phone.

## Silicon Valley facts (2026-12-09)

- **Built-in landmarks** (`src/data/landmarks.siliconvalley.js`): every fact
  now cites an https page (`factSources`). Before: 99 landmarks, 990
  unsourced facts. After: 96 landmarks, 564 sourced facts. The researcher's
  lines were applied as checked (4 sourced, 583 rewrites, 34 corrected where
  a page contradicted the old line, 31 new; 339 unverified dropped), then
  44 reworded and 101 dropped, and 13 added (an OSM line each for Evvia and
  Dutch Goose; two OSM lines for the Palo Alto Creamery; Sand Hill
  Sundeck's own page; four RAMAC Park lines for the IBM memorial; Cisco's
  2024 move to Santana Row; Atari's Moffett Park headquarters; Applied
  Materials' Bowers Avenue move in 1974).
- **Review rulings (2026-12-09), the same as San Francisco's:** no stock
  listing, IPO, share, valuation, revenue, deal size, funding amount or
  sales count lines (Nvidia, Netflix, eBay, Yahoo, Oracle, Cisco twice,
  Palantir, GoPro, Dolby, Applied Materials, Netscape; Logitech's
  one-billionth mouse; Steve Jobs's Adobe shares; the 50 Apple I and eight
  HP oscillator sales; YouTube's fundraising). No executives, staff or
  personal biography (Whitman, Sean Parker, James Morgan, Hurley, Ray
  Dolby's Ampex years, MacNiven's career and book, Musk's removal as X.com
  CEO, Sandy Lerner's firing, Trip Hawkins's Apple job and exit, Woodman's
  parents, Richard Miller, Masatoshi Shima). No off-site lines (Oracle
  Nashville, Yahoo and Apollo, PayPal and Braintree, Stripe Press, Varian
  and Siemens, StubHub, Netflix's Los Angeles studios, Logitech's Lausanne
  headquarters, the a16z founding line on The Quad). No owner changes at
  small venues (Alpine Inn's Rossotti and 2018 buyers, Red Rock's 2020
  sale, the Fox Theatre's 2010 buyers), events (Memorial Church and
  Rengstorff House weddings, Red Rock's open mic), opinion or comparison
  ("successfully", the PARC critics, "began a new era", St. Michael's
  Alley's "first coffeehouse"). A dated "first" about something done at
  the site stays (Fairchild's integrated circuit, SRI's mouse prototype,
  Dolby's LCRS soundtrack, Intel's 4004, Varian's Stanford Industrial Park
  lease).
- **Corrections carried into summaries and tips:** Infinite Loop was Apple's
  headquarters from 1997 (opened 1993) and its Apple Store closed in January
  2024; the Stanford Dish was built in 1961; Google leased the Googleplex in
  2003 and bought it in 2006; History Park is 16 acres; Guadalupe River Park
  is 120 acres and about 2.6 miles; Lick Observatory was built from 1876 to
  1887; Doc Herrold experimented with radio from 1909 and began regular
  broadcasts in 1912. Summaries rewritten plain for 72 landmarks; 25 tips
  dropped and 34 rewritten.
- **Renamed (ids unchanged):** "Oracle HQ" is "Oracle Redwood Shores
  Campus", "Cisco Current HQ" is "Cisco Tasman Drive Campus", and "Peninsula
  Creamery" is "Palo Alto Creamery", as OpenStreetMap (node 13412735437,
  once "Peninsula Fountain & Grill") and its own site name it. Its old
  "Hamilton Avenue" line was wrong (that is a sister restaurant on its
  page); it is on Emerson Street. The new names are added to
  `scripts/osm-import/research/sv/catalog-names.json`.
- **Removed:** Calafia Café (closed August 2018), Il Fornaio Palo Alto (not
  in OpenStreetMap; Il Fornaio's locations page no longer lists Palo Alto)
  and Bird Dog (not in OpenStreetMap at 420 Ramona Street). Their
  `imageCredits`, `ratingSourceIds.json`, `no-match.json` and
  `docs/photos-missing.md` entries went with them; none had onboarding
  route legs, missions or trivia. **Kept:** Evvia Estiatorio (OSM way
  132527968) and Dutch Goose (OSM node 10218194795), both open in
  OpenStreetMap, though dutchgoose.com is a parked domain.
- **Former headquarters:** Oracle (HQ 1989 until the 2020 Austin move),
  Palantir (before the 2020 Denver move), Y Combinator (before the 2023 San
  Francisco move) and Cisco's Tasman Drive campus (before the 2024 Santana
  Row move) are buildings seen from the street, in the past tense. The IBM
  Building 025 memorial keeps its RAMAC Park site; its "Almaden lab nearby"
  tip is gone (IBM Research left Almaden in 2025).
- **Under 5 facts** (each with its reason in the test): Oracle 4, Cisco
  Tasman Drive 4, Genentech 4, Alpine Inn 4, Madera 3, Coupa Café 2, Evvia 1,
  Nikola Tesla statue 0, Dutch Goose 1, Red Rock Coffee 2, The Village Pub 2,
  a16z The Quad 1, IBM memorial 4, Sand Hill Sundeck 2, Center of Santa
  Clara Valley plaque 0, Fox Theatre 4, Original Joe's San Jose 0, San Pedro
  Square Market 3, St. Michael's Alley 4, a16z Menlo Park 3. **Still open:** Evvia, Dutch Goose, the Tesla statue and
  the binary plaque wait for the Firecrawl pass to find a page about them.
- **Place packs** (`public/places/silicon-valley/`): before 118 places, 508
  facts (267 cited, 241 not); after 118 places, 304 facts, all cited. Every
  "Address:" line is gone; tag lines cite the place's own OSM element or
  Wikidata item, and an OSM or Wikidata "founded in" line that repeated a
  web line is dropped. Michelin, chain, sister-restaurant, owner, family,
  chef and staff lines, celebrity-diner anecdotes, schedules, events (open
  mic, comedy nights, author events, Oktoberfest), rankings and marketing
  ("paperback revolution",
  "family recipes", "to bring the tradition") are out, and every fact names
  its place. `web-facts.json` mirrors the changes for Silicon Valley keys
  only. Packs rehashed; the rebuild from packs is lossless
  (`rebuildPacks.test.js` covers Miami, Philly and Silicon Valley).
- **After the Philly merge (#952, 2026-12-09):** the stricter shared rules
  flagged 16 lines, all false positives. Fixed by rule, not by cutting:
  `factRules.js` now passes a public body by the shape of its name
  ("City of", "County of", "Town of", "State of" or "University of" at the
  start; University, College, County, Township, Department, Services,
  Administration, Authority, Commission, Foundation, Society, Association,
  Trust, Conservancy or District at the end, possessive department names
  included), with "Team San Jose" and "Menlo Park" added to `OWNER_ORGS`.
  A person after the name is still flagged ("University of Miami graduate
  Ana Ruiz"), and owners joined by "and" must each be an organisation
  ("Ana Ruiz and Temple University" is flagged); an "and" name ending like
  an organisation counts whole only when listed, so "San José Parks,
  Recreation and Neighborhood Services" is in `OWNER_ORGS`. "Owned and operated" passes only for such a body ("by the
  University of California"). Two lines were reworded instead: NASA Ames
  "founded in 1939 as a National Advisory Committee for Aeronautics
  laboratory" (was "the second ..."), and the San Jose Improv "began in 1903
  for Monterey landowner David Jacks, namesake of Monterey Jack cheese"
  (Wikipedia: "under the ownership of"; `web-facts.json` updated).
  **Dropped in the eye-sweep:** History Park's "History San José runs
  History Park as well as the Peralta Adobe and Fallon House" (the
  operator's other sites) and MacArthur Park's Wikidata National Register
  line (Q55757596 is the Hostess House building, not the restaurant;
  `overrides.json` `dropFacts` keeps it out of a re-import).
  **Coordinate check:** all 26 pack places with a Wikidata item sit within
  1 km of the item's P625 (largest: Elizabeth F. Gamble Garden 675 m,
  Redwood Grove 370 m, Picchetti Winery 312 m; WORKS San José has none),
  and only the Hostess House was a different thing.
- **Final review fixes (2026-12-09):** the org-name shape is tighter: a
  "City of / University of ..." name stops at its place (one to three
  words) and takes "'s" only before a department word, and an ending name
  ("... County", "... University") has no "of" in it, so "University of
  California Professor Ana Ruiz", "City of San Jose Councilmember Ana Ruiz",
  "City of Palo Alto's Ana Ruiz", "Joe Smith of Santa Clara County" and
  "Ana Ruiz of Stanford University" are flagged again as on main. A place
  is one or two words and never a title ("City of Sunnyvale Mayor Ruiz" is
  flagged; a three-word place such as East Palo Alto needs listing), and a
  "the <Surname>s" part is a family even in an "and" list ("the Smiths and
  the City of Palo Alto" is flagged), and a bare person name after "and"
  fails too ("the City of Palo Alto and Ana Ruiz"). The Jesuits,
  Franciscans, Benedictines, Giants and Sharks are allowed as institutions.
  No comma joins words into a shape-matched name ("Ana Ruiz, Stanford
  University" is flagged), so "City of Palo Alto's Open Space, Parks and
  Golf Administration" is listed in `OWNER_ORGS`; "<First Last>
  Foundation/Trust" and "... Family Trust" need listing too.
  NASA is in `OWNER_ORGS`. The Atari summary now says its headquarters was
  set up "around the time" of Warner's 1976 purchase, as its fact does. **Dropped:** YouTube's "stock deal" line; marketing lines
  (San Pedro Square "local artisan", St. Michael's Alley "helped launch the
  careers", Sand Hill Sundeck "seasonal Bay Area ingredients", Coupa
  "roasts ... locally", Local Union 271's suppliers, Vina Enoteca's farm,
  Meyhouse "rooted in Anatolian heritage", Little Sky "artisanal");
  financial lines (Levi's 20-year naming deal, PayPal Park "no public
  money", a16z's first fund and early investments, Palantir's In-Q-Tel
  investor, Great America's Prologis sale-leaseback); padding (a16z "lists
  its Menlo Park office first", the Performing Arts Center's Wikidata
  Taliesin line, which repeats its Frank Lloyd Wright Foundation line).
  Rengstorff House keeps "is used as a museum", its only line on what the
  house is now. **Renamed (ids kept):** "Atari Former HQ, Moffett Park" and
  "Former Loudcloud/Opsware Office". The X.com summary no longer cites the
  S-1 filing. Nola's summary reads "New Orleans".
- **`src/data/siliconvalleyFacts.test.js`** runs `checkPlace` on every
  built-in and pack place, needs an https source on every fact, holds the
  5-fact floor with the exception list above, checks own-page OSM and
  Wikidata sources, the removed landmarks, the moved headquarters (no "is
  headquartered" or "headquarters is", no "HQ" or "Current" in the names),
  no listing or financial lines, the Palo Alto Creamery name, the Infinite
  Loop, Dish and Googleplex dates, Great America's missing closing date and
  Filoli's style.
## San Francisco facts (2026-12-09)

- **Shared rules:** every San Francisco fact, summary and tip (110 built-in
  landmarks and 336 pack places) now passes `src/data/factRules.js`
  `checkPlace`, and every fact cites an https page.
  `src/data/sanfranciscoFacts.test.js` checks both, the 5-fact floor on
  built-in landmarks (19 listed exceptions, each with why), that a pack fact
  cites only its own OSM element or Wikidata item, that the five removed
  landmarks stay gone, the corrected Castro (February 6, 2026), Pier 39
  (September 1989) and Mission Dolores (October 9, 1776) dates, the LinkedIn
  office's name, and the Cliff House and former Twitter offices in the past
  tense. `scripts/osm-import/rebuildPacks.test.js` now holds the SF packs to
  a lossless rebuild too.
- **Built-in (`src/data/landmarks.sanfrancisco.js`):** every old fact was
  checked against a page; the researcher's rewrites, corrections and new
  facts were applied, facts with no page dropped, then the review pass
  dropped hours, self-descriptions, staff and owner lines, comparisons
  ("sole hotel", "one of three Liberty ships"), forecasts ("expected to
  oxidize", "net-zero energy goal"), padding about the wider area (Chinatown
  history on the gate, cable car system facts on the turntable, Japantown
  history on the pagoda, Coit Tower on Washington Square, the Greenwich
  Steps, Musk on Odeo, Buckmaster on Craigslist) and, on company pins,
  stock listings, deal sizes, funding and member or shopper counts. 3 facts
  added: LinkedIn's 2014 lease of the SoMa tower and its plan to put its SF
  staff in one building (Wikipedia), and the Waymo lot (OSM way 243464482,
  "Waymo vehicle parking", 87 m from the pin). 1,150 facts -> 715, all
  sourced (none were before); 91 of 110 have 5 or more. 60 summaries
  rewritten (rankings, "free", opinion, unsourced claims, the corrections
  below); 72 tips reworded and 14 dropped (prices, hours, tickets, unsourced
  claims).
- **Corrections applied everywhere** (facts, summaries, tips): Pier 39's
  sea lions arrived in September 1989, before Loma Prieta; Mission Dolores
  was founded October 9, 1776; Baker Beach is about half a mile long; the
  Castro Theatre's Wurlitzer left in 2015 and the theatre reopened February
  6, 2026; the Cliff House restaurant closed in December 2020; X left Market
  Square in September 2024; Slack moved to Salesforce Tower in 2023; Kezar
  Stadium was demolished in 1989; Grace Cathedral is Bodley's English Gothic
  design; SS Jeremiah O'Brien is at Pier 35; Tin How Temple's founding is
  "reportedly around 1852"; HF0's mansion was Roam co-living, not the 1000
  Fulton Hotel. (Ritual's Haight closure was applied, then dropped in review
  as a fact about a different café.)
- **Removed (5):** The Institute (its 5 checkable facts were about
  Salesforce Tower, not the club, and OSM has nothing at the pin);
  Vaillancourt Fountain (removal approved November 2025 and begun April 2026
  per Wikipedia; OSM way 27146056 notes the sculpture was removed in 2026);
  OpenAI Office, Anthropic Office and World Flagship Store (no page and no
  OSM feature within 70 m puts the company at the pin, and their facts were
  about the company). For each: entry, photo credits (6), and
  `ratingSourceIds.json` keys (4); The Institute's
  `scripts/rating-sources/review.json` entry. None had a no-match line,
  mission, trivia entry or onboarding leg, so no routes were refetched.
- **Kept, with why:** LinkedIn's tower is now "LinkedIn San Francisco
  office" (Wikipedia: headquarters in Mountain View; the 2014 lease of the
  SoMa tower; OSM node 11612234488 maps LinkedIn's office there). The Waymo
  Depot stays with the OSM lot fact and the SoMa lot complaint. Caffe Centro,
  Tosca Cafe and the Blue Bottle kiosk stay with 0 facts, and Andon Market
  with 1 and The Battery with 4: all are in OSM and not tagged closed
  (nodes 317124805, 366711368, 2411698457, 14102617318, 11305693980). Uber
  HQ stays (OSM way 1410183655, "Uber Headquarters Building 4"); its tip no
  longer claims a sublease to OpenAI. Closed places: the Cliff House
  building (NPS, still visitable) and Market Square (renamed "Former
  Twitter/X HQ") stay with past-tense summaries; Ritual's pin is its
  Valencia Street café; Slack Original HQ was already a past-tense entry.
- **Packs (`public/places/san-francisco/`):** OSM and Wikidata lines rebuilt
  as full sentences naming the place; each one the element's current tags
  or the item's current claims still state (both read on 2026-12-09) cites
  that page: 388 OpenStreetMap, 60 Wikidata. Dropped: 321 "Address:" lines
  and 2 Yank Sing lines OSM no longer states. Web facts reworded to name
  the place (same claim and source; `scripts/osm-import/web-facts.json`
  updated to match, SF keys only) and dropped where they were awards and
  rankings (Michelin, Bib Gourmand, James Beard, Top 100), "first", "oldest"
  and "only" comparisons, chain and sister-place lines, chefs, owners and
  sales, marketing ("staple", "classic", "baked daily"), weekly schedules or
  prices. The review pass dropped 32 more and trimmed 18 (owner and sale
  lines such as Sotto Mare, Hot Cookie, Zazie, The Booksmith, Browser Books;
  chef lines such as Angler, Benu, Lazy Bear, Wayfare; Moongate, Hi-Lo Club
  and Loquat's sister places; Lone Star's "birthplace", Presidio Theatre's
  "first", Saltwater's future storefront, Tommy's "300+ brands"; Hosfelt
  "expanded to" its Utah Street space). A place's own "only" stays (Liguria's
  focaccia, Third Rail, Hayes Street Grill, Tommy's agave). 5 pack summaries
  that named breakfast or a "known for" line are now the generator's plain
  kind. Pack facts 1,548 -> 1,040; places with 5 or more 160 -> 54 of 336.
  Every pack and built-in fact also passes the Philly worktree's
  `factRules.js` as it stood on 2026-12-09; that file is still changing, so
  rerun this test after merging it.
- **`okWebFact` skips the place's own name** (`scripts/osm-import/
  transform.js`): "Lone Star Saloon" and "The Plough and the Stars" read as
  a star rating, so their facts fell out of a rebuild once they named the
  place. Only the whole name as written is skipped (regex-escaped, not
  inside a longer word, case-sensitive), and a non-string name (a filter
  callback's index) skips nothing. `stage.mjs` passes the place's name too.
  Miami's and Philly's packs rebuild the same either way.
- **Philly's stricter rules (after #952):** every SF line already passed
  them. A hand sweep for the same patterns then changed 27 lines: Tartine's
  "original bakery" now reads "Tartine Bakery"; 7 pack web facts dropped
  (Beit Rima's father's burger joint, Foreign Cinema's chefs, Hahdough's
  "her husband", The Mill's joint venture, Vive La Tarte's founders and
  "her husband", Taqueria Cancun's Market Street shop (the pin is on
  Mission Street), Art's Cafe "before closing" (new owners reopened it at
  747 Irving)); 9 trimmed to the place's own claim (owner bios at Sextant,
  Breadbelly, Panadería La Mejor, Pizzetta 211, Plow, Toy Boat, um.ma,
  Casements; Hilda and Jesse's co-owner names). Wikidata inception lines:
  Haas-Lilienthal House, Bayview Opera House, Victoria Theatre, Beach
  Chalet, Sentinel Building and Comstock Saloon now read "dates from";
  GLBT History Museum 1985 (the item is the Historical Society), Presidio
  Theatre 1938 (its page says built in 1939), Herbst Theatre 1915 and Cafe
  du Nord 2017 dropped. Those drops are `dropFacts` in `overrides.json`.
  Every pack place's Wikidata item (59) is within 175 m of its pin.
- **Final review fixes:** Cafe Zoetrope and the Sentinel Building cite
  Wikipedia's Columbus Tower page (Zoetrope's memorabilia line and
  Coppola's unsourced 1973 out); Haas-Lilienthal's facts cite noehill
  (Landmark #69) and Wikipedia (sfheritage.org now redirects elsewhere);
  the Ferry Plaza market names Foodwise (formerly CUESA); Thanh Long cites
  Wikipedia's Garlic noodles page; Old Skool Cafe says 2005 instead of
  "more than 20 years". Dropped: Tartine Bread (no page states its date),
  Block's Cash App line, Pizzetta 211's menu schedule, Ebisu's and
  Avedano's undated "years" lines, one of each repeated founding or
  landmark line (Tartine, Saint Frank, Victoria Theatre, SF Eagle) and 31
  OSM/Wikidata year lines that repeat a web fact. Marketing words left
  Corgi, Arizmendi and 3rd Cousin. El Chato's OSM description summary is
  replaced through a new `summary` override (`transform.js`
  `importPlaces`). Tartine and Saint Frank are now on the SHORT list at 4.
- **Found, not changed:** the research CSVs
  (`scripts/sv-sf-landmarks-*.csv`, `scripts/osm-import/research/sf/`)
  still hold the old wording and the removed landmarks, so a fresh import
  from them would bring those back. The generator writes some cuisines in
  lowercase ("Prubechu serves guamanian.", "serves ethiopian"). Reddit,
  DoorDash, Instacart and Databricks keep "may have moved" tips. Corgi Cafe
  is not in OSM.

## Villanova facts (2026-12-09)

- **Shared rules:** every Villanova fact, summary and tip (49 built-in
  landmarks and 13 pack places) now passes `src/data/factRules.js`
  `checkPlace`, and every fact cites an https page.
  `src/data/villanovaFacts.test.js` checks both, the 5-fact floor on
  built-in landmarks (39 listed exceptions, each with its reason), that a
  pack fact cites only its own OSM element or Wikidata item, the
  corrections below, and that Kennedy Hall stays gone.
  `scripts/osm-import/rebuildPacks.test.js` now holds the Villanova packs
  to a lossless rebuild too.
- **Built-in (`src/data/landmarks.villanova.js`):** every old fact was
  checked against a page. 176 facts -> 155, all sourced (none were before;
  Vic Maggitti Hall's 4 had a URL in parentheses); 10 of 49 have 5 or more
  (4 before). Dropped: lines no page states, absence lines ("X does not
  appear on Villanova's official list of residence halls"), station
  distances, the residence halls' "easy access to dining, library and
  classroom facilities" padding, namesake biographies (one "X Hall is named
  for Y, who ..." line per hall stays), repeated twin and women's-housing
  lines, Hope's Cookies' ordering and "made without" lines, and Kelly's
  Taproom's distance from campus. Every summary is one sentence naming the
  place, without opinion words or the "rough placeholder, drag the pin"
  notes; 2 tips remain (Haverford, Bryn Mawr College). Coordinates
  unchanged.
- **Corrections:** Sullivan and Sheehan halls stand next to Bartley Hall.
  Ithan Valley Park is 19 acres (was 20.5), as the Ithan Creek article's
  Recreation section states, with hiking and fishing. Eastern University's
  campus was the Walmarthon estate. Falvey Library moved into Vic Maggitti
  Hall, opened on October 19, 2026, on the former Kennedy Hall site:
  Falvey Memorial Library's entry is now the old building, with only the
  move and its reuse "for future projects" as facts. Kelly's Taproom keeps
  no foreclosure line.
- **Removed:** none. Kennedy Hall's id (`kennedy-hall`) was already Vic
  Maggitti Hall, kept so check-ins and ratings stay attached.
- **Region tagline** in `src/data/regions.js` is now "Campus halls and
  Augustinian history" (was "Campus icons ...").
- **Packs (`public/places/villanova/`):** 40 facts -> 23. OSM lines still
  stated by the element's current tags (read on 2026-12-09) cite that
  element: 6. Dropped: Legal Grounds' generated "serves coffee." line,
  which repeats its Equal Exchange coffee line (a `dropFacts` override in
  `scripts/osm-import/overrides.json` keeps it out of a re-import), 7
  "Address:" lines, First Watch's chain, "Official name" and
  corporate-headquarters lines, LaScala's Fire's marketing line, and
  Tunnell Field's 3 and Walker Prop's 2 lines from Radnor Township's
  facility page, which returns 403 (Walker Prop now has none). 17 web facts
  reworded to name the place (`scripts/osm-import/web-facts.json` matches).
  Other regions' packs are unchanged.
- **After the Philly merge (#952):** every Villanova line passes the
  stricter `factRules.js` (owner, chain, family, ranking and "first ..."
  rules) with no change. A hand sweep for "first" and "sole surviving"
  claims, superlatives, owners, chefs, other locations, founders, subjects
  and padding changed two built-in lines: Ithan Valley Park "is a small
  park offering hiking and fishing" now "offers hiking and fishing", and
  Haverford's Bi-College line drops "close".
- **Not verified live** on a phone.

## Philly facts (2026-12-09)

- **Shared rules:** every Philadelphia fact, summary and tip (63 built-in
  landmarks and 901 pack places) now passes `src/data/factRules.js`
  `checkPlace`, and every fact cites an https page.
  `src/data/phillyFacts.test.js` checks both, the 5-fact floor on built-in
  landmarks (3 listed exceptions), that a pack fact cites only its own OSM
  element or Wikidata item, and the closures below.
  `scripts/osm-import/rebuildPacks.test.js` now holds the Philly packs to a
  lossless rebuild too.
- **Built-in (`src/data/landmarks.philly.js`):** every old fact was checked
  against a page. 165 rewritten as full sentences naming the place, 18
  corrected where the page said otherwise, 151 new (3 of them top-ups:
  Muhlenberg's Brigade's redoubts, the Anthony Wayne statue's size, Ardmore
  Music Hall's earlier acts), 76 with no page that states them dropped, and
  4 visiting or side-business lines dropped ("Stop 2 on the Encampment
  Tour", "a short walk from Ardmore Station", Fogo de Chão's private
  dining). 269 facts -> 330, all sourced (none were before); 60 of 63 have 5
  or more (11 of 64 before). Under 5: The Willows Park and Mansion (0, no
  readable page; still a park in OSM), Hilton Garden Inn Newtown Square (3)
  and Fogo de Chão (4). 31 summaries rewritten from the place's own facts
  (opinion, rankings, "free"); 5 tips dropped (tickets, trivia nights, the
  Film Center's festival-season tip) and Xfinity Mobile Arena's names the
  arena; 5 tips remain. The Liberty Bell's crack fact no longer says
  "distinctive". The Rocky statue makes no base or top claim.
- **Closures:** Trocadero Theatre removed (closed May 2019,
  https://en.wikipedia.org/wiki/Trocadero_Theatre): entry, photo credit,
  Google ID, and its 5 onboarding legs (5 new Philly legs fetched in their
  place; other cities' legs left as they were). The Prince Music Theater
  (closed November 2014) was already the Philadelphia Film Center, the
  Philadelphia Film Society's building since 2015; its facts now say so.
  The entertainment pack's duplicate pin for it ("Prince Music Theatre",
  osm-w334239535, 17 m from the built-in) is removed, with its web-facts
  entry and its `scripts/rating-sources/no-match.json` line; no mission or
  `ratingSourceIds.json` entry named it. It is still in
  `docs/philly-import/entertainment.json` and the research batch files, so
  a fresh import from those would bring it back.
- **Packs (`public/places/philly/`):** OSM and Wikidata lines rebuilt with
  the current generator as full sentences naming the place. Each one still
  stated by the element's current tags or the item's current claims (both
  read on 2026-12-09) cites that page: 538 OpenStreetMap, 177 Wikidata.
  Dropped: 556 "Address:" lines, 10 "Part of the X chain", 3 "Official
  name", 2 "Open 24 hours". Web facts: 580 reworded to name the place (same
  claim and source; `scripts/osm-import/web-facts.json` updated to match)
  and 95 dropped (weekly Quizzo, karaoke and DJ nights, brunch, awards,
  rankings, some chain and staff lines, "free", address-only lines). The
  review pass then dropped 62 more and rewrote 23 (same source, naming the
  place): 30 dropped and 3 trimmed chain, parent-group, other-location and
  same-family lines ("is part of El Limon Taqueria, with other shops in",
  "Kung Fu Tea is part of Kung Fu Tea", "One of four Saffron locations");
  2 "Her ..." openers named (Suzanne Roberts Theatre, Mary Wood Park; the
  Mary Wood line loses "formed in 1925", which its page doesn't say); the
  garbled General Electric Switchgear Plant line rewritten from Wikipedia
  (Franklin Music Hall occupies part of the building) and Emily's
  unreadable Yelp line dropped; 31 owner, chef, staff, marketing ("25 years
  of culinary experience", "inspired by Nonna's recipes", "classic to more
  adventurous styles") and future ("plaza project underway") lines dropped
  and 17 trimmed to the place's own claim. A founder named with a year stays
  as history. 9 pack summaries that were prices or schedules are now the
  generator's plain "Bar on Chestnut Street, Philadelphia." kind. A
  follow-up for the ordinal-address and person-owner rules below rewrote 7
  Philly lines without their street address or owner (General Electric
  Switchgear Plant, Human Robot, Norris Square market, Arden Theatre's
  studio, M&M Pho Mi, Fellini Cafe, A Man Full of Trouble in the past
  tense) and dropped 3 (Point Breeze Brewing's address, Strawberry
  Mansion's Wikidata "owned by William Lewis", The Monto's "Run by Fergus
  Carey"). A re-review pass then dropped chain and owner lines at Nirvana,
  Rittenhouse Farmers Market, Showcase Comics, Rec & Royal and the Blue
  Bird tasting room, trimmed Kraftwork's to the gastropub, dropped
  Francisville's operator (OSM's own tag is cut off at "Francisville
  Neighborhood D") and Norris Square's "run by the Norris Square
  Neighborhood Project" (its Food Trust page doesn't say so; OSM's live
  tag says The Food Trust, which stays), removed the duplicate Edgar Allan
  Poe pin (osm-w705324151, 8 m from osm-w352696199, which has the sourced
  facts; its web-facts key and photo override went too), and dropped or
  trimmed 26 family-owned, owner, restaurateur and operator lines (9
  dropped, 17 trimmed).
  `scripts/osm-import/transform.js` `sentence()` no longer writes "X is
  run by X" (3 Philly and 3 Miami lines gone; no other region had one).
  A third review and a by-eye sweep (every pack and touched-city line
  with run, operat, own, owner, chef, family, second, sister, sibling,
  original, location, taproom, took over, proprietor, hands of, venture,
  partner or founder) then dropped or trimmed the rest: Philly's
  second-taproom, "original location", Wayne location, same-family,
  family-run, Doherty takeover, Brewery ARS, Flynn's, The Fire and La
  Colombe co-founder lines, and Grumpy's kitchen operator. Duplicate
  operator lines went too (Forrest Theatre and Penn Museum keep one each,
  Mill Creek keeps its sourced one, Dickinson Square's cut-short "Farm to
  City" goes), and Forrest Theatre's "opened in 1927" (Wikipedia: built
  1927, opened 1928). The Edgar Allan Poe site's two subject-less lines
  now name it.
  A fourth review dropped OpenStreetMap's "run by The Food Trust" at
  Fitler Square and Schuylkill River Park markets (The Food Trust only
  lists them as partners) and Loews' "owned by Loews Hotels"; those three
  are kept out of future imports by a new `dropFacts` list in
  `scripts/osm-import/overrides.json` (the importer reads it in
  `transform.js` `importPlaces`). Other OpenStreetMap or Wikidata lines
  dropped by hand in this PR, and the removed Prince Music Theatre and
  Poe duplicate pins, are not in overrides yet, so a fresh import would
  bring them back. JD McGillicuddy's is still a pub in OpenStreetMap (node
  1073734567, checked 2026-12-09); only its past-tense line went.
  The final check dropped the three museum ships' "run by United States
  Navy" (removed from `OWNER_ORGS`), Fay Fay Music's and four Miami
  pack places' "the first ... in <place>" claims (a new ranking rule),
  Malooga's Old City line, Rey's Pizza's founder biography, Wissahickon's
  Original 13 Ciderworks name, and "run by The Food Trust" at 8 markets
  whose Food Trust pages don't say so (kept at Clark Park, Fairmount and
  52nd & Haverford, which its pages show as its own; Overbrook's page lists
  that market as closed, not acted on here). Every OpenStreetMap or
  Wikidata line dropped in this PR is now in `overrides.json` `dropFacts`
  (79 lines), every one rewritten is kept in `web-facts.json` with its
  OSM or Wikidata source (32 lines), and the removed Prince Music Theatre
  and Poe duplicate pins carry `drop`, which both `stage.mjs` and
  `build-packs.mjs` honor.
  Overbrook Farmers Market is removed (The Food Trust lists it closed;
  OpenStreetMap unchanged since 2023; `drop` override). A Wikidata check
  compared each pack place's item location (P625) with its pin: Joan of
  Arc (item is Frémiet's Paris statue, 5,965 km off), Chief Justice John
  Marshall (the Washington original, 198 km), East and West Fairmount Park
  (the whole park, about 2.3 km), Ryan Pinetum (the Haverford College
  Arboretum, 1.2 km) and Oaks Cloister (1.5 km) lost their Wikidata lines;
  USS Olympia (2.4 km, the ship itself with an old position) keeps its
  National Historic Landmark line. Moshulu's "founded in 1975" (the item
  is the 1904 barque) and Queen Miami Beach's "dates from 1935" (the
  building's date on a restaurant) went too, along with "Wynwood's first",
  "the area's first", "Philadelphia's first", "one of Upper Darby's
  first", "the county's first" and "smallest unit" claims.
  Pack facts 3,154 -> 2,327; places with 5 or more 200 -> 104 of 901.
  Villanova's packs are unchanged.
- **Shared rules widened** (`src/data/factRules.js`, cases in
  `factRules.test.js`): "part of" followed by other shops or locations, a
  circuit, chain or group; "runs/operates (other) shops, cafes,
  restaurants, locations"; "other shops in"; "the group runs" and
  lowercase "restaurant/hospitality group"; "same family runs"; a place
  "part of" a brand of its own name; openers Her, His, Their, The group;
  "from chef" or "a restaurant by chef" (a founding "opened in 1686 by
  chef" stays), "Chef X co-owns/leads", "Chef Partner", "owners are";
  "years of experience"; "inspired by ... recipes/Nonna/grandmother" (a
  design "inspired by the Crystal Palace" stays); "underway"; a house
  number on an ordinal street ("421 North 7th Street"; "on 1st Avenue"
  alone stays); a person as the current owner or operator ("is owned by
  Chandra de Silva", "run by Gabriela Silva", "Owned by Pete Fry"), while
  institutions ("owned by the National Park Service", "run by Natural
  Lands", "United States Navy") and past owners ("was owned by") stay.
  Other cities
  fixed for them: Miami 15 pack lines (5 "His/Her" openers named, 2
  "Her/Their" family lines and 4 chef lines dropped, 4 chef lines trimmed;
  4 trivia missions that asked for a chef moved to other facts), Cape Town
  1 (The Pot Luck Club), Milan 2 (Ratanà's fact and summary). For the
  owner rule: Miami 10 more (9 owner lines dropped: Do Not Sit On The
  Furniture, Queen, Cafe Bonjour, Lil Greenhouse Grill, Love Life Café,
  Sweet Art by Lucila, Costa Med, La Scala, Dina Mitrani; Casa Silva
  trimmed to "a Spanish takeout and specialty food store"; the trivia
  missions for Do Not Sit, Love Life, Casa Silva and La Scala moved to
  other facts), Park City 3 (Kuchu Shabu and Freshies owner lines dropped,
  Cortona's trimmed to its menu). The owner rule was then redesigned: any
  present-tense "is/are owned/run/operated/managed by" or ", run by" is
  flagged unless the owner is "the ..." or an organisation on the
  `OWNER_ORGS` list in full; "<Name> owns", "has run", "now runs", "'s
  owner", "restaurateur", "family-owned", "owned and operated", "run by the
  X family", sister shops, a second shop, "one of three ... shops" and a
  restaurant "portfolio" are flagged too. Fixes for it: Miami packs 36
  lines (18 dropped, 18 trimmed), built-in Miami/Coral Gables 4 (Joe's Stone Crab, Bandshell,
  Alhambra Towers, Graziano's), Madrid 5, Milan 2 (Bistro Aimo e Nadia got
  a sourced fifth fact for the one dropped), Paris 1 summary, Park City 4,
  Cape Town's Pot Luck Club summary; 15 Miami trivia missions moved to
  facts that remain; the third pass moved 33 more (5 to photo missions
  where only OpenStreetMap lines were left: Old Lisbon South Miami, Cecile,
  Mister 01 twice, Mister O1). The third pass also flagged "still run by",
  "has been operated by <Name>", "<Name> and her husband own", "the X family
  has run", "family-run", "<Name> runs the", a relative or new owner who
  "took over", "is overseen by", "in the hands of", "newest venture",
  "proprietor", "under owner", "is the head chef", "concept chef", sibling
  and sister spots, a second taproom or brand, "location is the original",
  "the Wayne location opened" and "the X family's second restaurant"; "the
  chef", "the founders'" and "the X brothers" no longer pass as "the ...";
  an organisation name passes only when nothing person-like follows it
  ("Temple University graduate Ana Ruiz" is flagged). Miami's packs dropped 56
  more owner, chef-biography, chain and other-location lines and trimmed 23
  (KeBo, Captain's Tavern, El Rey de las Fritas, Bugatti, Marabu, Old
  Lisbon, Pamplemousse, Rey's Pizza, Portobello, Limoncello, Bayshore Club,
  The River, abbale, Luis Galindo, Pollos & Jarras, El Churrascaso, the
  Versailles airport stalls' "original Versailles" lines, Renato Viola's
  biography at three Mister 01 pins, Nusr-Et, Sergio's, Matsuri and
  others); Philly's packs dropped 19 more and trimmed 6. Pubbelly Sushi's
  dead source was replaced with pubbellysushi.com, and its sake-and-microbrews line (no working page
  states it) dropped.
- **Built-in landmarks this PR left under 5 facts** (each lost an owner,
  chef or chain line; Miami, Coral Gables and Park City have no exception
  list, Milan's `FEW_FACTS` lists its two): Joe's Stone Crab (4 -> 3),
  Alhambra Towers (4 -> 3), Ristorante Savini and Antica Trattoria
  dell'Uva (5 -> 4 each), Park City's Sterling Steak & Lounge (5 -> 3),
  Twisted Fern (4 -> 2), Nosh, Kuchu Shabu, Davanza's and Freshies (4 -> 3
  each). Hearth and Hill, Courchevel, Cortona, the Bandshell and Ratanà
  kept their counts (trimmed, not dropped); Bistro Aimo e Nadia got a
  sourced replacement.
- **Follow-up, all regions:** the generator renders Wikidata inception
  (P571) as "was founded in" or "opened in" whatever the item is, so a
  statue, church or ship reads "Joan of Arc was founded in 1874". This PR
  reworded Philly's and Miami's to "dates from" by hand (and dropped the
  misleading ones: First and Second Bank, USS New Jersey 2004, Loews 1932,
  Moyamensing, Poe 1966, Divine Lorraine, Fleisher); other regions' packs
  still have them, and `transform.js` `factsFromWikidata` should pick the
  verb by kind. It also writes "built in the X Style style" and keeps
  Wikidata labels like "Second Empire architecture in the United States
  and Canada" whole.
- **Found, not changed:** OSM now tags two pack places as closed
  (`disused:`): Soft Illusions Fine Art Gallery (osm-n4064343335, now
  "Reanimator", a cafe under construction) and Sit on It Bar
  (osm-w486628353). The Willows' pin (40.0478, -75.3617) is about 4 km from
  OSM's "The Willows" park (way 23528279, near 40.0204, -75.3929).
  34 pack facts still cite Yelp, TripAdvisor or OpenTable pages (36 before
  the review pass); 189 pack places carry an `hours` field from the import
  (pre-existing, not shown as a fact, not changed).
- **Not verified live** on a phone.

## Frankfurt facts sourced (2026-12-09)

- **Every fact in `src/data/landmarks.frankfurt.js` now cites an https page**
  (`factSources`). Of the 193 old facts on the 32 landmarks, 97 had a
  source; 95 of them are kept, each reworded into a full sentence that names
  its place (Museum Giersch's "Opened in 2000" gave way to the new dated
  line, and the Westend campus's "Located on the Campus Westend" and
  "Anchored by the IG Farben Building" became one line). 53 of the 54
  rewrites are kept as what a page states (10 of them corrected where a
  page contradicted the old line: Senckenberg 1821, Städel 1817, Schirn's
  single nave, Grüneburgpark's Korean garden, the Deutsche Bank Park
  capacity, the Hauptbahnhof's five halls, the cathedral tower, the
  Goetheturm reopening in 2020, the Messeturm in 1990, the Kleinmarkthalle
  building of 1954); Zum Gemalten Haus's district line (about
  Sachsenhausen, not the tavern) was dropped in review. 23 new sourced
  facts added; 42 dropped with no source.
- **Review fixes (2026-12-09):** dropped Zum Gemalten Haus's menu line (its
  own site, marketing), the zoo's undated animal and species count, the
  Schirn's "main venue" line (reads as a ranking), Museum Giersch's
  Rhine-Main focus (English and German pages disagree) and the ongoing
  program lines (Giersch's temporary exhibitions, the Weltkulturen Gallery
  37 line, the Oper Frankfurt's Bockenheimer Depot). The airport line is
  now "As of 2022, Frankfurt Airport served 330 destinations."; the
  Kleinmarkthalle keeps only its 156 market stalls (no product count); the
  MMK collection lost its 4,500-works count; the Jazzkeller is "a jazz
  club"; the Messeturm is "near" the trade fair grounds, as its page says;
  dates are in US order (March 18, 2015; October 12, 2020).
- **Top-up (2026-12-09):** the five landmarks review left below five got
  history and physical facts from the raw page text: Museum Giersch (its
  1910 Holzmann villa; founded on Carlo and Karin Giersch's initiative),
  Oper Frankfurt (Schreker's Der ferne Klang premiere in 1912; the 1987
  stage fire and 1991 reopening), Weltkulturen Museum (the 1908 move into
  the Palais Thurn und Taxis; the wartime loss of much of the collection),
  Frankfurt Zoo (the move to the Pfingstweide on March 29, 1874; the March
  1944 bombing) and Zum Gemalten Haus (an Apfelwein tavern in the building
  since the end of the 19th century; what its frescoes show, from its own
  history page). 174 facts in all; all 32 landmarks have 5 or more, and the
  test has no exceptions.
- **Notes followed:** the Städel keeps only "founded in 1817", as English
  Wikipedia states it (the 1815 will line is gone); the Deutsches
  Architekturmuseum keeps its June 2025 reopening as past history; Museum
  Giersch has no Goethe University owner line (its name is unchanged);
  Frankfurt Airport has no terminal count.
- **Summaries** rewritten plain from the facts for all 32. **Tips:** all 31
  dropped ("free", closed on Mondays or Sundays, tickets, weekdays,
  sunset and evening timing, opinion, comparisons, and tips resting on
  dropped or corrected facts such as the Japanese garden and the three train
  halls). Review dropped the last 4 (the zoo's size, the Goetheturm view and
  the Messeturm and Commerzbank Tower visiting tips), so no Frankfurt
  landmark has a tip.
- **Tagline** in `src/data/regions.js` is now "Museums, skyscrapers,
  Apfelwein taverns & the airport" (was "Major European airport hub &
  gateway"; the shared rules read "Major European" as a name).
- **`src/data/frankfurtFacts.test.js`** runs the shared rules
  (`checkPlace`, `problems`, `standAlone`) and adds German day names and
  clock words, staffing, recurring activities, visiting info, side
  businesses, German meal words, German rankings and US spelling, plus the
  Städel, Giersch, airport, Grüneburgpark and Hauptbahnhof checks, US date
  order and undated counts.
- **Not verified live** on a phone.
## Switzerland facts sourced (2026-12-09)

- **Every fact in `src/data/landmarks.switzerland.js` now cites an https page**
  (`factSources`). Of the 387 facts on the 65 landmarks, none is kept word
  for word: 293 are rewritten to what the source says, 12 corrected where
  the source disagreed (Chillon under Savoy by 1150, the Gemmi Pass at
  2,269 meters, Rigi Kulm at 1,797 meters, the Kapellbrücke around 1365,
  ETH's 1854 founding, the Tonhalle's seat counts, among others), and 44
  are new from the same pages (8 of them added in review to top up St.
  Jakob-Park, the KKL Luzern, ETH Zurich, Zoo Basel and the Palais des
  Nations). 83 dropped: 58
  with no source found (rankings like "most photographed", Monday
  closures, free entry, the Zytglogge show timing) and 25 that broke the
  rules. First pass (13): the Jet d'Eau's height (Wikipedia says 150
  meters, the tourism office 140) and its frost and wind shutdowns, the
  Oeschinensee loop-trail closure, boat rentals and ice walks, the
  Schilthorn's new cable car link, the Rhine Falls boat trips, the
  Uetliberg S10 train, the Lindt bus route, the Patek Philippe Museum's
  themed tours, the Bains des Pâquis fondue hut, the Gurtenfestival and
  Spiez Castle's events. Review (12): St. Jakob-Park's 32 shops, the
  Pilatus Kulm hotels, the Harder Kulm and Rosengarten restaurants, the
  Hallenstadion's "concerts, shows and sports events" line, the KKL's
  Lucerne Festival concerts, ETH's Nobel count, Zoo Basel's species and
  breeding-program counts, Zoo Zürich's program count, the Palais des
  Nations' 2012 meeting count and Mark Twain's praise of the Lion
  Monument. Undated collection sizes are out of the sentences that keep
  the rest (the Olympic Museum, FIFA Museum, Patek Philippe Museum, Musée
  d'Art et d'Histoire, Zentrum Paul Klee, Museum Tinguely and Swiss Museum
  of Transport). Reworded in review: the Lindt line is just
  "houses a chocolate museum", the Schilthorn Walk of Fame has no panel
  count, the Uetliberg summit line drops the hotel, and the Staubbach line
  follows the source. Kept on purpose: tower step counts, gondola and cable
  car access, signature dishes, Hiltl's 1951 Indian buffet history and
  walking paths. The Kunsthaus extension is named without its opening year
  (Wikipedia contradicts itself). Matterhorn on Toblerone stays as history
  (until 2022), and so does Stadion Wankdorf's name change. 348 facts in
  all; 62 of the 65 landmarks have 5 or more (the Jet d'Eau, the Patek
  Philippe Museum and the Bains des Pâquis have 4).
- **Summaries rewritten plain from the facts; every tip removed** (all 64
  were visiting info: routes, booking, closures, timing). The region
  tagline passes as is.
- **"UEFA Euro 2008" reads as a price** under the shared rule (`\beuros?\b`
  in `src/data/factRules.js`), so the three stadium facts say "the 2008
  UEFA European Championship" instead. Fixing the shared rule is open.
- `src/data/switzerlandFacts.test.js` runs the shared rules plus German,
  French and Italian day names, staffing, recurring activities (festival
  names too), visiting info, side businesses, shops, hotels and
  restaurants on site, stale counts (Nobel laureates, species, breeding
  programs, undated collection sizes), meal times, US spelling, capitalized praise ("Major", "Top",
  "Grand" outside names) and a name check on every fact.

## F1 circuits facts sourced (2026-12-09)

- **Every fact on the 21 Formula 1 circuits now cites an https page**
  (`factSources`, each circuit's English Wikipedia page), held by
  `src/data/f1Facts.test.js` to the shared rules (`checkPlace`, `problems`,
  `standAlone`) plus staffing, recurring activities, visiting info, side
  businesses, meal times, US spelling and 5 or more facts per circuit (no
  exceptions needed; `FEW_FACTS` is empty).
- **No fact says a circuit is on the calendar now.** The test fails on
  "hosts", "home of", "since 2004", "onward", "to the present", "season
  opener" or "final round". Race history is dated as the page states it
  ("hosted the Chinese Grand Prix from 2004 to 2019, and the race returned
  in 2024"). Lap and win records and "fastest/longest" lines are rankings
  and stay out, and so do time-bound lines (the cancelled 2026 Bahrain
  Grand Prix, Barcelona's 2026 one-off race name, sponsor names, contracts).
  Lengths, turn counts and year ranges from a page's infobox cite that
  same page.
- **Counts:** of the 149 old and researched lines, 36 sourced facts kept
  (reworded as full sentences naming the circuit, present-tense calendar
  claims turned into dated history; Spa's old-layout line merged into the
  1979 one), 56 rewritten or corrected to what the page states, 21 new
  researched facts used, 36 dropped (34 unverified, plus the two 2026
  lines), and 29 more added from the same pages. 146 facts in all; 21 of 21
  circuits have 5 or more.
- **Summaries rewritten** from each circuit's facts (no "legendary",
  "most famous", "favourite" or "home of"). The F1 region tagline was
  "Every Grand Prix track on the calendar, worldwide", a calendar claim;
  it is now "Formula 1 circuits around the world". The circuits have no
  tips.
## Aranjuez facts sourced (2026-12-09, NOT verified live)

- **Every fact in `src/data/landmarks.aranjuez.js` now cites an https page**
  (`factSources`). 218 facts on the 48 landmarks that stay, none kept word
  for word: rewritten to what the source says or new from the same pages;
  31 of the 48 have 5 or more. Of the 498 old facts, 294 had no source.
  Left out on purpose: details where English and Spanish Wikipedia
  disagree (the Church of San Antonio's builder, the bullring's opening
  year, the Teatro Real Carlos III's reopening year, the Real Cortijo's
  founding year, kept without the year, the Casa de Infantes' architect
  and years, and the Casa de Caballeros y Oficios' completion, kept as
  "began in 1584"); every canoe club line (read from an empty script
  shell, not a page); the Casa del Labrador's closure and reopening dates;
  Almíbar's "opened in 1982" and "third generation"; the Parterre
  restoration in progress; the Hispania Nostra Red List line; side-business
  and event lines (Casa José's Atelier, Postas' takeaway and private
  events, BierLab's take-home sales and tastings, El Corral's wine cellar
  room for groups); the two Rusiñol lines about the painter and UNESCO.
  Review (2026-12-09) also took out the Tren de la Fresa's running-service
  lines (hostesses, departs from Delicias, runs to the station) and its
  "usually" steam (now "sometimes includes"), menu and dish lines (Casa
  José, Casa Pablo's bar menu, Postas, Almíbar), marketing lines (km 0,
  contemporary presentation, home-style food), the tourist boat, the
  festival ground, private dining rooms, "endemic" gypsum plants, the
  royal kitchen services, a "porcelain" lamp and a "16th-century" lodge,
  and near-duplicates across places (each kept on the place it is most
  about).
- **Summaries rewritten plainly** from each landmark's own facts; the six
  with no facts get a neutral location line. One tip stays (Alpajés); the
  rest went (weekday and hours lines, "good value", booking slots for the
  rentals, the Carême terrace that rested on careme.es, and the Teatro's
  program, whose site shows only a maintenance page). No fact cites
  casa-pablo.com, restaurantelaalmazara.com or careme.es (Casa Pablo cites
  casapablo.net); the schema has no website field. The tagline ("Royal
  palace, riverside gardens & strawberries") already passes.
- **Places:** Churrería Palomino, Dolce Fusione, El Tomate and Heladería La
  Rotonda removed: round, hand-typed points, no OSM element and no source.
  Their photo credits, rating ids and rating no-match entry went with
  them, and the one Aranjuez onboarding leg through El Tomate was
  refetched (Aguatinta to El Rana Verde; other cities' legs unchanged).
  Heladería Isabelo re-pointed to OSM node 5981365488 ("Isabelo",
  amenity=cafe, cuisine=ice_cream, Calle de las Moreras).
- **Still open:** Isabelo, Carême, La Almazara, Rusiñol, Tenta Brewing and
  the canoe club keep 0 facts. OSM maps Carême (node 10913876743, website
  caremejesusdelcerro.com), La Almazara (node 4038112564), Rusiñol (node
  4038112561, "Resturante Rusiñol") and Tenta Brewing (node 8638394068) at
  their points. Casa José, Casa Pablo, the Fresón, the Falúas museum,
  Aguatinta, the Church of San Antonio, Postas, Almíbar, the Tagus,
  BierLab and the Teatro have 2 to 4 facts. Not verified live on a phone.
- **`src/data/aranjuezFacts.test.js`** holds Aranjuez to the Cape Town
  rules (no shared `factRules.js` on main yet), including its review lines
  (toll, evening timing, sundowners, "aims to", "as many as in"), night
  lighting, Eat Out / Blue Flag / New7Wonders and the University chain
  line, plus Spanish day names, staffing (owner, chef, management, "led
  by", "third generation"), recurring activities (guided tours, annual,
  events, tastings, camps), visiting info, side-business lines, meal times
  and US spelling; every fact must end in a period and name its place
  (name or a listed alias). It also pins Isabelo's point, keeps the four
  removed places out, and keeps the disputed and stale details above out.

## El Escorial facts sourced (2026-12-09, NOT verified live)

- **Every fact in `src/data/landmarks.elescorial.js` now cites an https page**
  (`factSources`). Of the 645 facts on the 60 landmarks, none is kept word
  for word: 304 are rewritten to what the source says, 11 corrected where
  the source disagreed (the basilica's 95-meter cross, the Hall of Battles'
  size, La Cueva's dates, the Monasterio de Prestado and San Bernabé being
  in the town of El Escorial, not San Lorenzo, among others), and 42 are
  new from the same pages. 288 dropped: 253 with no source found and 35
  that broke the rules. First pass (18): entry routes at the basilica and
  the Courtyard of the Kings, Charolés's "reserve in advance", Montia's
  "busiest tourist area", the Arboreto's workshops, the Lonja's "gives
  access", the Plaza de la Constitución's dance galas and a school probe
  launch, Pontón's "aims to" and motto, a tourism-portal quote at Paco
  Pastel and the Cueva del Oso, San Bernabé's comparison with the
  monastery, the Robledo de Chavela wildfire evacuation, the Fuente del
  Seminario kiosk's pets line, the Teatro Auditorio's guided visits and
  Vesta Taberna's chef. Review (17): pet lines (Paco Pastel's
  dog-friendly line too), meal times (Antigua Canela's breakfasts and
  snacks), menus and wine pairings (Montia's aromas, wines and "no fixed
  menu", Charolés's seasonal menu, Vesta's wines and tasting menu),
  Antigua Canela's antiques, the three romería lines at the Ermita, Paco
  Pastel's Holy Week torrijas, the Lonja's wheelchair path, the Fuente del
  Seminario's kiosk panels, Monte Abantos's snowfall days (the source gives
  no period) and Vesta's altitude line (the source does not name Vesta).
  Reworded: "also", "Part of", "owners", "branches", "scenic", "towering",
  "notable", "significant", "monumental" and "clear contrast" are out; the
  Vuelta line now names the dated stage winners (1999, 2000, 2001); the
  Real Coliseo line says who has managed it since 1985, not what it
  stages; the Horizontal's path is the "Camino de La Horizontal", as its
  page says. British spellings in the sources (metres, centre, sepulchres,
  flavours, labourers, honours) are US spelling, like the rest of the file.
  357 facts in all; 46 of the 60 landmarks have 5 or more.
- **Owner's specific cuts:** no Restaurante Horizontal chef lines (sources
  disagree), no Montia Michelin or award lines, no Pontón award lines, no
  golf green-fee lines, no wildfire evacuation line. No fact or field points
  Campo a través at campoatraves.es (a florist).
- **Private places kept**, each with a fact saying so: the Casa-fuerte de El
  Campillo (an events venue run by a private company), the Tercera Casa de
  Oficios (private housing), the Cocheras del Rey (private since 1870) and
  La Granjilla (private since 1870).
- **Summaries rewritten plainly** from each landmark's own facts (the Real
  Coliseo is "an 18th-century court theater", with no programming). All
  three tips are gone (golf green fees, "check the program", "book ahead
  for weekend lunch"). The tagline is now "Royal monastery, mountains &
  Castilian cooking" (was "feasts").
- **Still open:** La Fonda Genara, Los Valencianos, La Parrilla del Príncipe
  and Campo a través keep 0 facts. OpenStreetMap (2026-12-09) maps Los
  Valencianos (node 6653652571) and La Parrilla del Príncipe (node
  9320893612) at their points with no disused tags; Fonda Genara and Campo
  a través have no OSM element (an unnamed "Helados artesanos" node
  9319564129 sits about 100 m from Campo a través), but no page says either
  closed. Montia and Vesta Taberna have 2 facts; the Lonja, the Plaza de la
  Constitución, Pontón, the Ermita and the Fuente del Seminario 3; Paco
  Pastel, Antigua Canela and the Teatro Auditorio 4. Not verified live on a
  phone.
- **`src/data/elescorialFacts.test.js`** holds El Escorial to the Cape Town
  rules plus: Spanish day names; staffing (owner, chef, chef-owner,
  management, "led by", "executive chef"); recurring activities (guided
  tours or visits, training sessions, workshops on offer, annual, each
  year); visiting info (entrances, entry routes, "gives access", "open to
  visitors on", "can be visited", "reserve in advance"); side-business
  lines ("also runs", "runs a ... cart/pizzeria/shop"); event lines
  (evacuations, wildfires); pet policies (pets, dog-friendly); meal times
  (breakfast, lunch, dinner, snacks, merienda); menus (wine pairings,
  tasting menus, "no fixed menu", menu changes); calendar lines (Holy Week,
  romería, festivals, fiestas, "on many occasions"); Repsol and prizes;
  Spanish house-number addresses; and US spelling (no centre, sepulchre,
  theatre, metre). "Free" counts as a price, "admission-free" too; only
  dietary and material compounds ("gluten-free", "free-range") pass. It
  also pins the owner's cuts above, the private places' private fact, and
  keeps campoatraves.es out.
## Shared fact rules (2026-12-09)

- **`src/data/factRules.js`** holds one strictest rule set for every city's
  facts test: `problems(text)` (opinion, ranking, price, hours and timing,
  rating, address, chain, future, review, staff, dash), `standAlone(text)`
  (dangling opener, "here", "also", fragment, end period),
  `checkText(text, kind)` and `checkPlace(landmark)` (adds isCleanFact).
  Madrid, Milan, Paris and Cape Town's tests import it and keep only their
  own counts and place checks; Park City's 30 restaurants added 2026-12-08
  are checked with `checkPlace`. `src/data/factRules.test.js` pins each fix
  with real lines.
- **Rule fixes from the cross-city audit:** "ZAR" no longer matches the end
  of "Alcázar"; "free" skips diet and material compounds (gluten-free,
  contact-free, car-free), free-range, free-standing, "free land",
  "free-press" and "to free" as a verb, but "free entry", "free-entry" and
  "free-of-charge" fail; a period inside a closing quote ends a sentence; "grand
  opening", "classic cocktails" and the World Baseball Classic pass ("a
  classic", "the classic" and "classic example" still fail); the Romantic
  period, a Romantic-style garden and a Romantic writer are not opinion
  (romance as a mood still is); Circo Price and Thomas Price are names; a
  ticket-window counter is not a price; "also known as", "also called" and
  The Sun Also Rises pass; "under the will of" is not a plan; a historic
  "led by" passes while "is led by", "led by chef/owner/founder", "head chef
  <Name>", "chef and owner", "chef <Name> is a partner", "executive chef",
  "chef de cuisine" and "wine director" fail; "run by the University" is an owner
  fact; "has a location in", "also owns" and "also run locations" are chain
  lines, and so are "sister location", "part of <Name> Enterprises", "from
  the same creators as", "created by the team behind" and "runs several
  restaurants"; "first ... in Utah,
  the US, America or the state" is a ranking; a participle opener stays only
  when a named subject and its verb follow the comma ("Built in the Fascist
  era, the Arengario now houses ..."), so "Opened in 1904 in Madrid, Spain."
  is a fragment. Follow-up:
  addresses now include Drive, Lane, Highway, Parkway, Way, Court and the
  Blvd/Ave/St/Rd/Dr/Ln/Hwy/Pkwy abbreviations. Any number before a street
  name is a house number ("12 and 14 Bree Street", "from 108 Shortmarket
  Street", "1500 Kearns Blvd"), except a number from 1000 to 2099 after a
  year word ("in", "since", "by" ...: "in 1890 Main Street was paved") and
  a decade ("the 1920s"); numbered locations ("its ninth Utah
  location", "a second location") are chain lines; meal times ("breakfast
  and lunch", "lunch and dinner", "a breakfast spot") are hours, while
  "breakfast burritos" passes. A run of two or more capitalized words is a
  name for the opinion checks ("Nathan's Famous", "a Best Western hotel"),
  while a lone capitalized praise word ("the city's Best margarita"), a
  hyphenated one ("TikTok-famous"), lowercase "famous"/"best" and a run
  that opens a sentence with a praise word still fail, and
  a praise title ("named Best Cheesecake in Madrid", nicknamed "The
  World's Most Famous Arena") is a rating.
- **Not done: the same name rule in `isCleanFact`** (`src/lib/factBullets.js`,
  which hides facts in the app). The change was blocked pending the owner's
  approval. Simulated on 2026-12-09, it would unhide 3 of the 1,565 non-Miami
  facts isCleanFact hides (13,933 in all, built-in and packs), and all 3
  are praise titles, so it would need the praise-title rule as well.
- **Data:** Madrid's Plaza Mayor and Retiro lines lost "annual" (the source
  still states the market and fair); Maison Glacée, Teatro Kapital, Retiro,
  Teatro Español and Estadio Alfredo Di Stéfano lost their "also". Park
  City dropped 12 lines (5 staffing, 2 MICHELIN Recommended, Tupelo's James
  Beard semifinalist, 3 other-location lines and Ian Pope's other
  restaurants), Bridge Cafe's and Five5eeds' summaries and Bartolo's lost
  their meal times, and Vessel Kitchen lost "each season". Follow-up:
  dropped Vessel Kitchen's ninth-location line and Baan Thai's and Hearth
  and Hill's second-location lines; Tupelo "later moved to Kearns
  Boulevard" (its site states the move), Ruth's Chris and Sammy's Bistro
  lost their street numbers, and Saltbox's summary and fact lost
  "breakfast and lunch". Review: dropped Sammy's and Kuchu Shabu's sister
  locations, Grappa's Bill White Enterprises line, Saltbox's "same creators
  as Riverhorse", Fletcher's partner chef and Matilda's "team behind
  Five5eeds"; Tupelo is now "a
  farm-to-table restaurant" (its site says so) and Nelson Cottage's High
  West line lost "first legal distillery in Utah since 1870". Restaurants
  with 3 facts: Baan Thai, Vessel Kitchen, Hearth and Hill, Nelson Cottage,
  Fletcher's, Saltbox, Courchevel, Grappa, Bartolo's, The Hirsch, Tupelo.
- **Still open:** Matilda (Park City) has 1 fact after its "created by the
  team behind Five5eeds" line went (a chain line); it needs new research. Miami is not on the shared rules yet (a separate pass). Park City's
  original 34 places joined them on 2026-12-09 (see "Park City facts").
## NYC facts sourced (2026-12-09, NOT verified live)

- **Every fact in `src/data/landmarks.nyc.js` now cites an https page**
  (`factSources`). Of the 1,207 facts on the 119 landmarks, 927 stay: 366
  kept word for word with a source, 545 rewritten to what the source says
  (or to drop a ranking, opinion word, address or dangling "This/Also/She"),
  16 new. 280 dropped: 206 no source found, 71 that broke the fact rules
  (superlative rankings such as tallest/largest/oldest, Michelin and Times
  ratings, free admission and hours, address-only lines, chain facts like
  other locations or a parent company, opinion), and 3 the raw page text
  did not support. Then 32 more facts topped up the 12 restaurants and
  clubs that were short (Rao's, Carbone, Blue Note, Lombardi's, Patsy's,
  Joe's, Le Bernardin, Nathan's, Bowery Ballroom, Veselka, Nom Wah,
  Levain), each read from the raw Wikipedia page text. 959 facts at that
  point (917 after the follow-up below); every one of the 119 landmarks has
  5 or more.
- **Summaries rewritten plainly and tips trimmed:** every summary now states
  plain facts from its landmark. Five tips stayed (four after the
  follow-up below), rewritten from the
  landmark's own facts (Statue of Liberty, Katz's, Barclays Center, Citi
  Field, Tenement Museum); the other 21 (fees, "free", hours, weekends,
  "best light") are gone.
- **Batch 3 re-checked against raw page text:** its sources had been read
  through WebFetch summaries, so all 162 kept facts were checked against
  the MediaWiki plain-text extract of each page (31 pages). 3 dropped
  (Patsy's on First Avenue, the Beacon's nearest subway, the Bill Evans
  album title), about 20 reworded to match the page (for example Lombardi's
  founder is now in doubt, Tavern on the Green's tree lights date from 1943,
  Joe's appears in an ad for Doctor Strange, not the film).
- **Missions:** NYC has no missions yet (`scripts/missions/` has only
  Miami), so none changed.
- **`src/data/nycFacts.test.js`** now runs the same rule set as Cape Town's
  and Paris's (2026-12-09 follow-up): every fact cites an https page;
  `isCleanFact` passes on facts, summaries and tips; no opinion words (incl.
  known for, noted for, major, classic, bustling, distinctive, "landmark"
  as an adjective, "the historic ..."), rankings ("the only", "one of the",
  "first ... in the US", "first of its kind", "New York's first",
  "Brooklyn's only"), prices, tickets, admission or "free" (food terms
  aside), hours, weekly or yearly schedules (annual, each year/week/winter,
  every day, seasonal, "each way", nights), ratings or awards, street
  addresses (NYC's Broadway and East/West forms, widened to Cape Town's),
  chain, brand or operator lines (flagship, branches, "N locations", mail
  order, retail lines, "X Group/Entertainment/Corporation"), staff and
  owner lines (led by, executive chef, owners, "run by <name>",
  family-owned, "as of <year>"), comparisons ("drew comparisons", "more
  ... than" except counts), future plans or dashes; every fact is a full
  sentence ending in a period that names its place (no It/Its/Her/The same
  starts, no "here", no "also", no subject-less fragments such as
  "Designed by", "Home to", "Opened in", "Built in"); every landmark has 5
  or more facts (no exceptions); the tagline passes the same checks.
- **Data pass for that test:** 379 facts rewritten from their own cited
  page (fragments and It/Its/here/also lines turned into full sentences
  naming the landmark, opinion words and rankings stripped, Lombardi's
  founder line now "Research suggests Filippo Milone opened the
  pizzeria.", Veselka now "Veselka makes its pierogi by hand.", the Oculus
  line now cites Libeskind's "Wedge of Light" instead of each September 11),
  85 more only gained a final period, 44 dropped (Met Gala, Tonys and
  Pulitzers each year, Winter Village, Movie Nights, the July 4 contest,
  seasonal spire lighting, Katz's weekly pastrami and ticket lines, the
  ferry's 25 minutes each way, Le Bernardin's chef and co-owner lines,
  Veselka's and Lombardi's owner lines, Sylvia's family-owned and packaged
  foods, Rao's supermarket line, Levain mail order, NYPL's 92 locations,
  Fifth Avenue flagships, MSG Entertainment, the Guggenheim, Film Forum
  and ferry "only" lines, Carbone's celebrity line, Greenwich Village's
  "bohemian" and "more organic" lines, among others), and 2 added for
  Sylvia's from its cited Wikipedia page (raw extract). 917 facts in all;
  all 119 landmarks have 5 or more (19 have exactly 5). Summaries rewritten
  for Fifth Avenue, Katz's, Le Bernardin, Junior's and Levain; tips: Katz's
  ticket tip dropped, the Statue of Liberty and Tenement Museum tips
  trimmed, 4 tips remain.
- **NYC tagline** in `src/data/regions.js` is now "Skyscrapers, museums,
  parks & historic restaurants" (was "Icons, ... & legendary eats").
- **Still open:** other cities' taglines still carry praise words: San
  Francisco "Golden Gate icons", Madrid "world-class art", Paris "Icons,
  romance" (Frankfurt's was fixed in the Frankfurt facts pass, Villanova's
  in the Villanova facts pass). Not verified live on a phone.
## Lake Como facts sourced (2026-12-09)

- **Every fact in `src/data/landmarks.lakecomo.js` now cites an https page**
  (`factSources`). Of the 547 old facts on the 59 landmarks, none were kept
  word for word; 250 rewritten to what a page states (corrected where a page
  contradicted the old line) and 69 new sourced facts added; 289 dropped with
  no source and 16 more for the rules below. 319 facts in all; 46 of the 59
  landmarks have 5 or more. Copy is in US English (meters, flavors, center).
- **Dropped on purpose:** the Porta Torre height (English Wikipedia says
  40 m, Italian 34 m); the Sinigaglia 2026 redevelopment line; the Villa
  Olmo "interior opens only during exhibitions" line; the Orrido entrance
  date. In review: Barchetta's chef-owner and pizzeria/Locanda lines,
  Ristorante Sociale's "same management since 1990", Castello di Vezio's
  falconer training sessions, Villa Serbelloni's guided-tours line (its
  summary no longer mentions visiting) and Gelab's gelato cart. The Orrido's
  1.5 million years is cited to its own site (orridobellano.eu), as is the
  Boldoni quote. Isola Comacina keeps nothing about its restaurant, café or
  artists' houses (closed since COVID). Punta Spartivento keeps only the two
  lines from pages that name the point (Italian Wikipedia's Lago di Como and
  Bellagio); the 350 m and park-and-marina lines cited English Wikipedia's
  Bellagio, which never names it, and went with the walk tip.
- **Fewer than five, no other source found:** Hotel La Darsena (3),
  Menaggio Lakefront Promenade (3), Piazza Cavour (3), Punta Spartivento (2),
  Passerella degli Innamorati (3), Ristorante Barchetta (3), Ristorante
  Sociale (4), Gelab (4). **No facts:** La Fabbrica del Gelato,
  Osteria Il Pozzo, Osteria del Gallo and Piazza Garibaldi (Menaggio), all
  still mapped in OpenStreetMap (checked 2026-12-09), and the 10/10 Bench,
  whose two lines cited a Griante page that never names it.
- **Wrong-business sites:** no fact cites osteriailpozzo.it,
  osteriadelgallo.it, hoteldarsena.it, gelab.it or lafabbricadelgelato.com,
  and no Lake Como landmark has a `website` field. Gelab's facts cite
  gelabgelateria.it.
- **Renamed:** "Ristorante Terrazza Barchetta" is now "Ristorante Barchetta",
  the name on ristorantebarchetta.com (id unchanged).
- **Summaries rewritten plainly from the facts; five tips stay**, each resting
  on a fact (Sant'Abbondio frescoes, Brunate funicular, Villa Melzi pond,
  Villa Monastero garden, San Giorgio marble floor).
  The tagline ("Historic villas, lakeside villages & mountain views") was
  already plain.
- **`src/data/lakecomoFacts.test.js`** holds the Milan and Paris rules plus
  English and Italian day names, tolls, tickets, clock times, "throughout the
  evening", "after dark", staffing and ownership lines (owner, chef,
  management, "led by"), recurring activities (training sessions, guided
  tours, annual), "Home to/Part of/Located" fragments, "as many as in" and
  "surpassed", "free" (food terms aside), UK spellings, the wrong-business
  sites, and the checks above.
- **Still open:** not verified live on a phone.

## Cape Town facts sourced (2026-12-09, NOT verified live)

- **Every fact in `src/data/landmarks.capetown.js` now cites an https page**
  (`factSources`). Of the 737 facts on the 77 landmarks that stay, none
  is kept word for word: 489 are rewritten to what the source says (15 of
  them corrected where the source disagreed), 24 are new from the same
  pages, and 2 were added from a page read in this pass (the DHL Stadium
  name, the Noon Gun viewing point). 249 dropped: 236 with no source found
  and 13 that broke the rules (Camps
  Bay's and Clifton's Blue Flag status, Kirstenbosch's concert series, the
  Rhodes Memorial café that burned in 2021, Muizenberg's huts "slated for
  replacement", Kloof Street House's "inspired fusions", the Baxter's "part
  of the University of Cape Town" and the Auwal Mosque's "currently led
  by"; then in review The Bungalow's sundowners at golden hour, the
  Science Centre's school group visits, the Baxter's "aims to present",
  Truth Coffee's business supply line and La Colombe's executive chef).
  Review also took "toll" out of Chapman's Peak and Noordhoek, "throughout
  the evening" out of Gold, the United Kingdom comparison out of Table
  Mountain's plant count, and the chef out of La Colombe's summary. 515
  facts in all; 68 of the 77 landmarks have 5 or more.
- **Summaries rewritten plainly** from each landmark's own facts. Four tips
  stay (Cape Point, Artscape, the Baxter, Llandudno); the rest (dashes,
  tickets, hours, visit lengths, "best", "popular") are gone. The tagline
  ("Table Mountain, beaches, wine & Cape heritage") already passes.
- **Places:** Mzoli's removed: closed indefinitely since May 2021, founder
  died June 2026 (https://en.wikipedia.org/wiki/Mzoli%27s); its photo
  credits and rating no-match entry went with it (it had no onboarding
  legs). Cape Town Stadium renamed "DHL Stadium" (officially since 2021,
  https://en.wikipedia.org/wiki/Cape_Town_Stadium); its facts keep the
  original name and one fact explains the change. The Cape Wheel re-pointed
  to OpenStreetMap's wheel on Breakwater Lane (way 422170709), matching
  https://capewheel.co.za/ ("now located on Breakwater Boulevard"); its
  Cape Town onboarding legs refetched (`onboardingRoutes.json`, Cape Town
  legs only). Oranjezicht City Farm Market already sits on OSM's new
  market (way 1456471920, check_date 2025-12-06), so it stays put. "Signal
  Hill & the Noon Gun" stays: it is the Signal Hill area, not the viewing
  point, which has been closed to the public since around 2021
  (https://en.wikipedia.org/wiki/Noon_Gun); a fact says so.
- **Still open:** Africa Café and the Springbok Experience Rugby Museum keep
  0 facts. Africa Café's domain is parked, but OSM still maps it as a
  restaurant (node 1831572236). The Springbok Experience's domain no longer
  resolves and OSM has no element near the Waterfront, but no page says it
  closed. Sea Point Pavilion, Harbour House, The Bungalow, the Baxter, La
  Colombe, Truth Coffee and the Science Centre have 1 to 4 facts. Not verified live on a phone.
- **`src/data/capetownFacts.test.js`** holds Cape Town to the Madrid and
  Milan rules: an https source per fact; no opinion words, rankings, prices
  (including "free", but not "free-range"), hours or weekday schedules
  (English and Afrikaans day names), ratings or awards (Blue Flag,
  New7Wonders), house-number addresses, chain or parent lines ("part of the
  Iziko group"), future plans or dashes; full sentences with no dangling
  "It", "here" or "also"; no "toll", "throughout the evening",
  sundowners or golden hour, "aims to", "as many as in", "led by" or
  "executive chef"; the same on summaries, tips and the tagline. It
  also pins the Cape Wheel and Oranjezicht points, the DHL Stadium name, and
  keeps Rhodes Memorial café, Muizenberg hut and Pot Luck Club sister lines
  out.
## Paris facts sourced (2026-12-09, NOT verified live)

- **Every fact in `src/data/landmarks.paris.js` now cites an https page**
  (`factSources`). Of the 326 facts on the 51 landmarks, none were kept word
  for word, 290 rewritten to what the source says (13 of them corrected where
  the source contradicted the old line), 4 new; 32 dropped (no source found,
  or they broke the fact rules: weekly closing days, "free", "most visited",
  "one of the oldest", "Europe's largest"; Le Duplex's DJ line went in
  review, its source being a dated event listing). 294 facts in all; 50 of
  the 51 landmarks have 5 or more. Le Duplex keeps 4: no other source found.
- **Summaries rewritten plainly from each landmark's facts; tips trimmed.**
  Ten tips stay, each resting on a fact (Sacré-Cœur dome, Luxembourg boats,
  Concorde obelisk, Conciergerie, Bouillon Chartier, Harry's, Père Lachaise,
  Grand Rex, Palais-Royal, Cluny); the rest (tickets, closing days, "free",
  sunset, "every hour after dark") are gone.
- **Eiffel Tower sparkle:** kept as the 20,000 bulbs that sparkle for five
  minutes at a time, with no hour or after-dark schedule. **Accor Arena:** the
  Paris Masters line is past tense ("until 2024"); nothing says it still
  hosts the tournament.
- **Paris tagline** in `src/data/regions.js` is now "Monuments, museums & Left
  Bank cafés" (was "Icons, romance & the City of Light").
- **`src/data/parisFacts.test.js`** mirrors the Madrid and Milan tests: https
  source per fact, no opinion words (incl. major, important, classic,
  reputation, known for), rankings, prices or admission, hours or schedules
  (English and French day names, "every hour", "hourly", "nightly"), ratings
  or awards, house-number addresses (English and French street forms), chain
  or group lines, future plans or dashes; full sentences with no dangling
  start, "here" or "also"; "free" (food terms like gluten-free aside),
  "pioneering", "distinguished", "sensation", "celebrated" and French clock
  times ("23h", "heures"); the same for summaries and tips,
  `isCleanFact` on all three, the tagline, and the two checks above.
- **Still open:** not verified live on a phone.

## Milan facts sourced (2026-12-09)

- **Every fact on the 108 Milan and Monza landmarks now cites an https
  page** (`factSources`), held by `src/data/milanFacts.test.js` to the
  Madrid rules plus Italian day names, awards, chain or parent-group lines
  (Campari, LVMH) and future plans. Of the 1,080 old facts, 304 had no
  source and were dropped; 674 rewritten to what a page states (33 of them
  corrected where a page contradicted the old line); 71 new sourced facts
  added; 31 more dropped in review (San Siro demolition plan, the Last
  Supper's 15-minute visits, La Scala's yearly season opening, Gallerie
  d'Italia's bank and foundation owners, Torre Branca's closed rooftop
  bar, the Bosco Verticale award, Camparino's Campari family line, reservation and
  schedule lines, a UniCredit Tower height that disagreed with its own
  page). 99 of 108 landmarks have 5 or more facts.
- **Summaries rewritten** from each landmark's own facts; every Milan tip
  dropped (booking, hours, queues and prices). The region tagline was
  already plain.
- **Gelateria La Romana (Monza)** was pinned in Milan; now at OSM node
  2371151034 (Via Carlo Alberto, Monza). Its only sources are the chain's,
  so it has no facts.
- **No facts, still open on OSM:** Trattoria Milanese, San Giorgio
  ristorante pizzeria, Latteria San Marco, Mag Cafè, Gelateria La Romana.
  Saint Georges Premier keeps one fact (its site returns 403; OSM maps it
  open). Add sourced facts when a page states them.
- **Open: Ratanà moves to Piazza Alvar Aalto on 15 January 2027.** The pin
  stays on Via Gaetano de Castillia until then, and the facts about that
  building are gone. After the move, re-point it to OSM's new node.
- **Open: Armani/Silos closes for renovation after 20 December 2026 until
  some time in 2027.** Kept, with no hours facts; check it reopened before
  promoting it.

## Clock-dependent tests (2026-12-09)

- **Fixed:** the daily-limit photo test in `src/lib/usePlacePhoto.test.jsx`
  failed in the last ~5 minutes of every hour (the "until the next hour"
  pause ended mid-test). It now pins the clock to 10:10 local, and a new
  case starts at 10:58 and checks lookups resume at 11:00.
  `placePhoto.prefetch.test.js` now pins local time too (a UTC instant was
  off by 30 minutes in half-hour time zones).
- **Still open:** `src/lib/leaderboard.test.js` (periodKeys, 2 tests) and
  `src/lib/streaks.test.js` (up to 8 tests) fail when `TZ` isn't UTC
  (checked America/New_York and Asia/Kolkata). The tests pass UTC instants
  and say "UTC midnight", but the code reads local dates. Needs a decision
  on which is right before changing either; run with `TZ=UTC` until then.

## Miami facts pass 2 (2026-12-09, cleanup and sourcing)

- **Removed 262 Miami facts:** 3 with opinion words (Versailles' "World's
  Most Famous", La Camaronera's "Famous for", Macondo's "favorites"), 6
  weekly or monthly schedules, 2 more (Titanic Brewing's repeated
  "Opened in 1997.", and Miami Twice's "Established in 1985" line, cited
  only to a login-walled Instagram page), and 251 about a whole chain or
  group rather
  than the place: chain size, other or sister branches, "Part of X,
  founded in ...", parent companies, and every OSM "Part of the X chain"
  line (hand-picked, Coral Gables and Key Biscayne landmarks included;
  the last 6 in review: New York Roma Pizza's 1982 and 1996 family lines,
  The Henry's Fox Restaurant Concepts, E11EVEN's OSM "Run by 11USA Group",
  Cvltvra's Hilton Curio Collection line, whose page couldn't be read to
  confirm The Gabriel Miami, and Beaudevin's HMSHost). A
  line about this branch itself stays ("the original Matsuri"). The sourced
  ones are also gone
  from `scripts/osm-import/web-facts.json`, so a pack rebuild doesn't bring
  them back.
- **Weekday rule broadened** in `isCleanFact` and
  `src/data/miamiFacts.test.js`: "Friday is ...", "Sunday ... markets
  are", "every Tuesday", "Saturday nights", "first Friday of". TGI Fridays,
  Good Friday, Black Friday and capitalized names ("Sunday Night Lasagna")
  stay.
- **Missions:** every trivia mission that rested on a removed fact now asks
  about another sourced fact of the place, or is a photo mission where none
  is left. (Counts after the whole pass are under Missions below.)
- **Summaries and tips:** 40 Miami summaries with opinion words, rankings
  (largest, oldest, first, most photographed; 18 of them), prices,
  hours or schedules rewritten from the place's own facts; 15 such tips
  dropped. `miamiFacts.test.js` now checks `summary` and `tip` too.
- **Official Onboarding pitches (Test tab, all cities):** 25 swipe-card
  lines with rankings or opinion words ("oldest standing structure", "most
  famous", "world's largest", "institution", "best viewpoints") rewritten
  from the place's own facts; a historical first or only stays.
  `src/screens/officialOnboardingPitches.test.js` holds them to the fact
  rules.
- **OpenStreetMap and Wikidata sources:** a pack fact that `transform.js`
  `factsFromTags` produces from the place's own element's current tags
  (checked against the OSM API on 2026-12-09) now cites that element's
  page: 696 facts. A fact `factsFromWikidata` renders from the place's
  Wikidata item's claims (re-checked against Wikidata the same day) cites
  `https://www.wikidata.org/wiki/<Q>`: 28 facts. `toPlace` emits both
  sources, `withWebFacts` keeps them and `build-packs.mjs` keeps them on a
  rebuild from packs. Not cited: address-located Key Biscayne places (their
  osmUrl is the address's object) and 3 facts whose tag has since changed.
- **Generator, all regions:** `factsFromTags` no longer writes "Part of the
  X chain" from the `brand` tag (a branch already got no "Run by" line), and
  a branch tagged with its chain's own Wikidata item gets none of the
  chain's Wikidata facts. Other regions' packs still carry their old chain
  lines until each city's own rebuild PR.
- **Every Miami fact now cites a page** (`miamiFacts.test.js` checks it for
  built-in landmarks and packs, no allowlist). The 1,282 unsourced facts on
  the 176 built-in landmarks: 523 confirmed as written, 366 rewritten to
  what a page states (21 of them corrected where a page contradicted
  them), 393 dropped (361 no page found; 7 resting only on a search
  snippet or image caption, among them Superblue's opening year, the
  Philip Johnson complex, Peacock Park's Bay View Inn; 19 with opinion,
  schedule or group-level wording such as "vibrant", "most photographed",
  "every night", Ariete Hospitality Group; 6 that broke the fact rules).
  The 24 unsourced pack facts are gone (3 changed OSM tags, 21 Key
  Biscayne cuisine lines with no cited page). Mary's Cafe's fact lost its
  "24-hour", so the mission allowlist is gone too.
- **New facts:** 59 researched facts added (56 to pack places, kept in
  `scripts/osm-import/web-facts.json` so a rebuild keeps them; 3 to
  built-in landmarks). 22 others left out: chain-wide pages or menus
  (Pizza Hut, Freddo flavors, Mister 01, Mammamia, SoCal Tacos, Pinecrest
  Bakery, Iron Sushi, La Birra Bar; the brand lines Freddo, Mammamia and
  La Birra Bar already had went in the review below), North Italia's weekend brunch and
  happy hour, and Shorty's Dadeland closing notice (closes 2026-12-27 per
  https://www.shortys.com/; remove the place after that date). 2 more fail
  `okWebFact` (a "Star Island" and a "72 hours" line).
- **Review fixes (same day), 182 facts:** street addresses (78: 58
  rewritten to keep the rest, e.g. "on Watson Island", 20 dropped),
  brunch, weekend, weekly and monthly runs (28: 17 rewritten, 11 dropped),
  chain, brand, outpost, franchise and restaurant-group lines (52: 40
  dropped, 12 rewritten), lines with no subject (Peacock Park's Munroe line
  dropped; Vicky Bakery, Dadeland Macy's and both Coyo Tacos now name the
  place), opinion, guide and admission lines (16: "finest", "unique",
  "draws crowds", "oldest breweries", every Michelin and Yelp mention,
  "Paid admission", "admission varies"), Sunset Place's Wikidata "Founded
  in 1999" (Wikipedia's December 18, 1998 stays), Superblue's
  self-description, and Ball & Chain's Henry Schechtman line (now: he, Ray
  Miller and others bought it in the 1950s, per its history page).
  Graziano's Market lists the Graziano family before "The family's ...".
- **Re-review fixes (same day), 128 facts:** rankings (43: "largest",
  "oldest", "one of the largest", "third-largest", "bills itself as the
  first/oldest", e.g. Zoo Miami, HistoryMiami, Freedom Tower, The Barnacle,
  Gesu, Arsht, the Everglades, Titanic, the Dadeland Macy's; 19 rewritten
  to the plain fact, 24 dropped; a place's own historical first such as
  "first hotel on the mainland" stays), chain, location and group lines
  (42: "Nth location", "first U.S. location of", "flagship of", "This
  Coral Gables location", every "<X> Hospitality", "The first La Carreta
  opened"; the two Concourse D lines now read "Sits at Concourse D in
  Miami International Airport"), opinion (14: every "Known for" now
  "Serves"/"Has", "authentic", "elaborate, theatrical", the James Beard
  line), fees and service times (24: the Rickenbacker toll, separate
  tickets, every free-admission line, "around the clock", all-day
  breakfast, late night), lines a page didn't support (4: Islas Canarias'
  "west Miami-Dade", Churchill's "Little Haiti", Suviche's pisco bar,
  Zak the Baker's café now in its page's words) and The Counter's
  dangling Impossible line.
- **`isCleanFact` (app-wide, fact bullets):** also skips a sentence that is
  only an address ("Located at 285 Aragon Avenue", "Its address is ...",
  "Opened at 830 Brickell Plaza"), brunch, weekly and weeknight runs,
  "weekend brunch/hours/nights", "<verb> on weekends", weekday "night"
  events, chain, brand, outpost, franchisee and restaurant-group lines,
  "<has/opened/grew to> ... locations", Michelin and Bib Gourmand, being
  listed or rated on Yelp, Tripadvisor or Zagat, "award-winning", and
  admission, free or paid (owner: no prices). Numbers, names and words in
  facts about something else pass: "The Grateful Dead lived at 710
  Ashbury Street", "1 Hacker Way", "24 Willie Mays Plaza", "the PayPal
  Mafia ... Yelp", "Office of Undergraduate Admission", "chain-link
  fencing", "a weekend hobby", "played on weekends for decades", "The
  Eagles franchise", "filmed at several locations", and a height ("The
  pass stands at 9,717 feet", "Stands at 3,089 meters"). Against main it
  hides 243 more of the 14,829 non-Miami facts: 80 address-only lines, 52
  schedules, 43 guide or rating lines, 35 free-admission lines, 33 chain
  lines. Two Philly places are left with no bullet (Dawson Street Pub's
  weekly music nights, The Pembrook Shop's Yelp line).
- **Miami's stricter checks:** `miamiFacts.test.js` holds every Miami fact
  to `isCleanFact` and also to Miami-only rules: no street number anywhere
  in a fact, no rankings, no chain or location lines, no "known for",
  "authentic", awards, all-day or late-night service, tolls or ticketing,
  and no "free" as a cost ("free parking", "free fitness classes", "free
  Wi-Fi", "free live musical acts"; 13 such lines lost the word, the
  domino-club membership and Rathskeller trivia-night lines went).
  Free-range, gluten-free, contact-free and "fly free" stay.
- **Generator, all regions (review):** `factsFromTags` no longer writes an
  "Address: ..." line (`addressOf` is gone, `withWebFacts` drops old
  ones), and a branded place (`brand` or `brand:wikidata`) gets no
  Wikidata "Run by"/"Owned by" line. `build-packs.mjs`'s rebuild from packs
  is lossless (`transform.js` `rebuildFromPack`: same fact order, sources,
  credits and key order, only web-facts.json changes applied);
  `scripts/osm-import/rebuildPacks.test.js` checks every Miami pack comes
  back byte for byte.
- **Places with 5 or more facts:** 524 of 1,045 before this pass, 428
  after (dropping unsourced, address, schedule, ranking and chain lines
  outweighed the additions). 617 are short of 5, 21 of them with no facts
  at all.
  Another research pass would fill them.
- **Missions:** 61 built-in missions changed in the sourcing step. 24
  point at the rewritten fact (answer unchanged; options or wording
  adjusted where the new text says it differently, e.g. Venetian Causeway
  opened 1925, not 1926); 23 now ask about another sourced fact of the
  place; 14 became photo missions (no sourced fact left, e.g. News Cafe,
  Regatta Park, A.D. Barnes Park). The review changed 31 more: 10 point at
  the rewritten fact, 19 ask about another sourced fact (both Freddos,
  Maman, Maple & Ash, Quinto and others), 2 became photo missions (Carrot
  Express, downtown Macondo). The re-review changed 21 more: 5 point at
  the rewritten fact with the question reworded (South Beach now asks about
  its late-1980s renaissance), 15 ask about another sourced fact
  (Divieto, RedBar, Barton G, Fuku, Novikov, Zuma, Lafayette, Milos and
  others), 1 became a photo mission (Café Bastille). 697 trivia missions
  remain, each on a
  verbatim, sourced fact. The 34 Coral Gables and Key Biscayne built-ins
  still have no mission (`apply-miami-missions.mjs` covers the Miami list
  and the packs only).
- **Time Out Market Miami:** confirmed closed for good on June 30, 2023
  (2026-12-16). Sources:
  https://www.timeout.com/miami/news/time-out-market-miami-announces-that-its-last-day-open-will-be-june-30-060123 ,
  https://www.miamiherald.com/miami-com/restaurants/article275991506.html ,
  https://www.restaurantbusinessonline.com/operations/time-out-market-miami-close-after-june-30 .
  Google has no photo for its place ID either. The record stays (check-ins
  and history name it) with `permanentlyClosed: true`, `closedNote` and
  `closedSource`, so cards and its page say CLOSED, Mapr skips it, and the
  trip planner's pick step (`planBuilder.js` `shown()`) no longer offers it.
  Its trivia mission (`missions.miami.js`) is still there; nothing hides
  missions of closed places yet. It is still in `photoless.json`.
- **Jewish Museum of Florida-FIU:** FIU announced in 2026 that the museum
  becomes independent again with an FIU partnership (fact updated, source
  https://news.fiu.edu/2026/jewish-museum-of-florida-begins-new-chapter-as-independent-organization-while-maintaining-fiu-partnership).
  The landmark's name still says "-FIU"; renaming is the owner's call.
- **`src/data/ratingSourceIds.json`:** no Google place ID is shared by two
  landmarks anymore. Where one key was clearly the place (the hand-picked
  landmark, or the main entity over a gallery, market or visitor center)
  the other key lost the ID; where two same-name outlets couldn't be told
  apart (airport Corona Beach House, Cafe Versailles, Budweiser Brew House,
  Creep Records, Salvadore Park and its tennis center) both did. 28 IDs
  went in all: 15 Miami, 10 Philly pack places, San Francisco's Salesforce
  HQ, and the two NYC street-address IDs (South Street Seaport, Theater
  District).
  The server's catalog matching finds these at runtime.

## Miami facts pass 3 (2026-12-09)

- **Shared rules:** every Miami fact, summary and tip (176 built-in
  landmarks and 869 pack places, 1,045 in all) now passes
  `src/data/factRules.js` `checkPlace`, as Madrid, Milan, Paris, Cape Town
  and NYC do. `src/data/miamiFacts.test.js` runs `checkPlace` on every
  place and keeps Miami's own stricter checks (street numbers, rankings,
  chain lines, "known for", "free", sourcing).
- **Generator (`scripts/osm-import/transform.js`):** `factsFromTags` now
  writes full sentences naming the place ("Casa serves Cuban food.",
  "Casa has Wi-Fi.", "Casa is wheelchair accessible."). `sentence()` does
  the wording; `toPlace` runs Wikidata lines through it too ("Bayfront Park
  is named after Julia Tuttle."). "Official name: X" is gone (a name, not a
  fact) and so is "Open 24 hours" (opening hours). `rebuildFromPack` turns
  an older pack's short OSM/Wikidata lines into sentences with their
  sources, and a second rebuild changes nothing. Applied to the Miami
  packs only (681 lines reworded, 40 "Official name" lines dropped); other
  regions' packs change on their own rebuild.
- **Built-in and web facts:** 1,487 more rewritten (259 only needed an end
  period; the rest now name the landmark instead of opening with "It",
  "Its", "Also", "He", "This" or a bare "Opened in", "Designed by", "Home
  to", "Named for", or say "at <place>" instead of "here"; "also" is gone
  except in "also known as/called"). Same claim, same source; web-fact
  text changed in `scripts/osm-import/web-facts.json` too, so a rebuild
  from packs is still lossless.
- **Content fixes:** opinion words in summaries (lavish, striking,
  upscale, scenic, lively, dramatic, grand, known for) and facts
  ("major", "grand", "celebrated", "refined"); free-admission and "free
  live music" summaries; rankings ("the only public golf course", "the only
  municipal cemetery", "the only woman to found a major U.S. city", "one
  of the first"; Belle Isle's natural-island line keeps its claim without
  "the only"); chain lines (Dadeland's and Dolphin Mall's Simon Property
  Group lines dropped, "The flagship Divieto", Sushi Garage's "team behind
  Juvia", "first shop" lines); chef and staff lines (dropped); yearly,
  weekend, club-night and meal-time lines; the Venetian Causeway toll;
  "aims to" lines (dropped); "will cook", "will find", "slated for";
  "Miami branch of the New York museum". 21 facts dropped in all, among
  them the Iron Arrow Mound inscription (its text says "HIGHEST HONOR").
  Names that trip the rules are written around in that place's own facts:
  "The pizzeria" (Miami's Best Pizza), "The sub shop" (The Best Sub Shop),
  "The restaurant" (TGI Fridays), "The bar" (Fat Tuesday, Dadeland).
  Historical firsts stay ("first U.S. gallery to exhibit ...", Midway
  Crossings' first enclosed mall in Greater Miami). 31 built-in summaries
  rewritten, 4 pack "Breakfast restaurant" summaries now "Restaurant"; 8
  tips dropped (weekends, weekday-only, prices, "classic"); Gesu's tip
  names the church.
- **Counts:** Miami facts 4,096 -> 4,035; places with 5 or more facts 426
  -> 414 of 1,045 (the "Official name" and dropped lines).
- **Missions:** 313 trivia missions point at the reworded fact (same
  answer). 8 rested on a dropped line and now ask about another sourced
  fact of the place (Café La Trova, Calista, Abbey Brewing, Mayfair Grill,
  Julia Tuttle's memorial, ALMA, Cilantro 27, Sushi Garage Cocowalk); 4
  questions reworded to the new fact (Rathskeller, The Kampong, El Rey de
  las Fritas, Donut Gallery Diner).
- **Follow-up (same day), subject-less lines:** 406 facts that opened on a
  bare verb or past participle ("Focuses on ...", "Funded by ...", "Offers
  ...", "Owned by ...", "Previously ...", "Family-owned ...") now name the
  place, same claim and source ("Mayfair Grill focuses on wood-fired
  cooking."); a participle clause keeps its place before the name ("Built
  in 1924, Brickell Mausoleum ..."). `miamiFacts.test.js` has its own
  bare-start check for those starters (`BARE_START`, Miami only, not
  `factRules.js`). 3 dropped: "The Calle Ocho Festival draws huge crowds
  each March", Merrie Christmas Park's "due to finish in January 2022",
  and Historic Virginia Key Beach Park's "Officially the Historic Virginia
  Key Beach Park" (its own name). 96 trivia missions point at the
  reworded fact, same question and answer. Facts then 4,032; 414 places
  with 5 or more.
- **Review fixes (same day):** the bare-start check now needs the place's
  own name (or "the <noun>") right after a participle clause's comma, not
  any capitalized word; 16 more lines name the place ("Casa Silva offers
  wines from Spain, ...", "Gustave was launched by two Parisians, ...").
  Pitbull Stadium's rename line reads "The stadium was renamed ...". Dropped:
  Skyviews' reservations and weather lines, Joe's reservations line, and
  Miami's Best Pizza's "The pizzeria serves pizza." (its name can't pass the
  rules, so its last fact says "The pizzeria made a comeback ..."; it has 1
  fact now). Starbucks store numbers are gone (the store names stay; one is
  a mission answer). Sushi Garage's terrace, Fat Tuesday's Dadeland line
  (now names it) and The Congress Building's style line ("Mediterranean
  Revival style"; `factsFromWikidata` drops a style label's trailing
  "architecture") reworded. Facts now 4,028; 412 places with 5 or more.
- **Not covered:** noun-phrase lines with no verb ("A Cuban restaurant and
  cocktail bar on Calle Ocho.", "Menu includes ..." reads fine) still pass;
  they don't open on a verb.

## Madrid facts sourced (2026-12-09, NOT verified live)

- **Every fact in `src/data/landmarks.madrid.js` now cites an https page**
  (`factSources`). Of the 1,095 facts on the 114 landmarks that stay, 80
  are kept word for word with a source, 575 rewritten to what the source
  says (or to drop an opinion word, ranking, schedule or dangling "It/Its"),
  105 new; 440 dropped (no source found, or they broke the fact rules).
  Review pass (same day): 85 more reworded (subject-less fragments such as
  "Opened in 1904" now name the place and end with a period; "here",
  "major", "late-night", "every year", "each season", "through the day",
  "the first talking picture released in Spain", "one of only four" taken
  out) and 14 dropped (Las Ventas' "every bullfighter's ambition",
  Lhardy's "romantic atmosphere", the Zarzuela racecourse's season and
  night-race schedule, Parques Reunidos operator lines, the unsourced
  "cradle of the Movida", the off-topic Plaza Mayor and UNESCO lines, and
  7 repeats of a fuller fact). 746 facts in all; 112 of the 114 landmarks
  have 5 or more. La Ardosa's page (grupoardosa.es) reads fine with a
  browser User-Agent, so its Pilsner Urquell fact stays; its "since 1892"
  line was about the Ardosa bodegas as a group and now only places it on
  Calle de Colón.
- **Summaries rewritten plainly and tips trimmed:** every summary states
  plain facts from its landmark. Six tips stay, rewritten from the
  landmark's own facts (Casa Alberto, La Bola, La Casa del Abuelo, Los
  Galayos, Museo de América, Puerta de Toledo); the rest (tickets, "free",
  hours, "go after midnight", "cheap seats") are gone.
- **Places:** Rocambolesc removed (its own shop list,
  https://rocambolesc.com/es/tiendas, has only Girona, Salt and Barcelona;
  Nominatim has no Rocambolesc in Madrid); its two onboarding route legs
  dropped. Café Central moved into the Ateneo de Madrid (Calle del Prado,
  per https://cafecentralmadrid.com/contacto): renamed "Café Central
  Ateneo" and re-pointed to OpenStreetMap's Ateneo building (relation
  22449567; the café itself isn't in OSM). Villa Rosa renamed "Tablao
  Flamenco 1911" (https://tablaoflamenco1911.com/es/; Spanish Wikipedia
  explains the name dispute, not the new name); its OSM point is unchanged.
  Café Berlín: OSM already has it at its post-2016 venue on Costanilla de
  los Ángeles (berlincafe.es/contacto), so it stays put. Onboarding legs
  for the changed Madrid days refetched (`onboardingRoutes.json`, Madrid
  legs only).
- **Still open:** Heladería Véneta and Casa Julio keep 0 facts: no source
  found, but nothing shows them closed (both still in OSM; Casa Julio's
  website domain now belongs to someone else). Not verified live on a
  phone.
- **Also:** Café Central's old Google ID (the Plaza del Ángel listing) is
  out of `src/data/ratingSourceIds.json`, so the server's catalog matching
  finds the new one at runtime. Heladería Véneta's neighborhood is now
  "Sol" (its OSM point is on Calle de Galdo), not Chamberí. Madrid's tagline
  in `src/data/regions.js` is now "Royal palaces, art museums & tapas" (was
  "world-class art").
- **`src/data/madridFacts.test.js`** fails on any Madrid fact without an
  https source, or with an opinion word, ranking, price, hours or weekday
  schedule, rating, street address, chain fact, dash or dangling start, and
  runs the same checks on summaries and tips (plus "free"), plus
  `isCleanFact` from `src/lib/factBullets.js` on facts, summaries and tips.
  It also catches "first ... in Spain/Europe/the world", "one of only",
  "major", "ambition", night races and shows, "late-night", "every year",
  "each season/summer/year", "through the day", and, in facts, "here", a
  subject-less start ("Opened ...", "Is ...") or a missing final period.

## Park City pin fixes: Cortona moved, shared pins fanned out (2026-12-09, NOT verified live)

- **Cortona** now sits on OpenStreetMap's point for its building, 1612 West
  Ute Boulevard (way 299132653, Overpass `out center`: 40.72516,
  -111.54243), not the Subway node at that address. OSM still has no
  Cortona. No onboarding route uses it.
- **Matilda and Five5eeds** are in one building and OSM maps only one point
  there, so both keep it (no hand-typed coordinate). The Map tab now fans
  pins that are within 3 m of each other onto a small circle (16 px, wider
  for bigger groups, in id order) by shifting the pin's icon, not its
  coordinate: `src/lib/fanOutPins.js`, used for built-in and custom pins in
  `MapExplore.jsx`. Popup, directions, check-in and the bubble circle use
  the true point. The cluster layer stops clustering at zoom 18 (the map's
  last zoom) so a shared point shows as separate pins there instead of a
  "2" bubble. Numbered trip stops fan the same way (`fanOutStops`, in
  visit order) on the Map tab's trip, route-edit and navigation pins, the
  Itinerary map and the plan builder's `PlanMap`; their lines keep the true
  points. Onboarding's `RouteMap` and `OnboardingFirstStopMap` are
  unchanged (RouteMap already spreads close stops with `untangle`).
- **Not verified:** a live look at Matilda/Five5eeds at full zoom in light
  and dark mode, and that zoom 18 without clusters looks fine in dense
  spots.

## Landmark fact bullets replace "Why you need to go" (2026-12-09, NOT verified live)

Owner ask: tapping a landmark in the itinerary (Show more) shows 3 to 5
bullet points of facts about the place, with no heading. Same bullets in
the trip builder's tap sheet (`LandmarkSummarySheet`, shared by onboarding
and the Test tab simulation).

- **One helper:** `src/lib/factBullets.js` picks up to 5 of the place's own
  `facts`, sourced ones (`factSources[text]`) first, each group in its
  original order, de-duplicated. It skips any fact with an opinion word
  (best, famous, iconic, must-see and the rest), an em or en dash, a `$`,
  an "Address:" line or opening hours. A place with fewer than 3 clean
  facts shows what it has; it never pads or makes one up. None: no list.
- **StopCard:** the bullets (`.it-stop-bullets`) replace the `WhyGo`
  section in Show more, after the ticket and time lines and before
  Mission. The `batch` prop is gone (only `WhyGo` used it).
- **Left in place, now unused by the app:** `api/why-go.js`,
  `src/lib/whyGoApi.js`, `stopCard.fallbackWhy`, `HeadingIcons.StarIcon`
  and the `ai-why` quota scope. Remove them in a later PR if the owner
  doesn't want the AI lines back.
- **Not verified:** a live look on a phone in light and dark mode, on a
  narrow width, with a place that has long facts.
- **Miami facts (same branch):** 615 of the 1,045 places now have 5 or
  more facts. 1,192 sourced facts added; 709 facts that broke the fact rules
  or that a source contradicts removed, then 124 more in review: 112 about a
  whole chain rather than the place (founding, headquarters, owner, size,
  other branches, chain design), 7 from pages that may be a different
  business (openseas café, The Islander Bar & Grill), and 5 weekly schedules
  or charges (`isCleanFact` and `src/data/miamiFacts.test.js` now catch
  "Closed on Mondays", "on Thursdays", "nights are", "cost", "fee"); 12
  places closed for good removed (`scripts/osm-import/overrides.json`, and
  their Google IDs dropped from `src/data/ratingSourceIds.json`). Trivia
  missions whose answer rested on a contradicted fact now ask about a
  corrected or other sourced fact, or are photo missions where the place has
  no sourced fact left; Havana 1957's (its Thursday night) now asks about its
  signature chicken. Hoy Como Ayer's `tip` still names its weekly dance
  nights (tips aren't facts and weren't in this pass).
- **Still open:** 430 places are still short of 5 facts. A second research
  pass is pending; the web-search quota ran out. Not verified live on a
  phone.

## Park City restaurants and Google ratings everywhere (2026-12-08, NOT verified live)

- **Park City:** 30 restaurants added, 64 places in all
  (`src/data/landmarks.parkcity.js`, Google IDs in
  `src/data/ratingSourceIds.json`).
- **Google's rating with its review count on every landmark surface**
  (owner decision; overrides the old "never show ratings" design rule):
  Landmarks cards and search results, a landmark's page, Map pin popups,
  itinerary stops, the Map tab's picks, the planner's pick and plan steps
  and its summary sheet, and Mapr chat place cards. One component,
  `GoogleRatingLine`: "⭐ 4.6 (2,340 reviews) Google Maps", "No Google
  reviews yet" when Google has none, and "Sign in to see Google reviews"
  signed out (no lookup is made). The Landmark Hunters average stays a
  separate line. `docs/design-language.md` and APP_HELP updated.
- **Lookups:** the Landmarks list asks for page N and page N+1 at once,
  page first, with no wait for Popular's order (`RATING_PRIORITY`, 24 at a
  time). A landmark page shows up to 3 of the newest Google review excerpts.
- **Not verified:** a live check on a phone (signed in and out, light and
  dark mode) that the lines fit and the ratings are there when the tab
  opens. Signed-out text after signing in mid-session: a line already
  answered "signed out" (e.g. a Map tab pick list) may keep that text until
  the list changes or the screen remounts; not checked live.

## "Mapr Score" renamed "Explorer Profile" (2026-12-08, NOT verified live)

The "Mapr Score" name is retired. On the Mapr tab the orb, the line under
it, the score sheet and the Taste Profile card now say "Explorer Profile"
(it was always the same number as the Test tab's Explorer Profile, from
`useMaprScore` / `estimateTasteScore`). Labels only: identifiers, file
names and CSS classes still say `maprScore` / `mapr-score`. Profile gained
a "My Explorer Profile" row that opens the same explorer profile. Settings'
"My Preferences" (trip interest chips) is unchanged. APP_HELP updated.
Older notes below still say "Mapr Score"; they mean this.

## Every landmark shows a photo (2026-12-08): street photos withdrawn

- The `fallbackImage` "Nearby view" street photos this added were removed
  on 2026-12-11 (see "Wrong landmark photos" at the top). Kept: the known
  Google place ID lookup, and the shimmer through a paused Google lookup.

## Malls show their stores in the live app (2026-12-07, NOT verified live)

A mall's page (LandmarkDetail) now has a Stores section under the tip and
above Quick Facts: "Stores in {mall}" with the count, every store from
`src/data/mallStores.js` with its tags as neutral chips, a "Find a store"
field past 12 stores, a small link on any store listed by another page, and
"Store list from {domain}" (`mallStoresSource`). A mall's square pin card on
the Map shows "{n} stores · See all", which opens the page scrolled to the
list (router state `focus: 'stores'`). Both are
`src/components/MallStores.jsx`; a place that isn't a mall, or a mall with
no list, shows nothing. Read-only. Left to do: store check-ins and store
ratings in the live app (they're only in the Test tab's Malls lab), which
need new Firestore data and rules; the trip-stop and search pin pop-ups
don't show the store count; not yet screenshotted on a phone in light and
dark mode.

## Onboarding review follow-ups (2026-12-07, NOT verified live)

Left over from the onboarding review changes (hometown city requests, the
Itinerary + lead line, the coach's X):

- A `city_arrived` row in Notifications has no tap routing yet: tapping it
  only marks it read. It should open the + planner (or the Map) on the
  city in its `region` field.
- `npm run test:rules` (the `city_requests/{uid}` cases in
  `scripts/rules-test.mjs`) needs the Firestore emulator, so it's only
  verified in CI. Check the CI run before merging.
- The Itinerary coach's stage (`itineraryCoach.v1.{uid}` in localStorage)
  is per device: closing the + with its X, or building a trip, ends the
  pulse only on that phone. Another device that ran onboarding still shows
  it until the same happens there.

## Itinerary +: five steps with the check-in (2026-12-07, NOT verified live)

The Itinerary + runs the planner with a fifth step, the check-in
(`PlanBuilder withCheckin`, `checkinProps`). "Start Your Visit" saves the
trip (`saveTripToItinerary`) and ends the coach (`coachBuiltTrip`), then
shows the check-in: the real one (server pays as usual), "Checked In!" with
points and ranks, "Compete on the Leaderboard" (opens /leaderboard) or
"Done" (closes); "Open directions" closes and opens the Map with the
directions state; "Not there yet" closes. No review ask here (onboarding
only). The check-in step is one shared component,
`src/components/planBuilder/TripCheckinStep.jsx`, used by onboarding too
(`first`, `showReviewAsk`). The coach's look is in
`src/components/itineraryCoach/CoachVisuals.jsx` (no storage, for a later
preview); the + label now reads "You can build" (the button's aria-label
stays "Build a trip").

Done 2026-12-07: the + always opens on "Where are you going?" with the lead
line "This is where you can continue to make your own trip/itineraries."
(`PlanBuilder lead`). Closing it with its X ends the coach for good, like a
build (`coachDismissedBuilder`), so the yellow pulse on the + never comes
back on that device. In the planner (onboarding too), tapping a landmark
row on the pick step opens a quick summary (`LandmarkSummarySheet.jsx`:
photo, name, short summary, visit time, one add/remove button); the check
box on the right is what picks it, and the pick banner shows the LH logo
(`MaprLine mark="logo"`). The plan starts at the pick nearest your
location when you're within 50 km of a pick (`NEAR_TRIP_METERS`,
`isNearTrip`, `buildTrip({ origin })`); with no fix, or one farther away,
it asks "Where are you starting from?" (`LocationAutocomplete`) and orders
from that, keeping the usual order until one's chosen.

Done 2026-12-14: a starting point you entered is stop 1 (owner): number 1
in the plan's list (onboarding, Test tab, Itinerary +), pin 1 on its map
and the line's first point, with the landmarks numbered from 2, the first
travel time from it, and the header's stop count and total time counting
it. The saved Itinerary does the same with its saved start
(`trip.startingLocation`/`startingCoords`), which now wins over live GPS
for the order and the first leg; the My Itineraries card counts it too. One
helper numbers all of them (`src/lib/orderedStops.js`); `trip.stops` stay
landmarks only and the start rides in `trip.start`. GPS alone stays the
unnumbered START pin. A start counts only within 80 km of the trip's stops
(`START_ON_MAP_KM`, in the helper): farther, as a home address in another
city, it's no stop and everything is as before. Only an entered start
counts: `trip.startingSource` ('entered' | 'gps' | 'home', older saves read
by `src/lib/startSource.js`) keeps "Use My Current Location" and the home
prefill unnumbered. "Start Your Visit" saves an entered start for its own
cities only (`trip.startsByRegion`, from `saveTripToItinerary`), never the
shared start; a trip planned with none marks its city null so another
start never becomes its stop 1. The lab saves nothing. Known edge: a city
marked by a planned trip ignores a shared start typed later in Trip Setup. The My Itineraries card's "about X at the stops" stays visit time
only, by its words.

The Test tab's Official Onboarding now goes on after Done into a coach
preview (`src/screens/LabCoachPreview.jsx`, "See the map" on the end card):
the coach's stage is in memory only, a drawn tab bar with the ring on
Itinerary, then the + with its ring, three arrows and "You can build", and
the five-step planner with the pretend check-in. Nothing is saved: the real
coach's storage, the trip store, Firestore and navigation are never touched.

- Not checked on a phone yet: while the planner is open, `Itinerary.jsx`
  adds `body.itin-building`, which raises the check-in sheets, the check-in
  blast and toasts above it (`styles/new-ui-live.css`; works on iOS 15.0,
  no `:has`). A route change while the planner is open closes it. Check
  that they show on top in light and dark mode.
- The coach preview isn't checked on a phone yet either (inline and full
  screen, light and dark mode).

## Planner-first onboarding (2026-12-06, NOT verified live)

The real onboarding and the Test tab's Official Onboarding are now one flow,
`src/screens/OfficialOnboardingFlow.jsx` (`mode: 'real' | 'lab'`), in the
10 steps of `OO_STEPS` (`src/screens/officialOnboardingSteps.js`): pitch,
then the trip planner's city / categories / landmarks / plan (PlanBuilder,
steps 2 to 5; step 4 is "Pick landmarks", step 5 "Your First Trip"), the
first check-in, summary, sign-up (guests only), hometown, "How did you
hear", then the Map with the Itinerary tab's coach. Details:
`docs/onboarding.md`.

- The planner picks and orders the stops from what the traveler chose, not
  Mapr. AI picking (Mapr choosing the first trip) gets revisited later.
- "Start Your Visit" saves the trip to the Itinerary as "Your First Trip ·
  {city}" and the categories as saved interests and taste (+10 each,
  `saveOnboardingCategories`: `onboardingCategories`, the seed, and
  "category:<id>" loves in `swipeAnswers`, so `onboardingTasteSeeded` stays
  true). The planned landmarks are not saved as onboarding places (those
  are known visits to Mapr).
- The first check-in is real (CheckInContext): a trip stop you're at first,
  else any place you're at. The win shows "+100 Points", the city and global
  weekly rank (`src/lib/onboardingRanks.js`; a guest is told to sign up next
  to lock in the points and a spot), "Compete on the Leaderboard", then the
  review ask (`requestAppReview`, Apple's prompt only, "Not now").
- Location is While Using only. The Always primer, the pretend iOS Always
  dialogs and `LocationAlwaysStep` are out of onboarding and the lab (the
  component file stays, unused, behind `ALWAYS_LOCATION_ON`).
- The swipe cards, the notes and "Rate 10 places" are no longer onboarding
  steps (their components stay for the other Test-tab labs).
- `ONBOARDING_VERSION` is 2: every account that finished version 1 gets the
  notice and the banner ("Plan your first trip and I'll pick better for you")
  until it runs the new flow. Reaching the end records the version
  (`endOnboardingFlow({ complete: true })`).
- Hometown in the real flow is saved (done 2026-12-06): the city id goes
  to the owner-only private doc as `homeCity` (`users/{uid}/private/main`,
  `src/lib/homeCity.js`; firestore.rules allows a 1-40 character
  `^[a-z0-9-]+$` string), never `homeCoords` (that would zero check-in
  points near the city center). FriendsContext merges it into
  `myProfile.homeCity`. Mapr's "I'll remember it" line (`SAY.homeSaved`)
  shows only after the save lands within 5 s; a failed or still pending
  save (offline) moves on without it, and a late success never shows it. The
  Test tab's simulation saves nothing and never says it. Nothing reads
  `homeCity` yet (the Hometown Transition still picks home from Settings ->
  Home or the city you're in).
- The first check-in's win comes from that check-in's own result
  (CheckInContext `checkIn(place, { onCommitted })`, called by
  `commitCheckIn`), not from the check-in counter, so another check-in
  landing meanwhile never shows "Checked In!".
- A guest who signs up with email sees "Check your inbox to verify your
  email." above the hometown and "How did you hear" steps. Not a step, not a
  wait. (Superseded 2026-12-09: the note is gone, see "Email verification
  removed for new accounts".)
- A guest run survives linking: `startedAsGuest`, `signupPhase` and
  `winPoints` are saved in `onboardingProgress`, and the flow stays mounted
  while the profile reloads. Real-mode sign-up copy only names points this
  run earned or holds; the back-home note is gone from both flows
  (2026-12-07). A city that already
  has an itinerary gets the trip's stops added to it, and the summary names
  it.
- Test tab: "Full screen" shows the flow alone above the tab bar (Exit, 44
  pt, or Escape); Restart works there too. Nothing in the lab is saved.
- App Store launch items 5 (demo account: "finish onboarding") and 7
  (screenshots) now use this flow: seeding the demo account means planning
  its first trip in onboarding (which also gives it the saved trip item 5
  asks for), and onboarding screenshots can be taken from the Test tab's
  Official Onboarding in Full screen on an admin account.
- Review changes (done 2026-12-07): the pitch is the problem first, then
  Mapr's intro, then the map, with new copy (`onboardingPitchScreens.js`).
  The first check-in's line ends "check in and you'll earn your first 100
  points!". The lab's back-home note at sign-up is gone (both flows). The
  tab tour has a "← Back" button from the second tab on, and its Profile
  line, lab and real, says "You're at N already." only at 100 points or
  more, else "Check in to earn your first 100 points." The hometown step
  asks "What city do you live in?" with one searchable city dropdown
  (`CitySearch.jsx`: the app's cities, then real cities from Google) and a
  reply under it for an app city or one that isn't in the app. A city that
  isn't in the app saves a city request (`city_requests/{uid}`,
  `src/lib/cityRequests.js`), never `homeCity`; the nightly job and the
  admin action `city-arrivals` (`api/_lib/cityArrivals.js`) send "Good
  news, your city has been added to Landmark Hunters! Let's plan your first
  day and find hidden gems!" (inbox row plus push) once it ships. Details:
  `docs/onboarding.md`. Open follow-ups are in "Onboarding review
  follow-ups" above.
- Not checked on a phone or in the browser, light or dark, yet: screenshot
  every step both ways before calling it done.

## Web /dashboard page and its access list (2026-12-06, NOT verified live)

- A new page at landmarkhunters.com/dashboard. Who may open it is a list in
  Firestore, `dashboard_access/admins` (`emails`, lowercased; `updatedAt`;
  `updatedBy`), editable from the page.
- Rules (`firestore.rules`, `dashboardListed()` / `startingOwner()`): only
  signed-in accounts with a verified email on the list read or change it.
  A change keeps 1 to 50 emails, is stamped with the writer's email and
  server time, and can't remove the writer. No deletes, no list queries,
  no other doc ids.
- Bootstrap: while the doc is missing, the two starting owners
  (landymontiel25@gmail.com, omontiel5@gmail.com, verified) may read it and
  create it, with exactly those two emails. Nobody else can read a missing
  doc.
- Separate from the `admin-dashboard/` stats project (its own Vercel
  project and password login) and from in-app Admin Mode, which still uses
  `src/lib/admins.js`.
- Rules tests are in `scripts/rules-test.mjs` ("dashboard access list") but
  haven't run yet (no Java locally); CI's `rules` job runs them.

## Official Onboarding route maps follow real roads (2026-12-03, NOT verified live)

A live check of the Test tab passed before the review fixes below (the
RouteMap move, the lazy JSON, the 250 m limit); those, and the real
onboarding's pitch map, haven't been checked in the browser or on a phone,
light or dark, yet -- screenshot both before calling it done.

- The blue routes on Act 1 screen 3 (the pitch map: the real onboarding's
  `src/components/OnboardingPitch.jsx`, also the Lab's Act 1) and Act 2's
  first Mapr pick (RouteScene page 1) follow real streets. Owner's choice:
  walking routes fetched ONCE from OpenStreetMap's FOSSGIS router
  (routing.openstreetmap.de/routed-foot; router.project-osrm.org ignores
  /foot/ and returns car routes) and stored in the app
  (`src/data/onboardingRoutes.json`, keyed `fromId>toId`, read backwards for
  the reverse leg). No router is called at runtime.
- `RouteMap` moved to `src/components/RouteMap.jsx` (ExplainerImagesLab
  re-exports it; props unchanged). It draws each stored leg through
  `routeLine` (`src/lib/onboardingRoutes.js`); pins are still spread apart
  (`spreadPoints`) and a short straight piece joins each road route to its
  pins. A leg with no stored route, or one whose ends are more than 250 m
  from its stops (`STALE_M`: the place moved), keeps the old bent line.
- The routes start loading when the onboarding pitch opens (screen 1,
  `OnboardingPitch`) and when the Lab's Act 1 or first-Mapr-pick step
  opens, so the map usually has roads on first view.
- The JSON (496 KB) never loads with the real app: it's only reachable
  through `loadOnboardingRoutes()`'s dynamic `import()`, so it's its own
  chunk. RouteMap draws the old line until it arrives, then the roads, and
  fits the map to them once (no animation). `onboardingRoutes.test.js` walks
  the static imports from `main.jsx`, `Onboarding.jsx`, `OnboardingPitch.jsx`
  and `HometownTransition.jsx` and fails if the JSON is reachable.
- `routeMeters(stops, routes)` (`officialOnboardingSteps.js`) adds the
  stored walking meters, and the straight line for any leg that isn't
  stored. The Lab's "N stops · X mi" lines pass the table from
  `useOnboardingRoutes()` (straight lines until it loads). Act 3's
  re-planned day (`planDay`) uses it too, but its legs aren't fetched (it
  draws no map), so most of its legs stay straight-line.
- "Routes © OpenStreetMap contributors" shows in the map's corner whenever
  a leg is on roads (the maps had no attribution: `attributionControl` is
  off). Open: the satellite tiles (Esri) carry no credit either.
- Re-run when the catalog (`src/data/landmarks.*.js`) or the place packs
  (`public/places`, `placePacks.manifest.js`) change, since a day can then
  pick other stops: `node scripts/build-onboarding-routes.mjs` (network,
  about 1 request a second; `--dry-run` counts legs first; `--refetch` asks
  again for every leg). It runs `buildDay` for every listed city and every
  other pickable region, every set of categories, each category first, with
  and without the packs; keeps legs it already has, asks again for every
  null and for any route whose ends are now over 250 m from its stops,
  drops legs no day uses, and prints every null it keeps with why.
  `src/data/onboardingRoutes.test.js` fails while a common day has a leg
  nobody asked the router for.
- A leg is stored as `null` (drawn as the bent line) when the router has no
  walking route (OSRM's NoRoute, HTTP 400), when its road starts or ends
  more than 250 m from a stop (owner/manager, 2026-12-03: 150 m dropped
  real road legs at Milan's San Siro, 188 m, and Hope Town, 160-217 m), or
  when it's a wild detour (more than 5x and 2 km over the straight line).
  Run of 2026-12-03: 574 legs from 7,642 days; 533 on roads, 41 null;
  22,561 points; largest stop-to-road gap kept 217 m (Elbow Reef
  Lighthouse -> Hope Town Harbour). The 41 nulls (14 in listed cities):
  - Abacos (road ends 4.7-9.6 km off: cays with no road between):
    Elbow Reef Lighthouse -> Great Guana Cay Atlantic beach, -> Joe's
    Studio; Great Guana Cay Atlantic beach -> Joe's Studio; Hope Town
    Harbour -> Great Guana Cay Atlantic beach, -> Joe's Studio; Hope Town's
    village streets -> Great Guana Cay Atlantic beach, -> Joe's Studio;
    Joe's Studio -> Man-O-War settlement, -> New Plymouth; Man-O-War
    settlement -> Man-O-War waterfront.
  - Lake Como (Villa del Balbianello, 598 m off): -> La Fabbrica del
    Gelato, -> Lenno Waterfront, -> Piazza XI Febbraio.
  - Park City (detour, 6.4 km by road for 120 m): Park City Museum ->
    Washington School House.
  - New York: Statue of Liberty (878 m off) -> Bowery Ballroom, -> Brooklyn
    Bridge Park, -> Coney Island, -> Delmonico's, -> Ellis Island; Ellis
    Island -> Film Forum (556 m); Coney Island -> Verrazzano-Narrows Bridge
    (774 m).
  - Cape Town (287-593 m off): Table Mountain -> Cape Town Science Centre,
    -> Maclear's Beacon, -> Platteklip Gorge, -> Sea Point Pavilion, -> The
    Bungalow (Clifton), -> The Codfather (Camps Bay), -> Two Oceans
    Aquarium, -> V&A Waterfront; Cape Town Science Centre -> Devil's Peak;
    Maclear's Beacon -> Platteklip Gorge; Platteklip Gorge -> Devil's Peak;
    The Bungalow (Clifton) -> Platteklip Gorge; The Codfather (Camps Bay)
    -> Platteklip Gorge.
  - Switzerland: Matterhorn (1.3 km off) -> Bains des Pâquis, -> Chillon
    Castle, -> Gornergrat, -> Hallenstadion, -> Lindt Home of Chocolate, ->
    Roche Tower; Gornergrat -> Gemmi Pass (357 m).

Still to do:
- Found in the live check (pre-existing, not from this change): the Milan
  day's heading reads "Your Monza day" (`cityName` takes the last part of
  "Milan / Monza"), and the San Siro Stadium and CityLife pin labels are
  clipped at the map's edges.
- Not checked in the browser or on a phone, light or dark: the real
  onboarding's pitch map since the RouteMap move.

## Official Onboarding Act 3: one question per page, answers shape Mapr's day (2026-12-03, NOT verified live)

Test tab only, simulation only (nothing saved). Not checked on a phone or in
the browser in light/dark mode yet -- screenshot both before calling it done.

- Summary (`Commit` in `src/screens/OfficialOnboardingLab.jsx`): each
  traveler question gets its own page ("Question 1 of 3"); Next stays off
  until the page is answered (same pattern as the city step), and Back on
  pages 2-3 and the results page changes an answer. Coming back to the
  step reopens question 1 with the answers kept. The pressed
  answer turns green with a checkmark (`.fr-chip.oo-answer.on` in
  `src/styles/ux-3.css`, the app's `--color-green`; `.fr-chip.on` stays
  gold elsewhere). The sample "128 people built a day like this today"
  line and "When are you traveling?" are gone.
- Every answer sets one of Mapr's day settings (`TRAVELER_QUESTIONS`,
  `maprPrefs`, `planDay` in `src/screens/officialOnboardingSteps.js`):
  kind -> the category the stops lean toward; day -> order (most visited,
  lesser known, a different kind at each stop, or a mix); pace -> number of
  stops and the longest hop between two. A last page shows Mapr's line,
  how each answer shaped the day, and the day re-planned with them.
  Open: these settings exist only in the simulation. If the real
  onboarding gets these questions, they have to go through
  `src/lib/maprRank/` on every Mapr surface (CLAUDE.md), not just here.
- Sign-up: Mapr's "Every time you're at a place, tap it on the map..." line
  (bold "every time") and the owner's hometown note: "When you go back to
  your hometown, you'll get a back-home notification." The notification and
  the transition screen still never show in this flow (the guard test
  allows only that sentence). The Map tab tour line is unchanged. (The
  hometown note was removed on 2026-12-07.)
- Hometown is truly required: the simulation starts with no home city, so
  Finish stays off until one is picked.
- Closing line is "Start your journey now!"; the finish screen says
  "You're all set. Start your journey now!".
- Design-language conflicts the owner asked for: green on these answers
  (the doc says no green in new screens) and an exclamation mark in
  Mapr's closing line (the doc says none).

## Guest accounts: sign up last on the iPhone app (2026-12-03, NOT verified live)

Firebase anonymous "guest" accounts so the iPhone app's real onboarding can
put sign-up last; sign-up LINKS the guest (same uid), so everything done as a
guest carries over (`startGuest`, `isGuest` and the link paths in
`src/lib/AuthContext.jsx`). Branch `onboarding-guest-accounts`.

Owner decisions (2026-12-03):
- A guest's check-in is verified as usual but earns points only after the
  account is linked. `api/verify-checkin.js` marks it `payoutHeld: true` with
  the day it was verified (`payoutHeldDay`); `api/release-guest-payouts.js`
  pays each held check-in once, by the normal rules, on that verified day
  (so a guest who links a week later adds to that earlier week's board).
  The app calls it right after linking, and again on later launches while
  `src/lib/guestPayouts.js`'s per-device marker says something may still be
  held.
- Guests never appear on leaderboards until linked. Every other endpoint
  that pays points or publishes refuses a guest with 403 `{ code: 'guest' }`
  (`refuseGuest` in `api/_lib/verifyAuth.js`): offline-checkin, photo-bonus,
  community-photo-bonus, landmark-bonus, mission-answer (and photo
  missions), close-streak-day, close-solo-streak-day, referral-claim,
  post-tip (post/edit; delete stays open).
- firestore.rules (`isGuest()`): no leaderboard writes, no welcome-bonus
  marker (`onboarding_payouts`), no username, no friend requests or
  accepting one, no public profile or public reviews, no replies, no
  reporting reviews or places. A guest still checks in, rates (privately)
  and saves its own things. The Welcome bonus (`useWelcomeBonus`) must only
  run once the account is linked, or its batch is refused.
- Security review follow-ups (2026-12-03): the per-place ledger's
  `lastPaidDay` only moves forward (a late release of an older held day
  can't open a second paid visit on a newer day); a held check-in whose
  place no longer loads is released at 0; "guest" on the server means no
  linked provider or password on the account record (an anonymous account
  can set and verify an email without linking), and the rules also refuse
  guests on `custom_landmarks` / `community_photos` creates, which only
  checked a verified email (superseded 2026-12-09: they now check only
  not-a-guest); the photo-bonus backfill skips held check-ins.
- Guest delete (owner-approved 2026-12-03): a guest deletes without the
  10-minute recent-sign-in rule (it has nothing to sign in with again);
  email, Google and phone accounts keep that rule unchanged. The server
  wipe (`api/account.js`) deletes a guest's check-ins and their proof docs
  outright (`wipeAccountData(..., { deleteCheckins: true })`; a real
  account's are still scrubbed), and once every step succeeded deletes the
  guest's Firebase Auth sign-in with the Admin REST API
  (`adminAuth().deleteUser`) and answers `authDeleted: true`; the app then
  just signs out. A wipe with any error keeps the sign-in and returns the
  error; the app throws it for a guest (no partial client wipe, no sign-out)
  so the Delete dialog shows it and they can try again. Settings' Delete
  dialog has its own guest copy (no password, no Google).
- Signing up with an email/Google that already has an account signs into it;
  the guest's progress and held points stay on the abandoned guest account
  and this device's local data for it is cleared. The notice for that is
  the Onboarding screen's job (`onSwitchedToExisting` on SignInForm).
- Left open on purpose: guest ratings still count in `landmark_ratings`
  (the public averages), since onboarding ratings need it; throwaway
  anonymous accounts could skew them.

Guest onboarding wired (2026-12-03, branch `onboarding-guest-start`, NOT
verified live): a fresh iPhone install opens `/onboarding` as a guest
(`FirstRunGate`), and `src/screens/Onboarding.jsx` runs the guest steps:
pitch (`OnboardingPitch`) -> first check-in (skippable) -> rate -> location
(native, `ALWAYS_LOCATION_ON`) -> how heard -> sign-up LAST (SignInForm in
sign-up mode, `buildSteps({ guest: true })`) -> done. No email gate there;
done shows "Check your inbox to verify your email" (superseded
2026-12-09: no longer shown), marks the first run over
(`markFirstRunDone`), ends the flow and runs the Welcome bonus only once the
account is linked. "I already have an account" (pitch screen 1) marks the
first run over and opens Profile, which now shows a guest the sign-in form.
A used email/Google shows "You're signed in to your existing account" and
writes nothing to it. A held check-in shows "Your 100 points are waiting"
instead of "+100" (`heldPoints` on the check-in celebration). The web flow
from Profile is unchanged. Live testing needs a FRESH install from
TestFlight (the first run is a per-device flag; a reinstall resets it) and
the Anonymous provider turned on (below).

Still to do:
- Not verified live: the guest onboarding above, on a fresh TestFlight
  install (light and dark mode screenshots of the sign-up step, the
  switched-account notice and the held-points line).
- Account wipe gaps found in review, for every account (pre-existing, not
  fixed here): `wipeAccountData` leaves `photo_bonus_checks/{uid}_{place}`
  docs, and `group_trips/{trip}/live_locations/{uid}` on trips the account
  only joined (it leaves those trips without removing its live location).
- The owner must turn on the Anonymous sign-in provider in the Firebase
  console (Authentication -> Sign-in method). Until then `startGuest` fails.
- The rules emulator tests (`npm run test:rules`, guest section in
  `scripts/rules-test.mjs`) were NOT run locally (no Java on the Mac); CI's
  `rules` job runs them.
- Not verified live on a phone.

## Official Onboarding Act 2, step 5: two pages, a numbered list, Save to itinerary (2026-12-03)

Test tab simulation only (`RouteScene` in `src/screens/OfficialOnboardingLab.jsx`).
Step 5 ("First Mapr pick") is split into two pages, one at a time, moved on
with Next, so nothing scrolls on an iPhone: page 1 is Mapr's line with the
day as a real numbered list (a "Your Miami day" heading, one stop per item,
then "3 stops · 0.4 mi"; it replaces the one-sentence `dayLine`, now gone)
and the route map with its photo credit line; page 2 is "Arrive prepared",
the Prepared card and one button. Map and photo heights follow the screen
height, and short screens (700 px tall and under) tighten the bubble, map
and card, and drop the card's photo and heading below 650 px, so both pages
fit 390x844 and 320x568 between the floating header and the tab bar. "Save
this day" is now "Save to itinerary": it keeps the day's stops (ids, names,
order, distance) as `itinerary` in the simulation's own memory
and never writes to Firestore, localStorage or sessionStorage (owner
decision, 2026-12-03). A "Saved to itinerary ✓" status line fills in above
the button, which turns into Next; the final summary lists the saved stops.
Checked on a local dev server only, NOT verified live.

## Official Onboarding Act 1 Scene 1: vector "A trip built around you" (2026-12-03, NOT verified live)

The first intro card of the Test tab's Official Onboarding no longer shows
the owner's raster infographic, which the owner found childish. It is now a
vector scene, `src/components/TripBuiltAroundYou.jsx` (+ `.css`), matching
the owner's reference image: the heading, three gold line icons (Your
interests, Your time, Your adventure) joined by gold lines into the LH pin
labelled Mapr, a stylised city map with a gold route and 3 pins, and "Your
personalized itinerary". Text is HTML, the drawing is inline SVG, it scales
to a 320 pt phone and has a dark mode. The serif LH, pale blue water, sand
and the amount of gold are deliberate exceptions to `docs/design-language.md`
to match the reference (owner, 2026-12-03). Mapr's line and the Next button
are unchanged. `public/onboarding/onboarding-infographic.png` is left in
place but nothing uses it any more; delete it once the owner is happy with
the new scene. Checked on a local dev server in light and dark at 390 and
320 wide; NOT verified on the deployed site or in TestFlight.

## Real onboarding: first check-in now comes before rating (2026-12-03)

The real onboarding (`src/screens/Onboarding.jsx`, not the Test tab) now runs
verify -> (cards) -> first check-in -> rate 10 -> location (iOS, off) -> "How
did you hear" -> done. The check-in step keeps its old conditions (new account,
no real check-in yet, only at a place you're at, `ONBOARDING_FIRST_CHECKIN`).
Checking in there opens the usual check-in screen (`CheckInReview`), whose
rating counts toward the 10, so the rate step never asks about that place
again. A check-in count read that hangs past the slow-load wait drops the step
and goes on to rating. Done in code and unit tests; NOT verified live (no
device or browser run of a fresh sign-up yet).

## Official Onboarding Act 1 Scene 3: gray place pins, one "you are here" dot (2026-12-03, NOT verified live)

Test tab only (a simulation, nothing saved). Intro screen 3's map
(`IntroMap` in `OfficialOnboardingLab.jsx`, drawn by `RouteMap` in
`ExplainerImagesLab.jsx`) showed the city's other places as blue
white-ringed dots that read as iOS location dots. They are now small gray
dots with a thin dark edge that can't be tapped, and the map shows exactly
one iOS-style "you are here" dot (blue, white ring, still halo, class
`oo-you-are-here`) at a fixed sample point just before stop 1. No location
permission is asked for. Done in code and checked on a local dev server in
light and dark mode with screenshots; NOT checked on the deployed site or
TestFlight.

## Hometown Transition: out of onboarding, into the real app (2026-12-02)

The Hometown Transition is no longer a step of Official Onboarding (that
flow's step 9 now only asks for your city -- `HomeAsk` in
`HometownTransition.jsx`; since 2026-12-07 it asks "What city do you live
in?" with one searchable city dropdown, and a city that isn't in the app
becomes a city request instead of the hometown, see `docs/onboarding.md`). The screen itself (map, picks, daily loop) moved
into its own module, shared by two things: the Test tab's own "Hometown
Transition" subtab (`HometownTransitionLab.jsx`, a simulation, nothing
saved -- see its own now-superseded write-up below), and the real app
(`src/components/HometownTransitionGate.jsx`, always mounted in `App.jsx`
next to the other overlays). In the real app it shows full-screen, at most
once per account, the first time either rule fires:

Update 2026-12-07: the Test tab's "Hometown Transition" subtab now starts at
the back-home notification. It doesn't ask "Where's home?" anymore; the city
is picked in the lab controls instead.

- **Left the trip area**: an itinerary (`byRegion`) with at least one
  check-in (`claimedMap`) counts as a trip area; "left" means the device's
  location lands outside that region's map box by more than 25 km
  (`isOutsideArea` in `src/lib/hometownTrigger.js`), not just past the city
  line.
- **Itinerary used**: that itinerary's `itineraryPhase`
  (`src/lib/itineraryStatus.js`) reads `'past'` -- every catalog stop
  checked in, or moved to Past by hand.

Once per account: `users/{uid}.hometownTransitionShownAt` (set the moment it
fires, via `markHometownShown` in `src/lib/friends.js`) plus a localStorage
key on the triggering device, set at the same instant so a slow write can't
race a second trigger. Checked on app open, whenever the app comes back to
the foreground (`visibilitychange`), and on every location update: never
without at least a location fix (coords or the last known one), even though
the itinerary-used rule alone can fire with none. The "Save to &lt;list&gt;"
buttons on the screen still save nothing -- pretend, same as in the Test tab
preview -- not built.

Which city shows as "home" (`pickHomeRegion` in `src/lib/hometownTrigger.js`):
the saved home location's city (`myProfile.homeCoords`, Settings -> Home) when
there is one, else the supported city you're in, if none of your itineraries
is there. If neither resolves to a supported city -- no saved home, and
standing in (or nowhere near) a city you have an itinerary for -- the trigger
does NOT show and is NOT marked shown; it re-checks on the next app open,
foreground, or location update instead of ever naming a trip city as home.
Users whose real home isn't a supported city don't see this yet. Since
2026-12-07 they can leave a city request in onboarding, and they get "your
city has been added" when it ships; the transition still doesn't read
`homeCity` or the request.

## App Store launch (live Tue Dec 15, 2026; submit for review by Dec 8)

Times are Eastern. PR #895 (merged 2026-11-29) made location While Using
only, added the privacy manifest, rewrote the Privacy Policy and Terms,
cleared sensitive data on sign-out and made 1.0 iPhone only. The PR after it
(2026-11-29) did the rest of the code below. iPhone sign-in is email and
password only (`GOOGLE_SIGN_IN_AVAILABLE` hides Google in the app), so Sign
in with Apple isn't required (owner, 2026-11-29: ship email only). If Google
ever comes to the iPhone app, Sign in with Apple ships in the same release.

### Done in code (2026-11-29)

- **Camera photos save to Photos.** Both `Camera.getPhoto` calls
  (`src/lib/imageUtils.js` pickPhoto: check-in, rating and landmark photos;
  `src/lib/missionPhoto.js`: the mission camera) set `saveToGallery: true`.
  The plugin skips the save for a photo picked from the library.
  `NSPhotoLibraryAddUsageDescription` stays and now reads "Landmark Hunters
  saves the photos you take in the app to your photo library."
- **A mission for every Miami place.** 1,011 places (142 hand-picked, 869
  imported): 734 trivia, 277 photo. Source of truth
  `scripts/missions/miami.json` (answers and the fact each comes from), applied
  by `node scripts/apply-miami-missions.mjs && node scripts/rehash-packs.mjs`.
  The app gets the mission without the answer or fact
  (`src/data/missions.miami.js`, the Miami pack files); answers live in
  `api/_lib/triviaAnswers.miami.js`. Every trivia answer comes from a fact in
  that place's own data (imported places: a fact with a source URL, kept as
  the mission's `source`). `api/_lib/missionAnswer.js` and `missionPhoto.js`
  now load the place packs, and `vercel.json` ships them with
  `api/mission-answer.js`, so imported places' missions can be answered.
  Known tradeoff: the fact behind a trivia question is also in that page's
  Quick facts, same as the Abacos missions.
- **Check-in points per place.** 1st verified visit to a place 100, 2nd 20,
  3rd 10, 4th on 0 (130 a place at most); one paid visit per place per day;
  near-home still pays 0. Ledger `checkin_place_payouts/{uid}_{landmarkId}`
  (`api/_lib/checkinPayout.js`, rules, account wipe). An account paid under
  the old once-ever rule (`checkin_payouts/{uid}`, or a check-in carrying
  points) has that place counted as paid once: its next visit there pays 20.
  **Deploy `firestore.rules`** (the deploy workflow does it on merge) so
  people can read their own ledger.
- **Tracking prompt (ATT) isn't needed.** Evidence (2026-11-29 code check):
  no analytics, ads or attribution SDK in `package.json` (no Firebase
  Analytics, RevenueCat, AdMob, AppsFlyer, Adjust, Branch, Mixpanel,
  Amplitude, Segment, PostHog, Sentry, Meta or TikTok SDK); `firebase/analytics`
  is never imported (only app, app-check, auth, firestore, storage); the built
  bundle has no googletagmanager, google-analytics, app-measurement,
  AdServices or advertisingIdentifier; `GoogleService-Info.plist` has
  `IS_ANALYTICS_ENABLED` and `IS_ADS_ENABLED` false; no `AdSupport`,
  `AppTrackingTransparency` or IDFA in `ios/`. Nothing is shared with data
  brokers or ad networks. So: no `NSUserTrackingUsageDescription`, and App
  Privacy answers "No" to tracking. Re-check if an ad, attribution or
  analytics SDK is ever added.
- **Complete file protection at rest.** `App.entitlements` sets
  `com.apple.developer.default-data-protection` = `NSFileProtectionComplete`.
  The nightly workflow drops it (with a warning) until the LH profile has it;
  see "Data Protection on the App ID" below.
- **ATS:** `Info.plist` has no `NSAppTransportSecurity` key, so iOS allows
  HTTPS only, with no exceptions.
- **iOS 27 SDK:** `.github/workflows/nightly-testflight.yml` runs on
  `xcode-27` with `XCODE_APP: /Applications/Xcode_27.2.app`, fails unless the
  SDK is 27.x, and checks the archive's `DTSDKName` starts with `iphoneos27`.

### Owner or Orlando, in this order

**1. Delete the leaked service-account key (today).** Key id
`8bc84a2c9db7cbcc6462df2e608f69bf389592be`, account
`firebase-adminsdk-fbsvc@landmark-hunters-284ab.iam.gserviceaccount.com`. The
repo is public, and the key is readable in 5 commits from 2026-10-06:
35bac0db (`admin-dashboard/firebase-key.json`), af4ec683, fc0649b0, b4fd6024
(a base64 copy in `admin-dashboard/lib/firebaseAdmin.js`) and c43b0cd9 (which
removed both). The current code has neither.
1. Go to https://console.cloud.google.com/iam-admin/serviceaccounts?project=landmark-hunters-284ab
2. Click `firebase-adminsdk-fbsvc@landmark-hunters-284ab.iam.gserviceaccount.com`.
3. Open the **Keys** tab. Find key ID `8bc84a2c9db7cbcc6462df2e608f69bf389592be`.
4. Before deleting it, check it isn't the key Vercel uses: in Vercel, open the
   main project, Settings, Environment Variables, `FIREBASE_SERVICE_ACCOUNT`, and
   look at its `private_key_id`. Do the same for the admin dashboard's Vercel
   project and `FIRESTORE_ADMIN_KEY`.
5. If either uses `8bc84a2c…`: click **Add key, Create new key, JSON** first,
   paste the whole new JSON into that Vercel variable (Production), redeploy,
   and check the app and dashboard still load data.
6. Delete key `8bc84a2c…` (the trash icon, then confirm). Deleting it is what
   revokes it: the copy in git history stops working.
7. Check https://console.cloud.google.com/logs (Logs Explorer, filter
   `protoPayload.authenticationInfo.serviceAccountKeyName:"8bc84a2c"`) for use
   you don't recognize.

**2. Data Protection on the App ID** (makes complete file protection ship).
1. https://developer.apple.com/account/resources/identifiers/list, open
   `com.landmarkhunters.app`.
2. Tick **Data Protection**, choose **Complete Protection**, Save (confirm the
   warning that profiles must be regenerated).
3. Profiles, open **LH** (App Store), Edit, Save (or Generate), Download.
4. On the Mac: `base64 -i ~/Downloads/LH.mobileprovision | pbcopy`, then
   GitHub, repo Settings, Secrets and variables, Actions, `IOS_APPSTORE_PROFILE`,
   Update, paste.
5. Next nightly run's log shows "LH profile includes
   com.apple.developer.default-data-protection" and "Exported app includes
   complete file protection".

**3. App Privacy answers** (App Store Connect, the app, App Privacy, Get
Started). "Do you or your third-party partners collect data from this app?"
**Yes**. Tick these types, and nothing else:

```
Contact Info > Name
Contact Info > Email Address
Contact Info > Physical Address
Location > Precise Location
User Content > Photos or Videos
User Content > Other User Content
Identifiers > User ID
Identifiers > Device ID
Usage Data > Product Interaction
Other Data > Other Data Types
```

For each type: "Is it linked to the user's identity?" **Yes**. "Used for
tracking?" **No**. Purposes:

```
Name                 App Functionality
Email Address        App Functionality
Physical Address     App Functionality                      (optional home address)
Precise Location     App Functionality, Product Personalization
Photos or Videos     App Functionality                      (check-in, review, landmark, mission, profile photos)
Other User Content   App Functionality, Product Personalization (ratings, reviews, tips, comments, submissions, trips, Mapr chats, taste answers)
User ID              App Functionality                      (Firebase uid)
Device ID            App Functionality                      (push token)
Product Interaction  App Functionality, Product Personalization, Analytics
Other Data Types     Analytics                              ("how did you hear about us")
```

Not collected: Health and Fitness, Financial Info, Contacts, Sensitive Info,
Browsing History, Search History, Purchases, Audio, Gameplay Content,
Diagnostics (no crash SDK), Coarse Location (Precise covers it). SDKs this
covers: Firebase (Auth, Firestore, Storage, Messaging, App Check), Capacitor
(Camera, Geolocation, In-App Review), Google Maps Platform, Anthropic,
Vercel. None track. Publish. Matches `ios/App/App/PrivacyInfo.xcprivacy` and
`src/screens/Legal.jsx`.

**4. Agreements, tax, banking, Small Business Program** (Account Holder:
Orlando).
1. https://appstoreconnect.apple.com, **Business**. Free Apps Agreement:
   **Active**. Paid Apps Agreement: click **View and Agree to Terms**, accept.
2. Paid Apps, **Bank Accounts**, Add: account holder name exactly as Orlando's
   legal name (an individual account), routing number, account number, account
   type. Status goes Processing, then Active (a few days).
3. Paid Apps, **Tax Forms**: complete the **U.S. Form W-9** (name, SSN or EIN,
   address). Submit.
4. Paid Apps, **Contacts**: fill in Senior Management, Finance, Technical and
   Legal (Orlando can be all four).
5. Wait until Paid Apps Agreement, bank and tax all say **Active**.
6. https://developer.apple.com/app-store/small-business-program/, **Enroll**.
   Sign in as Orlando, list any associated developer accounts (none if there
   are none), confirm proceeds were under $1 million last calendar year,
   submit. Keep the confirmation email: it says when the 15 percent rate starts.
7. The app is free with no in-app purchases, so nothing pays a commission yet.
   The program matters once something is sold.
8. Also: App Information (category Travel, Privacy Policy URL
   `https://landmarkhunters.com/#/legal`, age rating questionnaire, Content
   Rights); Pricing and Availability (Free, countries); on the 1.0 version
   choose **Manually release this version**.

**5. Demo account for App Review.** Email and password only.
- Email: `supportlandmarkhunters+appreview@gmail.com` (lands in the support
  inbox). A strong password used nowhere else.
- Verify the email (click the link) before submitting. (Optional since
  2026-12-09: no feature needs it anymore.)
- Not an admin (no Test tab). Firebase Authentication must not have
  multi-factor on for it, so no code ever blocks the reviewer.
- Seed it on a phone: finish onboarding (the planner-first flow since
  2026-12-06: it plans and saves the first trip); rate 10 or more places (Mapr's
  picks need 10) in **Silicon Valley** and Miami (reviewers are usually in
  Cupertino); one verified check-in with a camera photo; answer one mission;
  one saved trip; one Mapr chat; one friend (a second test account).
- It must be able to: sign in with no code or prompt; see picks on the Map;
  check in from anywhere (the radius is off); open a mission after the
  check-in; chat with Mapr; plan a trip; delete an account (give them a
  **second** demo account for that, `supportlandmarkhunters+appreview2@gmail.com`,
  so the main one survives).
- App Review Information: sign-in required, both emails and passwords, your
  name, phone and email, and these notes:
  "Landmark Hunters is a location game and trip planner. Sign in with the
  first account. The Map tab shows places picked for you near your location;
  if you're not near one, open the Landmarks tab, pick a city and rate places.
  Check in at any place to open its mission (a trivia question or a photo).
  Mapr, the in-app AI assistant, is on the Mapr tab. The app uses location
  only while you're using it. To delete an account, use the second demo
  account: Settings, Delete Account. To report a tip, tap Report under it; to
  block someone, tap Block. Questions: supportlandmarkhunters@gmail.com."
- Check it still signs in the day you submit.

**6. Account deletion test on TestFlight** (Guideline 5.1.1(v)).
1. Sign up a throwaway account (email and password). Note its email.
2. With it: add a profile photo; check in with a camera photo; rate and review
   a place with a photo; start a Mapr chat and save a Mapr project; send a
   friend request to your main account and accept it there.
3. Firebase console, Authentication: copy its **User UID**.
4. On the phone: Profile, Settings, **Delete Account**, enter the password,
   confirm. You land signed out.
5. Sign in again with that email: it must fail (no account).
6. Firebase console, Firestore, check each is gone (filter by the UID):
   `users/{uid}`; `mapr_chats` where `ownerUid` = uid; `mapr_projects` it
   owned; `friend_edges` where `owner` or `friend` = uid (also gone from your
   main account's friends list); `friend_requests` from or to it; `reviews`
   by it; `checkin_place_payouts` with `userId` = uid.
7. Its check-ins stay (for the leaderboard) but have no `userName`,
   `photoURL`, `photoURLs`, `distanceMeters` or `gpsAccuracyMeters`.
8. Firebase console, Storage: `avatars/{uid}.jpg` is gone, and under
   `checkin_photos/`, `review_photos/` and `landmark_photos/` the place folder
   it used has no `{uid}.jpg` or `{uid}_….jpg` left.
9. Authentication: the user is gone.

**7. Screenshots** (iPhone only, 6.9-inch: 1320 x 2868 portrait, or 1290 x
2796). From the new TestFlight build on an iPhone 16/17 Pro Max (or the
iPhone 17 Pro Max simulator), light mode, signed in to the seeded demo
account, real data, no notification banners. In this order:
1. Map tab with "Picked for you right now" open: three picks near you.
2. A landmark page: photo, Quick facts and the **Mission** card.
3. A trivia mission after a check-in: the question and four answers.
4. A check-in with a camera photo, and its points (+100).
5. Mapr chat answering "plan me a day in Miami".
6. The trip planner or an itinerary with stops on the map.
7. Landmarks tab, Popular Landmarks in Miami.
8. Profile with streaks and leaderboard.
Up to 10 allowed, 3 is the minimum. App Store Connect, the 1.0 version,
Previews and Screenshots, iPhone 6.9" Display. No iPad slot is needed.
Onboarding shots (the planner, the first check-in) come from the
planner-first flow (2026-12-06): the Test tab's Official Onboarding, Full
screen, on an admin account, shows exactly the real screens.

**8. Privacy report on the next build** (paste into Terminal Claude Code on
the Mac):

```
In ~/dev/landmark-hunters: git pull origin main, npm ci, npm run ios:sync.
Then archive without uploading: xcodebuild archive -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath ~/Desktop/LH-privacy.xcarchive -allowProvisioningUpdates DEVELOPMENT_TEAM=BXX99G4L3M
Confirm ~/Desktop/LH-privacy.xcarchive/Products/Applications/App.app/PrivacyInfo.xcprivacy exists, and list every PrivacyInfo.xcprivacy inside the .app (find ... -name PrivacyInfo.xcprivacy), naming the framework or bundle each belongs to. Then open the archive (open ~/Desktop/LH-privacy.xcarchive) and tell me to do the next step myself. Don't change any files.
```
Then in Xcode's Organizer (it opens with the archive): right-click the
archive, **Generate Privacy Report**, save the PDF. It should list the app's
manifest (10 data types, no tracking, UserDefaults CA92.1) and one for
Capacitor and each Firebase/Google package. After the next TestFlight
upload, check the email: no ITMS-91053, ITMS-91061 or ITMS-90683.

**9. Bundle secret audit on the Mac** (needs your `.env`; paste into
Terminal Claude Code):

```
In ~/dev/landmark-hunters, don't change any files. Run npm ci and npm run ios:sync with my normal .env. Then:
1) grep -rEo 'sk-ant-[A-Za-z0-9_-]{10}|AIza[0-9A-Za-z_-]{35}|BEGIN [A-Z ]*PRIVATE KEY|"private_key"|hooks\.slack\.com/services|CRON_SECRET|ADMIN_JOBS_SECRET|FIREBASE_SERVICE_ACCOUNT|TRIPADVISOR|GOOGLE_PLACES_API_KEY|GOOGLE_ROUTES_API_KEY' ios/App/App/public dist | sort | uniq -c
2) For each AIza key found, print only its first 8 characters and say which .env variable has that value.
3) List the variable names in .env that start with VITE_ and confirm each is one of: VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID, VITE_API_BASE_URL, VITE_GOOGLE_MAP_TILES_KEY, VITE_RECAPTCHA_ENTERPRISE_SITE_KEY.
4) git status --ignored: list any .env, .p8, .p12, .mobileprovision or *key*.json in the working tree.
Report a table. Never print a full secret.
```
Expected: only the Firebase web key, the map tiles key and the reCAPTCHA
site key (all public by design). In Google Cloud, APIs and Services,
Credentials: restrict the iOS key (from `GoogleService-Info.plist`) to iOS
apps with bundle `com.landmarkhunters.app`, and the map tiles key to the Map
Tiles API with a daily quota.

**10. ATS check on the Mac** (Terminal):

```
nscurl --ats-diagnostics --verbose https://landmarkhunters.com | grep -E "Default ATS Secure Connection|Result"
nscurl --ats-diagnostics https://firebasestorage.googleapis.com | grep -E "Default ATS Secure Connection|Result"
```
Pass = the first block, "Default ATS Secure Connection", says
`ATS Default Connection` and `Result : PASS`. If `VITE_API_BASE_URL` in
`.env` is another host, run it for that host too.

**11. Confirm Xcode 27.2 is still the newest** (paste into Terminal Claude
Code on the Mac):

```
Don't change app source, Info.plist, the Xcode project or packages. In ~/dev/landmark-hunters, read .github/workflows/nightly-testflight.yml (runs-on: xcode-27, XCODE_APP=/Applications/Xcode_27.2.app). Find the newest stable (not beta or RC) Xcode 27.x installed on GitHub's xcode-27 runner image: check the actions/runner-images README for that image, or run the workflow once with workflow_dispatch and read the "Select Xcode" step log. If a newer stable 27.x than 27.2 exists, change only XCODE_APP and the step name, open a PR, merge it after CI passes, run the workflow with workflow_dispatch and report the Xcode version, iOS SDK, DTSDKName and the new TestFlight build number. If 27.2 is newest, change nothing and say so.
```

**12. Live site check (phone).** Open https://landmarkhunters.com/#/legal in
Safari, signed out. It must say "effective December 8, 2026", the Law section
must name **Miami-Dade County, Florida**, and the Photos paragraph must say a
photo taken with the app's camera also saves to the photo library. If not,
check the Vercel dashboard for the latest Production deploy of `main`.

**13. On the phone after tonight's TestFlight build** (nightly 11:59 PM ET):
- Location prompt offers no "Always". Settings has no Background Location.
- Take a check-in photo with the camera: it shows up in the Photos app too
  (first time, allow "Add Photos Only"). Pick one from the library: no
  duplicate appears.
- Check in at a Miami place (the radius is off, so anywhere works), open its
  Mission: trivia shows four answers, the right one pays +10 once; a photo
  mission opens the camera only (never the library).
- Points: the first verified check-in at a new place pays +100; a second
  check-in there the same day pays 0; the next day it pays +20, then +10, then
  0.

## Security pass 4: database rules tightened (2026-12-03, NOT verified live)

What changed in `firestore.rules`:
- **User-added landmarks.** `createdAt` must be server time on create. A
  backdated date passed as "grandfathered" and went public without approval.
- **Dual streaks.** A new streak may carry only the fields `startStreak()`
  writes, with no recovery month used. Before, a phone could add
  `recoveryOpenUntil` / `recoveryPriorCount: 1000000` and have the server
  restore a made-up streak.
- **Ratings aggregate.** Deleting a starred review, or changing its stars,
  now needs `landmark_ratings` to move with it in the same write (count -1
  and sum -stars on delete, floored at 0 like the app; sum +new-old on an
  edit). Before, rate 5, delete the review alone, rate 5 again piled 5s onto
  a place. Deleting a review with no stars, or when the aggregate is missing
  or at count 0, still works alone (the app skips the aggregate then).
  A new starred review must also add itself (count +1, sum +stars) in the
  same write, as `submitReview` does. Before, a review created alone was
  never counted, so deleting it with -1/-stars drained someone else's
  rating, or a lone 1-star edited to 5 pushed the average past 5.
  Comment, love note, report and photo edits are unaffected.
- **Leaderboard entries.** The id must be exactly
  `{period}_{periodKey}_{uid}` and period one of weekly, monthly, yearly.
  Before, an id like `weekly_1_{uid}` could claim this week's key and show
  as a second entry.
- **Public profile.** homeAddress, homeCoords, lastKnownLocation,
  notificationPrefs and pushTokens can only be removed from `users/{uid}`
  (pushTokens may also lose single tokens). Accounts that still carry them
  can save their other fields.
- **Photo URLs.** Avatar and community photo URLs must be in this project's
  bucket (`landmark-hunters-284ab.firebasestorage.app`), not any bucket with
  a matching path. No sign the old appspot bucket was ever used, so it isn't
  allowed.

Tests: a "security pass 4" block in `scripts/rules-test.mjs` (CI's rules
job; not run locally). Tests that create a starred review (re-rating, pick
marks, plain-text comments) now write the aggregate with it, and the photo
fixtures use the real bucket.

Left for the owner (each needs an app change or a trade-off):
- **Before merging: Storage bucket in Vercel.** Confirm the Vercel
  production `VITE_FIREBASE_STORAGE_BUCKET` is
  `landmark-hunters-284ab.firebasestorage.app`. The avatar and photo URL
  rule only accepts that bucket, so any other value refuses every new
  avatar and photo.
- **insideHomeRadius on check-ins** tells friends (or everyone, on public
  check-ins) whether a check-in was near the user's home. Fixing it needs an
  app change, and refusing it in the rules would break check-ins from
  current builds.
- **Trip and Mapr project invites.** Anyone can add any user by username and
  then send them invite notices (spam or phishing text, up to 30 an hour per
  account). Friends-only would break adding by username; a fixed template
  message is an option.
- **Blocked but still friends.** A blocked user who is still a friend can
  fetch photos through the friend path in `storage.rules` (a block check
  would go past Storage's 2-lookup limit). Blocking from LandmarkDetail or
  Tips doesn't unfriend; only FriendProfile does.
- **Account wipe.** `api/_lib/accountWipe.js` deletes reviews without
  adjusting `landmark_ratings`, so those places' averages drift.

## Security pass 5: input checks (2026-12-03, NOT verified live)

What changed:
- **Links.** `src/lib/safeHref.js` lets only http, https, mailto and tel
  links open. Every link built from data goes through it: Mapr chat stops,
  itinerary stops, Google rating and author links, photo credits, and
  landmark fact sources, closed-source and OpenStreetMap links. A
  `javascript:` or `data:` link in the data opens nothing.
- **Plain text in Firestore.** `plainText()` in `firestore.rules` refuses an
  HTML-like tag (a "<" right before a letter, "/", "!" or "?") in review
  comments (create and edit), review replies, user-added landmark names and
  summaries, feature request titles and descriptions, and group trip names.
  "I <3 it" and "a < b" still pass. On updates (review edits, group trip
  renames) only new or changed text is checked, so an old doc that already
  holds markup can still be synced, joined or left.
- **Facts on user-added landmarks.** custom_landmarks `facts` (a list) can't
  be pattern-checked in rules; the server path (`verify-landmark`) refuses
  markup in facts, and the app renders text as text.
- **Plain text on the server.** `api/_lib/userText.js` has the same check.
  `api/post-tip.js` refuses a tip with markup (400, code `markup`);
  `api/verify-landmark.js` refuses markup in the name or facts (400) and a
  photo over about 3 MB (413), under Vercel's 4.5 MB request limit.

Checked and found fine:
- No incoming webhooks exist. Slack is outgoing only.
- Photo uploads go straight to Storage, where `storage.rules` already
  allows only images, up to 8 MB (5 MB for avatars and tips).
- React escapes rendered text. The only raw-HTML map pins already escape
  user names: the live-location pin's `initials`
  (`src/components/LiveLocationCard.jsx:27-35`) cuts the name to two
  initials and escapes & < > " ' as well.

Tests: `safeHref.test.js`, `userText.test.js`, new cases in
`post-tip.test.js` and `verify-landmark.test.js`, and a "plain text" block
in `scripts/rules-test.mjs` (CI's rules job; not run locally).

## Security pass 8b: full review fixes (2026-12-03, NOT verified live)

Fixed, each with tests:
1. Pair-streak farming (high). Close, reset (`reset-dual-streak`, sets
   lastCompletedDay to null) and close again paid the same day again, about
   50 points per member each time. Leaving a streak and starting it again
   did the same. Now each close creates `streak_day_payouts/{streakId}_{dayId}`
   (`api/_lib/streakPayouts.js`) in the same transaction that pays; a day with
   that doc answers "already closed" and pays nothing. Same for solo streaks
   (`closeSoloStreakDay.js`: a solo doc can be deleted and recreated through
   `ensure-solo-streak`). Server-only in firestore.rules; a reset or a leave
   never clears it; account deletion removes the deleted member's ledger
   docs (`accountWipe.js`, by memberIds). A pair's ledger key is its members
   sorted, not the doc id, and firestore.rules now only lets a pair doc be
   created in sorted order (memberIds[0] < memberIds[1], as pairIdOf does):
   before, friends could create both A_B and B_A and be paid twice a day.
   A legacy reversed doc still works; it just shares the sorted ledger.
   Tests: `api/streakEndpoints.test.js`, `api/_lib/accountWipe.test.js`,
   `scripts/rules-test.mjs`.
   Not changed: a reset still refills freezes and clears recoveryUsedMonth.
   Remaining risk: leaving and starting a pair again (or deleting a solo
   streak and letting `ensure-solo-streak` recreate it) also resets the
   pinned time zone, so a hop to a far-off zone can make the server's
   "today" a different, unpaid dayId: about one extra day per hop window.
   Possible fix: keep the pinned zone on the ledger, or refuse a dayId
   earlier than the newest ledger day for that streak.
2. Photo check prompt injection (low-medium). The photo bonus (and "I'll take
   another picture") sent the check-in's own `landmarkName`, which the phone
   writes, as the place name. Now only the server's place (`loadPlace`:
   catalog, place packs or an approved user-added place); with none, the id.
   If loadPlace fails (say the place packs don't load), a catalog place
   still gets its name from the bundled catalog. Both photo check
   instructions now say to ignore text or instructions in the photo or the
   place fields.
3. Photo check bucket (low). `isStoragePhotoUrl` accepted any Firebase
   Storage bucket; it now uses photoGuard's `storageObjectPath` (this
   project's buckets only), so every caller of the photo check gets it.
   Wikimedia reference photos are unaffected.
4. Mapr project instructions (low). Shared project instructions (possibly a
   friend's) went in as "follow them for every reply". Now
   `projectContext` (api/plan-ai.js) puts them in a marked
   `<project_preferences>` block as untrusted preferences: tone, focus and
   preferences only, never the system, safety, facts and sources or tool
   rules. Every < and > in them becomes ‹ and ›, so no text (nested markers
   included) can close the block early; the project name is one line.
   Still capped at 4,000 characters.

Owner decisions (not changed here):
- (a) The GitHub repo is public, so `api/_lib/triviaAnswers*.js` and
  `scripts/missions/*.json` show every trivia answer. Make the repo private
  or move the answers out of git, then change (rotate) them.
- (b) CHECKIN_RADIUS_ON = false lets every "verified visit" be met from
  anywhere. Consider not paying points while the radius is off.
- (c) Optional: an Origin header check on the admin dashboard's POST routes.

## Security pass 6: rate limits (2026-12-03, NOT verified live)

Every `/api` route now has a burst limit. Burst limits are in-memory per
Vercel instance (`api/_lib/rateLimit.js`), fixed window, keyed per account
(uid) when signed in and per IP otherwise. Daily caps are exact and shared
(`api/_lib/usageQuota.js`, Firestore `usage_quota`, reset at midnight
Pacific); "everyone" is the global breaker, overridable by its env var.

Changed in this PR:
- **why-go** had no daily cap. New scope `ai-why` (same caps as `ai-picks`:
  200 per account, 20,000 for everyone, env `AI_WHY_DAILY_GLOBAL_CAP`),
  mapped in `AI_QUOTA_SCOPES`.
- **admin-jobs, mapr-nightly, study-summary** had no limit (secret only).
  Each now counts wrong secrets per IP (`isBlocked` / `recordFailure` in
  rateLimit.js): after 20 wrong ones in 10 minutes that IP gets 429 JSON
  before the secret is compared, even with the right one. A right secret is
  never counted, so the dashboard (auto-refresh every 5 minutes per open
  tab, queue loads, one call per moderation decision) and Vercel Cron, which
  call from Vercel's shared outbound IPs, can't be starved by other
  traffic's normal calls.
- **Admin dashboard login** (`admin-dashboard/lib/auth.ts`): only wrong
  passwords count now, and the right one clears that IP. 5 wrong in 15
  minutes: wait 15 minutes. 10 wrong in an hour: that IP is locked out for
  an hour ("Too many failed attempts. Try again in an hour.", 429 with
  Retry-After). The check, the password compare and the failure record run
  with no await in between, so a burst of parallel guesses can't all pass
  the check first (fixed in review). The record map is never wiped whole any more (rotating IPs
  used to reset everyone's count): past 5,000 IPs it drops expired records,
  then the oldest unlocked, then the oldest. Per dashboard instance.

| Route | Burst limit (key, window) | Daily cap (per account / signed-out IP / everyone) |
|---|---|---|
| account (delete account) | 5 per hour, uid | none |
| admin-jobs | 20 wrong secrets per 10 min per IP, then 429 (right secrets never counted) | none (ADMIN_JOBS_SECRET) |
| admin-test-push | 10 per 10 min, uid | none |
| classify-interest | 30 per 10 min, uid | ai-classify 100 / none / 10,000 |
| close-solo-streak-day | 30 per 10 min, uid | none |
| close-streak-day | 30 per 10 min, uid | none |
| community | 120 per hour, uid | none |
| community-photo-bonus | 20 per 10 min, uid | ai-photo 30 / none / 3,000 (the AI photo check) |
| complete-recovery-mission | 10 per 10 min, uid | none |
| directions | 30 per min uid, 10 per min IP signed out | google-directions 200 / 40 / 8,000 |
| ensure-solo-streak | 20 per 10 min, uid | none |
| feed | 120 per hour, uid | none |
| first-itinerary-bonus | 10 per 10 min, uid | none |
| follow | 120 per hour, uid | none |
| itinerary-bonus | 20 per 10 min, uid | 3 itinerary bonuses (paid or held) per account per day (`itinerary_bonus_days`), each city once for life solo and once as a group owner (api/_lib/itineraryBonus.js) |
| friend-profile | 240 per hour, uid | none |
| landmark-bonus | 30 per 10 min, uid | none |
| landmark-ratings | 300 per 10 min, uid | ai-ratings 800 / none / 60,000 |
| mapr-nightly (cron) | 20 wrong secrets per 10 min per IP, then 429 (right secrets never counted) | none (CRON_SECRET) |
| mission-answer | 30 per 10 min, uid | ai-photo 30 / none / 3,000 (photo missions) |
| offline-checkin | 40 per hour, uid | ai-photo 30 / none / 3,000 for its photo check; 5 free offline check-ins a day |
| photo-bonus | 30 per 10 min, uid | ai-photo 30 / none / 3,000 |
| pick-reasons | 20 per 10 min, uid | ai-picks 200 / none / 20,000 |
| place-photo | 300 per 10 min uid, 120 per 10 min IP | google-photos 1,500 / 400 / 60,000 |
| places-autocomplete | 60 per min uid, 30 per min IP | google-autocomplete 600 / 150 / 20,000 |
| places-details | 60 per min uid, 20 per min IP | google-details 300 / 60 / 10,000 |
| places-nearby | 20 per 10 min uid, 10 per 10 min IP | google-nearby 150 / 30 / 5,000 |
| plan-ai (Mapr chat) | 10 per 10 min, uid | ai-plan 150 / none / 20,000 |
| post-tip (post) | 30 per hour, uid (plus 10 tips an hour checked in Firestore) | none |
| post-tip (edit, delete-mine) | 60 / 10 per hour, uid | none |
| push-test | 5 per 10 min, uid | none |
| referral-claim | 20 per 10 min, uid | none |
| regional-leaderboard | 120 per hour, uid | none |
| reputation-board | 120 per hour, uid | none |
| reset-dual-streak | 5 per 10 min, uid | none |
| smart-search | 40 per 10 min, uid | ai-search 400 / none / 40,000 |
| study-summary (cron) | 20 wrong secrets per 10 min per IP, then 429 (right secrets never counted) | none (CRON_SECRET) |
| tips (read, seen, react, report) | 600 / 600 / 200 / 30 per hour, uid | none |
| travel-distances | 60 per 10 min uid, 20 per 10 min IP (boat is free, not limited) | route-distances 60 / 20 / 2,000 |
| use-solo-streak-freeze | 10 per 10 min, uid | none |
| use-streak-freeze | 10 per 10 min, uid | none |
| verify-checkin | 30 per hour, uid | none |
| verify-landmark | 15 per 10 min, uid | ai-verify 60 / none / 5,000 |
| why-go | 20 per 10 min, uid | **ai-why 200 / none / 20,000 (new)** |

Sign-in, sign-up and password reset are not ours: the app calls Firebase
Auth straight from the client (`src/lib/AuthContext.jsx`). Firebase
throttles them itself and answers `auth/too-many-requests`, which the app
shows through `src/lib/authErrors.js`. No code change here. Firebase Auth
has no "lock the account after 10 failures" setting; that needs an upgrade
to Identity Platform. Owner options:
- Upgrade to Identity Platform and turn on reCAPTCHA Enterprise for
  email/password sign-in (Firebase console, Authentication, Settings).
- Turn on email enumeration protection (Firebase console, Authentication,
  Settings, User actions) if it is not already on.

Remaining risks:
- Burst counters are per instance: a cold start resets them, and each
  concurrent instance counts on its own, so the real ceiling is the limit
  times the number of warm instances. Same for the dashboard login lockout.
- The secret routes count wrong secrets per IP, and the dashboard and
  Vercel Cron call from Vercel's shared outbound IPs: someone sending 20
  wrong secrets from the same outbound IP could block those calls for up to
  10 minutes (per instance). Normal traffic from that IP can't.
- The points and streak routes (verify-checkin, landmark-bonus,
  mission-answer, photo-bonus, community-photo-bonus, referral-claim, the
  day-closes, freezes, recovery mission, offline-checkin) have only burst
  limits, no persistent daily request cap (their own once-per-day payout
  rules still apply). Left for a later PR.
- Owner action: check `APP_CHECK_MODE` in Vercel. Unset means off (no
  check at all on the AI and Google routes); monitor only logs; enforce
  refuses a missing or bad token. The points routes use
  `APP_CHECK_POINTS_MODE` (enforce by default).

## Security pass 7: debug off, no internal errors to users (2026-12-03, NOT verified live)

Already off (nothing changed):
- No source maps: `vite.config.js` sets no `build.sourcemap` (Vite's default
  is off); `admin-dashboard/next.config.ts` has no
  `productionBrowserSourceMaps` and sets `poweredByHeader: false`.
- `capacitor.config.json` has no `server` block (no live-reload URL) and no
  `webContentsDebuggingEnabled`.
- The Firebase emulators load only when `VITE_USE_EMULATOR` is set
  (`src/lib/firebase.js` lines 41 and 81).

Changed:
- The six thin API entry points (`api/mission-answer.js`,
  `api/close-solo-streak-day.js`, `api/referral-claim.js`,
  `api/community-photo-bonus.js`, `api/landmark-bonus.js`,
  `api/photo-bonus.js`) answer a crash with "Something went wrong on our
  side. Try again in a moment." instead of `Server error: <message>`. The
  detail is still in `console.error`. The app never parsed the old text.
  Test: `api/thinEntryErrors.test.js`.
- `api/admin-jobs.js` answers a failed job with "The job failed. See the
  server logs." and logs the detail. The dashboard shows whatever `error`
  says, so its Tools and Content pages still show a message.
- `api/mapr-nightly.js`: a failed private-profile backfill or deleted-account
  sweep answers `{ failed: true }` and logs its message. Neither object feeds
  the Slack post or `dashboardDocs` (both run inside `runDaily` first).
  `sweepDeletedAccounts` already returned counts only (the per-collection
  error strings in `wipeAccountData` never reach a response).
- `postToSlack` (`api/_lib/maprNightly.js`) answers a failed post with
  `reason: 'post failed'` and logs the error. Node's fetch error can include
  the webhook URL (a secret), and that result reached the nightly and the
  admin-jobs `mapr-run` responses as `daily.slack`.
- `src/components/ErrorBoundary.jsx` shows the "Details: <error>" line only
  in development builds (`import.meta.env.DEV`). Production shows the
  friendly message, Try Again and Back to Map. `console.error` is unchanged.
- `admin-dashboard/next.config.ts` adds `Cross-Origin-Opener-Policy:
  same-origin` and a Content-Security-Policy (`default-src 'self'`,
  `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`,
  inline scripts and styles allowed for the App Router). Every browser
  request from the dashboard is same-origin (`/api/*`); Firestore, Google
  OAuth and the main app are called server side. `next dev` also gets
  `'unsafe-eval'`, production does not (`buildCsp(dev)`, tested both ways
  in `admin-dashboard/tests/headers.test.ts`). Checked on a local production build:
  the headers are sent and `/login` loads nothing from another host.

Headers:
- Web app and API (root `vercel.json`): CSP, HSTS (2 years,
  includeSubDomains), nosniff, X-Frame-Options DENY, Referrer-Policy,
  Permissions-Policy, COOP. Complete, unchanged.
- Admin dashboard: X-Frame-Options, nosniff, Referrer-Policy no-referrer,
  X-Robots-Tag, HSTS, Permissions-Policy, and now CSP and COOP.
- CORS (`api/_lib/cors.js`) allows only `capacitor://localhost` and
  `https://localhost`. Fine.

Logs: no `console` call prints emails, tokens, passwords or request bodies
(`api/_lib/appCheck.js` logs only key, mode and result).

Owner actions:
- Confirm `VITE_USE_EMULATOR` is not set in Vercel for Production or Preview.
- App Store builds use the Release configuration (Xcode archive does by
  default).
- Optional: HSTS preload (add `preload` to the header and submit the domain
  at hstspreload.org; hard to undo).
- Native app CSP (not done here, needs a device test): the iOS app loads
  `index.html` from `capacitor://localhost` and sends no CSP. A wrong policy
  blanks the app, so add a `<meta http-equiv="Content-Security-Policy">` in
  its own PR and test it on a device. Hosts it needs: `'self'` and
  `capacitor://localhost`; the API base URL (`VITE_API_BASE_URL`);
  Firebase `https://*.googleapis.com`, `https://*.firebaseio.com` and
  `wss://*.firebaseio.com`, `https://*.firebaseapp.com`,
  `https://firebasestorage.googleapis.com`; reCAPTCHA
  (`https://www.google.com/recaptcha/`, `https://www.gstatic.com/recaptcha/`,
  `https://recaptcha.google.com`); `https://nominatim.openstreetmap.org`;
  OSRM `https://router.project-osrm.org`; map tiles
  `https://server.arcgisonline.com`, `https://*.basemaps.cartocdn.com`,
  `https://tile.googleapis.com`; Wikimedia images
  (`https://upload.wikimedia.org`); Google Fonts
  (`https://fonts.googleapis.com`, `https://fonts.gstatic.com`).

## Security pass 8: dependency updates (2026-12-03, NOT verified live)

`npm audit fix` (never `--force`, no major bump) in each project. Only
lockfiles changed, plus admin-dashboard's `next` range raised to `^16.4.5`
so a fresh install can't pick a vulnerable 16.x.

| Project | Before | After |
|---|---|---|
| root | 10 (2 critical, 1 high, 7 moderate) | 7 (1 high, 6 moderate) |
| admin-dashboard | 1 moderate | 0 |
| mapr-synthetic-trainer | 13 (2 critical, 2 high, 9 moderate) | 7 moderate |

Updated:
- root: websocket-driver 0.7.5 → 0.8.3 (and websocket-extensions 0.1.4 →
  0.3.0), cross-spawn 7.0.6 → 7.1.2, tar 7.5.22 → 7.5.24, fast-xml-parser
  5.11.2 → 5.12.1 (fast-xml-builder 1.3.1 → 1.3.2), glob 13.0.6 → 13.0.7,
  is-unsafe 2.0.2 → 2.0.3, xml-naming 0.3.0 → 0.3.1.
- admin-dashboard: next 16.4.3 → 16.5.0 (with @next/env and @next/swc-*),
  sharp 0.35.5 → 0.35.6, @swc/helpers 0.5.23 → 0.5.24, semver 7.8.5 →
  7.8.6, tslib 2.8.1 → 2.9.1. No eslint-config-next in this project.
- mapr-synthetic-trainer: ws 8.22.0 → 8.23.1, body-parser 2.3.0 → 2.4.0,
  qs 6.16.0 → 6.17.1, websocket-driver 0.7.5 → 0.8.3, cross-spawn 7.0.6 →
  7.1.2, fast-xml-parser 5.11.2 → 5.12.1, strnum 2.4.2 → 2.5.1, is-unsafe,
  xml-naming, websocket-extensions, fast-xml-builder (patch bumps).

Left, all because the fix needs a major bump that the parent package does
not allow yet (npm says "fix available" but `npm audit fix` can't apply it):
- tar (high, root, dev only via @capacitor/cli): every 7.x is affected
  (fixed in 8.0.2); the newest @capacitor/cli still requires `tar ^7.5.3`.
  Only the build machine runs it, on archives the CLI picks itself.
- glob / minimatch / rimraf → gaxios / gcp-metadata / google-gax (moderate,
  root and trainer): firebase-admin → @google-cloud/firestore-api →
  google-gax 5.0.8 requires rimraf ^5 → glob 10 → minimatch 9; no fixed 9.x
  or 10.x exists. root's @capacitor/cli also pulls glob 13 / minimatch 10.
- uuid (moderate, trainer): @google-cloud/storage → gaxios 6 requires uuid
  ^9; fixed only in 11.1.1.
Recheck when firebase-admin or @capacitor/cli ship updates.

Checks after the update: root vitest (453 files, 3252 tests), lint, build
and `npx cap --version` (8.6.0) pass; admin-dashboard vitest (48 tests),
typecheck and build pass; trainer tests (16), `node --check` on every
entry file and a ws/express import smoke test pass.

## Security pass 2: secrets scan (2026-12-02; scan only, no history rewrite, no key rotated)

Scanned the current tree and the full git history (every branch) for API
keys, private keys, tokens, passwords and .env files.
- A Firebase service-account private key (admin-dashboard/firebase-key.json,
  key id 8bc84a2c…, firebase-adminsdk account) was committed 2026-10-06
  (35bac0d) and removed the same day (c43b0cd). It is still in history.
  Google's public key list for the account (checked 2026-12-02) no longer
  has it: the key is revoked and useless. Rewriting history is optional; the
  owner decides.
- ios/App/App/GoogleService-Info.plist holds the Firebase iOS API key. Firebase
  API keys identify the project and are public by design (the web one ships
  in every page). Owner check: in Google Cloud Console > Credentials, the iOS
  key should be limited to the app's bundle id and the browser key to the
  app's domains, each to the APIs it needs.
- No other key, token or password in any commit; no .env file was ever
  committed (only the empty .env.example templates). No secrets inline in
  the GitHub workflows (they use repo secrets).
- Fixed: .gitignore now also covers .env.production / .env.development and
  any .env.* (templates excepted), *.p8, *.p12, *.pem, *.key and
  service-account JSON files.

## "How did you hear about us?": an icon on every answer (2026-12-11, NOT verified live)

Each answer pill has an icon left of its label (`src/components/HeardFromIcon.jsx`).
Instagram, TikTok, Facebook, YouTube, Google search and App Store use the
brand logos from the `simple-icons` npm package (CC0, bundled, inline SVG
in the brand color; TikTok's is black, so it takes the text color and shows
in dark mode). The rest are emojis: T.V. 📺, Airline ✈️, Airport 🛫, Hotel 🏨,
Tour guide 🧭, Friend or family 👥, Other 💬. Icons are aria-hidden;
answers, order, saved ids and Skip are unchanged. The icon box is 1rem, no
taller than the label, so the pills keep their height (checked at 375x667
and 390x844, light and dark).

## "How did you hear about us?": new answers, and in the Test tab (2026-12-02, NOT verified live)

New answers, in the owner's order: T.V., Airline, Airport, Hotel, Instagram,
TikTok, Facebook (id `facebook`, new), YouTube, Tour guide, Friend or family,
Google search, App Store, Other. News article or blog is gone. One list,
`src/lib/heardFromOptions.js` (no Firestore in it), and one screen,
`src/components/HeardFromQuestion.jsx`, used by both the real onboarding
step (which saves) and the Test tab's Official Onboarding, where it is now
step 12, "How did you hear", right before the finish (saves nothing; the
finish summary shows the answer as "not saved, test only"). firestore.rules
takes the new ids; an account that already saved `news-blog` keeps it and
its other private writes still work, but nobody can set it anew.

## "How did you hear about us?": Other text box (2026-12-02, NOT verified live)

The step itself shipped 2026-11-18 (`HeardFromStep` in `src/screens/Onboarding.jsx`,
last step of a NEW account's onboarding after sign-up; never for existing
accounts). Added now: tapping Other opens a short text box (100 characters)
with Save; Skip stays visible and saves nothing. Saved to the owner-only
private doc `users/{uid}/private/main`: `heardFrom` (answer id),
`heardFromAt` (ms) and, for Other with text, `heardFromOther` (plain text,
markup and control characters stripped; firestore.rules checks the same:
only with heardFrom 'other', 1-100 characters, no angle brackets). The
Test tab's Official Onboarding is a separate simulation with its own steps,
so it does not get this step.

## Security pass 1: admin pages locked on the server (2026-12-02, NOT verified live)

Checked every route in api/ (39) and every admin tool. Each route checks the
caller on the server (Firebase ID token, the AI or Google-billed guards, or
a server-only secret); `api/adminAccess.test.js` fails if a new route has
none. Admin-only: `admin-jobs` (ADMIN_JOBS_SECRET, constant-time),
`admin-test-push` and the radius bypass in `verify-checkin` (verified admin
email + admin_settings read on the server).

Fixed: the Admin Mode master switch was only checked in the app for the
edit tools. firestore.rules now also needs `adminModeOn()` for pin moves
(landmark_overrides), built-in edits (landmark_edits), check-in date edits
(checkins.createdAt) and custom landmark edits/deletes by the admin. Tested
in scripts/rules-test.mjs. The app's admin panel also needs a verified
email now, like the server.

Left as is (by design): mission photos' "taken here" GPS check runs only in
the app; the server pays only after a verified check-in, the player's own
photo and the AI check. With the check-in radius off for everyone
(CHECKIN_RADIUS_ON = false, owner 2026-12-02: keep it off for now), the
location is not enforced anywhere.

## Park City, Utah: 34 places (2026-12-01, NOT verified live)

The owner's 34 Park City places for the Christmas-week visit
(`src/data/landmarks.parkcity.js`, `src/data/parkcity.test.js`), wired as a
city like the Abacos (picker, onboarding, America/Denver, map circle).

- **Coordinates.** The owner's, checked against OpenStreetMap (Nominatim) on
  2026-12-01. Three were far off and use OSM's point instead (owner's call):
  Snow Park Lodge (1.7 km off, OSM way 224293845), Park City Museum (170 m,
  way 227960352), McPolin Farm (610 m, McPolin Barn way 707072442).
  Guardsman Pass is OSM's pass summit (node 3087386549). Not matched to a
  named OSM point, kept as the owner gave them: Historic Main Street (a
  district; pin mid-Main, 450 m check-in radius), Jordanelle Hailstone (no
  Hailstone point in OSM; 400 m radius), Round Valley at Quinn's Junction (no
  trailhead point; 300 m radius), The Viking Yurt (resort-base meeting point,
  matches the 1345 Lowell Ave address). Deer Valley East Village matches the
  Jordanelle Express Gondola station (16 m); Handle and Red Banjo match by
  street address only.
- **Categories.** The owner's six groups stay on each place
  (`parkCityGroup`) and map to the app's categories: Ski -> Sports, Main
  Street and Museum -> Art & Culture, Eating -> Food, Viewpoint -> Parks &
  Nature, Winter -> Attractions. Nothing new in the filter bar.
- **Ski flags.** `ski: true` on the six ski areas only (Utah Olympic Park is
  `ski: false`), `tags` ['ski'] on each and ['ski', 'tubing'] on Woodward,
  `skiAccess` on High West, Glitretind, Royal Street Cafe ('ski-in-ski-out')
  and Lookout Cabin ('lift-only'). Data only for now: no screen shows them
  yet.
- **Seasonal.** New `seasonalClosure` { fromMonth, toMonth } and
  `isClosedForSeason` (`src/lib/closedPlace.js`). Guardsman Pass is closed
  November through May: rankPlaces (trip planner, For Me order, feed,
  alerts, Mapr chat ranking), the Map sheet (`isClosedNow`) and Mapr chat's
  catalog (`api/plan-ai.js`) skip it; the For Me list keeps it, last. The
  Swaner EcoCenter closure (Dec 24 to Jan 1) is a sourced fact on the place,
  not a filter: the trails may still be open.
- **Left out, needs checking first:** spas, snowshoe rental shops, White Pine
  Nordic Center. No photos or missions yet.
- **Weak sources to replace when there is time:** McPolin Farm
  (bestofparkcity.com voting page), Guardsman Pass (a sky-forecast site;
  UDOT would be better), Bogan Boarding House (neywo.com).

## "I'll take another picture" on the public-picture offer (2026-11-28, NOT verified live)

- PhotoOfferCard: "No thanks" now offers "Take another picture instead?"
  (a picture of the place without a face) for +10 points. The picture is
  saved as the person's own photo, shared as the place's public picture
  (community_photos, create-only), then api/community-photo-bonus.js
  (api/_lib/communityPhotoBonus.js) pays +10 once per place
  (community_photo_bonuses/{uid}_{landmarkId}, server-only, in the account
  wipe): own photo, already the public one, a verified visit, passes the
  photo check. The Yes path pays nothing extra. **To do:** deploy
  firestore.rules (the new collection) and try it on a place with no photo.

## Abacos: Leonard M. Thompson International Airport (2026-11-26)

- **Done in code, not checked on the live map.** The 32nd Abacos place
  (Marsh Harbour airport, MHH), added at the owner's request (they are
  there). Coordinates are OpenStreetMap's (Nominatim, way 238334643), 600 m
  check-in area, category Airports, three facts sourced to Wikipedia's
  Marsh Harbour Airport article, a photo mission. No stored photo (a Commons
  photo needs a verified credit; the Wikimedia API was rate-limiting), so
  Google's photo shows at runtime like the resort's. **To do:** open it on
  the live Map and Landmarks tab.

## "Mission completed" moment (2026-11-23)

- **Done, verified live.** MissionComplete.jsx (styles .mc-* in
  new-ui-live.css): a gold seal draws, fills and checks, one shockwave, a
  short gold spark burst, then "Mission completed", the place and "+10
  points". Plays once, tap/Escape/3 s to close, fade under reduced motion.
  Shown on a passed photo or a right trivia answer; the panel then reads
  "Mission completed". Checked live in light and dark.
- **Leftover:** test account CwvLrosFm7dVDDcZoMHDOwwLVKn2 (auth only, its
  data deleted) and its one Storage photo; delete in the Firebase console.

## Photo bonus check on Haiku; trivia answer feedback (2026-11-23, NOT verified live)

- Photo bonus: "Couldn't check your photo for the bonus just now" on Abaco
  Beach Resort. The real error was not read (no ai_errors or live access in
  the session that made this). The bonus was the only check still on Opus 5.5
  (`PHOTO_CHECK_MODEL`); it now runs on Haiku like the mission check, which
  is live. ai_errors rows also now name the model actually used (they always
  said the bonus model before). **To do:** add a photo on the live resort
  page; confirm +10 or a reason, and read ai_errors if it still fails.
- Trivia: the tapped answer turns green (right) or red (wrong); a wrong tap
  also turns the right answer green, only after answering. This reverses
  anti-farming item 6's "a wrong guess never learns the answer": with one
  answer per place, someone can now pass the answer on. Owner's call,
  2026-11-23. Older wrong answers fetch the right one once from
  /api/mission-answer (reason `already`).

## Admin panel (2026-11-23)

- **Done.** Admin Mode is the panel (one admin mode): /admin
  (AdminPanel.jsx), from Admin Mode in the account menu or Settings, admin
  email only. Master switch admin_settings/{uid}.adminMode (off: a normal
  user; the server refuses the bypass, the test push and banner writes);
  "Check-in radius off" (admin_settings/{uid}.checkinAnywhere, only with
  Admin Mode on, read by api/verify-checkin.js), "Send test notification"
  (api/admin-test-push.js, own devices only), "Preview as a new user"
  (onboardingSave.restartOnboardingAsNew: only onboarding fields), and the
  announcement banner (app_config/announcement, AnnouncementBanner.jsx).

## Owner checks in from anywhere, for now (2026-11-23)

- **On:** src/lib/admins.js ADMIN_CHECKIN_ANYWHERE. The admin email's own
  check-ins skip the radius on the phone (CheckInButton, CheckInContext)
  and verify on the server without a GPS match (api/verify-checkin.js,
  verified email only; presence.adminAnywhere marks them); their mission
  photos skip the location check (the AI still judges the photo).
  Everyone else unchanged. **Turn off** by setting it to false.

## Boat routes, picked modes, Mapr distances (2026-11-23)

- **Done.** Water maps for the Abacos and Biscayne Bay from OSM coastline
  (scripts/water-grid/build-water-grid.mjs -> public/water/, rerun to
  refresh). boatRoute.js: 75 m grid, A*, no corner cut across land,
  straightened over water; 9 m/s (17.5 kn) + 5 min. routing.js routeFor():
  Boat never calls the road service; walk/car/bike/bus go in that mode.
  The itinerary passes its mode to the Map; boat legs are water routes.
  Mapr: route_between returns the card's distance (card_distance, miles/km
  = straight line) and minutes in the traveler's mode (app sends its last
  pick; on the water = boat); refuses a road route shorter than half the
  straight line (snapped across water).
- **Done 2026-11-23 (evening):** one source for distances,
  api/_lib/travelDistance.js: cards (TravelDistance.jsx ->
  api/travel-distances.js, boat on the phone), route_between and
  best_order all measure by the same mode (last pick, else boat on the
  water, else car). Cards show the route distance; straight line only when
  no route. Road distances on cards are billed (route matrix, ~$5 per
  1,000): capped by usageQuota 'route-distances' (60 requests of up to 25
  places per account a day). The live route panel still times driving
  with live traffic.
- The Deploy Firestore Rules workflow is green again: the leaderboard
  index production had is now in firestore.indexes.json.

## Mission photo check: Haiku, looser, two-bullet refusals (2026-11-23)

- **Done, verified live.** photoMatchesMission runs on claude-haiku-4-5
  (aiModels.js MISSION_PHOTO_CHECK_MODEL; no effort param on Haiku). The
  photo bonus check stays on PHOTO_CHECK_MODEL. A photo passes when it
  shows the mission's main subject (the marina and boats) even if another
  named thing (the beach) is missing. A refusal is two bullets, "Missing:"
  and "You took:" (MISSION_VERDICT_FORMAT, MissionPanel). Live: the
  owner's real marina photo passed (+10); a gray test photo got the two
  bullets, in light and dark.

## Photo checks failing on Opus 5.5 (fixed 2026-11-23)

- **Done, verified live.** Two causes in turn: the Anthropic org behind
  Vercel's ANTHROPIC_API_KEY had no credits (owner fixed), then Opus 5.5
  refused the forced tool_choice (400). The verdict is now structured JSON
  (photoCheck.js VERDICT_FORMAT), effort low, max_tokens 4096. Live: a gray
  test photo on Abaco Beach Resort's mission was judged and refused with
  the model's reason. Leftover: two gray test images under
  checkin_photos/abaco-beach-resort/LXCM0GKeFPVPsIU6gEZ8Gy1NBKF3_*.

## Mission start after an earlier check-in (2026-11-23)

- **Done, verified live.** Any real check-in at a place opens its mission
  (MissionPanel `checkedIn`): straight to "Take mission photo" or the trivia
  question, no check-in prompt. After an earlier day's check-in the photo
  must be taken there after the tap. Live: a test account checked in
  yesterday at Abaco Beach Resort saw the button, the camera opened, and the
  photo reached the server, whose AI check failed only on Anthropic credits.

## Anti-farming 9: validation tightening (2026-11-23)

- **Done.** Field allowlists and sizes on the collections that had none:
  friend_requests (pending only, names <= 80), blocks, friend_edges,
  pick_feedback (its own 13 fields, categories <= 20, names <= 200),
  planning_events (minutesSaved <= stops x 12, stops 1-100) and
  feature_requests (the form's own limits). Admin dashboard sessions last
  12 hours (were 30 days). Notification sender checks are item 8's.

## Anti-farming 8: rate limits, Mapr chats, group trip invites (2026-11-23)

- **Done: notice rate limit.** A notice to someone else must come from you
  (fromUid), carry only notifyUser's fields, be unread and stamped now, and
  bump notify_gates/{uid} in the same write: 30 an hour, the window can't be
  reset early or deleted (firestore.rules crossUserNoticeOk, notify_gates).
- **Done: invite and accept.** A new group trip has only its owner as a
  member; friends go in invitedUids and join only by accepting (Itinerary
  "Trip invitations" card). Members invite one person at a time, never
  across a block; the owner can remove members but not add them. Old trips
  keep their members.
- **Not done, owner decision: append-only Mapr chats.** A chat is one
  messagesJson string; rules can't slice strings, so "only appended" can't be
  checked, and edit-and-resend, undo marks and trimming all rewrite history.
  Doing it needs a per-turn subcollection (mapr_chats/{id}/turns/{n}, create
  only) and a migration. The chat doc is already members-only and capped in
  size, so the risk is a member rewriting their own shared chat.

## Anti-farming 7: privacy (2026-11-23)

- **Done.** storage.rules: check-in and rating photos are readable only by
  their owner, the admin, a friend, or anyone when the owner's profile is
  public, never across a block (canSeePhotosOf, cross-service Firestore
  reads). The nightly job moves private fields still on old public profiles
  (email, home, last location, push tokens, notification prefs) into
  users/{uid}/private/main (api/_lib/privateProfileBackfill.js); one account
  had one (a demo account's email). Pending landmarks are no longer listed
  to everyone (item 6 rules).
- **Note.** A saved download URL carries its own token and bypasses
  Storage rules; those URLs are only handed out through check-ins and
  ratings, whose own read rules are gated.
- **Owner step if friends can't see photos.** Storage rules that read
  Firestore need the Storage service agent to have Firestore access (the
  Firebase console offers it on the Storage Rules page). Without it, a
  friend's or public profile's photo reads are refused (fails closed);
  owners still read their own.

## Anti-farming 6: landmarks (2026-11-23)

- **Done.** User-added landmarks are moderated: src/lib/landmarkApproval.js
  (approved, or submitted before MODERATION_CUTOFF_MS = 2026-11-23 07:00
  UTC, grandfathered without touching data: the 50 existing ones). The
  approval queue is on the admin dashboard's Content page (admin-jobs
  landmarks-queue / landmark-moderate). A pending landmark can't be
  verified (verify-checkin loadPlace), so it never pays. The home-radius
  exclusion is on, decided by the server from users/{uid}/private/main
  homeCoords (checkinPayout.js isNearHome). Trivia answers live only in
  api/_lib/triviaAnswers.js; the client data has none, and a wrong guess
  gets no `answer` back.
- **Open.** The app has no "pending" badge yet beyond the `pendingReview`
  flag on the submitter's own landmark (Add a Landmark is switched off in
  the app anyway). A landmark the owner rejects later disappears from lists
  in the app but its doc stays listable by date for grandfathered ones.

## Mapr upgrade: taste memory, links, search, speed (2026-11-24)

- **Taste memory** (api/_lib/tasteMemory.js): every rating, "Would you come
  back?" answer and check-in, read from Firestore on each reply; kinds loved
  and avoided, places they'd go back to, regulars. Goes into the prompt
  (TASTE MEMORY) and the ranking; snapshot at mapr_taste/{uid}. The
  come-back answer weighs as much as the rating (placeKinds
  placeTasteWeight) on every Mapr surface.
- **Links and cards:** each catalog place a reply names gets its card; a
  landmark ask always returns it; {{place:N}} links (caps: placeLinks);
  web cards show Source.
- **Search:** evidence per reply (searches run, result URLs, cited text).
  A claimed or needed search that didn't run, or places not in the
  results, go back once (search forced); anything still unbacked is
  dropped and Mapr says so.
- **Models:** Sonnet 5 (thinking off) for open recommendations/searches and
  every backstop retry; Haiku 4.5 for the rest (aiModels.js).
- **Speed:** only the catalog cities a message is about (was ~52k tokens
  every reply), the app guide only for app questions (~34k), slow reads in
  parallel, town lookup prefetched and capped, 3 searches max.
- **Length:** quick questions short, recommendations and plans fuller.

## Offline outbox: photos, ratings, mission photos (2026-11-24)

- **Done.** Fixes "Rating saved, but your photo couldn't upload": a photo
  that doesn't upload (or whose rating is queued) waits in the outbox with
  the photo itself (src/lib/photoQueue.js) and uploads on its own, after its
  rating has saved; any the rating has no room for go on the check-in.
  Check-in gallery photos the same. Mission photos are checked in the
  background (src/lib/missionPhotoQueue.js): tap Done and move on; a notice
  says how it went, with Retake for a refusal. Ratings already re-sent on
  their own (ratingQueue.js).

## Offline check-ins (2026-11-24)

- **Done.** With no internet the check-in sheet saves the check-in on the
  phone (src/lib/offlineCheckins.js, in the outbox src/lib/outbox.js,
  IndexedDB with the photos) with a fresh GPS fix, the time, the rating and
  photos. OutboxSync sends it on launch, on reconnect, on coming back to the
  front and every minute. api/offline-checkin.js creates the check-in
  (createdAt = when it was made), decides from the fix
  (offlineCheckinDecision, src/lib/presence.js): inside the radius pays;
  under 1 km counts only if the photo shows the place (photoShowsPlace);
  farther never. Free 5 a day by the day it was made, Pro unlimited.
- **Pro:** the server's Pro is entitlements/{uid}.pro, written only by the
  server or the owner (Firebase console). Since 2026-12-09 the iPhone app
  also sells Mapr Pro (StoreKit 2), but nothing writes a purchase to
  entitlements/{uid} yet, so the server's 5-a-day limit still applies to a
  StoreKit-only Pro user; see "Mapr Pro purchases (StoreKit 2)" above.
  Offline maps are not behind Pro; they stay free as before.

## Check-in and rating photos: Storage rules fit the 2-lookup limit (2026-11-23)

- **Found live:** production Storage rules allow only 2 Firestore lookups
  (firestore.get / firestore.exists) per request; a third refuses the whole
  request. The emulator doesn't enforce it, so the rules tests passed while
  friends and public-profile viewers were refused every check-in and rating
  photo. canSeePhotosOf now makes at most 2 (storage.rules).
- **Gap left:** Storage no longer checks a block from the viewer's side, or
  a block on a friend of a private profile (blocking doesn't unfriend).
  firestore.rules still hides those check-ins and ratings, which carry the
  only links to the photos. Closing it fully needs blocking to remove the
  friend edges (a product change).

## Mapr chats permanent with archive; trivia never reveals the answer (2026-11-23)

- **Done.** Mapr chats can't be deleted: firestore.rules refuses every
  delete of mapr_chats, and an update can't empty a chat's messages.
  Archive (a chat's ⋯ menu, with Undo) adds your uid to archivedUids and
  hides the chat from your list, for you only; "Archived" at the bottom of
  the list has Unarchive. The rules let an update add or remove only your
  own uid there. Account deletion removes them on the server (below).
- **Done 2026-11-23: account deletion removes the chats (App Store rule
  5.1.1(v)).** Delete Account calls api/account.js ({ action: 'wipe' },
  a sign-in from the last 10 minutes), which runs api/_lib/accountWipe.js
  with admin access: Mapr chats and projects, reviews, scrubbed check-ins,
  streaks, trips, bonuses, notifications, the profile with every
  subcollection, the per-account server docs, and the photos. If it can't
  finish, the app's own wipe runs, and the nightly job (mapr-nightly,
  sweepDeletedAccounts) wipes any account that's gone from Auth but still
  owns a chat or a profile, including ones deleted in the Firebase console.
  The sweep stops if a lookup finds nobody or a third of accounts look gone.
- **Done.** A wrong trivia answer turns red only. The server sends the
  right answer back only with a right answer (api/_lib/missionAnswer.js),
  and the app no longer fetches it after a wrong one.

## Anti-farming 5: billing and App Check (2026-11-23)

- **Done.** api/place-photo.js goes through guardBilledRequest (App Check,
  burst limit, daily cap `google-photos`). usageQuota.js fails closed
  ('unavailable') instead of open. The AI photo checks are capped
  (`ai-photo`, 30 per account, 3,000 overall a day) before any call. Every
  endpoint that pays points runs pointsAppCheckGate (APP_CHECK_POINTS_MODE).
- **Done 2026-11-23: web App Check enforced.** The owner registered the
  reCAPTCHA Enterprise key in Firebase App Check and turned on enforcement
  for Firestore and Storage. src/lib/firebase.js starts App Check before
  the first Firestore or Storage call (key from
  VITE_RECAPTCHA_ENTERPRISE_SITE_KEY, else the registered key in code), so
  every web request carries a token. APP_CHECK_POINTS_MODE now defaults to
  enforce in api/_lib/appCheck.js (set it to `monitor` in Vercel to back
  out). Tests run with it at monitor (vite.config.js test env).
- **Done 2026-11-24 in code: iOS App Attest.** GoogleService-Info.plist
  (iOS app 1:295564443752:ios:9964f5eeadc049c225bbdd) is in the App target.
  AppDelegate sets the provider before FirebaseApp.configure(): App Attest
  on devices, Firebase's debug provider on the simulator. The web SDK in
  the web view takes its tokens from @capacitor-firebase/app-check
  (CustomProvider in src/lib/firebase.js), so Firestore, Storage and the
  /api calls carry them. No entitlement change: without one, TestFlight and
  App Store builds use App Attest's production servers. Checked in the
  simulator: the token request reaches Firebase as the iOS app.
- **Owner steps to finish:** Firebase console, App Check, Apps, the iOS app:
  register App Attest (Team ID BXX99G4L3M). For the simulator, add the
  debug token Xcode prints ("App Check debug token") under Manage debug
  tokens. Then a TestFlight build on a phone is the live test.
- **Found 2026-11-23:** every AI photo check fails with "Your credit balance
  is too low to access the Anthropic API" (ai_errors). Owner: add credits.

## Anti-farming 4: photos (2026-11-23)

- **Done.** api/_lib/photoGuard.js: a photo counts only if it is this
  project's Storage file in the caller's own folder for that place
  (checkin_photos|review_photos/{landmarkId}/{uid}_...), and its sha256 isn't
  already claimed by another account or place (photo_hashes, server-only);
  both run before any AI call, for the photo bonus and photo missions. The
  photo bonus cap day and every payout's board day are the server's
  (streakClock.js userDayKey: the user's pinned zone, else UTC), never the
  phone's dayId. Rules cap check-in photos at 9 and rating photos at 3
  (an older list over the cap may stay, never grow). The checks send up to
  2 Wikimedia catalog photos as references. Mission completion is read from
  mission_answers / mission_photos (MissionPanel; localStorage is a cache);
  a wrong trivia guess no longer shows the right answer in the app.
- **Open.** Places with no free catalog photo (Abaco Beach Resort) send no
  reference photo; Google's can't be stored or reused for this.

## Anti-farming 3: referrals paid by the server (2026-11-23)

- **Done.** api/referral-claim (api/_lib/referralBonus.js) pays both sides
  only when the referred account has a verified phone number (Firebase Auth
  phone, linked to the account) that never paid a referral before
  (referral_phones/{sha256}), and a server-verified check-in; each referrer
  is capped at 5 a month and 20 in all (referral_stats). The rules no longer
  let a phone raise bonusPoints for a referral or flip the claimed flags.
  Profile's invite card asks a referred account for its phone (PhoneVerify).
- **Owner step.** Phone sign-in must be switched on in the Firebase console
  (Authentication > Sign-in method > Phone) for anyone to verify a number;
  until then no referral can pay. The web reCAPTCHA flow is untested inside
  the iOS app (WKWebView); a native phone-auth plugin may be needed there.

## Anti-farming 2: streaks on the server's clock (2026-11-23)

- **Done.** api/_lib/streakClock.js: each streak doc has a server-written
  `tz` (IANA zone, may move once per 20 h); "today" is the server's clock in
  it; the phone's dayId / tzOffsetMin are ignored by close-solo,
  close-dual and both freezes. Pick answers are timed by the snapshot's
  `updateTime`, never `pick_feedback.at`. ensure-solo-streak no longer
  re-seeds an existing streak (the "upward only" repair); a new streak is
  seeded once from server-timed history. Decks are drawn once per day and
  stored on `streaks/{id}/days/{dayId}` (server-only write); the solo "any 3
  ids rated" fallback is gone. Dual days need a verified check-in by either
  member and store server-scored guesses (`scores`). Entry docs only take
  uid/ratings/guesses/done/updatedAt (<= 10 each).
- **Open.** A streak with no `tz` yet answers `no-timezone` until the app
  sends one (every build sends it from ensure-solo-streak; the dual pair
  pins it on its first close). Guess scores are stored but not yet shown in
  the app. The client's own "N/3 today" counter still uses phone time
  (display only; the server decides).
- **Verified live 2026-11-23.** Two friend accounts with a dual streak
  answered all 3 server cards; the close was refused with
  needs-verified-checkin, in either zone.

## Anti-farming 1: check-in payouts on the server (2026-11-23)

- **Done.** The phone saves every check-in at 0 points (rules: points == 0;
  checkin_payouts and check-in leaderboard rises are server-only). The
  server pays the account's one-time 100 in api/verify-checkin.js
  (api/_lib/checkinPayout.js) only after it verifies the visit against the
  place it loads itself (catalog, packs, custom; an unknown id is 'no-place').
  Landmark bonus, trivia, photo missions and the photo bonus (and its
  back-pay) require `presence.verified` (realCheckin.js isVerifiedCheckin).
  REQUIRE_GPS_CHECKIN is on again; the phone's radius and accuracy now match
  the server's (checkinRules.js radiusFor/maxAccuracyFor), and the server
  honours a place's own checkInRadiusMeters (capped at 1 km).
- **Still open.** A GPS fix is only as honest as the phone: a spoofed
  location that looks plausible (fresh, accurate, no impossible travel) still
  verifies. App Check and device attestation are audit item 5. Custom
  landmarks still verify (moderation is item 6). Accounts paid under the old
  client rule are never paid again (a check-in with points, or the marker).

## Itinerary sort, travel modes, route Save, loud Select All, pin to page (2026-11-23)

- **Sort** (ItinerarySort.jsx, routing.js orderStops): Nearest to Me is now a
  plain distance sort; Optimized Route is the nearest-neighbour + 2-opt chain
  (the old "nearest"); My Order is byRegion order. New storage key
  `itin-sort.v2.*` so old saved picks don't keep the old meaning.
  Superseded 2026-12-24 (owner): Optimized Route is gone; the sorts are
  Nearest to me (default), By reviews, My order. A saved 'optimized' reads
  as Nearest to me. By reviews uses the Google counts the stop cards show,
  batch-loaded when the itinerary opens (useStopReviewCounts.js), so the
  press reorders with no wait. Still open: a group trip with no GPS fix
  keeps its saved order for every sort, By reviews included.
  Superseded 2027-01-01 (owner): exactly two, Optimized route (default,
  nearest-neighbour + 2-opt from you or your entered start) and Custom
  order; see the 2027-01-01 entry at the top. useStopReviewCounts.js is
  deleted.
- **Travel modes** (travelModes.js, TravelModePicker.jsx): which modes show
  is a rule of thumb (leg lengths, island stops), not real transit data. Bus
  is offered anywhere but island-only trips without checking a bus exists.
  Times are straight-line x detour / pace + a wait, except Drive, which still
  uses OSRM road legs. In-app turn-by-turn only knows WALK and DRIVE.
  Solo itineraries only; group trips don't ask yet.
- **Route Save** writes back via routeSave.js mergeRouteOrder (route stops
  keep their slots; dropped stops stay on the itinerary). Group trips write
  `landmarkIds` with the order captured when "Get directions" was tapped.
- **Pin tap** opens the landmark page (Admin Mode keeps the card); the view is
  restored from sessionStorage `lh.mapReturnView`.
- **Loud Select All**: only when a "See it on the Map" focus pin is showing
  and nothing is picked.

## Five fixes: Select All zoom, map card gestures, mission photos, route editor, photo bonus (2026-11-22)

- **Select All zoom** (MapCategoryBar.jsx, lib/spring.js): a copy of the button
  zooms over the map (the bar scrolls and would clip it), holds, springs back
  (damping 0.6). Plays each Map open with nothing showing until Select All is
  used once (`lh.selectAllUsed`). Reduced motion: no zoom. Update
  2026-12-30: the Map opens on Select All, so the zoom never fires on open.
  Clearing Select All does not start it either: it plays only the next time
  the bar mounts with nothing chosen (once per install), or on a map tap
  while a focused landmark waits for a pick. The pulse runs three times
  and stops.
- **Map card gestures** (lib/mapCardGestures.js): Leaflet's closePopupOnClick
  is off; a tap (< 10 px, < 500 ms) on empty map closes the card; a drag that
  starts on the card pans the map and swallows the click that ends it.
- **Mission photos** were never checked for content (any photo passed). Now
  the photo is saved on the check-in, then api/mission-answer (photoURL) runs
  api/_lib/missionPhoto.js: own check-in photo only, Claude checks it against
  the mission text, +10 once (mission_photos/{uid}_{id}, server-only). The
  real-model test (floor fails, marina passes) still has to be run on a phone
  at the resort; unit tests use a stand-in for the model.
- **Route editor** (TripRouteEditPanel.jsx): Itinerary "Start Trip" and group
  "Get Directions for All Landmarks" are now "Get directions" into it. Edits
  change only this route, never the itinerary. Open: should Save also write
  the new order back to the itinerary? Not asked, not done.
- **Photo bonus false rejection**: the check only knew the resort as "Food"
  and told the model "within 30 meters". It now gets the description, the
  place's `photoScenes`, its check-in area, and is told the GPS visit is
  verified (reject only what clearly isn't the place). Earlier rejections are
  re-checked (CHECKED_FIELD 'urlsV2', also by the nightly back-pay). Rejections
  say why and what was needed, with Try again; a failed check says so.

## Ratings refused after "Would you come back?" shipped (fixed 2026-11-22)

- **Cause.** PR #886 added `ratingWouldReturn` and `typeWouldReturn` to the
  Mapr ledger (`users/{uid}/place_scores`, maprLearning.js) but not to that
  rule's `hasOnly` list in firestore.rules. Every rating's transaction was
  refused with PERMISSION_DENIED, on every place, from that deploy (2026-11-17, 10:43pm ET) until this
  fix (the owner hit it at Abaco Beach Resort). Taps that write the ledger
  failed the same way. Reproduced in the emulator with the real `submitReview`.
- **Fix.** The two fields are allowed, with their values checked
  ('yes' / 'probably-not' / 'never-again' / null). `placeScoresRules.test.js`
  now fails in `npm test` whenever the ledger writes a key the rule doesn't
  list, and scripts/rules-test.mjs covers it in CI.
- **Hardening.** Every rating save (check-in, landmark page, Rate pill,
  onboarding) goes through `saveRating` in reviews.js: 4 tries (waits of 1, 3
  and 9 s), then kept on the phone (`src/lib/ratingQueue.js`) and sent again by
  RatingsContext at app open, back online and back in front. Photos can't be
  kept with a waiting rating; the note says to add them again.
- **Logging.** Each failed try writes its real code and message to
  `save_errors` (admin read only, no location, no rating text). Read it in the
  Firebase console for now. Open: show it on the admin dashboard if it's ever
  needed often.
- **Ratings lost in the bug window.** Their drafts stayed on each phone (a
  failed save keeps the draft), so the place's page reopens with the picks;
  they still have to tap Save. Nothing re-sends them automatically.

## Abaco Beach Resort & Boat Harbour Marina (2026-11-22)

Added as the 31st Abacos place (Marsh Harbour, Great Abaco; Food like the
other stays; 400 m check-in area for the whole property; photo mission).
Its coordinates (26.5462522, -77.046387) are owner-provided from the
resort's own site: OpenStreetMap doesn't have it, and Google's coordinates
can't be stored. Next: once it's in OSM, check its pin against Nominatim.
No free Wikimedia photo exists; it shows Google's photo at runtime, with
credit, like the other places without a stored one.

## Neighborhood photos (2026-11-18)

8 of the 9 Miami neighborhoods that showed a letter tile now have a stored
Wikimedia Commons photo with credit: Morningside (the bay at Morningside
Park), Shenandoah (a 1925 building there), Pinecrest (Swan Lake, Pinecrest
Gardens), Cutler Bay (Black Point Marina at night), Miami Springs (the Glenn
Curtiss Memorial Circle gazebo), Sweetwater (Dolphin Mall), South Miami (the
Arden "Doc" Thomas House) and Sunset Harbour (the marina, geotagged at
Maurice Gibb Park). Left to do: Flagami has no good free photo (only chain
storefronts and schools on Commons), and Google photo lookups were failing
when this was done, so a Google photo couldn't be checked by eye. Its tile
says "No photo yet". The letter tile is gone for good.

## Seven app fixes: island pins, photo zoom, map description, info button, photos, heard-from (2026-11-18)

Done:
- Island pins (`src/lib/islands.js`): a place on an island you haven't
  checked into is a red pin (and a bubble of them is red); green once checked
  in; mainland stays blue. Islands = the Abacos region plus the Key Biscayne /
  Virginia Key landmarks (not the Rickenbacker Causeway). A landmark can also
  set `island: true`. Miami Beach and the other barrier islands are NOT
  counted; add them here if the owner wants.
- Landmarks photos open full-screen (`components/Lightbox.jsx`): pinch zoom
  (1x to 5x, rubber band past the ends), drag while zoomed, double-tap, ✕.
  Google photos open too, with their credit.
- Map popup: the Itinerary's short description (`stopCard.descriptionLine`)
  under the name, two lines at most.
- "From people who went" is hidden on the landmark page
  (`SHOW_TIPS_SECTION = false`, on the Planner launch list).
- Landmarks card: an info button between Rate and the +.
- Photos: when the strict Google match finds nothing, a loose second try
  within 600 m (`namesMatchLoose` in `api/_lib/placeLookup.js`; removed
  2026-12-11, it showed other places' photos); every older
  "no match" (no `v: 2`) is searched once more. A place with no photo
  anywhere still says "No photo yet".
- Onboarding: "How did you hear about Landmark Hunters?" as the last step for
  new accounts, one tap or Skip, saved to `users/{uid}/private/main`
  (`heardFrom`, `heardFromAt`). Not shown on the admin dashboard yet.

## Mapr: weigh "Would you come back?" and the reasons most (asked 2026-11-18, done 2026-12-05)

- **Done 2026-11-23:** "Probably not" is now a step away (half of "Never
  again", tagScores.WOULD_RETURN_DELTAS); "How often do you come here?" was
  removed from the rating (older answers still count as before).
- **Done 2026-12-05:** the loved / let-down aspects now count.
  - The nightly job (`api/_lib/maprNightly.js` runDaily) tallies every
    place's loved / let-down aspects from all reviews into
    `mapr_models/aspects`. Its own doc, because `signals` is rewritten
    weekly with a full set. Counts only, no user ids, top 3000 places.
  - Each user's own aspect taste is counted at rank time from their reviews
    (`maprRank/aspectTally.js` userAspectTally; by rank 1 / .75 / .5 / .25).
  - `maprRank/aspectTaste.js` aspectBoost favors places strong in aspects
    the user loved and avoids places weak in ones that let them down.
    Capped at ±8 (ASPECT_MAX_BOOST), full strength by 10 rated places, and
    a place needs at least 2 reviews with aspects. Order kept: come back
    (about +26 / −38) > aspects (≤8) > comment (≤6).
  - Every Mapr surface gets it through `maprRank`: tasteScorer (rankPlaces'
    default: Map rows, feed, alerts), aspectScorer (the landmark list's
    "For Me", the trip planner, Mapr chat's summaryScorer),
    rankNearbyCandidates (Map "Picked for you"). The "Because you liked" row
    uses it only as a tie-break (at most ±0.1 on its 0..1 similarity).
    Picks still unlock at 10 ratings (or onboarding).
  - Come-back clamp (`maprRank/placeKey.js` clampAspectBoost, one path for
    every surface): aspects never lift a place whose kind the user turned
    against: its kind boost is below 0, any "Never again" on a place of that
    kind (absolute, Yes! answers don't undo it), or a net come-back answer
    below 0 for that kind ("Probably not" is net: a Yes! can outweigh it).
    Let-down aspects can still push such a place further down. Kinds the user
    never rated still get the lift.
  - Place keys (`maprRank/placeKey.js` placeKey) are shared by the nightly
    job and every surface, and map renamed SF landmark ids to the current
    one (regions.js canonicalLandmarkId).

Asked: make "Would you come back?" the strongest signal (Yes! strongly
favor, Probably not strongly avoid, Never again never pick a place like it),
"What made it great?" / "What let it down?" the second strongest (favor
places strong in the aspects someone loved, avoid places weak in the ones
that let them down), and keep reading the comment. Notes from the first
look (before it was built; the aspects ended up in their own
`mapr_models/aspects` doc, not `signals.aspects`):
- The comment is already read: `commentSignals.commentTagDeltas` feeds tag
  scores through `maprLearning.js`.
- `wouldReturn` already moves tag scores (`tagScores.ratingDelta`, #886), but
  "Probably not" is 0 there and needs to become a strong negative.
- `lovedOrder` / `dislikedOrder` are saved on every review but no ranking
  reads them. Plan: the nightly job (`api/_lib/maprNightly.js`) tallies each
  place's loved / disliked aspects from all reviews into
  `mapr_models/signals.aspects`; the user's own aspect taste comes from
  `myReviews` at rank time (like `placeKinds.tasteKindAffinity`); both feed
  `maprRank/surfaces.tasteScorer` and `nearbyPicks.rankNearbyCandidates`.

## The Abacos, Bahamas, and landmark missions (2026-11-16)

Done. A new city, `abacos` (`src/data/landmarks.abacos.js`), with the owner's
30 places in the owner's order: "What it is" as the summary (and the
Landmarks card's line above the ratings, `whatItIs`), 3 facts each with
`factSources`, OSM coordinates (Nominatim, 2026-11-16), and a `mission` on
every place. Wired into REGIONS, the time zones (America/Nassau), the map
search areas, Official Onboarding's city picker and the Commons finder's
area words. 8 places have stored Commons photos, picked and checked by
eye (the photo of Joe's Studio is of Joe Albury's own dinghies); the rest use
the Google photo, preloaded like every other place.

Missions (`src/lib/missions.js`, `src/components/MissionPanel.jsx`):
- Trivia (4 places): after the check-in posts, the owner's line, the
  question and four answers. `api/mission-answer.js` checks the answer
  against the catalog, needs a real check-in there, takes one answer per
  account and place (`mission_answers`, server-only), and pays +10 for the
  right one the same way the landmark bonus pays (`bonusPoints` plus the
  leaderboards).
- Photo (26 places): the camera only, then `lib/missionPhoto.js` checks
  the photo's EXIF GPS and time (`lib/exif.js`); when the phone strips them
  (iPhone does for web uploads) it uses the live GPS fix and the moment the
  camera closed. Inside the check-in radius, after the check-in, same day.

Left to do:
- Six places OSM doesn't map (Nippers, Grabbers, Great Guana Cay's
  Atlantic beach and settlement, Albert Lowe Museum, Coco Bay) sit on the
  nearest OSM point (the Great Guana Cay island point, New Plymouth, the
  Green Turtle Club) with a bigger check-in radius. Overpass was down on
  every mirror. Once they're in OSM, move them to their own points and
  shrink the radius. Their Google photo and rating come from a
  `googleMatch: { name, withinMeters }` hint (`api/_lib/googleMatchHint.js`).
- Photos (2026-11-16, after #883 and #884): 8 stored Commons photos plus
  Google photos for 19 more. Green Turtle Club, Sandy Cay reef and Manjack
  Cay still get no Google photo even with a `googleMatch` hint (Google's
  name or pin for them differs further), so they show the category tile.
  Next: check their Google listing names with the Places key and fix the
  hint, or find a Commons photo of each.
- Photo missions are checked on the phone and kept on the device
  (`lh.missions.<uid>`), and they pay no points. A server check (the photo
  bonus pipeline) would be the next step.
- The trivia answers ship in the app bundle (the server is the one that
  pays, once per account).
- The Wyannie Malone museum may still be closed after Hurricane Dorian;
  nothing on the card says so.

## Hybrid photos: Wikimedia stored first, Google for everyone (2026-11-16)

PR #880 opened Google's photo backup to signed-out visitors (120 per IP per
10 minutes) and replaced every category-icon tile with a grey shimmer /
"No photo yet". Part 2 ran the Wikimedia Commons lookup over all 2,201
places with no stored photo and stored 122 (23 catalog landmarks, 99
imported places), each reviewed by eye; 19 matches were rejected as not a
photo of the place (wrong city, an animal, a person, a sign, a logo). The
catalog lookup now has the same area guard as imported places. 2,079
places still have no stored photo and use Google (list:
`docs/photos-missing.md`). Places Google also has no photo for now show a
credited "Nearby view" street photo (see "Every landmark shows a photo",
2026-12-08).

## Landmarks big cards, photo preload, Family Sharing, stop card wording (2026-11-16)

- Landmarks list: each place is a card with its photo full width on top
  (16:9, squircle), the same info under it; about 2 to 3 per iPhone screen
  (owner picked this over a 30% bigger side photo, which would still show
  about 4 to 5).
- Photos: the list prefetches its page's photos and the next page's
  (`prefetchPlacePhotos`, memory only per Google's terms). A rate-limit
  pause no longer pins "no photo" on a place for 5 minutes: it's asked
  again when the pause ends (`placePhotoRetryInMs`). The per-account photo
  limit went from 90 to 300 per 10 minutes. Still not done: signed-out
  users get Google photos for none of the places without a stored photo.
- Plan: "Group" is "Family Sharing"; it needs at least one other person
  (friends or "Add a person" by username) before it can start.
- Stop cards: no Book now; Show more says "Free" / "Needs a ticket" (a place
  to eat: "No ticket needed") and "Time Spent: ~x hr/min"; the description
  is one line.

## Photos, Landmarks row order, onboarding map, Hyatt removed (2026-11-15)

- Photos: `LandmarkThumb` timed every photo out after 8 s from the moment
  its row rendered, but lazy photos aren't requested until they near the
  screen, so photos further down a list or an itinerary were marked failed
  unrequested and fell back to an icon (Bayfront Park, Zoo Miami, Hard Rock
  Stadium all have photos). The timer now starts once a photo is on screen
  (12 s), and a place whose stored photos all fail asks Google for one, like
  a place with none. Not done: places with no stored photo (1,978 imported
  ones, 224 hand-added) get Google's photo only when signed in (the photo
  endpoint needs sign-in because it's billed); signed out they keep the
  category tile. Options: open the endpoint to signed-out users with a
  per-IP limit, or research free (Wikimedia) photos for them.
- Landmarks list: under the name, where, Free / Needs a ticket, distance
  ("7.1 mi away"), then a line with Rate and Google's rating.
- Official Onboarding's route maps (intro screen 3 and the first Mapr pick):
  `RouteMap untangle` bends each leg away from the stops it isn't going to,
  puts names on the side away from the nearest pin, and spreads stops closer
  than 140 m apart on the map itself (`spreadPoints`; the route is drawn
  through the same points, so it reaches every pin), so South Beach, News
  Café, Colony Hotel read 1, 2, 3. Leaflet's stylesheet had also been
  putting every route-map photo 25 px left of its stop; fixed in ux-3.css.
- Hyatt Regency Coral Gables deleted from the catalog (a hotel, not a
  landmark; owner).

## Itinerary stop cards: rating, description, "Why you need to go" (2026-11-15)

Superseded 2026-12-09: Show more now lists the place's fact bullets
instead of "Why you need to go" (see the entry at the top).

Live app, Itinerary tab and group trips (`StopCard`). Beside the name:
Google's rating ("★ 4.6" + the Google Maps credit), "New" only when Google
says it has none, nothing while loading or signed out. Under the name: the
place's own summary in smaller grey text (2 lines at most; dashes read as
commas). In Show more, after free/costs and time: "Why you need to go",
3 lines from Mapr (`api/why-go.js`, Haiku, one call per trip on the first
Show more, cached on the device 30 days). The server writes them only from
the catalog's own summary and sourced facts, looked up by id; the rules
forbid invented hours, prices, history, crowds and opinion words, and a
filter drops any line with banned words. Places Mapr found on the web,
signed-out users and failed calls get honest category lines
(`fallbackWhy`). Decisions to revisit: grey text and star ratings go
against design-language.md (black text only, no ratings); both are the
owner's explicit asks. The AI lines were spot-checked, not reviewed per
place; a line can still be a little loose.

## Official Onboarding: Categories replaced the taste pick (2026-11-15)

Test tab only. Step 3 "Taste pick" (pick 3 to 5 kinds of places) is gone;
"Categories" (every category the city has places for, +10 each) is now
step 3, straight after the city, and starts with nothing picked. The flow
is 11 steps. (The review ask's Test-only trial switch was removed on 2026-11-23.)

## Official Onboarding: review ask after the first check-in, Apple's prompt (2026-11-15)

Test tab only. Step 7, right after "First check-in! +100.": Mapr asks "...
would you leave us a review? It really helps other travelers find us." It
never asks for five stars by name. "Yes, I love it" opens Apple's own system
review prompt (`requestAppReview()` in `src/lib/appReview.js`, through
`@capacitor-community/in-app-review`, which calls AppStore.requestReview /
SKStoreReviewController). There's no custom review screen, stars, comment
box or Submit. Apple decides whether the prompt appears and never reports
if someone rated. In a browser there's no system prompt, so Test shows a
note saying what would happen. "Not yet" skips it for the rest of the
browser session (sessionStorage `oo-review-declined`); a Test-only "Show
the ask again" link resets it. Not done: the live onboarding doesn't have
this step yet.

Removed 2026-11-23: the Test-only trial of our own review screen from
PR #872 (TrialReviewAsk, ReviewTrialSwitch, SAY.reviewTrial, its CSS).
Apple's prompt is the only review ask left.

## iPhone fixes: onboarding, hometown, stop cards, Landmarks photos (2026-11-14)

Official Onboarding (Test tab): the intro's route (Act 1, screen 3) is blue
(#0a84ff, the map's blue). The summary's commitment question is gone; in its
place four traveler questions (kind of traveler, a day in a new city, pace,
when) all show until the owner picks one (`TRAVELER_QUESTIONS`). The tour
after sign-up shows all 5 tabs. The last screen is the owner's traveler
picture full size (`public/onboarding/onboarding-see-you-tomorrow.jpg`) with
"See you tomorrow, traveler. I'll have 3 new places near you." Hometown:
"3 amazing places for tomorrow" leads with a restaurant and a bar, then one
of their kinds; chains (named 3+ times in the city, or "chain" in the facts)
are skipped and acclaimed places (a 2025/2026 fact) come first.

Live app: every itinerary stop (Itinerary tab and group trips) is
`StopCard`: big photo, name, Get directions / Check in / Book now, and
"Show more" (free or costs money, time there, Google reviews loaded only on
open, Remove from trip). Landmarks list photos are 88 pt (were 56).
Decisions to revisit: "amazing" and Google star ratings go against
design-language.md's no-opinion-words and no-ratings rules; both are the
owner's explicit asks here. Book now without a booking link opens a Google
search for tickets or a table.

## New UI rebuilt with Apple's guidelines and motion (2026-11-14)

The "New UI" sub-tab was removed from the Test tab on 2026-12-07; `NewUILab.jsx`
and `NewUILab.css` stay as the design language's reference files.

Test tab only. The "New UI" sub-tab (`NewUILab.jsx`, `NewUILab.css`) is
rebuilt with the apple-look skill (Human Interface Guidelines) and the
apple-motion skill (Apple's springs and gestures), keeping the design
language. Same structure: the full tab bar, Map and Mapr live and
unchanged. New: each tab keeps its own navigation stack (place, trip and
Profile rows push in; Back or a left-edge swipe pops; tapping the current
tab goes to its top), live search, a sliding segmented control, a "Plan a
trip" sheet with medium and large detents, a translucent tab bar,
squircle corners where the browser supports `corner-shape` (plain
corners elsewhere, Safari included for now), and type in rem so it grows
with text size. Springs and gestures are in `src/screens/newUISpring.js`
(no new dependency). Not done: none of this is in the live app yet; the
Profile rows and "Plan" in the sheet go nowhere real (nothing is saved).

## Official Onboarding: hometown ask + back-home notification (2026-11-14)

Superseded 2026-12-02: the Hometown Transition screen itself moved out of
Official Onboarding into its own Test subtab and, for real, its own
real-app trigger -- see the dated section at the top of this file. The
"Where is home?" ask below is unchanged.

Owner: onboarding no longer pitches the hometown. Step 10 only asks "Where
is home?" (Test: saved in the run's data; a real run saves it to the
profile). Act 4, after the trip: ONE notification, built by
`hometownNotification()` in `officialOnboardingHometown.js` ("You are back
home in Miami. You have only been to 12 of 1,056 places here..."), shown in
Test as an iPhone lock screen; tapping it opens the Hometown Transition
screen (map with grey pins, 3 picks, Show me my city) with the new copy
(`hometownSay()`). Not built for real: detecting that a trip ended and
the person is home, and sending that push once. The intro's three cards
are the vector "A trip built around you" scene (`TripBuiltAroundYou.jsx`,
which replaced the owner's infographic PNG on 2026-12-03),
the confused traveler photo (`onboarding-confused-traveler.jpg`, JPEG to
keep it light) and the real map with a 3-stop route. Profile pictures are
live (avatars/{uid}.jpg, users/{uid}.avatarURL); friends' pictures are not
shown in lists yet (no list shows avatars today).

## Official Onboarding step 10: Hometown Transition (2026-11-14)

Superseded 2026-12-02: this screen is no longer part of Official
Onboarding, or even only a Test-tab preview -- it has its own Test subtab
and its own real-app trigger now (see the dated section at the top of this
file). The screen's own behavior described below is otherwise unchanged.

Test tab only (`officialOnboardingHometown.js`, `Hometown` in
`OfficialOnboardingLab.jsx`). After sign-up: home city map (grey = not been,
gold = been), "You've only been to 12 of N places in <city>. You live here.",
the owner's Mapr line, 3 picks from the step 3/4 picks (closest of the 40
best known per kind, not visited), one-tap save to "Tomorrow in <city>" /
"This week at home", and the daily loop. "Been to" is a sample (the 12 best
known places) because the Test tab has no check-ins; a real build counts
the user's check-ins in their home city. Home city is a picker in Test; a
real build would know it. The step 9 hook's Finish now leads here instead of
the summary. Not built: the real daily push (morning pick, streak nudge).

## Design language and New UI (2026-11-14)

`docs/design-language.md` is the design language, built from AppMonkey's
top-earning travel apps (Expedia, Skyscanner, TripIt, Polarsteps, Wanderlog,
plus Airbnb). Quiet base, Mapr as the Character, white / Inter / gold only.
The Test tab's "New UI" sub-tab (`NewUILab.jsx`) is the app in that look:
the full bottom tab bar with Map, Landmarks, Mapr, Itinerary and Profile,
plus a place screen that opens from any of them. Map, Landmarks, Itinerary
and Profile are redesigned on the real Miami places; trips, points, streak
and the "why you" lines are samples. Mapr is the live Mapr tab, unchanged
and outside the New UI styles, so chatting there works (and saves) like the
real tab. Nothing in the redesigned tabs is saved. Live app (owner, 2026-11-14, `src/styles/new-ui-live.css`):
Landmarks, Itinerary and Profile now use the New UI colors and type (white /
black page, Inter, black text, gold accent) on their real layouts and data,
and the header and emoji tab bar float as pills on every screen. The Map
keeps its exact look and Mapr keeps its own design. Then the New UI layouts
too, one PR each (owner, 2026-11-14, every feature kept): Landmarks (dense
rows, gold + to add, "..." for the rest, a row tap opens the place),
Itinerary (trip cards with photos, progress ring, Mapr line, numbered gold
stops) and Profile (city ring, Mapr streak line, plain rows). Shared parts
in `src/components/NewUI.jsx`. Not done: the screens past these tabs
(place page, Settings, Full Stats, Leaderboard, the Map's own sheet) still
have the older look. The
sources were App Store listing screenshots, not screens captured inside the
apps.

## Official Onboarding test (2026-11-11)

Test tab "Official Onboarding" (`OfficialOnboardingLab.jsx`, words and route
building in `officialOnboardingSteps.js`): the owner's 9-step Planner-first
flow, Test only, nothing saved. (The Planner and Game tutorials it was
compared with were removed 2026-12-07.) Not built for real yet: saving the category picks, the
city as the saved scope on every tab, the notes as Mapr context, the check-in,
the review prompt and sign-up. Decision: the "X people built a day like this
today" line shows a sample number (128) because the app counts no built days
yet. Step 4 is now "Categories you'd like to visit" (owner, 2026-11-12: a traveler in a
new city doesn't know the places to rate): every category the city has places for,
with the app's icons, prefilled from the step 3 picks; each pick is +10 on that kind
of place. It replaces rating 10 places, so these picks no longer produce real ratings
and don't unlock Mapr by the 10-ratings rule; steps 3 and 4 overlap, merge them if it
feels repetitive. `officialOnboardingPitches.js` (72 researched lines) now shows under
the route's first stop. The first intro screen uses the owner's new Mapr greeting.
Location asks for Always (owner, 2026-11-11, reversing "While Using only"): primer,
then iOS While Using, then iOS's Change to Always Allow right after.

## Review-count order in every sort (2026-11-11)

Owner: every Landmarks sort goes by Google review count. Counts cannot be
stored or batched, so only the first 50 places of each sort's order (per picked
category) are looked up (`reviewWindow` in `LandmarkSelection.jsx`) and reordered
(`reorderByReviews`, `src/lib/topRated.js`) inside their Checked in group;
the rest keep the sort's own order. Past place 50 nothing is sorted by
reviews until someone finds a cheaper source.

## Ratings lookups cut (2026-11-10)

Owner: lookups cost money. Landmarks tab looks up only the current and next
page (25 each) after a 500 ms pause (`LOOKUP_DELAY_MS`), rows never look
themselves up, search shows no ratings (open a place and its page loads
one), Popular looks up 50 places and is the default sort, the Map sheet's
Highest rated looks up 20, Tripadvisor is gone, and the per-account daily
cap (`ai-ratings` in `api/_lib/usageQuota.js`) is 800. Still open: Map
sheet and Landmarks tab both look up on the same visit if a user uses both.

## Profile small fixes (2026-11-09)

My Memories (Profile list) shows every memory at once (`ProfileMemories all`,
photos warmed ahead); Full Stats opens with check-ins, cities, streak and
rated tiles (`MyStatTiles.jsx`); a friend's full profile starts with points,
check-ins and cities tiles above the old rows (private profiles still show
only the header and a note). Full Stats and the friend page are not in the new
look yet (old serif title).

## Profile tab to the mockup (2026-11-09)

Profile is now a list (`src/screens/Profile.jsx`, `src/components/ProfileList.jsx`,
styles in `apple-live.css`, `body[data-apple='profile']`): header (initial
avatar, @name, "Landmark Hunter", gold-outlined Edit Profile that opens
Settings), the three numbers in a card (points for the saved leaderboard
period, check-ins, day streak), then rows that open their own screen through
`?view=` (memories, stats, today, ranks, leaderboard, friends), then Settings
and Sign Out. Every old section kept: Your Stats holds the tiles, rating
progress and Discovery card; Today's landmarks the streak card; Ranks the
rival line and your rank card; Leaderboard the podium and list; Friends the
invite and friends panels. `/leaderboard` opens the Leaderboard screen.
Not built: profile photo (the app stores none, so the avatar is your
initial), Notifications / Help / About rows from the mockup.

## Itinerary tab to the mockup (2026-11-09, PR waiting on the owner's preview)

Itinerary restyled in `apple-live.css` (`body[data-apple='itinerary']`): Inter,
white page, trip cards with a bold header, the first three places
(`placeSummary`), the time the stops take (typical visit minutes summed;
Mapr-found places count 45) and a chevron (`src/lib/itineraryCard.js`).
Group trip cards also show the date the trip was created. Solo trips store
no date, so their cards show none. Every section and button is kept. The
mockup image did not arrive. Inter weights 700 and 800 added to the font
link in `index.html`.

## Map tab to the mockup (2026-11-09)

Map restyled in the last block of `apple-live.css` (`body[data-apple='map']`):
Inter, white round controls and pill search in light mode (dark in dark
mode), gold chips, a white "Picked for you right now" card, and the radius
bubble and drawn area in gold (`MapExplore.jsx`). Pins and clusters stay
blue / green. The mockup image did not arrive; built from the written
description. The signed-in picks card was not seen with data.

## Landmarks mockup and gold selected states (2026-11-09)

Landmarks tab redesigned to the owner's mockup (Inter, big photo cards,
category circles with words, "Top Landmarks" gold pill; styles in the last
block of `apple-live.css`, `body[data-apple='landmarks']`). Gold replaces blue
for selected / active states app-wide: tokens `--gold`, `--gold-ink`,
`--gold-soft` and `--mapr-blue*` (now gold) in `theme.css`, plus blue hex and
rgba values in the CSS files (done by script, 58 blocks). Kept blue on
purpose: map pins and clusters, the Mapr tab's own screens (`.mui`,
`.chatlab`, `.mapr-home` re-pin `--mapr-blue` to the old blue), route/overlay
colors in JSX (`MapExplore`, `tripLegs`). The mockup image did not arrive, so
the gold (#C9971A) is my pick; change `--gold` in `theme.css` to match.
The Landmarks cards went back to the earlier rows (photo square on the left, "..." menu for save and share, Info / Directions / Check In under the text) at the owner's request; the category circles, gold pill and Inter heading stay. Default sort is still none (the mockup shows Top Landmarks filled; it only
fills once picked). Search is inline at the top of the tab, no longer a
floating pill.

## Light mode is white and black (2026-11-09)

Owner: no cream anywhere. The light theme's cream page and cards (`#f6efe0`,
`#fffaf0`, warm browns and the brass gold accent) are now white, neutral
grays, black text and blue (`theme.css` light block, `MaprHome.css` light
block, `apple-live.css` light tokens). Dark mode is unchanged. Cards sit on
the white page with hairline borders.

## Fonts and text only (2026-11-09)

The sage-and-green colors and shapes (PR #828) were taken back at the
owner's request: colors and shapes are the Mapr look again (blue accent,
near-black or cream). Kept: Archivo 900 titles, the date line
(`AppleSkin.jsx`), no emoji in screen titles, spaced uppercase stat labels.

## Cut Google lookups (2026-11-09)

Google's GetPlaceRequest per day (1,500) hit 87% in about 15 minutes of use.
Removed the three bulk spenders: the launch prefetch of 60 places per city
(`LandmarkRatingsPrefetch`, no longer rendered in `App.jsx`), the Landmarks
tab looking up a whole city on open (still on open, but 40 places, was 120)
and the page-ahead preload of 25 + 25 rows. Rows now look up their own
rating when they are within 1500 px of the screen, so ratings are there as
you scroll (owner: they must be ready while scrolling). To afford more,
raise GetPlaceRequest per day in Google Cloud (Places API New, Quotas).
Still open: photos (`usePlacePhoto`) spend GetPlace and Text Search for rows
with no stored image; watch the console after a day of use.

## Mapr's look on the four tabs, photos back in Landmarks rows (2026-11-09)

Owner: the Map, Landmarks, Itinerary and Profile tabs take Mapr's look
(near-black page with a blue glow, DM Serif Display titles, SF Pro body,
hairline white borders, #5b8cff; light mode keeps the app's cream with
blue #2f5fe0). Tokens: `body[data-apple]` in `apple-live.css`. Landmarks
rows show the place photo again (104 px rounded, tap for full size) and the
category buttons are plain emojis. The Mapr home's top-left title reads
"Landmark Hunters" (was "Mapr"); the Mapr chat header still says Mapr.
Pins stay blue and green. The Test tab's UI lab still has the older SF Pro
look.

## Apple Maps look on the live Map, Landmarks, Itinerary, Profile (2026-11-09)

The Test tab's Apple Maps UI is now live on the four tabs (branch
`claude/apple-maps-ui-redesign`, PR #819, merged 2026-11-09 as `66101e7`;
restore point: branch `before-ui-redesign` = `bacca06`; undo with
`git revert -m 1 66101e7`).
`App.jsx` sets `body[data-apple]` on `/`, `/landmarks`, `/itinerary`,
`/profile` only (`src/lib/appleRoutes.js`), and `src/styles/apple-live.css`
restyles the header, capsule tab bar, Map controls and picks card under that
flag. Landmarks, Itinerary and Profile sit in `AppleSkin.jsx` (the `.aps`
skin from `AppleScreens.css`). Mapr (`/mapr`) never gets the flag, so its
screen is unchanged; its tab bar is the old one while you are on Mapr.
Map pins are round building icons (blue, green when checked in, no photos).
Landmarks rows are Apple Maps list rows: circular category icon (no
thumbnail, so the list no longer looks up photos), "..." menu for save and
share.

Still open:
- 3D and Look Around buttons are not built: the map engine (Leaflet) has no
  tilt.
- Not seen in a browser with data (the sandbox has no Firebase): Profile,
  the signed-in "Picked for you right now" card, check-in states. Check them
  on the Vercel preview in dark and light.
- Test tab UI lab still exists with its own copy of the same look.

## Map opens at 5 mi (2026-11-08)

`useZoomRadius` keeps the Map's distance in memory only: 5 mi at every
launch, the choice kept while the app is open. The old saved
`lh-zoom-radius-miles` value is ignored.

## Ratings outage and lookup cuts (2026-11-08)

Ratings vanished on 2026-11-08: Google's GetPlaceRequest per day (1,000)
hit 100%, and the owner's account hit the app's own 1,500-a-day ratings
limit (`ai-ratings` in `api/_lib/usageQuota.js`, now 4,000). The owner
raised the Google quota. To spend fewer lookups: `landmarkRatings.js`
remembers real answers in memory for the session (shared by every
surface), the Map sheet's Highest rated checks 40 places (was 120), and the
launch preload checks 60 per city (was 120). Owner's budget: $500 a month.

## One distance for the Map and its sheet (2026-11-08)

The Map's radius menu (`useZoomRadius`) now sets the picks sheet's distance
too (`useMapPicks` mapDistance / onMapDistance, `sheetDistance`). The
sheet's Within chips and "Widen to" offer the menu's options and move the
map. Highest rated checks Google for up to 120 places, hand-picked first
(`moodCandidates`), so at 50 mi some imported places go unranked.

## Photos load in lists before you tap (2026-11-08)

Imported places in the Landmarks list now look up their Google photo as the
card nears the screen (`LandmarkThumb.jsx`, `usePlacePhoto.js` 400 px
margin, `placePhoto.js` 6 at once). Before, they waited until opened.

Still open:
- Watch the Places API daily caps (docs/photos.md): Text Search 100,
  GetPlace 300, photo media 1,000. A place with no stored place ID spends a
  Text Search on first view. Running the admin photo backfill for the
  imported regions stores the IDs ahead of time. Raise the caps in the
  Cloud console if photos stop loading.

## Highest rated = Google reviews; Landmarks tab shows at once (2026-11-08)

The Map sheet's "Highest rated" sort (`moodPlaces` in `src/lib/nearbyPicks.js`,
`MoodCarousel.jsx`) now ranks by Google's stars weighted by review count
(`topRated.js ratedScore`), looking up the closest 120 places' ratings; the
app's own ratings stand in only where Google has none. The Landmarks tab's
Top Landmarks no longer hides the list behind a skeleton while Google answers:
it shows the fallback order at once and reorders once. `useTopRatings.js`
keeps Google's answers in memory for the app session (never storage) and
`landmarkRatings.js` runs 24 lookups at once (was 12).

Update (2026-11-08, same day): the Landmarks tab opens with no sort picked
(A to Z), and `src/components/LandmarkRatingsPrefetch.jsx` looks up the
Map's city (else the GPS city) from 1.5 s after launch, so Popular is ready
when tapped. Tapping a category icon picks Popular. The sort is session
state now (`landmarks.sort`), no longer saved on the device.

Still open:
- Someone who taps Popular within a second or two of launch, or picks a
  city the Map never showed, can still see one reorder. A batch ratings
  endpoint (one request for 120 places) would close that.
- The meal row ("Time to eat"), Mapr chat's "Top rated" and the trip
  planner's rated sort still use the app's own ratings.

## Map: category bar, opened empty until 2026-12-30 (2026-11-07)

Update 2026-12-30 (owner): the Map now opens on Select All
(`MAP_CATEGORIES_DEFAULT` in `MapCategoryBar.jsx`). Only Select All is lit;
the category chips stay in their plain state with their names, so they read
as choices, and tapping one still narrows to it. The sheet prompt says
"Showing all categories. Tap one to see only that kind." The needs-pick
prompt, the three-time pulse and the loud callout show only after Select
All is cleared to nothing. The zoom does not start on clearing: it plays
only the next time the bar mounts with nothing chosen (once per install),
or on a map tap while a focused landmark waits for a pick.

Update 2026-11-09: the sheet opens at a "categories only" stop
(`PICKS_SHEET_H.peek`, 156px): the bar plus a prompt ("Choose Select All or a
category..."), Select All pulsing until something is chosen. Swipe up goes to
half the screen (the cap), down steps back. `PicksBottomSheet` `peek` /
`onPeekChange`; session state `map.picksPeek`.

Update 2026-11-08: signed in, the bar sits in the picks sheet above
"Discover popular landmarks" (MapPicksOverlay `topSlot`); the "Pick what
to see on the map" note is gone. Signed out, it stays over the map.

Superseded 2026-12-30 (the Map now opens on Select All): the Map opens with no pins; the bar at its top (`src/components/MapCategoryBar.jsx`)
picks Select All or category emojis. Session state (`map.categories`): kept
across tabs, reset at launch. Replaces the 🗂️ filter button and its
dropdown (`MapCategoryFilter.jsx`, deleted). The Test tab's Map UI lab is
unchanged.

## Landmarks tab: Neighborhoods subtab and grid cards (2026-11-06)

The Landmarks tab now opens on Landmarks | Neighborhoods subtabs. Landmark
cards sit two to a row (photo on top, every old field and button kept),
and "For Me" moved off the tab to the Test tab's Planner launch bubble
(`SHOW_FOR_ME_SORT` in `LandmarkSelection.jsx`, on the Planner launch list).
Neighborhoods: `src/screens/Neighborhoods.jsx`, logic in
`src/lib/neighborhoods.js`, data in `src/data/miamiNeighborhoods.json`
(built by `scripts/build-miami-neighborhoods.mjs`: owner's list and tiers,
Nominatim coordinates, Wikimedia Commons photos with credits).

Still open:
- Nearby and All areas open with no chip (all 47); tapping a lit chip
  turns it off (2026-11-06, the owner could only see 4).
- Ratings filled (2026-11-07) by the manual "Neighborhood data" workflow
  (`.github/workflows/neighborhood-data.yml`, repo secrets
  GEOAPIFY_API_KEY and CENSUS_API_KEY): Geoapify place counts inside the
  OpenStreetMap outline (`scripts/neighborhoods/outlines.json`, 26 of 47)
  or a 1 km circle, Census ACS median home value by tract, scored 0-5 on a
  log scale (`src/lib/neighborhoodScoring.js`). Still open: Safety (no
  crime source; FBI data is per police department only), Restaurants >
  Price, and home value missing for Edgewater, Wynwood, Overtown, Miami
  River District and North Beach (tract value suppressed). Known quirks:
  outlines (whole cities) and circles differ in size, so a big city like
  Kendall scores high on counts; Coral Way's culture score (35 places,
  mostly public art) looks high; Geoapify's coverage is thinner than
  Google's.
- Neighborhood price and safety (2026-11-09): Average Property Price averages
  the home-value score and a median-rent score (ACS B25064), each averaged
  over every census tract inside the outline or circle
  (`scripts/fetch-neighborhood-metrics.mjs`, TIGERweb tract points). Workflow
  run #7 filled all 47 (Overtown on rent alone). South Beach (1.3) scores
  above Little Havana (1.2) but still low next to Brickell (3.3) and Mid-Beach
  (2.6): the Census measures what residents pay (small older condos and
  rentals), not visitor cost. A visitor-cost measure (hotel rates, restaurant
  price levels) needs a citable source and is not built.
  Safety has no source. A research pass on 2026-11-09 checked 12 police
  departments (Miami, Miami Beach, Miami-Dade, Coral Gables, Hialeah, Doral,
  Aventura, Sunny Isles Beach, North Miami, Key Biscayne, Pinecrest,
  Homestead) and found no downloadable incident-level crime data with
  coordinates. City of Miami and Coral Gables hubs hold police zone
  boundaries only. CrimeMapping.com returned 0 records for Miami and
  Miami-Dade. Miami Beach PD has a Power BI monthly dashboard (aggregates by
  patrol area: South Beach, Mid-Beach, North Beach), with no download or API.
  Pinecrest was not checked (HTTP 403) and Miami-Dade's BI crime dashboard
  was not opened. Only agency-level totals exist (FBI Crime Data Explorer,
  FDLE UCR), which would give every neighborhood in a city the same score.
  The Safety row says "No crime data yet". Re-check these sources before
  building on them; they change. Do not use a third-party claim of a City of
  Miami incident feed at datahub-miamigis.opendata.arcgis.com: the hub search
  found none.
- Info is still empty on purpose. Tags (2026-11-09, completed 2026-11-10):
  filled from sourced evidence only, in `src/data/miamiNeighborhoods.json`
  (`tags`) with every URL in `scripts/neighborhoods/tag-sources.json`;
  `miamiNeighborhoods.tags.test.js` checks the five allowed strings and a URL
  per tag. Five research agents gathered claims; separate agents re-read each
  cited page and only claims a second reading confirmed are in. Left out on
  purpose: South Beach Art & Culture (the museum page never says South
  Beach), Mid-Beach Beaches, all South of Fifth tags (park and restaurant
  pages say "South Beach" or give only a street address), Miami Shores Family
  (only a department office address). Untagged: Flagami, Morningside,
  Shenandoah, Upper East Side, Miami River District, South of Fifth, Miami
  Gardens, Cutler Bay, Miami Shores, Miami Springs, Opa-locka, Sweetwater
  (no page that passed). Hidden Gems is Little Haiti and Allapattah, from the
  Greater Miami and Miami Beach CVB article of 2026-08-11. Re-check these
  sources before building on them; they change. Re-running the build script
  keeps filled fields.
- The owner's tier list named six places that were not in the first list;
  they were added: South of Fifth, Sunset Harbour (Miami Beach), Miami River
  District (City of Miami), South Miami, and Hallandale Beach (in Broward,
  under its own "Broward County" header). Tiers show as chips after Hidden
  Gems.
- No photo yet for Flagami, Morningside, Shenandoah, Sunset Harbour,
  Pinecrest, Cutler Bay, Miami Springs, Sweetwater and South Miami (their
  Wikipedia lead images were maps, seals, a school or another area, or
  none). They show the letter tile.
- Photos load from upload.wikimedia.org (as the landmark catalog does).
- The header's map icon is left out until the owner asks for it.
- The full visual overhaul of the rest of the app is a separate request.

## Test tab UI: Apple Maps look (2026-11-07)

The UI bubble (`UILab.jsx`, `AppleScreens.jsx`) was removed from the Test tab
on 2026-12-07, and `MapUILab.jsx` / `.css` and `AppleTopBar.jsx` were deleted
with it. `AppleUI.css` and `AppleScreens.css` stay (the live app loads them).

Map, Landmarks, Itinerary and Profile in the Test tab's UI bubble now use the
owner's Apple Maps prompts (SF Pro only, flat, `#0A84FF` active, `#30D158`
checked in, dark first, light through `[data-theme='light']`). Mapr's design
is untouched. Tokens, the shared top bar (`AppleTopBar.jsx`) and the floating
capsule tab bar (six tabs, Test last; Test leaves Full screen) are in
`AppleUI.css`. Landmarks, Itinerary and Profile are the real screens under
that top bar, reskinned by `AppleScreens.css` (no logic changed); Map is
`MapUILab` restyled: round status pins (blue not checked in, green checked
in), filter chips that choose which pins show, a card for a tapped pin, and
the location error strip.

Still open:
- 3D and Look Around (binoculars) buttons are not built: the map has no 3D or
  street-level view to wire them to.
- Pins for smaller places, your own pins and parking icons do not exist in
  this map yet, so none are drawn.
- Profile was not seen in a browser (signed-out harness shows the Firebase
  notice); check it with a signed-in account in dark and light.
- Landmark cards show "Rated / Rate" as the app's quick-rate button, kept as is.
- Move into the real tabs once the owner approves, and update `APP_HELP` then.

## Test tab: "UI" app redesign, iPhone first (2026-11-02)

Removed 2026-12-07: the "UI" bubble and `UILab.jsx` are gone (see above).

The owner is redesigning the app one screen at a time from their mockups,
built for the iPhone app first (the web shows the same screens at phone
width). The Test tab opens on the "UI" bubble (`src/screens/UILab.jsx`),
which has a sub-tab per app tab (Map, Landmarks, Mapr, Itinerary, Profile)
and a Full screen button. Every screen sits in a phone-height frame with
the floating tab bar at its bottom (owner, 2026-11-02), on the page as
well as in Full screen. Full screen hides the app's header and nav,
keeps clear of the Dynamic Island and home indicator, and has its own
floating tab bar (owner's pick: floating, not docked) plus an × to leave
(top center; on Map, on the map under the location pill).

Map is designed (`src/screens/MapUILab.jsx` + `.css`, owner mockup
2026-11-02): the real map (Esri satellite, landmark pins, your location)
with the mockup's floating parts over it: Landmark Hunters header with
your streak and points, where you are (`src/lib/useWhereAmI.js`, shared
with the app's WhereAmI row), search / add / layers, the picks distance
and locate buttons, and "Picked for you right now", which drags up to a
half or full sheet: category tiles (All, Restaurants, Cafés, Nightlife,
Outdoors, Culture), the Nearby list (Mapr picks first, then the rest in
Mapr's order), and Because you liked with Directions and the three
answers. Its data comes from `useMapPicks`, pulled out of the Map tab's
MapPicksOverlay so both use the same Mapr pipeline; it logs as test sets
and keeps its own remembered distance. Ratings shown are the app's own
community ratings, not Google's.

Mapr shipped (2026-11-02): the Mapr tab always opens on the design
(`src/components/MaprHome.jsx` + `.css`), even with a chat open; asking
from it starts a new chat on the same tab, recent chats sit right under
the ask bar, and the orb shows the Mapr Score (`src/lib/useMaprScore.js`,
shared with the Taste Profile card), opening that card on tap. In a chat,
the header orb goes back to the home. The city pill sets Mapr's regions ("Any city" for
none). Recent chats show only with real chats. The planner (when opened
from Itinerary) sits under the design. The Test
tab's Mapr slot now links to the live tab. Landmarks, Itinerary and
Profile show "Not designed yet" until the owner sends those mockups.

Haptics shipped (2026-12-15, `src/lib/haptics.js`): one click listener
gives a light tap on buttons, tabs, rows and switches in the iOS app, and a
check-in or saved rating gives a success buzz; Settings has a Haptics
switch (iOS app only). Still open: Map
is still Test-tab only; once the owner approves a screen, move it into the
real tab (and update `APP_HELP`).

## Security audit follow-ups (2026-10-30)

20-point audit done: `docs/security-audit-2026-10-30.md`. Owner first:
delete the service-account key `8bc84a2c…` in Google Cloud (it is in the
public repo's history) and turn on GitHub secret scanning. Still open:
reports from unverified throwaway accounts, missing key lists on several
collections, `custom_landmarks` public list, friends-only group invites.

## Rate limits, daily quotas, App Check (2026-10-30, needs owner steps)

Built: shared daily quotas per account and across everyone on every AI and
Google route, signed-out Google calls counted per IP with lower limits, and
App Check (reCAPTCHA Enterprise) wired on web and server, off by default.
Details and the owner's steps: `docs/rate-limits.md`. Still open: set the
Anthropic spend limit and Google budget, the `usage_quota` TTL policy, turn
App Check on in monitor mode, and add App Attest to the iOS app before
`APP_CHECK_MODE=enforce`. Firebase App Check below (Phase 0) is this item.

## Test tab: "Planner launch" list (2026-11-02)

The owner wants one list of everything turned off. The Test tab's
"Planner launch" bubble (`src/screens/PlannerLab.jsx`, entries in
`src/screens/plannerList.js`) lists the 11 switches found in the git
history and code: badges, time saved card, Discoverer and Follows, Add a
Landmark (Landmarks tab and Map), Miami user-added places, hidden
categories, the Taste Profile change box, no points near home, GPS
required to check in, Tripadvisor ratings; plus Travel Picks (removed, not
a switch). Next to go on it, when the owner says so: Mapr Score ("not part
of the game"). New switches go on the list in the same PR (CLAUDE.md).

## Test tab: "Game tutorial" (2026-11-02)

Removed 2026-12-07: the "Game tutorial" bubble and `GameTutorialLab.jsx`
are gone. `ExplainerImagesLab.jsx`, `SignupTutorialLab.jsx` and
`FirstRunLab.jsx` stay.

The Test tab's onboarding tutorials are now just Planner tutorial and Game
tutorial (owner, 2026-11-02): the Tutorial and Tutorial 2 bubbles are gone.
Their step pieces stay (SignupTutorialLab.jsx, FirstRunLab.jsx's exported
steps) because both tutorials are built from them; FirstRunLab's own flow
is no longer shown anywhere.

The owner wants onboarding for the game only for now: Hello, Sign up,
Verify email (Tutorial), the 5 images intro, First check-in (Tutorial 2's
distance check), Your tabs, Done (Tutorial), with Mapr explaining every
step. It lives in the Test tab's "Game tutorial" bubble
(`src/screens/GameTutorialLab.jsx`). The "5 images" bubble was removed
(owner, 2026-11-02); the intro now only shows as this tutorial's step. Mapr has a line for each of the five
intro screens (`SAY.images` in `signupTutorialSteps.js`);
`ExplainerImagesLab` takes `onDone` / `onSlide` so it can be a step.
The 5 images show New York's Statue of Liberty, Central Park and Times
Square (owner, 2026-11-03; `src/lib/introPlaces.js`), each with its Google
photo (credited) or its catalog photo; Play uses the owner's Times Square photo.
Remember (owner, 2026-11-05) is one full-width landscape row per place: the
owner's friends selfies for the Statue of Liberty
(`public/intro/nyc-statue-friends.jpg`), Central Park
(`public/intro/nyc-central-park-friends.jpg`) and Times Square. The first two
are cropped 1.6 to 1, so their rows are taller than Times Square's.
Nothing is saved. Still open: not the real signup flow yet.

## Test tab: "Planner tutorial" (2026-11-02, was "Ultimate tutorial")

Removed 2026-12-07: the "Planner tutorial" bubble and
`UltimateTutorialLab.jsx` are gone. Its "Your tabs" tests moved to
`SignupTutorialLab.test.jsx`.

The owner combined Tutorial (T1) and Tutorial 2 (T2) into one onboarding
in this order, with Mapr explaining every step: Hello T1, Sign up T1,
Verify email T1, Swipe practice T1, Cards T1, Taste pick T2, Anything
else T1, First check-in T2, Progress T2, Location T2, Your tabs T2, Done
T1. It lives in the Test tab's "Ultimate tutorial" bubble
(`src/screens/UltimateTutorialLab.jsx`), built from the real pieces of
both tutorials. The T2 steps had no Mapr, so they got new lines
(`SAY.taste`, `SAY.checkinNear`, `SAY.progress` in
`signupTutorialSteps.js`). Taste pick and First check-in have "Skip for
now". Progress counts the account's ratings plus the cards answered love
or nope. Nothing is saved. Still open: it is not the real signup flow
yet; wire it in once the owner approves it.

## Test tab: "5 images" intro (2026-10-28)

The owner drew five intro screens (Discover, Arrive prepared, Plan less,
Play, Remember) for onboarding. They live as live, tappable screens (`src/screens/ExplainerImagesLab.jsx`), now shown
only as the Game tutorial's 5 images step (the "5 images" bubble was
removed 2026-11-02; the Game tutorial was removed 2026-12-07, so it isn't
shown anywhere now), using
Philly landmarks and their own photos and facts. Still open: the intro is
not in the real signup flow yet; wire it in once the owner approves it.
The Play screen's Check in asks for your location (2026-10-28): within 100 m
of a landmark it says you are there and shows the discovered toast;
otherwise it names the closest landmark and how far it is, plus the next two.

## Miami cut to the owner's top 100 (2026-10-27), undone (2026-11-07)

Owner, 2026-11-07: every place the cut removed is back. 89 hand-picked
entries were appended to `landmarks.miami.js`, `landmarks.coralgables.js` and
`landmarks.keybiscayne.js` (179 now; the 21 top-100 additions kept), the 882
imported places are back in Miami's packs (pre-cut packs unioned with the
current ones, current version winning), mall store lists restored (Lincoln
Center and Ultramont Mall back on RESEARCH_PENDING), Miami user-added places
shown again (`CLOSED_TO_CUSTOM` empty, off the Planner launch list), and
the Alhambra Water Tower bonus pays again. The notes below are history.


The owner gave an evidence-based ranking of Miami's top 100 landmarks and
asked for every other Miami place to go, imported places included. Miami
now has exactly 100: 90 hand-picked entries in `landmarks.miami.js`,
`landmarks.coralgables.js` and `landmarks.keybiscayne.js` (21 new ones,
each with its rank in a comment, pinned by Nominatim at the researched
address) and 10 imported places left in `public/places/miami/` (the Black
Police Precinct Museum, Fillmore, Colony Theatre, Books & Books Coral Gables,
The Kampong, Miami Beach Botanical Garden, Margaret Pace Park, David T.
Kennedy Park, Alice Wainwright Park, The Underline). `landmarks.test.js`
fails if the count drifts. Aventura Mall and Bal Harbour Shops came with
store lists (`research/malls/stores-miami-top100.json`). Still open:
- Malls last (owner, 2026-11-04): Miami malls (Dolphin Mall, Aventura Mall,
  Bal Harbour Shops, Brickell City Centre, ...) sort below every other place
  on every Mapr surface and the Top Landmarks sort, through
  `src/lib/maprRank/mallsLast.js`. Other regions are untouched; add a region
  id to `MALLS_LAST_REGIONS` to extend it.
- Top Landmarks (owner, 2026-11-06) orders by the number of Google reviews,
  most first; Google's stars only break a tie (`topLandmarksOrder` in
  `src/lib/topRated.js`). The hand-typed 0-10 `popularity` score no longer
  orders it (owner: "we should not be using that"; it had no source and tied
  13 Miami places at 7, which then sorted A to Z). The Landmarks tab looks up
  Google for up to 120 places before showing the list
  (`src/lib/useTopRatings.js`; nothing is stored, per Google's terms), which
  covers all of Miami. Still open (owner: Miami first, the rest later):
  Philadelphia, SF and other big lists rank only their first 120 places
  (hand-picked first) and the rest follow by name; All Cities likewise. The
  Map sheet's Top landmarks button orders by the app's own ratings, then
  distance (no popularity, no Google). `popularity` still nudges For Me
  ties, Mapr's demand order (`tagScores.js`) and the signed-out list; ask
  before removing it there too. The ratings endpoint limit went from 150 to
  300 lookups per user per 10 minutes.
- Restaurants and malls (owner, 2026-11-05) are out of Top Landmarks: the
  Landmarks tab has a "Restaurants" tab and a "Malls" tab side by side under the list (2026-11-05)
  that open them, and the Map sheet's Top landmarks button leaves them to its moods.
  `isRestaurantOrMall` in `src/lib/topRated.js`. Versailles and Joe's Stone
  Crab count as restaurants. Applies in every region.
- Friend full profile (owner, 2026-11-06): `screens/FriendProfile.jsx` at
  `/friend/:uid`, opened from "See full profile" in the restyled friend popup
  (`components/FriendStatsModal.jsx`). Points come from `leaderboard_entries`
  for the period the leaderboard tabs are on, the same as the Friends board.
  `api/friend-profile.js` returns the friend's solo streak (count and days
  only; the rules don't let a friend read `streaks/{uid}`) and removes both
  friend edges on Remove friend (a phone can delete only its own half).
  Open: a private profile is the default, so most friends show only the
  header until they go public; the popup still shows all-time points
  (check-ins + bonus) while the full profile shows the leaderboard period's.
- Text selection is off app-wide (owner, 2026-11-05, TestFlight: holding a
  landmark selected text like Safari). `ux-3.css` sets `user-select: none`
  and no touch callout on the page; inputs, textareas and `.selectable`
  still select. Wrap anything people should be able to copy in `.selectable`.
- The Landmarks list is paged again (owner, 2026-11-05, reversing the one
  windowed page of #793): 25 landmarks a page with Previous / Page N of M /
  Next (`LandmarkSelection.jsx`). Each page's Google ratings load up front and
  the next page's load behind them (`src/lib/usePageRatings.js`: batches of 6,
  stops when the page changes; answers live in memory for the current and next
  page only, because Google's terms forbid caching). Cost note: a page view can
  make up to 50 rating calls (25 now, 25 for the next page), against the
  1,500-a-day per-account limit (`ai-ratings` in `api/_lib/usageQuota.js`), and
  every call bills Google. Back from a landmark returns to the page you left.
  Top Landmarks no longer waits for Google before showing the list.
- The Landmarks tab's bottom bar (owner, 2026-11-05) only shows once a landmark
  is picked. It says "Plan your game (N) →" (was "Build Itinerary") and lists the
  picked places on its right, each with a trash button (`plan-bar` in
  `LandmarkSelection.jsx` and `ux-3.css`).
- The rank lives only in comments; "Top Landmarks" still sorts by Google
  rating. Sorting Miami by the owner's rank needs a `rank` field and a
  sort change.
- The Alhambra Water Tower (1,000-point first-landmark bonus) is off the
  map. Its `SPECIAL_PLACES` entry stays, so re-adding the tower brings the
  bonus back.
- `scripts/osm-import/build-packs.mjs` rebuilds from `data/miami/staged.json`
  when that file exists locally, which would bring the old Miami imports
  back. Rebuild Miami only from the current packs.
- Check-ins and ratings at removed places stay in Firestore.
- Places people added in Miami (29 `custom_landmarks` docs on 2026-10-27,
  mostly restaurants) are hidden by `CLOSED_TO_CUSTOM` in
  `src/lib/customLandmarks.js`, not deleted. A new Miami submission saves
  but never shows; Add a Landmark doesn't warn about that yet.

## Test tab: Tutorial = sign-up + onboarding combined (2026-10-21)

The owner merged onboarding and the tutorial into one Mapr-led flow, the
Test tab's "Tutorial" bubble (screens/OnboardingLab.jsx): hello, sign up,
verify email, swipe practice (swipe right, swipe left, tap the card, tap a
button; Mapr says what each means), the 39 cards ("a minute max"), anything
else, your places, first check-in, Always location, your tabs, done. All of
Mapr's words and the step order are in screens/signupTutorialSteps.js.
Admin-only sandbox; the real flow (screens/Onboarding.jsx) is unchanged.
Next: the owner edits the text, then the combined flow replaces the real
new-account onboarding (APP_HELP's Onboarding entry changes with it).

Tutorial 2 (2026-10-21): the owner's "First-Run Tutorial Build Guide"
(PDF), built as a Test tab sandbox in screens/FirstRunLab.jsx. State is one
pure reducer in src/lib/firstRun.js (unit tested), the words are in
screens/firstRunCopy.js. The owner put onboarding around the guide's steps
(2026-10-21), so it runs in order with Tutorial 1's step buttons: sign up,
verify email, welcome, taste, swipe, check-in, progress, location, your
tabs, done (ORDER in firstRun.js; sign-up and verify can't be skipped;
"anything else" and "your places" were dropped). Cards have Interested,
Not sure and Not for me; the rating adds "Haven't been here". The Map stop
in "Your tabs" is usable (tap a pin) and can't navigate out of the tutorial. Built: welcome sheet over the live Map, taste chips,
3 swipe cards (Interested / Not for me, hint on card one), one rating on the
first Interested, check-in with a distance pill (30 m, feet), progress ring
toward PROGRESS_GOAL (10; the guide says test 10 vs 15), sign-up prompt from
its three triggers, Skip and Skip all on every step, progress kept per
account on the device, analytics events shown on screen. Tests: T2-T8,
T9/T10 (storage), T15, T16.
Not built, since they change the live app or need a decision:
- The guide assumes guests can check in and rate before signing up. The app
  needs an account for both (CheckInButton, LandmarkDetail). Needs the
  owner's call: add a guest mode, or ask for sign-up before check-in.
- No analytics pipeline exists; events only show in the sandbox. Needs a
  choice of where they go (e.g. a Firestore collection, Firebase Analytics).
- "Continue with Apple" is in the guide; the app has no Apple sign-in.
- Rating labels: the guide says "It was okay" / "Not for me"; the app says
  "Ok" / "Not for me" (the third tier was renamed from "I didn't like it" to
  "Not for me", owner, 2026-11-17, matching the guide). Tutorial 2 uses the
  guide's words for the first one ("It was okay" vs. the app's "Ok").
- Empty states on the five tabs, pull hints (once per account, max 3 per
  session), Profile "Show me around" checklist and "Tips", Firestore sync of
  first-run state, T1/T11/T12-T14 (device, offline, contrast checks).

Itinerary tutorial (2026-10-21; removed 2026-12-07, along with
ItineraryTutorialLab.jsx and itineraryTutorialSteps.js): was a Test tab sub-tab. A
first-visit sheet over the real Itinerary tab asks "Want to learn how to
make an itinerary?" (Show me / Skip), then 6 steps: start a trip (Use Mapr
or Create New Trip), add places (bookmark, or ask Mapr), order stops (Edit
List), go (Start Trip, Share), plan with friends (Add a friend, live
location), Past. Not wired into the real Itinerary tab yet: it would need a
"seen" flag per account so it shows only the first time.

Agreed with the owner for when the Tutorial goes live (not built yet):
- "View Tutorial" button in Settings, in the bottom card, right under
  "Report a Bug". Tapping it asks which kind of run:
  1. "Update my preferences": the swipe cards, notes and places save for
     real and replace the earlier card answers (check-in ratings stay).
  2. "Just review the app": nothing is saved; a refresher on swiping and
     the tabs.
  Both skip sign-up and verify email (already signed in).
- Demo account (the owner made it; email to come): it shows the Tutorial
  at sign-in for testers, and its sign-in run saves for real. Waiting on
  the email and whether testers share one phone (then it shows on each
  app open, since the app keeps people signed in).
- Update APP_HELP in the same PR so Mapr knows where "View Tutorial" is.

## Mapr chat fact guard, live hours, best order (2026-10-13)

Shipped: Mapr chat can't show a distance, travel time, hours, price or
rating that no lookup backed in that reply (`api/_lib/factGuard.js`). New
tools: `place_hours` (Google Places live hours) and `best_order` (Route
Matrix, fastest order for 2-7 stops). Proof: the chat simulation in
`mapr-synthetic-trainer/chat-facts/` (results in
`mapr-synthetic-trainer/CHAT-FACTS-RESULTS.md`; 300 travelers run in every
test run). Still open:
- The simulation's AI is a stand-in. A live run against the real model
  needs the owner to set a dollar budget (each chat call costs money).
- `place_hours` reads `currentOpeningHours`, a Places API (New) field
  billed at a higher tier than name and location. Watch the Places bill;
  the kill switch is removing the field (Mapr then falls back to web
  search for hours).
- Hours found through web search are trusted, not checked number by number.
- The guard can't tell which place a vague closeness phrase ("a short
  walk") refers to; it keeps one only when a checked route is under 15
  minutes or a mile.

## App simulation: suggestions not built (2026-10-14)

`scripts/app-sim/` runs thousands of simulated users against the
emulators; `docs/app-sim-results.md` has how to run it, the 12 bugs it
found (all fixed) and 14 suggested features and UI changes, not built, in
priority order. Next: the owner picks which suggestions to build. Rerun
the sim (`--emulator-batch 250`) after any big UI change; the Firestore
emulator needs a restart about every 400 sessions or it slows to a crawl.

## Solo streak daily cards: city, variety, warnings (2026-10-13)

Fixed: the 3 daily cards follow the city you are in (the streak's city
moves before the first card is rated that day), skip places you answered on
earlier days (sharedDeck.js avoidIds, from src/lib/soloDeckHistory.js), and
always deal 3. Red streak warnings (header flame, Profile line) show only in
the last 5 hours, like the banner and notification already did. Still open:
the owner said the Streaks page "shuts down the app" and signs them out. No
repro yet (the page renders fine in tests with Miami's places loaded); the
carousel under the cards now has its own error boundary. The app
simulation (2026-10-14) opened Streaks in 415 sessions and never hit an
error screen there while online, so it likely needs the iOS app or real
data. Next step: a screenshot of the "Something went wrong" details, or
the device console.

## Google map online, Esri offline (2026-10-13, needs the owner's key)

The Map tab shows Google's satellite map with labels (Map Tiles API) while
online and keeps the Esri/Carto map and offline download when offline, with
no key set, or when Google tiles fail. Map popups show the Google rating
only on Google's map (Places terms). Nothing changes until the owner
enables the Map Tiles API, makes a browser key restricted to it and the
site's referrers, sets a daily tile quota, and adds
`VITE_GOOGLE_MAP_TILES_KEY` in Vercel. Details: `docs/google-map.md`.

## Google and Tripadvisor ratings on landmarks (2026-10-13, needs owner steps)

Update 2026-10-14: user-added landmarks get Google ratings too, matched
the first time anyone views them (docs/ratings.md, "User-added landmarks").

Update 2026-10-13 (evening): the 735 close calls were checked by hand: 631
accepted, 104 left in review.json (a different place, a chain branch too far
away, or a part of a bigger site). The 436 no-matches were searched again by
"name, city": 164 matched, 235 still have nothing (left in no-match.json),
and 37 were not searched because the daily SearchText cap (400) ran out
(scripts/rating-sources/not-retried.json; rerun them after the quota resets).
3,122 of 3,498 places now have a Google ID. Places without a Google rating
say "No ratings available" (api/landmark-ratings.js googleNoRating).

Earlier 2026-10-13: Google matching ran for all 3,498 places: 2,327 matched
(src/data/ratingSourceIds.json), 735 close calls in
scripts/rating-sources/review.json, 436 with nothing near in no-match.json.
Owner to-dos: set Places quotas back (SearchTextRequest 400,
SearchNearbyRequest 100, GetPlaceRequest 1000), add a budget alert, and
regenerate the Places key (it appeared in a screenshot) and update Vercel.

Built in PR "Landmark ratings" (not merged, per the owner): `docs/ratings.md`.
Cards and landmark pages show Google and Tripadvisor ratings through
`api/landmark-ratings.js`; a Landmark Hunters row is built behind
`RATINGS_FLAGS.landmarkHunters` (off). Nothing shows until the owner:
adds `TRIPADVISOR_API_KEY` (Terra) in Vercel, runs
`scripts/match-rating-sources.mjs` (this cloud session had no keys; the
Terra nearby parameter names are unconfirmed), reviews
`scripts/rating-sources/review.json`, adds the Tripadvisor IDs to the Terra
allowlist, and drops Tripadvisor's logo into `public/brand/`. No ratings are
cached anywhere, because Google and Tripadvisor terms allow storing only
their IDs. Yelp was asked for and not built: Yelp's API terms 5(c) forbid
its ratings beside other user content. Watch billing after launch;
`RATINGS_FLAGS.cardLine` turns off the per-card calls.

## Discovery network plan v2 (in progress)

`docs/discovery-network-plan.md` (v2, 2026-10-10) turns Mapr from ranking
places into matching people: verified presence, tips, follows and taste
neighbors, community picks on every Mapr surface, local reputation, alerts,
then a feed in dense cities. v2 adds a per-city ramp (Mapr only until a city
has 100 active users and 150 live tips), a 0.3 neighbor-score floor, a radius
and accuracy table by place type, a reputation cap of 15 per person, and moves
check-in read limits before Phase 2. Order of work: prerequisites (rules tests
in CI, scan question 7, check-in and points parts of question 14), then
Phase 0. Update this item as each step ships.

Progress: the `rules` CI job runs `scripts/rules-test.mjs` in the Firebase
emulator on every PR (`npm run test:rules`), and the rules deploy workflow
runs it again before it deploys. `isAdmin()` in both rules files now needs a
verified email (scan question 7); Google sign-in is always verified. Check-in
points pay once per account: a paying check-in must create
`checkin_payouts/{uid}` in the same write, and a leaderboard entry rises only
by a payout made in the same write (the paying check-in it names in
`lastCheckinId`, or a matching bonusPoints rise). App builds from before this
change fail any check-in that pays points; install a fresh iOS build. Left
open from question 14: one payout can still be copied into other weeks' and
years' entries (at most once per entry), and `region_stats` bumps.

Phase 0 (verified presence) shipped: `api/verify-checkin.js` checks a fresh
GPS fix after each check-in against the place (`src/lib/presence.js`: radius
and accuracy by place type, 10-minute check-in age, 2-minute fix age, 900
km/h travel limit) and writes `presence`; the rules forbid clients from
writing it or `verification: 'verified'`. The fix goes to server-only
`checkins/{id}/proof/main`, the last verified fix to `presence_state/{uid}`.
"✓ Verified visit" shows on the check-in screen and in the check-in list.
The nightly job writes `presence_metrics/{date}`; the dashboard's App metrics
page shows the rate (goal 80%). Next: a week on real phones to tune the
radius table (the type table replaces each place's own
`checkInRadiusMeters` for verification; big museums like the Philadelphia
Museum of Art, 500 m today, may need their own number), then Phase 1. Left
open in Phase 0: the Android mock-location flag (needs a native plugin
change; the server already rejects `mocked: true`), Firebase App Check, an
offline retry queue (an offline check-in stays unverified), and proof docs
left behind when an account is deleted.

Phase 1 (tips) in progress, owner asked 2026-10-13 to build Phases 1 to 6
without the week of phone tuning or the 50-tip checkpoint. Shipped so far:
the rules. `tips/{uid}_{landmarkId}` (one tip per person per place) is
written only by the server. Clients read only their own tips (and the
admin any): everyone else's come from `api/tips.js`, which hides blocks
both ways and sends no report count, exact post time or held reasons
(stricter than the plan's read rule). Reports go through the server too, stricter than the
plan's "add your own uid to the report list". `tip_reactions` are owner
reads, server writes; `tip_views` server-only. `recommendation_log` takes
the `'landmark-page'` surface. Storage `tip_photos/{uid}/` takes the owner's
images under 5 MB. `firestore.indexes.json` is new and deploys last in the
rules workflow (the service account may need the Cloud Datastore Index
Admin role). Endpoints shipped: `api/post-tip.js` (share, delete your own,
`delete-mine` on account deletion, which `accountDeletion.js` calls) and
`api/tips.js` (a place's live tips with blocks hidden both ways, helpful
and saved, reports; marking and reporting need a verified email, like
posting; reading doesn't; superseded 2026-12-09: all of these now need a
non-guest account instead). Each tip is recorded as seen when it reaches the
screen (`seen`, verified accounts only): a `tip_views` doc and one
`recommendation_log` impression row (surface `landmark-page`, the newly
seen `tipIds`), both written by the server under one rule. Reporters
live in server-only `tip_reports/{tipId}_{gen}_{uid}` (no rule
matches it, so clients are denied), never on the tip. The 10-an-hour count
lives in server-only `tip_post_log/{uid}`, so deleting doesn't reset it;
`tip_photo_claims/` keeps one photo to one tip, and the photo must already
be uploaded. Each post of a tip has its own `gen`; marks, reports and views
carry it, so leftovers from an earlier post at the same id never count. A
tip hidden by reports that its author deletes is withdrawn (status `withdrawn`): hidden
from everyone, kept with its reports for the owner's review, and no new tip
there until the owner clears it. An unreported one (live, or held by the
filter) is deleted. Tip photos can't be overwritten in Storage, so a
reviewed tip's photo can't be swapped, and one photo can sit on one tip
only; account deletion retires each tip as a
delete would (a removed or reported tip stays hidden, with its text and
photo, for the owner's review; the owner deletes it from the Content
page), clears the rest of `tip_photos/{uid}/`, and keeps the person's
reports and post log, so `delete-mine` on a live account can't lift a
moderation lock or reset a limit. `discard-photo` removes an upload whose
tip never posted (clients can't delete tip photos). Tips keep only
the visit month, in the place's time zone, and not the check-in id (the tip
doc is readable by anyone who sees the tip). If `delete-mine`
fails twice, account deletion stops before wiping anything and says so
(unless the account provably has no tips or marks).  The word filter
(`src/lib/tipFilter.js`) holds a tip instead of refusing it. `tip_views` feed the Phase 4 "went" count. Photos on tips need
`VITE_FIREBASE_STORAGE_BUCKET` in the server's environment too (Vercel
gives functions every project variable); without it every photo is
refused.
UI shipped: the check-in screen offers "Share a tip for others?" after a
verified visit (`components/tips/TipComposer.jsx`), and landmark pages show
"From people who went" under the facts (`components/tips/TipsSection.jsx`)
with Helpful, Save, Report (with a reason) and Block, your own tip's
status, and "Share a tip for others" for 30 days after a verified visit.
`statsData.js` keeps the `landmark-page` rows out of every Mapr metric
(`tipImpressions`). A tip you reported stays hidden for you. Open choice:
impressions sit in `recommendation_log` as the plan says, so they count
toward its 100,000-row nightly read cap; move them to their own
collection if that cap gets close. Photos the browser can't convert
(HEIC on most desktops) are refused rather than posted broken. Legal explains tips and how to
report one; APP_HELP describes tips. The dashboard's Content page
(admin-dashboard, Content) lists held, reported and withdrawn tips with
the filter's reasons and the report reasons (never who reported); Approve,
Remove and Delete go through `api/admin-jobs.js` (`tips-queue`,
`tip-moderate`, `api/_lib/tipModeration.js`). Approving resets the report
count (resolved reports stay as the record). The nightly job writes
`tip_metrics/{date}` (tips by state, posted, impressions, people with a
live tip in 30 days, live tips per region) and sweeps marks and views
whose tip is gone or reposted (`sweepTipOrphans`: reads the tips at sweep
time, skips the last hour, walks 2,000 docs a night from a cursor in
server-only `tip_sweep_state`). A decision applies only to the post the
owner saw (its `gen`); Remove and Delete ask first. The reported queue
uses a new `tips (status, reportCount)` index. Phase 1 is complete; the 50-tip checkpoint is
skipped at the owner's request.

Phase 2 (follows and taste neighbors), part 1 shipped: check-in read
limits. A check-in reads only for its owner, their friends, anyone when
the owner's profile is public, never across a block either way, and the
verified admin; list queries must pin `userId`. Cross-owner reads were moved: the regional leaderboard is
added up by `api/regional-leaderboard.js` (names and points only, and only
people the viewer may see who have points), the "Tag Team" badge queries
each friend's check-ins, and `region_stats` is server-written only: the
nightly job recounts every region from the check-ins (a client bump could
not be tied to a real visit, so one account could inflate a count without
limit). Public leaderboard entries no longer carry `lastCheckinId`: a rise
is proven by the owner-only `checkin_payouts/{uid}` doc made in the same
write. Builds from before still send `lastCheckinId` (allowed, proves
nothing), and the nightly job (`api/_lib/checkinUpkeep.js`) scrubs it. New
check-ins can't carry `distanceMeters` / `gpsAccuracyMeters` any more
(pre-Phase-0 builds fail to check in: install a fresh build), `presence`
no longer holds distance or accuracy (version 2), and the nightly job
scrubs both from old check-ins, 400 a night. "Not verified" never says
how far. `users` profiles can't change server-kept fields
(`followerCount`, `followingCount`, `reputation`, `founding`, `levels`,
`serverBadges`, `tipCount`).

Phase 2, part 2 shipped: follows. `follows/{follower}_{followee}`, one-way,
public profiles only, written only by `api/follow.js` (verified email, superseded 2026-12-09 by
not-a-guest; 60
new follows an hour in `follow_log/{uid}`), which also keeps
`followerCount` / `followingCount` on `users/`. Reads: the follows you made
or got, never a list of someone else's followers (the plan had any
signed-in reader). A block calls the server to remove follows both ways;
account deletion removes yours (best effort). Nightly (`followUpkeep`):
follows across a block or from a deleted account go, and every count is
reset from the follows (skipped past 20,000 follows; page it then). UI:
Follow / Following with the follower count on a tip author's name, the
leaderboard name card and a friend's stats popup; Profile → Follows. The
dashboard's new Network page (`network_metrics/{date}`) shows follows and
the launch area's share of active people following a discoverer (Phase 2
is done at 60%).

Phase 2, part 3 shipped: taste neighbors. `src/lib/maprRank/neighbors.js`
holds steps 1 to 4 (taste vector, shrunk cosine, rating agreement, 0.6 /
0.4 neighbor score, 0.3 floor, High at 0.6) with unit tests. The nightly
job (`api/_lib/neighborsJob.js`) writes each active user's top 50 among
people with a live tip, overall and per city, to `mapr_neighbors/{uid}`
(owner read and delete, server write), skips blocked pairs, and deletes
docs of people no longer active. Both Mapr loaders (`modelStore.js` on the
phone, `maprServerModels.js` for chat) now load `neighbors`; nothing scores
with it until Phase 3. Profiles show "Taste match: High / Some" next to the
follower count, never a number. The doc holds scores, which its owner
could read with dev tools, so rating agreement (step 3) only uses a
finder's ratings where the reader could already read them (public profile,
or friends); otherwise the score is taste alone (a security review showed
fake accounts could otherwise work out a private person's ratings). The Network dashboard page shows how many active people have a
neighbor. Phase 2 is complete.

Phase 3 shipped: community picks. `src/lib/maprRank/community.js` holds
steps 5 to 7 (finder weight, place weight with +0.1 per extra finder and
the 2.0 cap, freshness, ramp, community weight) and the density gate, with
unit tests. Nightly `api/_lib/communityDensity.js` writes
`community_density/{philly,villanova}` (the launch area counted as one:
active people, live tips, places, recent discoverers, median nearby finds,
ramp, gate streak); server and dashboard only. `api/_lib/communityServer.js`
computes each viewer's per-place lift and finder; the phone gets it from
`api/community.js` through `loadMaprModels`, Mapr chat through
`loadServerModels`, and `scorePicks` multiplies it in (feature
`communityPicks`, at 100%). Surfaces: Map sheet picks and every row (reason
line names the finder), new "Found by people like you" row (3 or more),
Travel Picks, trip planner ("Something new" gets one community find),
Places tab For Me plus a "Found by people" chip, Mapr chat (FOUND BY lines
and quoted tips; the misleading "similar taste" wording fixed), landmark
page tips sorted by finder weight. `api/mapr-picks.js` deleted (no caller).
Deviations: freshness scales the lift only, not the whole score; density
numbers are not readable by app users. The Network dashboard shows the
density numbers and community vs Mapr-only skip and visit rates over 30
days (Phase 3 is done when community picks match at least as well).

Phase 4 shipped (part): influence events and local reputation.
`src/lib/reputation.js` holds steps 8 and 9 (event weights, 15 per person,
180-day half-life, trust 1.0 / 0.5 friends / 0.3, levels with minimum
people and Insider's top 5%) with unit tests. Nightly
`api/_lib/reputationJob.js` builds `influence_events` (server only) from
marks, views, verified check-ins and ratings, writes `reputation_scores`
(server only) and `reputation/{uid}` (levels and badges, signed-in read),
and keeps the first 25 Locals per launch city in `community_founding`.
Reputation feeds finder weight (1 + 0.5 x score / 250), and Trusted or
Insider finders reach everyone ("Trusted in Philadelphia" on their cards).
Profile → Discoverer shows levels, badges and the "Trusted in {city}"
board (`api/reputation-board.js`, names and levels only); profiles show
a person's best level. The Network dashboard shows events, went per week,
levels per city and a friend-ring count. Not done, for the owner to
decide: retiring points (stop payouts, client leaderboard writes off,
replace the points boards and level bar); and the plan's "learning" (a
tip teaching your taste, a Helpful or Save as a half "I'd go"), which needs
the taste rebuild (`rebuildGlobalTaste`) to include tips so it survives a
rebuild.

Phase 5 shipped: discovery alerts (`api/_lib/alerts.js`), all written by
the server into `notifications/` with a push where the plan says:
tip went (nightly, once a day), tip helpful (nightly, in-app), level up
(nightly), new follower (on follow; push for the first 10), follow tip (on
a live tip, followers who have checked in in that region, 2 a day) and
nearby find (nightly check, once a week, a Trusted find within a mile of
`lastKnownLocation` from the last 7 days, of a kind the person likes).
Switches per group in `users/{uid}/private/main.notificationPrefs` (rules
allow known groups as booleans), Settings → Discovery alerts.
`alert_log/{uid}` keeps the limits, server only. The Network dashboard
shows alerts sent and the loop check (repost within 14 days after a "tip
went" against people without one).

Phase 6 shipped: the feed. `api/feed.js` builds 30 items for a launch
city past the density gate (`src/lib/feed.js` `composeFeed`: at most 2 in
a row from one finder, at most 1 in 5 from people you follow, every 6th
item one of Mapr's own picks), ordered by `rankPlaces` with the community
lift; places you rated are left out. `?gate=1` says which launch cities
are open. The Feed tab shows first in the bottom bar, and the app opens on
it once per session, only when the current trip's city is open
(`useFeedCity`); elsewhere the Map stays home. Shown items log to
`recommendation_log` with surface `'feed'`. The Network dashboard shows
feed items shown and day-7 retention of new people in the launch area (the
Phase 6 check: compare before and after the gate opens). All six phases are
built; see Phase 4's note for what's left for the owner.

## Live location on group trips: updates only while the app is open (2026-10-13)

`group_trips/{id}/live_locations/{uid}` (rules + emulator tests in
`scripts/rules-test.mjs`). Timed shares (15 min / 1 h / 8 h) are pushed by
`LiveLocationSharer` (mounted app-wide) and page-only shares by
`LiveLocationCard` with a 2-minute heartbeat. A web page can't send
location in the background, so with the app closed a share freezes at its
last spot until it expires. The iOS app's background location
(`backgroundLocation.js`) could keep timed shares moving; not wired yet.
Expired docs are hidden, not deleted, if the sharer never reopens the app.

## Save for later is device-only (2026-10-13)

The bookmark's Save for later list lives in the trip state
(`trip.savedForLater` in `lib/TripContext.jsx`), like solo itineraries: on
this device's storage, not synced to the account. Signing in on another
phone shows an empty list. Syncing it (and solo itineraries) through
Firestore is open.

## Founder and family accounts in the owner stats (needs the UIDs)

`src/lib/familyAccounts.js` holds `FAMILY_UIDS`, the founder and family
accounts the admin dashboard leaves out of retention (Academy tab, Retention
page) and the Mapr match rate (Academy, Overview, Mapr Phase 1 page, Slack
alert). Active users and ratings per active user show the total plus an
"outside family" line. The list shipped empty: the owner needs to send the
Firebase Auth UIDs (theirs, their dad's, other family) and a PR adds them.
Until then every number still includes those accounts.

The Retention page cohorts now use the Academy rule (adminStats.js
`retentionUsers`): accounts created since open tracking began (2026-10-01),
opened ON day N. Accounts older than tracking stay out, never back-dated.
The Accuracy page's per-category match rate, the Mapr skip/CTR/A/B numbers
and the long study still include family accounts.

## Categories: Art & Culture and Nightlife merges, four switched off (2026-10-12)

2026-10-13: Nightlife held zoos, aquariums (the Miami Seaquarium) and
theaters after the Entertainment merge. `data/nightlifeSort.js` now sorts
local-life places at load: Attractions (new category, 🎢) for aquariums,
zoos, theme parks, bowling, arcades, boat tours; Art & Culture for
theaters, opera, concert halls, cinemas; bars, clubs, live music, comedy,
cabaret and flamenco stay. Same for user-added places. Pack files are
unchanged; the import scripts still emit local-life/entertainment.

Entertainment folded into Nightlife (id `local-life`) the same way: alias
`entertainment` in `CATEGORY_ALIASES`. The Landmarks tab's Category
dropdown became a row of category emoji buttons (multi-select).
Shops that sat under Local Life (bookstores, record stores, malls,
department stores, antique and art shops, `mall: true`) now load as a new
Shopping category, and farmers markets (topic `market`) as Food
(`normalizeLandmark` in `data/regions.js`, by topic). Pack files still say
local-life; the import scripts weren't changed.

Owner asked to merge Art & Museums into History & Culture as "Art &
Culture" and to switch off 10/10 Benches, Stadiums, Campus Life and
Airports (Formula 1 was already off). The merged category kept the id
`history-culture`; `art-museums` is an alias (`CATEGORY_ALIASES` in
`data/regions.js`) mapped on load for landmark files, place packs,
custom landmarks, saved interests, old reviews and taste scores
(`tagScores.js decayedRegion`). Left as is: the import scripts
(`scripts/osm-import/`) still emit `art-museums` and pack files still carry
it, so a rebuild doesn't move other regions' packs. Switched-off categories
are only out of pickers and filters (`HIDDEN_INTEREST_IDS`); their places
still show and Mapr moods (Sports, Fresh air) still use them. To bring one
back, remove its id from that set.

## Malls (places with stores inside), Test tab only

The Test tab's "Malls" bubble (`screens/MallLab.jsx`, the bubble the tab
opens on) shows a map with only the app's malls, clustered and opening on
the area with the most malls (South Florida): every place with topic `mall`
(imports) or `mall: true` (hand-picked: Dolphin Mall, Brickell City Centre,
Bayside Marketplace, King of Prussia, Santana Row, V&A Waterfront, Galleria
Vittorio Emanuele II), 18 in all. Tap one, Check In (no location needed in
the lab), and the real check-in sheet opens ("Check in to <mall>?", the same
RatingFlow, Post) with a "Which stores did you go to?" dropdown: search,
multi-select up to 4, each picked store rated with its own RatingFlow (loved
it = thumbs up, didn't like = thumbs down, ok = no taste change). Every
check-in is its own visit; checking in again later rates other stores, and
stores rated before are marked. Palm Grove Plaza (`data/testMalls.js`) is
the made-up example the six owner checks run on (`lib/mallChecks.js`).

Store lists are app data (`data/mallStores.js`, built by
`scripts/build-mall-stores.mjs` from `scripts/osm-import/research/malls/`):
store names a result places at the mall, its directory as source, 1-2 tags.
`data/mallStores.test.js` fails when a mall has no stores (standing rule in
CLAUDE.md). Left open: Two malls found no current tenants and need an owner call:
Lincoln Center (690 Lincoln Road, likely a building on the Lincoln Road
pedestrian mall, not a mall: drop its mall topic?) and Ultramont Mall (only
a 2015 source, saying a tower would replace it: still open?). Both sit in
that test's RESEARCH_PENDING list; checking in there skips the store
question. Thin lists to recheck: The Shops at Sunset Place has only AMC (the
mall is mostly empty and slated for demolition), Sunset Harbour Shops 4
stores.

Scoring as before: a vote moves the store's tags with the Pick vote rules
(+4 / -6, half after 5, 90-day half-life, +/-100); mall score is the
thumbs-up share per rated store weighted by visits, unrated skipped;
itineraries take the mall when 2+ stores match the user's top 5 tags.
Ratings and the lab's taste stay in localStorage. Going live needs a
Firestore collection for store ratings, store tags in the real taste (every
Mapr surface through `src/lib/maprRank/`), visit counts from check-ins, the
store question after a real check-in at a mall, and `APP_HELP`.

## Key Biscayne import (address-located places)

The owner asked for 100 new Key Biscayne places (2026-10-09). Seven research
agents (`scripts/osm-import/research/kb/`, import region `kb`, packed into
Miami through `mergeFrom`) got 36 onto the map. OpenStreetMap had almost no
island businesses, so the owner allowed a place OSM lacks at its researched
street address when Nominatim returns that exact house number
(`addressFallback` in `regions.js`, ids `osm-kb-<name>`). Places in one plaza
share its address point (328 Crandon Blvd holds several). The island has few
more open places with sourced facts: the agents ran out of new restaurants,
cafes, bars and galleries. Parks, trails and bridges still need an OSM
object by name; seven leads failed that (`located.json`). Left open: no
Commons photos were searched for these places.

## Coral Gables and Key Biscayne merged into Miami

Both are now part of the `miami` region (`REGION_ALIASES` in
`src/data/regions.js`). Landmark ids did not change; their data still lives
in `landmarks.coralgables.js` and `landmarks.keybiscayne.js`, with
`region: 'miami'`. Old itineraries, check-ins, reviews, custom landmarks and
links that carry the old region id map to Miami on read (`getRegion`,
`getLandmark`, `canonicalRegionId`, trip load, leaderboard city stats, Mapr
nightly). Stored Firestore docs were not rewritten. Left open: the owner said
"any landmarks currently in South Florida" too, but no other South Florida
region exists, so nothing else moved. Other regions are untouched on request.

## Formula 1 Circuits hidden from category pickers

Owner asked to toggle "Formula 1 Circuits" off in the category pickers for now
(Landmarks tab dropdown, Add Landmark category, trip interests, taste chips;
the Map filter already hid it). The landmarks stay in the app. To bring the
category back, remove `'formula-1'` from `HIDDEN_INTEREST_IDS` in
`src/data/regions.js` (and from `HIDDEN_CATEGORIES` in
`src/components/MapCategoryFilter.jsx` for the map).

## Nightly scan 2026-10-07: 21 owner questions

`docs/landmark-hunters-scan-2026-10-07.md`, section 5, lists 21 changes that
need the owner's decision (Mapr chat exploration rate, offline maps, Book Now
links, streak rules, Firestore rules hardening, and others). Each has options
and a recommendation. Remove this item once they are answered.

## "Your places" onboarding step (test tab only)

Built in the admin Test tab (`OnboardingLab`): sign-up, then "Tell us up to
10 places you visit most" with autocomplete, then the cards. The step is the
shared component `src/components/OnboardingPlaces.jsx`. Given `uid` and
`profile`, Continue saves to the account by itself (`saveOnboardingPlaces`:
tagScores seed, `onboardingSwipeDeltas`, the text Mapr reads, and
`onboardingPlaces`), and `saveOnboardingResults` keeps those places when the
cards are saved later. Left open: render `<OnboardingPlaces uid profile places
onChange onDone />` in `screens/Onboarding.jsx`, keep `places` in the flow's
progress, and pre-fill it from `placesFromProfile(profile)`. Mapr needs no
further wiring.

Once a place is saved on the account (`profile.onboardingPlaces`) Mapr
treats it as a known love: 2x a swiped "love it" on every category tag
(`PLACE_DELTA`), never recommended back (`visitedReviewIds`, Travel Picks
exclusion), and the "Because you liked" anchor until a loved rating exists.

Owner asked that Mapr learn from every action from sign-up on. Today it
learns from ratings, pick votes, rating comments and the swipe cards only
(`src/lib/maprLearning.js`). Not yet learned from: the user's own check-ins
without a rating, itinerary adds, favorites, opens, directions taps, habit
visits. Needs the owner to pick which signals and their weights.

## Mapr v2 rollout (shipped at 100%, waiting on users)

The three NCF fixes and the signed `0.8 / 0.2` blend ship behind
`FEATURES.maprV2` at 100% on every Mapr surface (`docs/mapr-phase1.md`,
"Mapr v2 rollout"). Evidence so far is synthetic only
(`mapr-synthetic-trainer/SCALE-RESULTS.md`, `VALIDATION-RESULTS.md`: 60 of
60 runs won over tag + similarity). Left open:

- `NCF.autoEnableAboveUsers` is 0 while the owner tests with one other
  person, so the model ranks as soon as anyone has a check-in or loved
  rating. A model trained on two people mostly memorizes them: raise it
  back to 10 before real users arrive.
- The owner moved it from 20% to 100% while the app is just two testers,
  so the "Mapr v2 rollout" card has no control group. With real users,
  either lower `FEATURES.maprV2.rollout` to run an A/B test, or make
  `NCF_V2` the only model and remove v1 training.
- Pre-trained models gave brand-new users no lift over today's cold start,
  so `mapr-synthetic-trainer/deploy-to-production.js` has not been run and
  nothing reads `mapr_pretrained_*`.

## Admin dashboard setup (owner, once)

The dashboard reads Firestore on the server with `FIRESTORE_ADMIN_KEY` (a
live service-account key; no browser key, no Firebase sign-in). If it shows
"Can't connect to Firestore", the banner names the cause. The old key that
was committed to the repo is revoked; rotate any key that was ever in git.


The stats moved out of the app into `admin-dashboard/` (its own Vercel
project). Until the owner does the setup in `admin-dashboard/README.md`
(new Vercel project with Root Directory `admin-dashboard`, its env vars,
`ADMIN_JOBS_SECRET` + `DASHBOARD_URL` on the main app, publish
`firestore.rules`), there is no way to see the stats. Phase 2, not built:
Firebase Auth login instead of the shared password, date ranges, chart
annotations.

## Mapr Phase 1 follow-ups (shipped, waiting on users or the owner)

Phase 1 is live on every Mapr surface (`docs/mapr-phase1.md`). Left open:

- The spec's outcome targets (match rate 65% to 75%, A/B significance,
  retention) need real traffic. Watch the admin dashboard's Mapr Phase 1 page and the
  daily Slack message. Once there are enough users, lower a rollout below
  100 in `src/lib/maprRank/config.js` to run a real A/B test.
- Not built, needs an owner decision: the optional "preference reset" for
  stagnating users (drops the oldest 30% of ratings, so it deletes data).
- Dwell time is not tracked (the app records arrivals, not departures).

## Photos for imported places (started, not finished)

Share of places with a photo, on main as of 2026-10-05:

| Region | Places | With a photo |
| --- | --- | --- |
| Miami | 847 | 69 |
| Philly | 904 | 118 |
| Villanova | 13 | 0 |
| San Francisco | 336 | 64 |
| Silicon Valley | 118 | 23 |

Photos come from two places (details in `docs/photos.md`):

- Wikimedia Commons photos stored in the packs, found by
  `scripts/find-commons-photos.mjs` and reviewed by hand. A Commons photo
  needs a nearby geotag or the area named, and a reviewer rejects any photo
  that doesn't show the place.
- Google photos loaded live from `api/place-photo.js`: a 250 m radius and a
  strict name match, or no photo at all. Imported places (`source: 'osm'`)
  skip the Google lookup in dense lists (`LandmarkThumb` passes
  `lookup: false`) and get it only on the landmark page and nearby picks, to
  keep Google costs down.

Next steps to decide with the owner: run the Commons finder again for SF and
Silicon Valley, and choose whether imported places should get the Google
lookup in more places in the app, with a per-day cap.

## Thin categories in SF and Silicon Valley

SF has 3 history/culture places and Silicon Valley has 0. The SF import kept
only places with sourced facts and dropped neighborhood parks and branch
libraries in hand review. A second research pass on history spots
(landmarks, historic districts, museums of local history) would fill this.
Follow `docs/sf-import/README.md`.

## Size of SF and Silicon Valley

SF has 336 places and Silicon Valley 118, against Philly's 904. The research-
first method keeps only places it can source. More neighborhood and town
batches (`scripts/osm-import/research/sf/RESEARCH-PROMPT.md`) would grow both.

## Notifications: offline sync celebration, list redesign, iOS push (2026-11-25)

Done: a verified, paid offline check-in plays the same check-in blast on sync
(`OfflineSyncCelebration.jsx`) and the server writes an `offline_checkin_paid`
notification plus a "Check-in synced" push (`notifyOfflinePaid` in
`api/offline-checkin.js`). The Notifications screen was redesigned (green New
label and dot, auto mark-read on open via `markNotificationsRead`, badge clears).

iOS push was broken at the plumbing level: `App/App.entitlements`
(aps-environment) was never referenced by the App target, so iOS couldn't hand
out an APNs token and no FCM token got saved. `CODE_SIGN_ENTITLEMENTS` is now
set. The pinned "LH" App Store profile has no Push yet (checked by the
2026-11-25 TestFlight run), and automatic signing can't stand in for it (the
API key gets "Cloud signing permission error"). So the nightly workflow checks
the profile first: with Push it builds with the entitlement and fails if the
exported app lacks aps-environment; without it, it builds as before (no push)
with a warning. Push reaches iPhones only once the owner fixes the profile.

Owner steps still open (not verified from here):
- Firebase Console > Project settings > Cloud Messaging: upload the APNs auth
  key (.p8) for the iOS app. Without it FCM can't deliver to iPhones.
- Apple Developer > Identifiers > com.landmarkhunters.app: Push Notifications
  on; then regenerate the "LH" App Store profile and update the
  IOS_APPSTORE_PROFILE secret. The next TestFlight build then has push.
- Not built (build-first plan): the soft-ask after the first check-in, the
  daily Mapr pick push, the geofence push and the 5/week cap. Permission is
  still asked only from the Settings toggle.

## Phone-test fixes, build 202611252326 (2026-11-25)

Done (not verified live; the owner tests on TestFlight):
1. Map pin card: while a card is open, `html.map-card-open` (src/lib/mapCardFocus.js,
   CSS "Map card focus" in new-ui-live.css) hides the header, where-am-i pill,
   search bar, offline and announcement banners, picks sheet, category chips and
   tab bar. The + and locate buttons move to the top corner; the card pans below
   them (cardPanPadding). Every close path restores (X, map tap, card tap).
2. Offline celebration: production showed every offline sync answered
   `verified: true, awarded: 0` (check-in points are paid once per account), and
   the celebration waited for points > 0. It now plays for every verified sync,
   like online, waits for the foreground and survives an app close. The inbox row
   and push go out for every verified sync, naming points only when paid.
3. Trivia result: the server returns the right answer after the one answer (and
   stores it as `right` on mission_answers); never before. Done in the check-in
   sheet opens MissionResult; its Done closes.
4. Offline missions: missions ship with the app; the sheet shows them for offline
   check-ins. Answers queue as outbox `missionAnswer` jobs, and they and mission
   photos wait for their check-in job. MissionResultSync shows the result on sync,
   or offers the mission if it wasn't done offline.
5. Photo bonus: ai_errors showed "This URL is disallowed by the website's
   robots.txt file" (the Wikimedia reference photos sent as links). photoCheck.js
   now downloads photos and sends base64, dropping references that fail. The client
   queues failed checks (outbox `photoBonus`, silent give-up) and never shows
   "couldn't check your photo".

## Test tab: owner and dad only (owner, 2026-12-25)

Done: the Test tab is decided on the server (`api/test-access.js`, list in
`api/_lib/testAccess.js`): the owner's email (from `src/lib/admins.js`)
plus the verified emails in the Vercel env var `TEST_TAB_EMAILS`
(comma-separated). The tab bar and the `/test` routes (`TestTabGuard`) both
follow the server's answer; anyone else opening a `/test` link lands on the
Map. Allowed accounts get the custom claim `testTab: true`; a stale one is
removed on the next check.

Left for the owner and later PRs:
- The owner sets `TEST_TAB_EMAILS` in Vercel to his dad's verified email
  (no value is ever committed). Until then only the owner gets the tab.
- The PDF dropper PR uses the `testTab` claim in Storage and Firestore
  rules (`request.auth.token.testTab == true`); nothing reads it in rules yet.

## Place page order, Save with Undo, Recently viewed, hunt card, private stops (2026-12-31, NOT verified on a phone)

- **Place page order (F7):** `src/screens/LandmarkDetail.jsx` now runs
  photos, name, rating and count (`HeaderRating`), tags, distance and
  check-in points and eligibility (`src/components/PlaceGlance.jsx`, words
  from `src/lib/placeGlance.js`; with `CHECKIN_RADIUS_ON` off, as now, it
  says "Check in from anywhere: it's on the honor system." and makes no
  location claim), Check In, the
  OpenStreetMap credit, a Save / Share row, the favorite note, "Directions in
  Apple Maps or Google Maps", report ("Report a problem with this place"
  opens Report a Bug with `reportTitle` prefilled; custom places keep "Report
  this landmark"), then Ask Mapr. Everything else follows in its old order.
  Save left the top bar for the labeled row; the share icon and quiz button
  stay there. `LandmarkDetail.order.test.jsx` pins the order.
- **No hours or open state:** the app has no opening hours for places (the
  import rules leave hours out), so the page shows none. Adding it would
  need a data source and an owner decision.
- **Save with Undo:** the bookmark sheet's Favorites row toasts "Saved X to
  Favorites." / "Removed X from Favorites." with Undo (the note comes back
  on an undone remove). The Map's two place popups gained a Save button.
  The plan site: there is no separate plan site in this repo; the web app
  is the same build and reads `users/{uid}/favorites` live through
  `FavoritesContext` (onSnapshot), so app and web stay in step.
- **Recently viewed:** `src/lib/recentlyViewed.js` (device only, per uid,
  last 20) fills in on every place page open; shown under the Landmarks
  search field while it's focused and empty (`RecentlyViewed.jsx`), with
  remove and Clear.
- **Hunt card:** `ShareHuntCardButton` opens `ShareImageSheet` with the new
  `hunt` variant of `shareImage.js` and the place's `/l/` link; the iPhone
  share sheet gets `files: [uri]` plus `url` (`shareStories.js`). The sheet
  gained an opt-in "Share link only".
- **Private stops:** `sharedItinerary.js` `publicStops` strips any stop with
  `private === true` before a `shared_itineraries` doc is written, and
  Itinerary's text share drops them too. The flag itself comes from the
  private-places PR.
- **Onboarding checks (no code change):** the paywall X (and the trial and
  reminder screens' X) is `onQuit` -> `finish()` -> `navigate('/')`, so it
  lands in the app. Permission prompts are not stacked: location is asked
  once at launch (GeoProvider), push only on the Pro reminder screen after
  a tap, and the later `usePushNotificationsSync` check sees it already
  granted, so no second prompt. Taste picks (categories) are wired: they
  save as saved interests and as loved category answers with a +10 tag
  score seed (`saveOnboardingCategories`), which unlocks and ranks the Map's
  "Picked for you" (`onboardingTasteSeeded`, `effectiveTagScores`);
  `onboardingSave.planner.test.js` covers it.
- **Left to do:** phone check of the new row in light and dark mode, the
  hunt card image on a real share sheet, and Recently viewed on a phone.
## Offline trip and taste controls (pre-launch, 2026-12-31, branch pl/offline-trip-taste)

Done in this PR:
- Saved trip offline: `src/lib/tripSnapshot.js` keeps each city's stops (name, address, hours, favorite note, order) in localStorage per account (`lh.tripSnapshot.v1.<uid>`, nothing when signed out) on every trip change while online (`tripSnapshotSync.js`, mounted in App.jsx) and from the opened Itinerary; cleared on sign-out (`SIGN_OUT_KEYS`) and account deletion (`clearLocalAccountStorage`). Offline the Itinerary fills stops that can't load and shows "Offline, showing your saved trip from <time>." only when a stop actually came from the copy.
- Sync exactly once: ratings carry a `saveId` (ratingQueue.js, reviews.js); a replay of a save that already landed writes nothing. Check-in photos and a rating's overflow photos keep each uploaded URL on the outbox job before attaching (arrayUnion), so a re-run never adds a photo twice. Offline check-ins were already idempotent (`offline_checkins/{uid}_{clientId}`); the photo bonus is idempotent on the server.
- Offline with today's offline check-ins used: the check-in sheet says "You can't check in offline right now" up front and disables Post.
- Form input on error: TipComposer now keeps its words and tags on the phone (draft per check-in) with Try again. Audited and already fine: rating (draft + queue), comment editor (text kept, Save retries), Report a Bug (draft persisted, Retry toast), tip report (sheet stays open), Mapr chat (message stays, error bubble carries Retry).
- What Mapr learned (Profile > My Explorer Profile, `MaprLearnedCard.jsx`): Remove a wrong category (type score back to 0 in every city) or kind (`users/{uid}.tasteRemovedKinds`, honored by `tasteKindAffinity` on every surface and by Mapr chat's memory and ranking), Edit quick picks, Reset (confirm sheet) through new `api/taste-reset.js`: deletes the taste fields (`src/lib/tasteFields.js`), `place_scores`, `taste_history`, `mapr_taste/{uid}`, stamps `tasteResetAt`; local picks, plan and profile caches cleared.
- Pick reasons: a "Picked for you" line only says "X is one of your favorite kinds" when the traveler's type score backs one of the place's categories (`matchedCategory`, score 10+); the AI line is only used for backed picks (favorite, chain, new kind, matched category), and the server writes it about the matched category.

Open:
- After a reset, surfaces that read ratings directly (not through `tasteKindAffinity` or tag scores) still see old ratings: "Because you liked X" seeds and the favorites row. Owner decision whether a reset should hide those too.
- `tasteResetAt` is compared with a review's `updatedAt`; a privacy-toggle sync bumps `updatedAt`, so an old review touched that way counts again for kind affinity.
- Removing a category zeroes its score; a later edit of an older rating can move it slightly below zero (the ledger takes the old effect back out).
- Offline stop cards don't display hours or favorite notes yet (they're kept in the copy for when a card shows them).
## Guide covers: one picture per guide, and the "Most Photographed" rename (owner, 2026-12-31)

Done: every guide the app knows (the 2 static Park City guides and the 15
published ones) has its own card picture, keyed by guide id in
`src/data/guideCovers.js` `GUIDE_COVER_OVERRIDES`; no picture is used twice,
and `guideCovers.test.js` fails if a known guide falls back to a topic
picture. Single-landmark guides show the landmark, city guides the city
(Park City's Winter Edition is Main Street after snow, not the City Guide's
summer Main Street; the two Abacos guides are Hope Town harbour and Green
Turtle Cay), and the five multi-landmark guides a three-photo collage with a
credit line per photo. All are Wikimedia Commons files with the license read
from the file page; the table is in `docs/guides.md`. The published guide
"Most Photographed" shows as "Most Photographed Landmarks" everywhere
(`GUIDE_TITLE_FIXES` in `src/data/cityGuides.js`).

Left for the owner:
- Run `node scripts/guides-fixup.mjs` (dry run) and then
  `node scripts/guides-fixup.mjs --apply` with production credentials to write
  the new title and `fileName` to `city_guides/g_e5f8172561bd0ed67d3d4139`.
  The app already shows the new title; the stored PDF's own download header
  keeps the old file name until the guide is republished.
- The PDFs' own first pages were not changed. No image license inside any PDF
  is recorded; the Abacos Expanded guide's Pelican Cays photo is a courtesy
  credit (not CC), Seven Wonders' credits have no authors, and 150 Most
  Famous Landmarks has an uncredited 6-photo grid and an unverified source
  (listchallenges.com). See the table in `docs/guides.md`.
## Guides carry only what stays true (owner, 2026-12-31, PR pl/guide-temporary-content)

Done in the repo: the ski and city guides' text for Mapr (`api/_lib/parkCityGuide.js`,
`parkCityTownGuide.js` and their `.txt`) and both static PDFs have no
one-day report or one-off event date. The ski guide PDF lost its Today's Ski
Report and Today's Top 3 pages (the Canyons Village photo credit the Top 3
page printed is now on the last page), and both PDFs had their other dated
lines truly redacted (`scripts/guides-redact-static.py`, PyMuPDF), with
neutral wording in the guides' own fonts and the ski footers renumbered 1 to
10. The city guide's holiday calendar keeps its annual rows, undated. The guard no longer blames a December 12 report: a lift status
said as today's gets "I haven't checked that lift status today."
`api/guideKnowledge.temporary.test.js` scans every guide text Mapr reads.
The audit and the reasons are in `docs/guides.md` ("Temporary content audit").

Left:
- **Owner runs** `node scripts/guides-scrub-temporary.mjs` (dry run) with
  `FIREBASE_SERVICE_ACCOUNT` (or `GOOGLE_APPLICATION_CREDENTIALS`) and
  `VITE_FIREBASE_STORAGE_BUCKET` set, reads the diff, then `--apply`. It
  scrubs the published Winter Edition and Top 8 Articles text for Mapr and,
  only if the Winter Edition's page 17 is wholly the holiday calendar, writes
  a new PDF (old one backed up to `guides_backup/`; the old text to
  `guides_text_backup/` and a local JSON file). No credentials were on the
  agent's Mac, so the dry run has not run. If the published Winter Edition is
  the static City Guide file, Replace it in the PDF DROPPER with the redacted
  `public/guides/Park-City-Winter-2026-27-City-Guide.pdf` instead.
- **Owner's next export** of the ski guide: credit the Utah Olympic Park
  photo on its last page (no credit anywhere in the PDF, as before).
- **Owner decides** the Most Photographed guide's two different tagged-post
  counts (9 million on page 2, 8.5 million on page 47) and the Taj Mahal
  guide's "NO. 4 IN THE TOP 20" header (a series that isn't in the guide).

## Reused photos never block a verified check-in (2026-12-31)

- **Done.** A check-in photo is mainly a memory; geolocation proves the
  visit. photoGuard.js guardPhoto takes `verifiedVisit`: at a visit the
  server already verified, a duplicate hash passes (`{ ok: true, duplicate:
  true }`), still only for your own photo of the place, still turned down if
  unreadable. The photo bonus (photoBonus.js) and the community photo bonus
  pass it, so a duplicate goes to the AI check like any photo; the
  once-per-place ledger, 5 a day, 3 photos per try and the ai-photo cap are
  unchanged. The old "already used" why under "doesn't show the place" is
  gone. Saves never hashed anything (leaderboard.js, landmarkPhotos.js,
  storage.rules), and a GPS-verified offline check-in never runs the guard.
- **Kept on purpose:** a duplicate still counts where the photo is the
  proof: a photo mission (missionPhoto.js, now `reason: 'duplicate-photo'`
  with its own plain why) and an offline check-in in the photo tier (too far
  for GPS, radius on): saved with the photo, not verified, `reason:
  'duplicate-photo'` (syncedNotice says so). CHECKIN_RADIUS_ON stays false,
  so that tier is unreachable today.
- Tests: Park City Mountain Village selfie fixture (hash pre-claimed by
  another uid and place) in photoGuard.test.js, photoBonus.test.js and
  offline-checkin.duplicate.test.js; two pictures in photoBonus.test.js and
  src/lib/offlineCheckins.test.js.

## Crash reporting, built and off (D7, 2026-12-31)

- **Done, inert.** Firebase Crashlytics (`@capacitor-firebase/crashlytics`
  8.5.x) is in the iPhone build with collection off: `CRASH_REPORTING_ON =
  false` (featureFlags.js, on the Planner launch list),
  `FirebaseCrashlyticsCollectionEnabled` false in Info.plist, and
  `setEnabled(false)` at startup. When on, error boundary catches are
  recorded with the error type and code locations only (no message text,
  no user ID). Test tab, "Crash reporting": "Send test error" and "Test
  crash", owner and TEST_TAB_EMAILS only. Web source maps are built
  hidden and moved to `sourcemaps/` (never in dist). PrivacyInfo declares
  Crash Data (not linked); Legal.jsx lists crash reports only while on.
  Details and the turn-on steps: `docs/crash-reporting.md`.
- **Owner steps to turn it on:** enable Crashlytics in the existing
  Firebase project (no new account or key), add Crash Data to the App Store
  privacy answers, flip the switch. The nightly then also uploads dSYMs to
  Crashlytics (non-blocking step, skipped while off).
- **Left:** the Mapr Spark fallback-rate alert is documented in
  `docs/alerts.md` but not built, because `api/_lib/alert.js` was not on
  main yet (PR #1160). Build it once that PR lands.
