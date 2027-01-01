// Switches for features hidden for now but kept in the code.
//
// Badges (owner, 2026-10-20: "toggle off all the badge stuff, just don't
// show it right now"): All Badges on Full Stats, the "Badge Earned" popup
// and the Discoverer badges on Profile stay hidden. Badges are still earned
// and saved in the background, so turning this back on shows everything.
export const SHOW_BADGES = false;

// The badge grid on Profile and on a friend's profile (owner, 2026-12-08:
// "Medals / Badges grid" on the new Profile). Only that grid: everything
// SHOW_BADGES hides above stays hidden.
export const SHOW_PROFILE_BADGES = true;

// "Always" location (owner, 2026-11-29: "Location stays While Using only" for
// the App Store launch). Off hides the "Always Know Where You Are" onboarding
// step and the Settings "Background Location" card, and stops the background
// watcher. The native plugin and the Always purpose string are out of the iOS
// build, so turning this back on also needs them added back (docs/open-work.md).
export const ALWAYS_LOCATION_ON = false;

// "Verify your number" after sign-up (owner, 2026-12-11: sign-up must not ask
// for a phone number or a text-message code while onboarding is tested with
// fake accounts). Off: no phone screen, no code, no reCAPTCHA, nothing in
// the way of account creation or onboarding, including for accounts that were
// sitting on the phone screen. needsPhoneVerify (lib/needsPhoneVerify.js)
// reads it, and every phone gate goes through that. The "Verified visit"
// badge and the referral payout's phone check are their own things and still
// run. Turning it back on: set this to true (docs/open-work.md).
export const PHONE_VERIFY_AT_SIGNUP = false;

// Sign in with Apple (owner, 2026-12-15). Off until Apple Developer and the
// Firebase Console are set up for it (docs/open-work.md, "Sign in with
// Apple"): the provider isn't enabled in Firebase yet, so the button would
// only fail. Off: SignInForm has no Apple button and renders exactly as
// before; Google, email, phone and guest sign-in are untouched.
// AuthContext's signInWithApple (and the Apple reauth in deleteAccount)
// stay in the code. "apple.com" in capacitor.config.json's
// FirebaseAuthentication providers and the com.apple.developer.applesignin
// entitlement are in already (2026-12-31); turning it on needs only the
// console steps in that doc and this switch.
export const SIGN_IN_WITH_APPLE = false;

// Direct "Share to Instagram Stories" and "Share to Facebook Stories"
// buttons (item 20, 2026-12-15). Off until the owner has a Meta app: both
// apps refuse a story without its app ID. Off: the share image goes through
// the phone's share sheet ("Share image"), where Instagram and Facebook
// still show up. On (iPhone app only, and only with META_APP_ID set): a
// button for each app that's installed, through the local StoriesShare
// plugin (ios/App/App/StoriesSharePlugin.swift). Turning it on: see
// docs/open-work.md.
export const STORIES_DIRECT = false;
// The Meta app ID from developers.facebook.com (a number, as a string).
export const META_APP_ID = '';

// City trivia (item 21, 2026-12-18; Park City first, docs/trivia.md). On for
// everyone, guests too (owner, 2026-12-25), now that the answers are uploaded
// to production (scripts/trivia/upload-answers.mjs). It shows the "Play the
// Park City quiz" button at the top of the Park City trip, the "City" side of
// "Test your knowledge" and the /trivia/:cityId screen. Off: the admin only
// (lib/triviaQuestions.js canPlayCityTrivia).
export const CITY_TRIVIA_ON = true;

// Every quiz in the app (owner, 2026-12-29). Owner 2026-12-29: hide all
// quizzes for now; flip to true to bring every entry point back. Off hides
// the landmark "Take quiz" pills (Landmarks tab, place page, trip stops),
// "Test your knowledge" (QuizHub), the city quiz buttons (CityTriviaEntry,
// CityQuizBubble), the arrival prompt (CityQuizPrompt), the /trivia/:cityId
// screen (redirects home) and the trivia missions after a check-in; photo
// missions still run. It wins over CITY_TRIVIA_ON, admins included
// (lib/triviaQuestions.js canPlayCityTrivia). The questions, answers,
// screens and endpoints all stay. Mapr's side: api/_lib/appHelp.js
// QUIZZES_ON.
export const QUIZZES_ON = false;

// Crash reporting (D7, 2026-12-31; docs/crash-reporting.md). Off: nothing is
// collected or sent. The iPhone app starts with Crashlytics collection off
// (FirebaseCrashlyticsCollectionEnabled false in Info.plist) and the app
// tells it to stay off (lib/crashReporting.js setEnabled false), so no crash
// report, error or ID leaves the phone. On (iPhone app only): native crashes
// and screen errors caught by the error boundaries go to Firebase
// Crashlytics, with the error's type and code locations only (no message
// text, no user ID, nothing the user typed). Turning it on: enable
// Crashlytics in the existing Firebase project's console (no new account
// or key), update the App Store privacy answers, then set this to true.
export const CRASH_REPORTING_ON = false;
