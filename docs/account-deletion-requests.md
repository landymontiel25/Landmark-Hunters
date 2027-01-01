# Deleting an account by email request

For someone who can't sign in and asks, by email, for their account to be
deleted (the support page and the canned "Delete my account" reply promise
this). Anyone who can sign in should use Settings > Account > Delete Account
in the app instead.

The tool is on the admin dashboard: Tools > "Delete an account on request".
It calls `api/admin-jobs.js` (`action: 'delete-account-on-request'`), which
runs `api/_lib/adminAccountDelete.js`: the same wipe as Delete Account in the
app (`api/_lib/accountWipe.js`, Firestore and Storage), then deletes the
Firebase sign-in.

## Steps

1. Check the request came from the email address on the account. If it came
   from any other address, don't delete: reply asking them to write from the
   account's own email, or to sign in and use Delete Account.
2. Open the admin dashboard, Tools, "Delete an account on request".
3. Enter the account's email (or its uid, from the Firebase console), then
   type it again exactly in the confirm field.
4. Enter a reason without personal data, for example "Email request,
   2026-12-31". It is kept in the audit record.
5. Press Delete account.
   - "Deleted": the data is wiped and the sign-in is gone. Note the audit
     record id in your reply thread.
   - "No account has that email or uid": nothing was deleted. Ask which
     email they signed up with (a Google or Apple sign-in may use a
     different one).
   - A failed-steps or sign-in message: nothing is lost by pressing it
     again; the sign-in is kept until the wipe finishes cleanly.
   - "That's the admin's own account": the tool won't delete the admin.
   - "The admin pointer ... has no uid": nothing was deleted. Open the app
     signed in as the admin once (that writes `admin_pointer/current`), then
     try again.
   - "The wipe stopped with an error": the sign-in was kept and the audit
     says `outcome: 'error'`. Press it again.
6. Reply that it's done, and remind them that deleting the account doesn't
   cancel an App Store subscription (iPhone Settings > your name >
   Subscriptions).

## What it does and keeps

- Removes everything the account owns, as the in-app Delete Account does.
  Check-ins stay, scrubbed of name, photos and location, for everyone
  else's leaderboard history. A guest account's check-ins are deleted.
- A wipe with an error keeps the sign-in, so the tool can be run again.
  The nightly job also wipes data left by accounts deleted any other way
  (`sweepDeletedAccounts`).
- The admin's own account is refused, and so is every request while
  `admin_pointer/current` has no uid (it fails closed).
- The dashboard shows only a summary (deleted or not, failed step count,
  audit id), never the account's data.

## Audit record

Each run that reaches the wipe adds a doc to `account_deletion_audit`
(server only; no Firestore rule, so no client can read or write it):
`adminUid` (from `admin_pointer/current`), `via: 'admin-dashboard'`,
`targetUidHash` (a SHA-256 of the uid, never the uid or email), `lookedUpBy`
(email or uid), `guest`, `reason`, `outcome` (`deleted`, `wipe-errors`,
`sign-in-not-deleted` or `error`), `failedSteps` and `at`. To check whether an account
was deleted, hash its uid the same way (`uidHash` in
`api/_lib/adminAccountDelete.js`) and look for that value.
