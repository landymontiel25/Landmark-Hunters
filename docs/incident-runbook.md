# Incident runbook (one page)

Written 2026-12-31 for launch. For when something is broken for real users.
Steps marked **OWNER** need Landy signed in to Vercel, Firebase, GitHub or
App Store Connect. Never test fixes against production; never force-push.
Times to users and the owner in Eastern Time.

## 0. First five minutes

1. What broke, since when, for whom (web, iPhone, everyone)? Check the
   Vercel deployment list, the Actions tab (Deploy Firestore Rules) and the
   support inbox (`supportlandmarkhunters@gmail.com`).
2. Did a deploy just happen? If yes, roll it back first (1 or 2), debug after.
3. Web code reaches iPhone users only in a new build; server code (`api/`)
   and Firestore rules reach everyone at once. Pick the right lever.

## 1. Server or website broke: Vercel instant rollback (OWNER)

- Vercel dashboard > the project > **Deployments** > the last good
  Production deployment > **...** > **Instant Rollback** (or **Promote to
  Production** on an older one). Takes seconds, no rebuild.
- CLI: `vercel rollback` (previous production) or
  `vercel rollback <deployment-url>`; `vercel promote <deployment-url>`.
- After a rollback Vercel stops auto-promoting new `main` deploys until you
  promote one again. Then fix forward: a revert PR (`git revert -m 1 <merge sha>`
  on a new branch), merge, check it, and promote it.
- Crons (`/api/mapr-nightly`, `/api/study-summary`) run on whichever
  deployment is live.

## 2. Firestore or Storage rules broke: deploy the previous rules

Rules only deploy from GitHub through `.github/workflows/deploy-firestore-rules.yml`
(runs `npm run test:rules` first).

- Fastest (OWNER): Firebase console > Firestore > **Rules** > history, pick
  the last good version, **Publish**. Same for Storage > Rules. Then make
  `main` match it (below), or the next rules merge overwrites the fix.
- Through the repo: on a new branch `git revert -m 1 <merge sha of the rules PR>`,
  open a PR, merge. The workflow deploys on merge. Or, to deploy before
  merging, Actions > Deploy Firestore Rules > **Run workflow** on the revert
  branch.
- Check: Actions run is green, then sign in on a test account (never prod
  data writes from a test) and load the screen that failed.

## 3. A bad iPhone build: pause phased release (OWNER)

- App Store Connect > the app > the live version > **Phased Release for
  Automatic Updates** > **Pause Phased Release** (up to 30 days total). New
  users and manual updates still get the build; automatic updates stop.
- If the build must not reach anyone else: **Remove from Sale** is the last
  resort (it hides the whole app). Prefer a fix build.
- Can the bug be fixed on the server (`api/`) or with a switch read from the
  server? Do that first: it reaches the bad build without review.

## 4. Expedited review (OWNER)

- Upload the fix build (raise `CURRENT_PROJECT_VERSION`), submit it, then
  https://developer.apple.com/contact/app-store/?topic=expedite. Say what's
  broken, how many users it hits, and that the fix is the only change.
  Use it for real breakage (crash on launch, data loss, can't sign in), not
  features; Apple tracks how often it's asked.

## 5. User comms template

Post on the support page if it's long-running, reply to every email with:

> Hi, thanks for telling us. Since [time ET], [what's broken, in plain
> words]. [Your check-ins, points and trips are safe. / What's affected.]
> We've [rolled back the change / have a fix in review with Apple] and
> expect it to be working again by [time ET or "the next update"]. You
> don't need to do anything [or: the one thing to do]. Sorry for the
> trouble. Landmark Hunters support

Never promise points, refunds or dates you don't control. Refunds are
Apple's (https://reportaproblem.apple.com).

## 6. Support surge

- Use the canned replies in `docs/support-replies.md`; add an incident one
  from the template above and reuse it.
- Label the thread in Gmail ("incident-YYYY-MM-DD"), answer the oldest
  first, one reply per person, and a short "fixed" follow-up to the label.
- Note real bug reports in Settings > Report a Bug's admin tab or
  `docs/open-work.md`.
- After: a few lines in `docs/open-work.md`: what broke, how it was found,
  what fixed it, what stops it next time.
