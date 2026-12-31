# Canned support replies

Drafted 2026-12-31 for `supportlandmarkhunters@gmail.com`. Each one is true
of the app as it ships (check the switches named before sending). Fill the
[brackets], cut what doesn't apply, and sign off as Landmark Hunters
support. Never ask for a password or card number. The public page with the
same answers is https://landmarkhunters.com/support.

## 1. Can't sign in

> Hi [name], sorry you're stuck. A few things that fix most sign-in problems:
>
> - In the iPhone app, sign in on the Profile tab with your email and
>   password. Google sign-in is on the website only, so if you made your
>   account with Google, sign in at landmarkhunters.com instead.
> - Forgot your password? Tap "Forgot password?" under the sign-in form and
>   we'll email you a reset link. Check spam if it doesn't show up.
> - New account with an email and password? Open the verification email we
>   sent; your points wait until the email is verified.
> - If you used the app as a guest and then signed up with an email that
>   already had an account, the app signed you into that older account, and
>   the guest progress didn't carry over.
>
> If none of that works, tell me the email on the account and what the app
> says when it fails, and I'll look into it.

## 2. Location isn't working

> Hi [name], thanks for writing. Landmark Hunters only uses your location
> while the app is open ("While Using the App"). It never asks for "Always".
>
> To check it: iPhone Settings > Privacy & Security > Location Services >
> Landmark Hunters > While Using the App, with Precise Location on. Then
> close the app fully and open it again. Indoors or under cover the signal
> can be weak, so step outside for a moment if the map can't find you.
>
> Without location the app still works: search a city on the Landmarks tab
> or plan a trip on the Itinerary tab. Still not right? Tell me your iPhone
> model, iOS version and what you see.

## 3. A check-in didn't count

> Hi [name], sorry about that. Right now the "be at the place" distance check
> is off, so a check-in itself works from anywhere (we ask people to only
> check in where they really are). If the points didn't show, it's usually
> one of these:
>
> - Points are paid after our server checks the visit, so they can take a
>   moment, and they wait for a connection if you were offline.
> - Only one visit per place per day pays. The first visit to a place pays
>   100, the second 20, the third 10, and none after that.
> - Check-ins within half a mile of your saved home don't earn points.
> - As a guest, points wait until you create an account (and, with email
>   sign-up, verify your email).
> - Free accounts get 5 offline check-ins a day.
>
> If none of these fit, send me the place, the date and roughly the time
> (and your account ID from Settings > Help > Contact support), and I'll
> check it.

Check `CHECKIN_RADIUS_ON` in `src/lib/maprConstants.js` before sending: if
it's back on, replace the first paragraph with "you need to be at the place,
with location on and a good GPS signal".

## 4. Delete my account

> Hi [name], you can delete your account yourself in the app: Settings >
> Account > Delete Account, type DELETE and enter your password (a Google
> account confirms with Google, a guest needs no password).
>
> It erases your profile, reviews, photos, friends, streaks, Mapr chats, the
> trips you own and your tips, then signs you out. Your check-ins stay for
> scoring, without your name or photos. It can't be undone.
>
> If you can't get into the app, reply from the email address on the account
> and I'll delete it for you and confirm when it's done.
>
> One more thing: deleting the account doesn't cancel an App Store
> subscription. If you have Mapr Pro, cancel it in iPhone Settings > your
> name > Subscriptions.

For an email request: confirm the sender matches the account's email before
deleting, and reply when it's done. There's no admin tool for this yet: the
only delete path is the user's own (`api/account.js`, which runs
`api/_lib/accountWipe.js`). How to do it for someone locked out is an owner
decision (listed in `docs/open-work.md`).

## 5. Billing, cancel or refund

> Hi [name], Mapr Pro and the Trip Pass are bought through the App Store, so
> Apple handles the payment, and we can't see or change it from our side.
>
> - To cancel or change your plan: iPhone Settings > your name >
>   Subscriptions > Landmark Hunters, or apps.apple.com/account/subscriptions.
>   You keep Pro until the end of the period you paid for.
> - For a refund: reportaproblem.apple.com, sign in with your Apple Account,
>   find the purchase and choose "Request a refund". Apple decides refunds.
> - Paid but Pro isn't showing? Open the Mapr Pro screen and tap Restore
>   purchases, signed in to the same Apple Account you paid with.
>
> If Restore doesn't fix it, send me the date of the purchase (never card
> details) and I'll take a look.
