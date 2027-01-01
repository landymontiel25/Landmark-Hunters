# Moderation (user-generated content)

How Landmark Hunters filters, queues and removes what people post, and the
24-hour process a person follows (App Store guideline 1.2: a filter, a way
to report, a way to block, and action on reports within 24 hours).

Who staffs it: **[OWNER TO SUPPLY]** (primary and backup, and the hours
each covers).

## 1. The filter

One word filter, `src/lib/textFilter.js` (built on the tip filter's lists in
`src/lib/tipFilter.js`), checks every piece of text other people read
before it shows. Two tiers:

| Tier | What | Result |
| --- | --- | --- |
| Block | unambiguous slurs, explicit threats ("kill yourself", "I'll hurt you") | refused with "That has words we don't allow here. Change them and try again." |
| Hold | profanity, spam ("DM me", "promo code"), a phone number written like one (separated groups or a leading +), an email | depends on where the text goes (below) |

Words with an ordinary use in place text are in neither list: "this hike will
kill you", "bombed in 1945", Offa's Dyke, Coon Rapids, "Rape of the Sabine
Women", "nude sculptures", "check out", Scunthorpe, Penistone, Middlesex,
Essex, Dickinson, Cockermouth. Every tier matches whole words, so a listed
word inside a longer one never trips. Handles and display names are the
exception: the long, unambiguous slurs and "fuck" and "shit" are refused
anywhere in them ("ilovenigga", "bigfuckguy", "shitlord"; "shita" is left
alone so Yamashita passes), and a few more at the start of a word. A shared
trip's title may hold the held words real places are named with ("Bastard
Peak", the Cock Inn); a rating that says them is held. `src/lib/textFilter.test.js` keeps a false-positive corpus that
must pass and a true-positive corpus that must still block or hold; add to
both when a report shows the filter wrong.

| Where | Block tier | Hold tier | Enforced by |
| --- | --- | --- | --- |
| Rating comments | refused | saved with `held: true`, hidden from everyone but the author and the admin until approved | app, then `firestore.rules` (`reviewCommentNewOk`, `reviewCommentEditOk`, `reviewHiddenOk`) |
| Replies under a rating | refused | not posted: sent to `api/safety.js` (`hold-reply`), which re-checks it on the server and keeps it in the queue; posted only if approved | app, server, and `firestore.rules` (a reply that is blocked or held can't be written) |
| Tips | refused | `status: 'held'` (unchanged), alert sent | server only (`api/post-tip.js`) |
| Bio, display name (the first one from sign-in too; the app saves "Explorer" instead), @username, shared trip title, the name shown on a rating, reply, check-in or leaderboard row | refused | refused | app, then `firestore.rules` (`profileDetailsOk`, `usernames`, `sharedItineraryOk`, `userNameOk`); names the server writes on a leaderboard row show as "A traveler" (`cleanUserName`), and a held reply's name as "Explorer" |
| Stop names on a shared trip link | the stop goes out as its id | allowed (real place names) | app, then `firestore.rules` (`sharedItineraryOk`) |
| Added landmarks (name, summary, facts) | refused | allowed (every one already waits for approval; the flags show on the Content page) | app, `api/verify-landmark.js`, `firestore.rules` |
| Group trip and Mapr project names, a love note or "why it changed" note on a rating | refused | allowed (friends you invited only) | app, then `firestore.rules` (trip and project names) |

Why this pattern: reviews, replies and profiles are written by the app
straight to Firestore under the rules, in transactions that also move the
place's rating totals. Moving all of that behind a server route would
rewrite the rating path. Instead the rules carry a generated copy of the
filter (`blockedText`, `heldText`, `blockedName`), and a held comment must
carry `held: true`, which only the admin (Admin SDK) clears. The rules copy
can't undo spacing tricks ("f a g"), so the app's check is the full one and
the rules are the floor; `src/lib/textFilter.test.js` fails if the rules
copy drifts from `RULES_PATTERNS`. Replies are the one place a hold goes
through a server route, because a reply list can't be filtered by the
rules per reply.

Not filtered: Mapr chat messages inside a shared Mapr project (seen only by
the members the owner invited; reportable by reporting the project owner's
profile). Old text saved before the filter stays until someone edits it or
reports it.

## 2. Report and Block

Every report goes through `api/safety.js` (or `api/tips.js` for a tip) into
the **`reports`** collection: one doc per report and one per held comment or
reply. It is server-only (`firestore.rules` denies every client). Each new
doc calls `sendAlert` (`api/_lib/alert.js`), which posts to
**`ALERT_WEBHOOK_URL`** (a Slack-style incoming webhook set in the app's
Vercel environment; with it unset nothing is sent). The alert says what kind
of thing was reported and where to look, never the text or who reported.
Alerts are throttled: at most one per kind (report, held) every 5 minutes
per server instance, and the next one says how many were held back (a
failed post starts no window and keeps its count), so a
burst of reports can't flood the channel. Nothing is lost: every report is
in the queue.

Two reports from different people still hide a comment, tip or added
landmark for everyone at once (as before), without waiting for a person.

Block: a block from either side hides the two people from each other
everywhere: comments, replies, tips (server), a place's shared picture, the
Feed (server), friends lists, the global and friends leaderboards, regional
and reputation boards (server) and profiles. The app gets both directions
from `GET /api/safety` (`src/lib/safetyApi.js`). It mixes your blocks with
theirs, so someone who compares it with their own block list could infer
who blocked them; the same is true of any app where blocked content
disappears.

## 3. The 24-hour process

1. **Alert.** A message arrives from `ALERT_WEBHOOK_URL`: "New report on a
   rating comment (offensive)..." or "The word filter held a reply...".
   Held tips alert too. If `ALERT_WEBHOOK_URL` is not set, nobody is told:
   check the queue at least daily.
2. **Open the queue.** Admin dashboard (`admin-dashboard/`, its own Vercel
   project) → **Content** → **Reports**. Each card shows the kind, the text
   and photo links as reported, the reasons, how many people reported it,
   whether the filter held it, and the account behind it (uid). Added
   landmarks and tips have their own lists on the same page (as before).
3. **Decide within 24 hours of the alert.** Each button goes through
   `api/admin-jobs.js` (`report-decide`) and closes every open report on
   that item:
   - **Dismiss**: nothing wrong. Reports close; a rating hidden by reports
     or held by the filter comes back; a held reply is posted.
   - **Remove content**: the reported thing goes. A rating keeps its score
     but loses its comment (or, for a photo report, its photos); a reply is
     deleted; a tip is removed (its author can't post there again); an
     added landmark is rejected; a profile loses its bio, link and
     picture; a shared trip link is deleted; a place's shared picture is
     taken down.
   - **Eject user**: the account behind it is disabled (it can't sign in
     again and the app's API refuses its token at once; Firestore may
     accept its current token for up to an hour). Its content stays:
     press **Remove content** too when it should go. Re-enabling an
     account is done in the Firebase console (Authentication → the user →
     Enable).
4. **Threats or illegal content.** Remove it and eject the account, then
   follow **[OWNER TO SUPPLY: escalation contact and steps]**.
5. **Offensive usernames.** The filter stops new ones; an old one can only
   be fixed by ejecting the account (Remove content clears bio, link and
   picture, not the handle).

## 4. Where Report and Block are in the app (App Review notes)

Signed in with a non-guest account:

- **A comment on a place:** open any place (Map tab → tap a pin → the
  place's page, or search) → scroll to **Comments** → under someone else's
  comment: **Report**, **Report photo** (when it has photos) and **Block**.
- **A reply:** same place page → **Comments** → **Replies** under a comment
  → **Report** under someone else's reply.
- **A tip:** **Feed** (in a city that has one) → under each tip:
  **Report** and **Block**.
- **An added landmark:** open the landmark someone added → **Report this
  landmark** under the check-in button.
- **A place's shared picture** (a user's photo used as the place's
  picture): that place's page → **Report this place's photo** under the
  check-in button.
- **A profile:** open someone's profile (Profile tab → Friends row, or
  Following / Followers → a person; or a friend's name on a leaderboard →
  **See full profile**) → bottom: **Report**, then **Block**.
- **A shared trip link** (`/i/<id>`, Mapr and trip planner output shared
  publicly): open the link signed in → **Report this trip** under the stops.
- **What you reported and who you blocked:** **Settings** → Privacy →
  **Blocked & Reported** (Unblock is there too).

Every Report and Block asks first ("Report this ...?" / "Block @name?")
with Cancel and a confirm button.
