# App Review notes (App Store Connect > App Review Information)

Drafted 2026-12-31 from the code on `main`. Paste the block under "Notes"
into App Store Connect, after filling every `[OWNER TO SUPPLY: ...]`.
Re-check each switch named here before every submission: the notes must
describe the build being reviewed, not the plan. Never paste a real password
into this file or any other file in the repo; type it only into App Store
Connect.

Switches this text assumes (check `src/lib/featureFlags.js` and
`src/lib/maprConstants.js` in the build you upload):

| Switch | Assumed | If different |
| --- | --- | --- |
| `ALWAYS_LOCATION_ON` | `false` | Add an Always location section and a way to trigger it. |
| `CHECKIN_RADIUS_ON` | `false` | Replace "Check-ins" below: check-ins then need you at the place. |
| `QUIZZES_ON` | `false` | Add where quizzes are and that they pay points. |
| `SIGN_IN_WITH_APPLE` | `false` | Mention the Apple button. |
| `PAYWALL_ON` | added by a separate PR; fill in its value | If off, drop the "Mapr Pro" section and don't attach the products. |
| `MAPR_PROVIDER` (Vercel env) | Anthropic, or Meta when `spark` | Keep the AI providers line true. |

## Contact (App Review Information fields)

- First and last name: [OWNER TO SUPPLY: contact name]
- Phone: [OWNER TO SUPPLY: contact phone]
- Email: [OWNER TO SUPPLY: contact email for App Review]
- Sign-in required: yes, a demo account is provided (below), though the app
  also works as a guest.
- Demo account: [OWNER TO SUPPLY: demo account credentials]
  Make it a non-admin account with a verified email, a username, at least 10
  ratings (so Mapr's picks show) and one finished trip. Not the owner's account
  and not an admin (admins see the Test tab).

## Notes (paste)

```
Landmark Hunters is a travel planner and landmark check-in app for iPhone. It is English only.

GUEST FLOW (no account needed)
On first launch the app starts as a guest. Onboarding opens right away: a short pitch, plan a first trip (pick a city, kinds of places and landmarks), an optional first check-in, a summary, then an optional sign-up. A guest can use the Map, Landmarks, Itinerary and check-ins. A guest's points are held until an account is created. Guests can't add friends, post tips or report content; those need an account.

DEMO ACCOUNT
To see the signed-in app, open the Profile tab and sign in with the demo account in App Review Information. It is a regular (non-admin) account with ratings, so Mapr's picks show.

LOCATION
The app asks for location "While Using the App" only. It never asks for "Always" and never reads location in the background. Location shows places and picks near you, plans routes and records where a check-in happened. If you deny it, the app still works: search a city on the Landmarks tab or plan a trip on the Itinerary tab.

CHECK-INS
Open any place (Map or Landmarks tab) and tap Check In. The "must be at the place" distance check is currently turned off, so a check-in works from anywhere and you can test it without travelling. Points are paid by our server after it checks the visit.

MAPR (AI)
Mapr is the app's AI guide (middle tab). It answers travel questions and plans trips. Your message and the context it needs (your taste profile, ratings and nearby places) are sent to our server and then to our AI provider: Anthropic (Claude)[OWNER: add "or Meta (Muse Spark)" if MAPR_PROVIDER=spark in production]. [OWNER TO SUPPLY: name and path of the Mapr AI permission screen once its PR is merged, for example "The first time you open Mapr, a screen explains this and asks you to allow it; you can decline and the rest of the app works."] Nothing is used for advertising or tracking.

USER-GENERATED CONTENT: REPORT AND BLOCK
- On a place's page, under any other person's comment: Report and Block. Two reports from different people hide the comment for everyone.
- On a place's page, under a tip ("From people who went"): Report (with a reason) and Block.
- A landmark someone added themselves: Report this landmark on its page.
- On a person's profile: Block.
- Settings > Blocked & Reported lists who you blocked (with Unblock) and what you reported.
- Terms of Service (Settings > Terms of Service) forbid objectionable content and abuse.

ACCOUNT DELETION
Settings > Account > Delete Account (red row at the bottom of the Account section). Type DELETE and enter the password. It erases the account and signs out. A guest can delete with no password. Users can also ask by email from https://landmarkhunters.com/support.

MAPR PRO (IN-APP PURCHASES)
[Only if PAYWALL_ON is on.] Mapr Pro is an auto-renewing subscription, monthly or annual, each with a 7-day free trial, plus a one-time Trip Pass for one trip. The Mapr Pro screen appears at the end of onboarding [OWNER TO SUPPLY: and in Settings > Mapr Pro, once that row is merged]. It shows the price, period and trial terms, Restore purchases, and links to the Terms and Privacy Policy. Restore purchases restores a sandbox purchase on a reinstall.

SUPPORT
https://landmarkhunters.com/support (no sign-in needed). Email: supportlandmarkhunters@gmail.com.
```

## What the notes must never say

No contest, sweepstakes, hunt mode, score engine, "Day 7 round", home screen
widget, language picker, quizzes or trivia (off), Always location (off),
direct Instagram or Facebook Stories buttons (off), Sign in with Apple (off),
or Google sign-in on iPhone (website only). `scripts/launchPromises.test.js`
guards the app's own copy for the same list.

## Before pasting, check on the build

1. Fresh install: onboarding starts as a guest, location prompt says While Using.
2. Sign in with the demo account on Profile; Mapr picks show on the Map tab.
3. Check in from a desk: it succeeds (radius off).
4. Report and Block show under another account's comment and tip.
5. Delete Account works on a throwaway account.
6. If `PAYWALL_ON`: sandbox purchase, then Restore purchases after reinstall.
7. https://landmarkhunters.com/support loads signed out, light and dark.
