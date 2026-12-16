# Brand assets for outside ratings

## Google Maps logo

Google prefers its Google Maps logo over the text "Google Maps" beside its
ratings. Download Google's attribution assets zip
(https://developers.google.com/static/maps/documentation/images/Google_Maps_Attribution_Assets.zip)
and copy two SVGs here, unchanged:

- `google-maps-logo-on-dark.svg`: the non-outlined logo made for dark
  backgrounds (white text).
- `google-maps-logo-on-light.svg`: the non-outlined logo made for light
  backgrounds (dark gray text).

Until both files exist, the app shows the text "Google Maps" instead.

## Landmark Hunters wordmark

`landmark-hunters-logo.png` is the owner's own wordmark file (2026-12-16),
272x90, shown as the onboarding logo (`OfficialOnboardingFlow.jsx`). Keep it
byte for byte: never redraw, re-encode, resize, crop or recolour it.
`src/screens/onboardingLogo.test.js` checks its SHA-256. It has a white
background, so in dark mode it sits on a white plate.
