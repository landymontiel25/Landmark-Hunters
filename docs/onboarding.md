# Onboarding and check-in location rules

Numbers and switches live in `src/lib/maprConstants.js`. Logic lives in
`src/lib/checkinRules.js` (GPS rule) and `src/lib/firstCheckIn.js` (first
check-in step).

## The flow (planner-first, 2026-12-06)

One flow, `src/screens/OfficialOnboardingFlow.jsx`, runs both the real
onboarding (`src/screens/Onboarding.jsx`, `mode: 'real'`) and the Test tab's
Official Onboarding (`src/screens/OfficialOnboardingLab.jsx`, `mode: 'lab'`,
which saves nothing). Words and steps: `src/screens/officialOnboardingSteps.js`.

Every step shows the Landmark Hunters logo (the gold pin, `public/logo.png`,
and the name in capitals) in a 47 pt row at its top (`OnboardingLogo` in
`OfficialOnboardingFlow.jsx`, 2026-12-11), lab and real. Made about 30%
bigger for the brand on 2026-12-14: the pin 31 pt (was 24), the name Inter
14/18 bold (was 11/14, 600), 10 pt between them (was 8), the row 47 pt
(was 40). Where the flow runs full screen the step's room (`--oo-avail-h`)
is the screen less that row, so the steps still fit with no scrolling. Not on "Verify your number" (its
own full-screen sheet) or the lab's coach preview.

The 10 steps, in `OO_STEPS` order:

1. **intro**: the pitch (`OnboardingPitch`): the problem, then Mapr's fix,
   then the map. A guest gets "I already have an account" on the first
   screen. The map is a fixed four-stop Miami Beach day (`introDay`,
   `INTRO_DAY_IDS` in `officialOnboardingSteps.js`): South Beach, Colony
   Hotel, The Villa Casa Casuarina, Española Way, numbered 1 to 4 in order along
   the road route, about evenly spaced.
2. to 5. **city, categories, reflect ("Pick landmarks"), route ("Your First
   Trip")**: the trip plan builder (`components/planBuilder/PlanBuilder.jsx`),
   whose four screens map to these steps (`PLAN_TO_OO`). The planner picks
   and orders the stops from the traveler's choices; Mapr doesn't pick them
   (AI picking gets revisited later). "Start Your Visit" (real) saves the
   trip as the itinerary, named "Your First Trip · {city}"
   (`saveTripToItinerary`; a city that already has an itinerary gets the
   stops added to it, and the summary names that itinerary, `trip.addedTo`) and the categories as saved interests and taste
   (+10 each, like a loved swipe card; `saveOnboardingCategories` writes
   `onboardingCategories`, the seed, and "category:<id>" loves in
   `swipeAnswers`, which keeps `onboardingTasteSeeded` true so picks unlock).
   The landmarks are only planned, so they are NOT saved as onboarding
   places (Mapr reads those as known visits and never picks them).
6. **checkin**: the first stop on a map with the time and distance from your
   location and a Directions link (`routing.js` `routeFor`, a straight-line
   estimate until it answers). Without a fix it's the map and the stops. The
   check-in is the real one (CheckInContext): a trip stop you're at first,
   else any place you're at (`placesNearby`, as before). The win is that
   check-in's own result (`checkIn(place, { onCommitted })`), shown once its
   post screen closes; other check-ins never count. After a check-in:
   "Checked In!", "+100 Points", the city and global weekly rank
   (`lib/onboardingRanks.js`; a guest is told to sign up next to lock in the
   points and a spot), "Compete on the Leaderboard", then the review ask
   (`requestAppReview`, Apple's prompt only, never a star count, "Not now").
   Mapr's line on the way there: "Head to {stop}. When you're there, check
   in and you'll earn your first 100 points!" (`SAY.checkinHead`).
   "Not there yet" always moves on.
7. **commit**: the summary, "We built your {city} day around you.", the
   trip's name, stops and times.
8. **signup**: guests only (iPhone first run), kept as it was: Mapr's "Save
   your 100 points + your day", the "every time" line, the form (the real
   SignInForm; the lab's pretend one), the tour of every tab (`OO_TABS`,
   with Back from the second tab on) and the closing photo. The real flow
   says only what's true for the run: the points line names the points
   earned or held (none: "Save your day."). The tour's Profile line, lab
   and real, says "You're at {points} already" only at 100 points or more,
   else "Check in to earn your first 100 points". Links the guest (same uid).
   Signed-in accounts skip it. A guest can't get past it unlinked. Signed up
   with email, the tour and the next steps show "Check your inbox to verify
   your email." (no wait, no extra step).
9. **home**: "One last thing. What city do you live in? I'll have a few
   gems for you to explore when you get back." (`HomeAsk`, 2026-12-07). One
   searchable city dropdown (`components/CitySearch.jsx`,
   `lib/citySearch.js`): the app's cities first, then, from 2 letters, real
   cities from Google Places (cities only, through `api/places-autocomplete`;
   offline or on a Google error only the app's cities show). Once a city is
   picked, Mapr's reply sits under the field: an app city gets
   `SAY.homeSupported` ("Your city's already in Landmark Hunters!..."), any
   other `SAY.homeRequested` ("Your city isn't in Landmark Hunters yet...
   We'll let you know when yours arrives!"). Editing the text drops the pick
   and turns Finish off until the next one.

   A city that isn't in the app is never the hometown: Finish saves a city
   request instead, `city_requests/{uid}` (`saveCityRequest` in
   `src/lib/cityRequests.js`: `uid`, `cityKey` like "austin-us", `cityLabel`,
   optional `country`, `createdAt`; one per person, saving again replaces
   it; owner-only in `firestore.rules`; deleted with the account). Same 5 s
   wait as below, then it moves on whether or not the save landed, with no
   `SAY.homeSaved` line. The nightly job (`runCityArrivals` in
   `api/_lib/cityArrivals.js`, also the admin action `city-arrivals`)
   matches every open request against `PICKABLE_REGIONS`
   (`regionForCityRequest` in `src/lib/cityArrival.js`, strict: a region's
   name or alias, same country) and, once one matches, writes a
   `city_arrived` inbox row and sends a push, "Good news, your city has been
   added to Landmark Hunters! Let's plan your first day and find hidden
   gems!", marking the request `notifiedAt` so it never sends twice.

   An app city: Finish
   saves the city id as `homeCity` on the private doc
   (`users/{uid}/private/main`, `saveHomeCity` in `src/lib/homeCity.js`;
   Finish is off while it saves). Only once the save lands does Mapr say
   "Got it. I'll remember it, so when you get back from a trip I can help
   you there too." (`SAY.homeSaved`) with a Next button. A failed save, or
   one still pending after 5 s (offline: Firestore only settles on the
   server's answer), moves straight on without that line, and a late
   success never brings it back (the write still syncs). The lab saves nothing and never
   says it.
10. **heard**: "How did you hear about Landmark Hunters?" Then the flow ends:
    `endOnboardingFlow({ complete: true })` records `ONBOARDING_VERSION`,
    every onboarding notice sent so far (v1 and v2) is marked read,
    a guest's first run ends (`markFirstRunDone`), the Itinerary coach starts
    (`startItineraryCoach`) and the Map opens.

A new email account verifies its email first. The step (and the trip) are
saved in `onboardingProgress` as they change, with `startedAsGuest`,
`signupPhase` (form, tour, photo) and `winPoints` for a guest run, so a
restart after linking keeps the sign-up step and its place, and never shows
the email gate. The flow also stays mounted while the profile reloads after
linking (`Onboarding.jsx` keepFlow); a saved check-in or summary
step without a trip starts the planner again (`resumeStep`).

**Go Back** (2026-12-11, `src/components/GoBack.jsx`): every screen but
the first has a secondary "Go Back" left of its main button (Apple HIG:
equal height, 44 pt at least; on the planner's city screen, which has no
main button, it sits alone in the foot). It goes to the previous screen with
its state kept: the pitch's previous screen (from the planner, its last
one), the planner's previous step (the same as Back up top), the check-in's
win (from the summary), the sign-up's form or closing photo (from the
hometown), the tour's last tab (from the photo), the hometown pick (from
"How did you hear"). None where going back can't undo what's done: the
check-in (the trip is already saved), the tour's first tab and the phone
check (the account exists), "I'll remember it" (the hometown is saved) and
Mapr Pro's screens. Nor on a summary reopened after a restart when the run
won points (`winPoints`) but the win isn't in memory: going back would offer
the check-in again. Go Back on the sign-up form is off while it's busy. The
lab logs it as "Go Back".

Location is While Using only: onboarding never asks for Always
(`ALWAYS_LOCATION_ON` is off).

The iPhone's status bar (time, signal, Wi-Fi, battery) is the real iOS bar,
not drawn by the app. It's hidden while the flow shows and comes back when
onboarding ends or unmounts (`src/lib/statusBarHold.js`, through
`@capacitor/status-bar`; held by `Onboarding.jsx`, and by the Test tab's
Official Onboarding only in Full screen). On the web it does nothing, and
the rest of the app keeps the bar (2026-12-11).

`ONBOARDING_VERSION` is 2. Accounts that haven't finished it get the
notification (`useOnboardingNotice.js`) and the Map/Mapr banner ("Plan your
first trip and I'll pick better for you"); both read
`onboardingStatus(profile) !== 'complete'` and open `/onboarding`. The swipe
cards, the notes and "Rate 10 places" are no longer onboarding steps.

## First check-in (skippable)

The old flow's step (`components/OnboardingCheckinStep.jsx`, before
2026-12-06). The planner-first flow's check-in (step 6 above) uses the same
rule for which places it offers. `ONBOARDING_FIRST_CHECKIN = true` turned the
step on. It was shown only to a new
account with **no real check-in** (`needsFirstCheckIn`; rating-only claims do
not count as visits), only **after** the ratings, and only offers places the
user is actually at: inside the place's own radius with a GPS fix no worse than
`CHECKIN_MAX_ACCURACY_METERS`. With nothing nearby, no location or a weak
signal it shows a friendly message and a "Skip for now" button; it is never a
dead end. An unknown check-in count (read failed) is not treated as zero. A
profile saved on the old `checkin` step resumes on this step.

### Why the old required check-in was removed (PR #488)

`docs/feature-audit.md` R2/R3: the required first check-in had no Skip, picked
the **nearest landmark to GPS regardless of distance** (a tester at a desk could
"check in" to a place they were not at, creating a fake visit), and was a dead
end without location. The owner had not separately asked for it to be removed;
this brings it back in a safe form.

## The 30 m check-in rule

`REQUIRE_GPS_CHECKIN` (default **false**) is the one switch. What the audit
found, and what the code actually did before:

- The distance check lived only in `CheckInButton.jsx` (client side), behind a
  hard-coded `REQUIRE_PROXIMITY = false`. So it existed but was switched off.
- Nothing re-checked it when Post was tapped (`CheckInContext.commitCheckIn`),
  and nothing server side can: Firestore rules cannot see the user's position.
- No distance or accuracy was saved on the check-in.

Now `REQUIRE_PROXIMITY` is gone; the button and `commitCheckIn` both use
`checkinBlockReason`.

When ON, a real check-in (not a rating-only claim) needs a GPS fix within the
place's radius (`CHECKIN_RULE_METERS = 30`, or the place's own
`checkInRadiusMeters`) and accuracy no worse than
`CHECKIN_MAX_ACCURACY_METERS = 50`. **Big venues** (parks, malls, beaches,
national parks) set their own larger `checkInRadiusMeters` in
`src/data/landmarks.*.js`; it replaces the 30 m default for that place only.
When OFF, check-in works as it does today.

## What every check-in saves

On every real check-in (rating-only claims are left untagged):

- `distanceMeters`: user's GPS fix to the landmark, whole meters (omitted if it
  could not be computed).
- `gpsAccuracyMeters`: the fix's reported accuracy (omitted if unknown).
- `verification`: `'verified'` only when the rule is ON and the fix passes it;
  `'unverified'` when the rule is OFF or the distance could not be computed.

These are client-reported: the rules only type-check them, so `verified` is not
tamper-proof.

## Firestore rules and account deletion

`firestore.rules` (`checkins`): the three fields are optional and type-checked
on create. The owner-editable set on update gained `distanceMeters` and
`gpsAccuracyMeters` **removal only** (never set or changed), so account deletion
can scrub them. Reads are unchanged; check-ins stay otherwise immutable.
`accountDeletion.js` removes both with `deleteField()`. `verification` holds no
position, so it stays.
