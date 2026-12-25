// The Test tab's "Planner launch" list (owner, 2026-11-02): every feature turned
// off so far, found in the git history and the code. Add an entry whenever
// something is switched off (or remove it when it comes back). `file` and
// `check` name the switch; plannerList.test.js fails if the switch isn't
// there anymore, so the list can't go stale. Dates are when it was turned
// off.
export const TURNED_OFF = [
  {
    name: 'Boat and Fly in "How are you getting around?"',
    hides: 'The Boat and Fly choices in "How are you getting around?" on an itinerary and on every Get directions sheet. Every place that asks offers Drive, Walk, Bus and Bike, in that order, for any trip. A Boat or Fly pick saved before falls back to the suggestion (Walk for a short trip, else Drive).',
    keeps: 'The boat and flight code stays: boat pace and leg times, boat routes around the islands (boatRoute.js, routeFor), the island and long-trip rules in travelModesFor, and the boat distances on place cards when you are out on the water. Turning the switch back on offers Boat for island trips and Fly for long ones again.',
    since: '2026-12-24',
    // Fill in the PR number when it opens.
    pr: 'feat/travel-modes-four',
    file: 'src/lib/travelModes.js',
    check: 'SHOW_BOAT_AND_FLY = false',
  },
  {
    name: 'City trivia (Park City first)',
    hides: 'The "Play Park City trivia" button under the Park City trip on Itinerary (the trip card and the open trip) and the quiz screen it opens (/trivia/park-city): three rounds of 10 questions, easy to hard. Everyone but the admin is sent back to Itinerary.',
    keeps: 'The admin sees and plays it. The question file (scripts/trivia/park-city.questions.json), the server judging (api/trivia-round-start, api/trivia-answer) and the streak rule (a finished round counts toward the day) all run. It is off until the answers are uploaded to production with scripts/trivia/upload-answers.mjs (docs/trivia.md, docs/open-work.md).',
    since: '2026-12-18',
    // Fill in the PR number when it opens.
    pr: 1057,
    file: 'src/lib/featureFlags.js',
    check: 'CITY_TRIVIA_ON = false',
  },
  {
    name: 'Share to Instagram Stories and Facebook Stories (direct)',
    hides: 'The "Share to Instagram Stories" and "Share to Facebook Stories" buttons on the share image sheet (finished trip, check-in, Profile). The sheet shows one "Share image" button instead.',
    keeps: 'The share image is still made and shared through the phone\'s share sheet, where Instagram and Facebook show up when they\'re installed. The StoriesShare plugin is in the iOS build; turning it on also needs a Meta app ID (docs/open-work.md).',
    since: '2026-12-15',
    pr: 1014,
    file: 'src/lib/featureFlags.js',
    check: 'STORIES_DIRECT = false',
  },
  {
    name: 'Sign in with Apple',
    hides: 'The "Sign in with Apple" / "Continue with Apple" button on the sign-in and sign-up form (onboarding and Profile), on the web and in the iPhone app. The form looks exactly as it did before the button was built.',
    keeps: 'Google (web), email and password, phone and guest sign-in work as before. The Apple sign-in code (native sheet and web popup, guest linking, the Apple reauth before Delete Account) stays in AuthContext. It is off because Apple Developer and Firebase aren\'t set up for it yet; turning it on also needs "apple.com" in capacitor.config.json and the Sign in with Apple entitlement (docs/open-work.md, "Sign in with Apple").',
    since: '2026-12-15',
    pr: 1004,
    file: 'src/lib/featureFlags.js',
    check: 'SIGN_IN_WITH_APPLE = false',
  },
  {
    name: 'Phone verification at sign-up ("Verify your number")',
    hides: 'The "Verify your number" screen after sign-up: no phone number field, no text-message code, no reCAPTCHA. Any email and password signs up and goes through onboarding to the map, and accounts that were sitting on the phone screen go straight on.',
    keeps: 'The phone screen and Firebase phone auth code stay. The "Verified visit" badge on ratings still shows (it comes from verified check-ins, not phone numbers), and the referral bonus still needs a verified number to pay. No database rule ever needed a number, so nothing there changed. Turning it back on: set the switch to true (docs/open-work.md).',
    since: '2026-12-11',
    pr: 968,
    file: 'src/lib/featureFlags.js',
    check: 'PHONE_VERIFY_AT_SIGNUP = false',
  },
  {
    name: 'Always location (Background Location)',
    hides: 'The "Always Know Where You Are" onboarding step and the Settings "Background Location" card. The app never asks for Always and never reads location with the app closed; the background watcher never starts.',
    keeps: 'While Using location (map, picks, check-ins, routes) works as before. The JS code stays, but the native plugin (@capacitor-community/background-geolocation), the Always purpose string and the location background mode are out of the iOS build, so turning it back on needs those added back too.',
    since: '2026-11-29',
    pr: 895,
    file: 'src/lib/featureFlags.js',
    check: 'ALWAYS_LOCATION_ON = false',
  },
  {
    name: 'Check-in radius (everyone)',
    hides: 'The rule that you have to be at a place to check in. Anyone can check in from anywhere, and the check-in is verified and pays like a visit; offline check-ins count wherever they were made; mission photos skip the "taken here" check.',
    keeps: 'The photo checks still judge what a photo shows, check-in points still pay once per account, and the radius code stays: switching it back on restores the 30 m rule and each place\'s own area.',
    since: '2026-11-24',
    // Merged straight to main, no PR: the commit that switched it off.
    commit: 'fc63852c6969d3684ff00e7cd401bf9e5998f624',
    file: 'src/lib/maprConstants.js',
    check: 'CHECKIN_RADIUS_ON = false',
  },
  {
    name: '"From people who went" (landmark page)',
    hides: 'The "From people who went" tips section on a landmark\'s page, opened from the Landmarks tab or the Map. Nothing shows in its place.',
    keeps: 'Tips are still shared after a verified check-in and still saved; the Feed still shows them.',
    since: '2026-11-18',
    pr: 887,
    file: 'src/screens/LandmarkDetail.jsx',
    check: 'SHOW_TIPS_SECTION = false',
  },
  {
    name: 'For Me sort (Landmarks tab)',
    hides: 'The "✨ For Me" sort button on the Landmarks tab. The list now sorts by Popular Landmarks or Near Me there.',
    keeps: 'For Me still works under Planner launch on the Test tab: the same list, Mapr ranking for you, with check-in and rating.',
    since: '2026-11-06',
    pr: 802,
    file: 'src/screens/LandmarkSelection.jsx',
    check: 'SHOW_FOR_ME_SORT = false',
  },
  {
    name: 'Badges',
    hides: 'All Badges on Full Stats, the "Badge Earned" popup and the badges on the Discoverer card.',
    keeps: 'Badges are still earned and saved, so turning it back on shows everything. The badge grid on Profile and a friend\'s profile is on (its own switch, SHOW_PROFILE_BADGES, since 2026-12-08).',
    since: '2026-10-20',
    pr: 713,
    file: 'src/lib/featureFlags.js',
    check: 'SHOW_BADGES = false',
  },
  {
    name: 'Time saved card',
    hides: 'The "time saved" stat card on Profile and Mapr.',
    keeps: 'Time saved is still tracked from Mapr chats.',
    since: '2026-10-18',
    pr: 702,
    file: 'src/components/DiscoveryStatsCard.jsx',
    check: 'SHOW_TIME_SAVED_CARD = false',
  },
  {
    name: 'Discoverer and Follows cards',
    hides: 'The Discoverer and Follows cards on Profile\'s Friends screen.',
    keeps: 'Follows still work behind the scenes. Since 2026-12-08 the Following and Followers lists open from the counts at the top of Profile.',
    since: '2026-10-26',
    pr: 741,
    file: 'src/screens/Profile.jsx',
    check: 'SHOW_DISCOVERER_AND_FOLLOWS = false',
  },
  {
    name: 'Add a Landmark (Landmarks tab)',
    hides: 'The "Add a Landmark" button under the search box on the Landmarks tab.',
    keeps: 'The Add Landmark page still exists.',
    since: '2026-10-26',
    pr: 741,
    file: 'src/screens/LandmarkSelection.jsx',
    check: 'SHOW_ADD_LANDMARK = false',
  },
  {
    name: 'Add a landmark (Map)',
    hides: 'Long-press (or right-click) on the Map to drop a pin and add a landmark there.',
    keeps: 'Places people already added still show.',
    since: '2026-10-29',
    pr: 756,
    file: 'src/screens/MapExplore.jsx',
    check: 'SHOW_ADD_LANDMARK = false',
  },
  {
    name: 'Hidden categories',
    hides: 'Formula 1 Circuits, 10/10 Benches, Stadiums, Campus Life and Airports in every category picker and the Map filter.',
    keeps: 'Their places still show everywhere.',
    since: '2026-10-08 to 2026-10-12',
    pr: 638,
    file: 'src/data/regions.js',
    check: "HIDDEN_INTEREST_IDS = new Set(['formula-1', 'benches', 'stadiums', 'campus-life', 'airports'])",
  },
  {
    name: '"Tell Mapr what to change" box',
    hides: 'The box under Explorer Profile (Test tab) for telling Mapr in your own words what to change.',
    keeps: 'The parsing behind it stays.',
    since: '2026-10-21',
    pr: 727,
    file: 'src/components/ExplorerProfilePanel.jsx',
    check: 'SHOW_CHANGE_BOX = false',
  },
];

// Taken out of the app, not behind a switch: bringing these back means
// building them in again.
export const REMOVED = [
  {
    name: 'Travel Picks',
    what: 'The Travel Picks carousel in Settings, Streaks and Mapr chat.',
    since: '2026-10-26',
    pr: 741,
  },
];
