# Outside ratings (Google)

**2026-11-10: Tripadvisor is removed completely** (server fetcher, UI, logo
check, `tripadvisorLocationId`, the Terra matching in
`scripts/match-rating-sources.mjs`, the allowlist file). Only Google remains;
the Tripadvisor notes below are history. Lookups were also cut: see Cost.

**2026-12-14: no error or empty line where a rating goes, and Google
lookups that can't work are no longer repeated.** See "Ratings that
wouldn't load (2026-12-14)" below.

Landmark cards and landmark pages show each place's Google Maps and
Tripadvisor rating, review count, a link to the source's page, and (on the
landmark page) short review quotes (up to 3 of the newest since 2026-12-08;
it was 2). The app's own Landmark Hunters rating shows next to Google's
(switched off until 2026-12-08).

**2026-12-08: every landmark surface shows Google's rating with its review
count** (owner decision; it overrides the old "never show ratings" design
rule). One component, `GoogleRatingLine`, draws it everywhere: "⭐ 4.6
(2,340 reviews) Google Maps", the rating never without its count and always
with Google's credit. Its states:

- **Rating:** the line above.
- **Loading:** a placeholder the size of the line (never a blank).
- **Google has none, or the lookup failed:** nothing at all (since
  2026-12-14; it was "No Google reviews yet", and "Google Maps rating
  couldn't load" for a failure). `src/lib/noRatingErrorText.test.js` fails
  if any text in `src/` says a rating couldn't load.
- **Signed out:** "Sign in to see Google reviews" (`GOOGLE_SIGNED_OUT_TEXT`).
  No lookup is made, so the line can't claim Google has none.
  `loadLandmarkRatings` resolves `{ google: null, signedOut: true }` with no
  call, and the line's status is `'signedOut'`; the Landmarks list passes
  `signedOut` to its cards, which never ask.

The Landmark Hunters average ("⭐ 4.3 · 12 Landmark Hunters ratings") is
always its own line or tag, apart from Google's. The Ratings section on a
landmark page shows only when it has something: Google's row, the sign-in
line, the Landmark Hunters row or the loading placeholder (since
2026-12-14; before, it never disappeared).

## Display (2026-12-08)

| Where | Shows |
| --- | --- |
| Landmarks card and search result (`RatingsCardLine`) | Google's line as a tag, and the Landmark Hunters tag beside it |
| Under a landmark's title (`HeaderRating`) | The same two (nothing for Google when it has no rating, the lookup failed, or the place can't be looked up) |
| Landmark page and itinerary stop (`RatingsSection`) | Google's row (rating, review count, up to 3 newest review excerpts, See reviews), or "Sign in to see Google reviews"; the Landmark Hunters row when it has one; no section at all when there's none of these (2026-12-14) |
| Map tab pin popup (`MapPopupRating`) | Google's line only (Google's map) |
| Itinerary stop card (`StopCard`) | Google's line under the name |
| Map tab picks: Picked for you sheet, Because you liked, Found by people like you, moods, meal, nearby interest (`PickCard`, `PickRow`) | Google's line, compact, looked up for the whole list at once (`useListGoogleRatings`) |
| Trip planner pick step and plan step (`PlanBuilder`), and its summary sheet (`LandmarkSummarySheet`) | Google's line, compact, from the same list lookup |
| Mapr chat place cards (`MaprStopRatings`) | Google's line, compact, and the Landmark Hunters average apart |

**Review excerpts.** A landmark page's Google row shows up to 3 of the
newest of Google's most relevant reviews (`GOOGLE_MAX_SNIPPETS` on the
server, `MAX_SNIPPETS` in `GoogleReviewExcerpts`), each with the author's
name, photo and link, stars, time and a link to the review, then Google's
note on how reviews are ordered.

- **Landmark Hunters average.** `landmark_ratings/{landmarkId}` (`sum`,
  `count`, `avg`), readable by anyone, loaded once by `RatingsProvider`.
  Each rating is one of three tiers saved as stars (I loved it 5, Ok 3, Not
  for me 1; `TIERS` in `src/lib/ratingFlow.js`), so `avg` is out of 5 and is
  shown as stars out of 5 with the count. A "% loved" can't be shown: the
  aggregate keeps only the sum and count, not how many of each tier. The
  landmark page's row says how it's counted. The key is the landmark ID with
  no region; IDs are unique across regions (`placePacks.data.test.js`).
- **Signed out.** Google's lookup needs an account, so a signed-out card
  shows "Sign in to see Google reviews" and the Landmark Hunters average,
  with no call.
- **Failed or paused lookups (2026-12-15, replaces 2026-12-14).** A
  transient failure is never final: a 429 that isn't a genuine cap (the
  quota store's "isn't available right now", which hit about 1 in 6
  requests at 8 at once), a 401, 408 or 5xx, a network error, a call with
  no answer in 15 s (`FETCH_TIMEOUT_MS`), or a 200 with no Google rating
  and no `googleNoRating`. That one lookup is asked again after a growing,
  jittered wait (`backoffDelay` in `src/lib/landmarkRatings.js`: 1-2 s, then
  doubling, up to 2.5-5 min), no sooner than the server's
  `googleRetryAfterMs` when it sends one, until a real answer comes; its
  line keeps the placeholder meanwhile. A place's backoff lasts the session,
  so a page you leave and reopen doesn't ask it again early. Every caller
  passes a signal that drops its lookups when it goes away (a line, a page,
  Popular's list, the Map's prefetch when it unmounts or its minute ends);
  one asked without a signal gives up after 5 failures
  (`MAX_UNWATCHED_ATTEMPTS`). Only a genuine
  cap, read from the 429's text, pauses every lookup: the burst limit ("Too
  many requests in a row") for a minute, your daily limit or everyone's for
  30 minutes, then they ask again. A lookup resolves
  `{ google: null, failed: true }` (nothing shown) only when nobody wants
  it any more (the page moved on, the line left the screen) or the server
  refused it for good (another 4xx). Places already answered this session
  still show (answers are kept in memory only, as before), and a card
  reuses a rating the place's page already loaded.
- **Google's terms are unchanged:** nothing from Google is stored, and its
  tag and row keep the "Google Maps" credit, set apart from the Landmark
  Hunters tag and row.

## Pieces

| Piece | File |
| --- | --- |
| Sources, switches, shared helpers | `src/lib/ratingSources.js` (`RATINGS_FLAGS`) |
| Per-landmark IDs | `src/data/ratingSourceIds.json`, keyed `region/id`: `{ googlePlaceId, tripadvisorLocationId }` |
| Filling the IDs | `scripts/match-rating-sources.mjs` (matching rules in `scripts/rating-sources/match.js`) |
| Endpoint | `api/landmark-ratings.js` (fetchers in `api/_lib/ratingSources.js`) |
| Client | `src/lib/landmarkRatings.js`, `src/lib/useLandmarkRatings.js` |
| UI | `src/components/ratings/` (`GoogleRatingLine`, the one Google line every surface uses; `RatingsCardLine` on each Landmarks card, plus the Landmark Hunters average; `HeaderRating` and `RatingsSection` on the landmark page; `GoogleReviewExcerpts` under the Google row) |
| List lookups | `src/lib/usePageRatings.js` (Landmarks pages), `src/lib/useTopRatings.js` (Popular), `src/lib/useListGoogleRatings.js` (picks, planner, summary sheet) |

The IDs live in one map instead of inside each landmark's own data: 2,253
of the 3,498 places sit in generated, content-hashed pack files
(`public/places/`), and editing them would change every pack's hash and the
manifest. The map is read only by the server, so the app download doesn't
grow. Each entry is still the two optional fields per landmark.

## Switches (`RATINGS_FLAGS` in `src/lib/ratingSources.js`)

- `cardLine: true`. The line on each Landmarks tab card. Turn it off if the
  billing report climbs (see Cost).
- `landmarkHunters: true` (since 2026-12-08). The Landmark Hunters average
  on cards, search results, under a landmark's title and as a row in its
  Ratings section. Set to `false` to hide it everywhere.

## What the terms allow (checked 2026-10-13)

- **Google** ([Places API policies](https://developers.google.com/maps/documentation/places/web-service/policies),
  [Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms)):
  no caching or storing of Places content except the place ID, which may be
  stored indefinitely (coordinates up to 30 days, not used here). When shown
  without a Google map: "Google Maps" attribution (text is fine where the
  logo doesn't fit; the app shows the logo once `public/brand/` has it, and
the text until then), Google content set apart from other content. The
wording "Google Maps" can't be changed (no "Google reviews"). Reviews:
  author name, photo and profile link; a link to each review on Google Maps
  (`googleMapsUri`); a note on how reviews are ordered; visit month and year
  for places in France. Places content must not be used with a non-Google
  map, so these ratings stay off the Map tab.
- **Tripadvisor** (Terra docs: [Caching Policy](https://docs.terra.tripadvisor.com/docs/caching-policy.md),
  [Review Implementation Policy](https://docs.terra.tripadvisor.com/docs/review-implementation-policy.md),
  legacy [Display Requirements](https://tripadvisor-content-api.readme.io/reference/display-requirements)):
  no caching of any content except the location ID. The Ollie logo (20 px
  tall or more) to the left of the bubble rating Tripadvisor sends, bubbles
  on white, a link back. Quotes only from 5-bubble reviews, only when the
  place is rated 4 or more, in quotation marks, with the date and "Tripadvisor
  traveler". Review text must load through a call crawlers can't fetch:
  `public/robots.txt` disallows `/api/landmark-ratings`. The legacy Content API
  is deprecated; this uses Terra (`terra.tripadvisor.com/api`, `X-API-Key`),
  which only answers for locations on the account's allowlist.
- **Yelp** ([API Terms, 2026-09-22](https://terms.yelp.com/developers/api_terms/)):
  not built. Section 5(c) forbids showing Yelp ratings "alongside or in
  conjunction with other user-generated content", which every place these
  ratings appear (Google, Tripadvisor and the app's own ratings and comments)
  would do. It would need Yelp's written permission.

So nothing is cached in Firestore or anywhere else: each request fetches
fresh, and the client only shares a request that is already in flight. The
endpoint answers `Cache-Control: no-store`.

**Why review counts aren't stored on places (2026-12-18).** The owner asked
to store each place's Google review count so the trip planner's Reviews
order is instant. Google's terms above forbid it: `rating` and
`userRatingCount` are Places content, and only the place ID may be kept
(`src/data/parkcity.test.js` checks Park City's place data carries no
rating fields). So the
counts are still fetched fresh, and the planner gets them faster instead:
one batch request (below) rather than one request per place.

## Endpoint

`GET /api/landmark-ratings?region=&id=[&detail=1]` (signed in; 300 calls per
account per 10 minutes, through `api/_lib/aiGuard.js` like the AI endpoints).
Answers `{ landmarkId, detail, sources: { google, tripadvisor }, googleNoRating }`
(plus `googleRetryAfterMs`, 30 minutes, when Google's search failed or is
waiting out its cap, so the app doesn't ask again sooner);
each source is `{ rating, count, url, ratingImageUrl?, snippets }` or `null`
(no ID, no key, no rating, or the source failed). `googleNoRating` is true
only when the null is final (no Google ID for the place, a ski run, or
Google answered with no rating); a failed lookup leaves it false. Either
way the app shows nothing for Google (2026-12-14). The request never fails
because a source did. A failed Google call logs one `landmark-ratings:`
line in Vercel Logs with the landmark, Google's HTTP status and the start
of its error body (never the key). Keys (`GOOGLE_PLACES_API_KEY`, `TRIPADVISOR_API_KEY`) are read
only on the server.

- Card (`detail` off): Google Place Details with `rating,userRatingCount,googleMapsUri`;
  Terra Location Details.
- Landmark page (`detail=1`): the same plus Google `reviews` (the newest 3
  are sent) and Terra Location Reviews (`rating_min=5`).

### Batch: the trip planner's Reviews order (2026-12-18)

`POST /api/landmark-ratings` with `{ items: [{ region, id, name?, lat?, lng? }] }`,
1 to 200 places (`BATCH_MAX`). Each place runs the same lookup as a single
GET (`lookupRatings`: the ID map, the custom or catalog match, the card
field mask), `BATCH_CONCURRENCY` (25) at a time. Every Google call keeps its
6 s timeout (`RATINGS_TIMEOUT_MS`); the batch answers by `BATCH_BUDGET_MS`
(20 s) with what's in and starts nothing after it, under the function's
30 s `maxDuration` (`vercel.json`). Answers
`{ ratings: { 'region/id': { google, googleNoRating[, googleRetryAfterMs] } }[, limited] }`,
`Cache-Control: no-store`.

Gates: App Check and sign-in once, then the burst limit (`RATINGS_LIMIT`)
and the daily allowance (`ai-ratings`) once per place, just before its
lookup (`takeAiCall` in `api/_lib/aiGuard.js`), so a batch of 200 counts
exactly as 200 single requests. The first place a limit refuses stops the
rest (they cost nothing); the places already answered are still sent, with
`limited: { kind, reason?, error }` in plain words (`BATCH_LIMIT_TEXT`).
Nothing answered and a limit hit: a 429 with the same words. A place whose
Google call failed comes back with `google: null, googleNoRating: false`;
the others are unaffected.

Client: `loadLandmarkRatingsBatch` (`src/lib/landmarkRatings.js`) sends only
the places not answered yet this session, keeps the real answers in the same
memory as single lookups (so the cards reuse them), and a card that asks
while the batch runs shares it instead of a second call. `usePickerReviews`
(`src/lib/useTopRatings.js`) calls it once when Reviews goes on, and
`PlanBuilder` shows "Ordering by Google reviews…" on the current list, then
applies the order once (the hold rule still applies once you've paged,
picked or searched). The Landmarks tab, Map sheet and other lists keep the
single-place path.

Timing for testers: the pick list (`ul.pb-picks`) carries
`data-order-ready-ms` (milliseconds from Reviews going on to the counts
being in) once the Reviews order shows, and the page records the
performance marks `lh-reviews-order-start` / `lh-reviews-order-ready` and
the measure `lh-reviews-order`
(`performance.getEntriesByName('lh-reviews-order')`).

Cost: unchanged per place, one Place Details call (Enterprise fields) for
each place not already answered this app session; a Reviews tap on a list
of 200 fresh places is 200 calls, one already answered costs none.


## Ratings that wouldn't load (2026-12-14)

**What happened.** Park City's places showed "Google Maps rating couldn't
load" (Blueslip Bowl and most of the ski runs and lifts). 78 of its 108
places have no Google ID in `src/data/ratingSourceIds.json`, so every
rating lookup for one ran a Google Text Search
(`api/_lib/catalogRatingMatch.js`) to find it. Google Cloud caps Text
Search at 100 a day (SearchTextRequest, docs/photos.md "Owner setup"). Once
the cap was used up, Google answered 429, the search threw, the endpoint
answered `googleNoRating: false` with no rating, and the app said it
couldn't load. A thrown search wrote nothing to `place_ids`, so the same
places searched again on every view and kept the cap used up all day. The
app also paused all lookups for a minute after a 429 and marked everything
queued as failed.

**What changed.**

- **Nothing shown on failure.** A failed or missing Google rating shows
  nothing on every surface (`GoogleRatingLine` renders nothing for it); the
  real rating with its review count is unchanged.
- **The app tries again.** A pause or a transient error is waited out and
  retried until a real answer comes (see "Failed or paused lookups"; the
  20 s bound was dropped on 2026-12-15).
- **No search for ski runs.** A ski run (`skiRun`, `parkCityGroup: 'Run'`)
  with no known ID is answered `googleNoRating: true` with no search
  (`cannotHaveGoogleListing` in `api/landmark-ratings.js`): Google Maps has
  no listing for a run. Lifts, lodges and restaurants still look up.
- **A refused search waits 6 hours.** When Text Search answers 429 or 5xx,
  `markSearchFailed` (`api/_lib/placeLookup.js`) creates the place's
  `place_ids` doc as `{ status: 'search-failed', failedAt, placeId: null,
  matchedName, lat, lng, origin: 'rating' }` if there was none, or merges
  only `failedAt` into the doc that's there (its status and photo verdict
  stay). The rating doesn't search for the place again for 6 hours
  (`SEARCH_FAILED_RETRY_MS` in `api/_lib/placeIdConstants.js`), and it
  waits out any doc with a fresh `failedAt` the same way, whichever writer
  marked it (the cap is shared). `markSearchFailed` and
  `SEARCH_FAILED_RETRY_MS` are the one helper and constant for this. A
  photo verdict on the doc (`photoMatch`, `'search-failed'` included) is
  carried over whenever the rating rewrites it. The next real verdict
  replaces the mark. Meanwhile the endpoint answers `googleNoRating: false`
  with no rating, which the app shows as nothing and doesn't remember.
- **Real errors in the logs.** `landmark-ratings:` lines carry Google's
  HTTP status, its status word from the error JSON (`error.status`, e.g.
  `RESOURCE_EXHAUSTED`) and the start of its message (`googleErrorDetail`
  in `api/_lib/ratingSources.js`).
- **No "No ratings yet" either.** A card with Google's switch off and no
  Landmark Hunters average shows nothing.

**Owner action recommended:** raise the Places API (New) **SearchTextRequest**
daily cap in the Cloud console (APIs & Services, Places API (New), Quotas;
it is 100 a day, docs/photos.md "Owner setup"), or seed the missing IDs
into `ratingSourceIds.json`, so places without a known ID can be matched in
one day.

## User-added landmarks

A landmark someone adds (`custom_landmarks`, id `custom-...`) has no entry
in `ratingSourceIds.json`. The first time the endpoint is asked about one,
`api/_lib/customRatingMatch.js` runs one Google Text Search (name, 250 m
bias), applies the script's strict match (`api/_lib/ratingMatch.js`), and
saves only `googlePlaceId` (plus `googleMatchAt`) on the landmark's doc with
the admin SDK. No sure match: only `googleMatchAt` is saved and the search
runs again after 14 days. Clients can't write either field (the
`custom_landmarks` create rule pins its keys).

## Filling the IDs

```
GOOGLE_PLACES_API_KEY=... TRIPADVISOR_API_KEY=... \
  node scripts/match-rating-sources.mjs --region=philly --batch=20 --limit=40
```

Start with `--dry-run` (no calls; prints how many it would make), then
`--batch=1 --limit=1` to check both APIs answer. It writes after every batch
and resumes where it stopped. A landmark counts as matched only when exactly
one result passes the strict name test (`namesMatch`, the one place photos
use) within 150 m (400 m for parks, campuses and other large places). Close
but uncertain results go to `scripts/rating-sources/review.json` with the top
candidates; nothing near goes to `no-match.json`. Move a reviewed ID into
`src/data/ratingSourceIds.json` by hand. Add the IDs in
`scripts/rating-sources/tripadvisor-allowlist.txt` to the Terra allowlist.

Unconfirmed: the Terra Catalog nearby search's parameter names
(`latitude`, `longitude`, `radius`, `unit`) could not be read from Tripadvisor's
reference page. If the first `--limit=1` run logs a 400, fix `terraNearbyUrl`.

## Cost

Since 2026-11-10 the Landmarks tab looks up ratings only for the page on
screen and the next page (`usePageRatings`, 25 places a page). Since
2026-12-08 both pages ask the moment the page shows, page first: there's no
wait for Popular's order (the old `top.ready` gate is gone). The page on
screen goes to the front of `loadLandmarkRatings`'s queue
(`RATING_PRIORITY.page`), the next page right behind it (`nextPage`), and
Popular's ranking after both (`normal`); at most 6 run at once (2026-12-15), and a place
two callers want is one shared call. Popular looks up the first 50 places
(`TOP_RANK_MAX`) only once Popular is picked. Rows never
look themselves up (`RatingsCardLine fetchOwn={false}`), a search looks up
only the page of results on screen (since 2026-12-08; typing restarts the
500 ms wait, so only the results you stop on are looked up), and the Map-tab
prefetch is not mounted.

Every call bills, because nothing may be cached. Google's rating and review
count are Place Details Enterprise fields, and reviews add the Atmosphere
tier; matching uses Text Search Pro (one call per landmark, once). Check
current prices on Google's pricing page and Terra's usage-based pricing.
A full match run is 3,498 Google and 3,498 Tripadvisor calls. After that,
each card that scrolls into view is one call per source, and each landmark
page another. Watch the first billing report; `RATINGS_FLAGS.cardLine` is the
lever.

Brand asset needed: `public/brand/tripadvisor-logo.svg` (see
`public/brand/README.md`). Tripadvisor rows stay hidden until it exists.
