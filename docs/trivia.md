# City trivia

A quiz per city (item 21, 2026-12-18; Park City first): three rounds of 10
questions, easy to hard, each about a place in the city, with its picture.
The server judges every answer and sends the right one back (with a fact
and its source) only after the answer is recorded. Finishing a round counts
toward the day's solo streak. No points.

The engine is generic: **a new city is data only.** Nothing in the code
names Park City.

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
to it. Files: `src/data/landmarkQuiz/` (one JSON per region, keyed by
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
     "difficulty": 1,
     "landmarkId": "historic-main-street-park-city",
     "image": "https://commons.wikimedia.org/wiki/Special:FilePath/...jpg?width=1200",
     "question": "...?",
     "options": ["...", "...", "...", "..."],
     "fact": "One sentence, stated by the source.",
     "source": "https://..."
   }
   ```

   - A multiple of 10 questions, in play order: questions 1-10 are round
     1, 11-20 round 2, 21-30 round 3. `difficulty` is 1 (easiest) to 5
     (hardest) and never goes down (the words `easy`, `medium`, `hard`
     also work, as 1, 3 and 5). A round's label on the intro comes from
     it: 1-2 Easy, 3 Medium, 4-5 Hard ("Easy to medium" for a mix).
   - Exactly 4 options. **No answer of any kind** (`answer`, `correct`,
     `correctIndex`, ...): the file is public and ships in the app.
   - `image`: a Wikimedia Commons URL. Its credit comes from
     `src/data/imageCredits.js`, the landmark's own `imageCredits`, or an
     `imageCredit` `{ author, license, licenseUrl, pageUrl }` on the
     question; it shows as the (c) badge on the photo. No `image`: the
     landmark's own photo (`LandmarkThumb`).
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

That's all: the Itinerary shows "Play <City> trivia" under that city's
trips (`src/components/CityTriviaEntry.jsx`) once the question file exists,
and `/trivia/<cityId>` plays it. Until `CITY_TRIVIA_ON` is on
(`src/lib/featureFlags.js`) only the admin sees either.

## How it works

- **Client** (`src/lib/triviaQuestions.js`): each question file is its own
  lazy chunk (`import.meta.glob` over `scripts/trivia/*.questions.json`),
  loaded when the quiz opens. No copy step.
- **Server** (`api/_lib/triviaGame.js`, entry points
  `api/trivia-round-start.js` and `api/trivia-answer.js`; `vercel.json`
  ships `scripts/trivia/*.questions.json` with both):
  - `POST /api/trivia-round-start { cityId, set }` returns `{ roundId,
    qids }`, the 10 ids of that round in order. It refuses ("This quiz
    isn't ready yet") until the city's answers are uploaded, and writes
    the round's ledger `trivia_rounds/{uid}_{roundId}`.
  - `POST /api/trivia-answer { cityId, qid, choice, roundId }`: in one
    transaction it reads the round, refuses an unknown round or a question
    not in it, refuses a second answer to the same question in the round
    (409, nothing about the right answer), records `{ choice, correct }`,
    and only then returns `{ correct, correctIndex, fact, source,
    answered, total, score, complete }`.
  - Both: `pointsAppCheckGate`, a signed-in account (`verifyIdToken`),
    per-account rate limits (30 round starts, 120 answers per 10 min).
  - The answer key is cached per function instance once found.
- **Streak**: the answer that completes a round (all 10 recorded) sets
  `streak_activity/{uid}_{dayId}.quiz = true` in the same transaction
  (`dayId` from `userDayKey`, the streak's pinned zone), once a day. The
  app then calls `close-solo-streak-day`, which counts any true flag in
  that doc as a secured day (`api/_lib/closeSoloStreakDay.js`).
- **Guests** can play. Their round counts the same way, but
  `close-solo-streak-day` refuses guests, so the day is only secured if
  they sign up that day (same uid). The end screen says so.
- **Rules** (`firestore.rules`): `trivia_answers`, `trivia_rounds` and
  `streak_activity` are server only, no app reads or writes, admin
  included.
- **No points.** The owner asked only for the streak. (A landmark's own
  trivia mission after a check-in is a different thing and still pays
  +10: `api/_lib/missionAnswer.js`.)
