# Privacy labels: Legal.jsx, PrivacyInfo.xcprivacy and App Store Connect

Apple compares three things: the Privacy Policy (`src/screens/Legal.jsx`), the
app's privacy manifest (`ios/App/App/PrivacyInfo.xcprivacy`) and the App
Privacy answers Landy enters in App Store Connect (App Privacy, Data Types).
This table keeps them in step. Change all three in the same PR when the app
starts or stops collecting something. Last checked 2026-12-31.

"Collected" follows Apple's meaning: the data leaves the phone and we (or a
provider working for us) keep it longer than it takes to answer the request.
Data that stays on the phone (recent searches, the Pro and Trip Pass flags,
drafts) is not collected and gets no label.

No data type is used for tracking (`NSPrivacyTracking` is false, no tracking
domains). In App Store Connect, answer **No** to "Is this data used to track
you?" for every type below.

## Data types

| Data type (App Store Connect) | Legal.jsx wording (Privacy Policy) | PrivacyInfo.xcprivacy entry | App Privacy answer Landy enters |
| --- | --- | --- | --- |
| Contact Info: Email Address | What we collect, "Account info": your email address | `NSPrivacyCollectedDataTypeEmailAddress`, linked, not tracking, App Functionality | Collected. Linked to the user: Yes. Tracking: No. Purposes: App Functionality |
| Contact Info: Phone Number | What we collect, "Phone number": confirmed with a texted code, kept with the account by Firebase Authentication | `NSPrivacyCollectedDataTypePhoneNumber`, linked, not tracking, App Functionality (added 2026-12-31) | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality |
| Contact Info: Name | What we collect, "Account info": display name and username | `NSPrivacyCollectedDataTypeName`, linked, not tracking, App Functionality | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality |
| Contact Info: Physical Address | What we collect, "Home address" (optional, private to you) | `NSPrivacyCollectedDataTypePhysicalAddress`, linked, not tracking, App Functionality | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality |
| Location: Precise Location | What we collect, "Location": precise, only while using the app; How Mapr uses your data: sent to the AI provider with Mapr AI on | `NSPrivacyCollectedDataTypePreciseLocation`, linked, not tracking, App Functionality + Product Personalization | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality, Product Personalization |
| User Content: Photos or Videos | What we collect, "Photos"; How Mapr uses your data: photo checks (bonuses, missions, offline check-ins) with Mapr AI on | `NSPrivacyCollectedDataTypePhotosorVideos`, linked, not tracking, App Functionality | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality |
| User Content: Other User Content | What we collect, "Content you create": ratings, reviews, tips, trips, taste answers, Mapr chats | `NSPrivacyCollectedDataTypeOtherUserContent`, linked, not tracking, App Functionality + Product Personalization | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality, Product Personalization |
| Identifiers: User ID | Implied by "Account info" (your account) | `NSPrivacyCollectedDataTypeUserID`, linked, not tracking, App Functionality | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality |
| Identifiers: Device ID | What we collect, "Device info": push token, App Attest / App Check | `NSPrivacyCollectedDataTypeDeviceID`, linked, not tracking, App Functionality | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality |
| Usage Data: Product Interaction | What we collect, "Activity in the app": check-ins, picks opened, saved, skipped, rated; looked at in aggregate | `NSPrivacyCollectedDataTypeProductInteraction`, linked, not tracking, App Functionality + Product Personalization + Analytics | Collected. Linked: Yes. Tracking: No. Purposes: App Functionality, Product Personalization, Analytics |
| Other Data: Other Data Types | What we collect, "Activity in the app": how you heard about the app | `NSPrivacyCollectedDataTypeOtherDataTypes`, linked, not tracking, Analytics | Collected. Linked: Yes. Tracking: No. Purposes: Analytics |

## Checked and not declared

| Data type | Why there's no label | Add it when |
| --- | --- | --- |
| Purchases: Purchase History | Mapr Pro and Trip Pass are bought through StoreKit. The app keeps the Pro and Trip Pass flags on the phone only (`lh.storePro.{uid}`, `lh.tripPass.{uid}` in `src/lib/offlineCheckins.js`); nothing about a purchase is sent to our servers (no `appAccountToken`, no server receipt check). The server's `entitlements/{uid}` doc is written by an admin, not by a purchase. | A server starts receiving or storing purchases (App Store Server API, receipt validation, RevenueCat): then Purchase History, linked, not tracking, App Functionality. |
| Search History | Recent searches stay on the phone (`src/lib/recentSearches.js`, localStorage). Search text sent to Google Places or to smart search is used for that one answer and not stored by us (`api/_lib/aiCallLog.js` logs no user text). | Searches are stored on a server. |
| Diagnostics: Crash Data, Performance Data | No crash or performance SDK is in the app on main (2026-12-31). | **The crash-reporting PR must add `NSPrivacyCollectedDataTypeCrashData` (and `PerformanceData` if it measures performance) to PrivacyInfo.xcprivacy, a line to Legal.jsx, and the matching App Store Connect answer, in the same PR.** |
| Contacts, Health, Financial Info, Sensitive Info, Browsing History, Audio, Coarse Location, Advertising Data | Not collected. | |

## AI providers (third-party partners)

With Mapr AI on (`src/lib/aiConsent.js`), messages, location, taste, trips
and photos go to Meta Platforms (Muse Spark) and Anthropic (Claude). They are
service providers acting for us, so they don't change any row above: the same
types are already declared as collected and linked. In App Store Connect the
answers above already cover data a provider processes for us. Legal.jsx names
both under "How Mapr, our AI assistant, uses your data" and "Service
providers".

## Info.plist strings (for reference)

- `NSLocationWhenInUseUsageDescription`: the only location string. There is
  no Always string (Background Location is off, `ALWAYS_LOCATION_ON` false).
- `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`,
  `NSPhotoLibraryAddUsageDescription`: camera photos for check-ins, reviews
  and new landmarks, library picks, and saving camera photos to Photos.
- `ITSAppUsesNonExemptEncryption` false: the app uses only HTTPS and the
  operating system's own encryption (checked 2026-12-31: no crypto library,
  only `crypto.randomUUID` / `getRandomValues` for IDs).

`src/lib/privacyManifest.test.js` parses both plists and fails if these drift.
