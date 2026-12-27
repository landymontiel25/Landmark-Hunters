# City trivia

A quiz per city (item 21, 2026-12-18; Park City first). Since 2026-12-25
(owner) it is one regular quiz per city, no Easy or Hard: the city's bank
of up to 100 questions splits into slots of 10, "Quiz 1" ... "Quiz 10",
each question about a place in the city, with its picture. The server
judges every answer and sends the right one back (with a fact and its
source) only after the answer is recorded. Finishing a slot counts toward
the day's solo streak and pays points (best score only per slot, up to
100), and the server keeps each account's slot progress.

The engine is generic: **a new city is data only.** Nothing in the code
names Park City.

## Park City category quizzes (2026-12-26, Park City only)

Park City also has category quizzes: one quiz per existing app category
(`INTERESTS` in `src/data/regions.js`) that has enough Park City places to
ask 10 sourced questions about. Included, with Park City place counts
counted 2026-12-26: Quiz 1 Art & Culture (19 places), Quiz 2 Sports (34),
Quiz 3 Food (65), Quiz 4 Parks & Nature (5), Quiz 5 Attractions (7). Left
out, with 0 Park City places each: Nightlife, Stadiums, Formula 1
Circuits, Airports, 10/10 Benches, Shopping, Tech & Startups and Campus
Life. Miami and the regular Park City city quiz are unchanged.

They are their own bank in this same engine, not a re-cut of the Park City
slots, so the regular slots keep their progress and paid bests:
`scripts/trivia/park-city-categories.questions.json` (50 questions, 41
places, each question carrying its `category`, its fact copied verbatim
from that place's catalog facts with the catalog's source), answers in
Firestore `trivia_answers/park-city-categories` (uploaded from the private
file outside the repo, same upload step below), progress in
`trivia_progress/{uid}_park-city-categories`. Slots, points (best score
only per slot, up to 100), server judging and the streak rule are exactly
the city quiz rules below. Until the answers are uploaded the server
refuses to start a round ("This quiz isn't ready yet"), like any city.

The picker (`src/components/ParkCityCategoryQuizPicker.jsx`, slot and
category definitions in `src/lib/parkCityCategoryQuiz.js`) is the owner
design of 2026-12-26: warm cream page (deep warm brown in dark mode),
the app's bundled Park City cover photo as the hero, TRIVIA PARK CITY
eyebrow, serif "Park City quiz" title, a teal to gold score card with a
gold progress ring (earned is the sum of bests, total possible is 100 per
category quiz), two-column photo cards in slot order, each card its own
color (pink to rose, green, orange to amber, brown to gold, teal), the
category named on the photo and the pictured place never named, best
score with 5 stars or "New, up to 100 pts", a gold progress bar, and a
dark "Friends this week" strip with the player's real weekly points and
rank among friends (no rank shown when no friend has a weekly entry).
Reached from the City side of "Test your knowledge" (its own row, never
in the city list) and from "Play the Park City category quizzes" at the
top of an open Park City trip. `/trivia/park-city-categories` plays it,
`?slot=n` opens a category directly.

## Landmark quizzes (separate)

Not this. A landmark quiz (2026-12-20) is 10 questions about one place,
opened from the trivia icon on its card and its page's top bar, and it
pays points: each account's first 3 completions of a place's quiz each
pay that run's score (up to 100 each); the 4th and later still play but
pay 0 (owner, 2026-12-25). The server counts them in `paidRuns` on the
ledger doc; a doc from before that counts its `runs` as paid, capped at
3, so nobody gets more than 3 paid runs in all. The quiz's first
question says beforehand whether the run will pay ("Earns points (N of
3 left)", or that it won't). Its questions **carry their answers and
ship in the app** on purpose, for instant offline grading; the server
re-grades a run and decides what it pays, never the app.
None of the rules below (no answers in the repo, the upload step) apply
to it. The city quiz screen reuses its layout (logo, photo, green and red,
Next, the big points circle and the Total points line) and its scoring weights. Files: `src/data/landmarkQuiz/` (one JSON per region, keyed by
landmark id), `src/components/LandmarkQuiz.jsx` (the quiz overlay) and
`api/_lib/landmarkQuiz.js` (`POST /api/landmark-quiz`, ledger
`landmark_quiz_scores/{uid}_{landmarkId}`).

## What a new city needs

1. **The public questions**, `scripts/trivia/<cityId>.questions.json`
   (`cityId` is the region id in `src/data/regions.js`, e.g. `park-city`).
   Either a bare array or `{ "cityId", "cityName"?, "questions": [...] }`.
   Each question:

   ```json
   {
     "id": "pc-01",
     "landmarkId": "historic-main-street-park-city",
     "image": "https://commons.wikimedia.org/wiki/Special:FilePath/...jpg?width=1200",
     "question": "...?",
     "options": ["...", "...", "...", "..."],
     "fact": "One sentence, stated by the source.",
     "source": "https://..."
   }
   ```

   - A multiple of 10 questions, at most 100, in play order: questions
     1-10 are slot 1 ("Quiz 1"), 11-20 slot 2, and so on. The app shows
     exactly questions / 10 slots, never an empty one.
   - Unique `id`s, and no question text twice in a city (spacing and case
     aside), so no slot repeats another.
   - Every question needs `landmarkId`, `question`, 4 `options`, `fact` and
     `source`.
   - `difficulty` is optional and shown nowhere. A file may still carry it
     (1-5, or `easy`, `medium`, `hard`); in any order.
   - Exactly 4 options. **No answer of any kind** (`answer`, `correct`,
     `correctIndex`, ...): the file is public and ships in the app.
   - The photo over each question is always the question's landmark from
     the catalog (`LandmarkThumb`, with its credit). `image` (optional)
     leads only when it is one of that landmark's catalog `images`;
     anything else is ignored.
   - `source`: an https URL (or `{ url, title }`) that states the fact.
     The repo's fact rules apply (CLAUDE.md): no prices, hours, ratings or
     opinion words.
   - `src/lib/trivia.test.js` checks every file in `scripts/trivia/`;
     `node scripts/trivia/check-questions.mjs <file>` also checks each
     fact, source and image against the landmark's own data (it reads
     the Park City catalog; point it at the new city's).

2. **The private answers**, a file **outside the repo** (the repo is
   public), e.g. `~/.landmark-hunters/trivia-answers/<cityId>.answers.json`:

   ```json
   { "cityId": "park-city", "answers": { "pc-01": 2, "pc-02": 0 } }
   ```

   One index (0-3, into `options`) for every question id, nothing else.
   Never commit it; `src/lib/trivia.test.js` fails if an `*.answers.json`
   file or an answers map shows up in `src/`, `public/` or
   `scripts/trivia/`.

3. **Upload the answers** to production (owner, with the service account):

   ```sh
   node scripts/trivia/upload-answers.mjs ~/.landmark-hunters/trivia-answers/<cityId>.answers.json --dry-run
   FIREBASE_SERVICE_ACCOUNT="$(cat /path/to/service-account.json)" \
     node scripts/trivia/upload-answers.mjs ~/.landmark-hunters/trivia-answers/<cityId>.answers.json
   ```

   It refuses a file inside the repo, checks the answers against the
   public question ids (every question answered, no extras, each 0-3) and
   the question file itself, prints the project, then writes
   `trivia_answers/{cityId}` = `{ answers, updatedAt }` (replacing what was
   there). With `FIRESTORE_EMULATOR_HOST` set it writes to the emulator.
   Warm API functions keep the answers they read until their next cold
   start (minutes); a city with no answers yet is looked up every time.

That's all: once the question file exists, "Play the <City> quiz" sits at
the top of that city's opened itinerary, solo and group
(`src/components/CityTriviaEntry.jsx`), the "City" side of "Test your
knowledge" (`src/components/QuizHub.jsx`) gets a row for it, and
`/trivia/<cityId>` plays it. `CITY_TRIVIA_ON` (`src/lib/featureFlags.js`)
is on for everyone, guests too (owner, 2026-12-25); turned off, only the
admin would see any of them.

Helpers for other screens (`src/lib/triviaQuestions.js`):
`cityQuizCities()` (the city ids with a question file) and
`cityQuizPath(cityId, slot?)` (`/trivia/<cityId>`, or `?slot=n`, which
opens that quiz directly).

## How it works

- **Screen** (`src/screens/TriviaQuiz.jsx`): a slot picker, "Quiz 1" ...
  "Quiz n", each "New" or "Completed" with its best score; any slot can be
  picked, and the end screen offers the next new one. A question uses the
  landmark quiz's layout (`LandmarkQuiz.jsx` and its CSS): the logo
  centered at the top, the landmark's photo, the question, four answers;
  green right, red wrong; Next only after an answer, exactly one question
  on, never by itself. The end screen shows the score out of 100, "Points
  earned" (the server's `delta`) and "Total points this week" (or month or
  year: `useMyPoints`, the same live leaderboard entry the header's trophy
  chip shows, so the two never disagree). Guests see "Sign in to earn points".
  Under the points, "Your standing" (`src/components/QuizStandings.jsx`,
  2026-12-25, the landmark quiz too): the completing answer (and the
  landmark quiz's save) sends `period` (useMyPoints' Week / Month / Year)
  and gets back `standings` from `api/_lib/quizStandings.js`, read after the
  paying transaction: your rank among friends with an entry for that period
  (the Profile Friends board's rule), the friend just above and just below,
  and how many places this run moved you; with no friend on that board,
  "You're #N of M" overall plus an "Add friends" button. "Before" is your
  points before the run (city quiz: read in the paying transaction and kept
  on the round as `standingsBase`) against the others' current points. When
  the streak day the quiz secured pays right after, the screen asks
  `POST /api/trivia-answer { standingsFor: roundId }` for standings
  recounted from that base ("+42 points with today's streak" when the sums
  match). Null (a guest, an error, a read over 1.5 s, a failed refresh)
  shows nothing.
- **QuizHub** ("Test your knowledge", the Itinerary tab's full list): a
  "City" | "Landmarks" switch. Landmarks is the landmark quiz list; City
  is a row per city quiz this account may see. No city quiz to show: no
  switch. A trip's own list stays landmarks only.

- **Client** (`src/lib/triviaQuestions.js`): each question file is its own
  lazy chunk (`import.meta.glob` over `scripts/trivia/*.questions.json`),
  loaded when the quiz opens. No copy step.
- **Server** (`api/_lib/triviaGame.js`, entry points
  `api/trivia-round-start.js` and `api/trivia-answer.js`; `vercel.json`
  ships `scripts/trivia/*.questions.json` with both):
  - `POST /api/trivia-round-start { cityId, set }` returns `{ roundId,
    qids }`, the 10 ids of slot `set` in order. It refuses ("This quiz
    isn't ready yet") until the city's answers are uploaded, and writes
    the round's ledger `trivia_rounds/{uid}_{roundId}`.
  - `POST /api/trivia-answer { cityId, qid, choice, roundId }`: in one
    transaction it reads the round, refuses an unknown round or a question
    not in it, refuses a second answer to the same question in the round
    (409, nothing about the right answer), records `{ choice, correct }`,
    and only then returns `{ correct, correctIndex, fact, source,
    answered, total, score, points, complete }` (`points` is the run's
    weighted score so far), plus `{ delta, best }` on the answer that
    completes the slot.
  - Both: `pointsAppCheckGate`, a signed-in account (`verifyIdToken`),
    per-account rate limits (30 round starts, 120 answers per 10 min).
  - The answer key is cached per function instance once found.
- **Streak**: the answer that completes a round (all 10 recorded) sets
  `streak_activity/{uid}_{dayId}.quiz = true` in the same transaction
  (`dayId` from `userDayKey`, the streak's pinned zone), once a day. The
  app then calls `close-solo-streak-day`, which counts any true flag in
  that doc as a secured day (`api/_lib/closeSoloStreakDay.js`).
- **Points and progress** (owner, 2026-12-25): a right answer is worth
  `TRIVIA_POINTS[i]` for its place `i` in the slot
  (`src/lib/landmarkQuizScoring.js`, 100 for a perfect slot). The answer
  that completes a slot, in the same transaction as the completion and
  streak writes, records `trivia_progress/{uid}_{cityId}` = `{ userId,
  cityId, slots: { "<n>": { best, paid, completions, lastAt } } }` and
  pays the score's improvement over what that slot already paid
  (`triviaImprovement`) to `users/{uid}.bonusPoints` and the weekly,
  monthly and yearly boards (`leaderboardPointWrites`), like a landmark
  quiz. A guest's finished slot raises `best` and `completions` but pays
  nothing and leaves `paid` alone, so the slot still pays once they sign
  up. The app reads its own progress doc directly (read-own rule) for the
  picker.
- **Guests** can play. Their round counts the same way, but
  `close-solo-streak-day` refuses guests, so the day is only secured if
  they sign up that day (same uid). The end screen says so, and that
  points need an account.
- **Rules** (`firestore.rules`): `trivia_answers`, `trivia_rounds` and
  `streak_activity` are server only, no app reads or writes, admin
  included. `trivia_progress` is written only by the server; an account
  reads its own (`resource.data.userId == request.auth.uid`). Pinned in
  `scripts/rules-test.mjs`.
- (A landmark's own trivia mission after a check-in is a different thing
  and still pays +10: `api/_lib/missionAnswer.js`.)
