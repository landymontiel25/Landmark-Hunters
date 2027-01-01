# Crash reporting (D7, 2026-12-31)

Firebase Crashlytics, through `@capacitor-firebase/crashlytics` (the same
plugin family and version line as the app's other `@capacitor-firebase`
packages, 8.5.x, on the same `firebase-ios-sdk` 12.x). **It ships off.**

## What is in the build

- **Switch:** `CRASH_REPORTING_ON` in `src/lib/featureFlags.js`, `false`.
  It is on the Test tab's "Planner launch" list (`src/screens/plannerList.js`).
- **Native start state:** `FirebaseCrashlyticsCollectionEnabled` is `false`
  in `ios/App/App/Info.plist`, so Crashlytics collects nothing from launch.
  At startup `initCrashReporting()` (`src/lib/crashReporting.js`, called from
  `src/main.jsx`) calls `setEnabled({ enabled: CRASH_REPORTING_ON })` in the
  iPhone app only. While the switch is off that is `setEnabled(false)`, which
  also turns collection back off on a phone where an earlier build had it
  on (Crashlytics remembers that setting across launches). It then calls
  `deleteUnsentReports()`, so a report kept from an earlier on period never
  uploads later. Those two are the only Crashlytics calls made while the
  switch is off. On the website nothing
  loads (the plugin has no web side).
- **Native crashes:** caught by the Crashlytics SDK once collection is on.
- **JS errors:** `ErrorBoundary.componentDidCatch` calls
  `reportBoundaryError(error)`. While on (iPhone app only) it records a
  non-fatal with the error type only (`TypeError in a screen`; any name
  other than a built-in `...Error` becomes plain `Error`) and the stack's
  file, line, column and function names. Never the error's message text
  (it can quote what someone typed or saved), never a user ID, custom keys
  or logs. No user ID is ever set on Crashlytics.
- **Test crash:** Test tab, "Crash reporting" sub-tab
  (`src/components/CrashTestCard.jsx`), which only the owner and
  `TEST_TAB_EMAILS` can open (`TestTabGuard`, `api/test-access.js`). "Send
  test error" records one non-fatal; "Test crash" asks for a confirm and
  then closes the app (the report goes up on the next launch). Both are
  disabled while the switch is off or outside the iPhone app.

## Turning it on (owner steps)

1. Firebase console, the existing Landmark Hunters project, Crashlytics:
   enable it for the iOS app `com.landmarkhunters.app`. No new account, key
   or secret is needed; the app already has `GoogleService-Info.plist` and
   calls `FirebaseApp.configure()`.
2. App Store Connect, App Privacy: add **Crash Data**, not linked to the
   user, not used for tracking, purpose App Functionality. Check Firebase's
   own "data disclosure" page for Crashlytics for anything else it lists for
   the current SDK (for example a device or installation identifier) and
   answer to match. Also add **Other Diagnostic Data**, not linked, App
   Functionality (docs/IOS_APP_STORE_LAUNCH.md, 8.2). `PrivacyInfo.xcprivacy`
   already declares Crash Data and Other Diagnostic Data (not linked)
   because the SDK is in the binary.
3. Set `CRASH_REPORTING_ON` to `true`, take its entry off `plannerList.js`,
   and ship. The Privacy Policy (`src/screens/Legal.jsx`) then shows the
   "Crash reports." paragraph and the Crashlytics provider line by itself.
4. On a TestFlight build: Test tab, Crash reporting, "Send test error", then
   "Test crash", reopen the app, and check both show in the console.

## Symbols

- **iOS dSYMs:** the nightly export already sends dSYMs to App Store
  Connect (`uploadSymbols` in `ExportOptions.plist`). For Crashlytics, the
  nightly (`.github/workflows/nightly-testflight.yml`) has an "Upload dSYMs
  to Crashlytics" step after Archive. It is skipped while the switch is off,
  never fails the run (`continue-on-error`, warnings only), and runs
  `firebase-ios-sdk/Crashlytics/upload-symbols` from the SPM checkout with
  the checked-in `GoogleService-Info.plist` on
  `$RUNNER_TEMP/App.xcarchive/dSYMs`. Symbol files only, no user data. No
  Xcode build phase was added (the project file stays as it is); a local
  Xcode archive would need that tool run by hand.
- **Web source maps:** `vite.config.js` sets `build.sourcemap: 'hidden'`
  (no `sourceMappingURL` comment in any `.js`), and
  `scripts/hiddenSourcemaps.mjs` moves every `.map` out of `dist/` into
  `sourcemaps/` (git-ignored) after the build. Vercel serves only `dist/`,
  and `cap sync` copies only `dist/` into the iPhone app, so neither ever
  serves them. Crashlytics has no JS source map upload, so the maps are for
  reading a JS stack by hand: build the same commit, then look up the
  reported file, line and column (the column is after the `:` on each
  frame's function name) in `sourcemaps/assets/<file>.map` with any source
  map tool. If a JS error service is ever added, this folder is what it
  would upload from the build step, never from `dist/`.
