# Landmark photos

## Wikimedia first, Google as backup (owner, 2026-11-16)

1. **Wikimedia Commons, stored.** Every place with no photo is looked up on Commons. A free-licensed (public domain, CC0, CC BY, CC BY-SA) photo of that exact place is stored with it, so it loads for everyone at no cost per view, credited under the photo. Catalog landmarks: `node scripts/find-commons-photos.mjs out/` then `node scripts/apply-commons-photos.mjs out/` (credits in `src/data/imageCredits.js`). Imported places (`public/places/`): `node scripts/find-pack-photos.mjs <miami|philly|villanova|san-francisco|silicon-valley> out/pack-<region>.found.json` then `node scripts/apply-pack-photos.mjs out/pack-*.found.json` (credits inline as `imageCredits`). A photo is only taken when the file names THIS place exactly (every distinctive word of its name, in order) AND is geotagged within 150 m, or, with no geotag, its title or Commons description names the place exactly and the file also names the place's area (so a namesake elsewhere, like Campus Corner in Norman, Oklahoma, is never taken). Naming the area alone, or being taken near the place alone, is never enough (owner, 2026-12-11), and a file geotagged more than 150 m away is never taken (`matchEvidence` in `src/lib/commonsMatch.js`; the area words are `CATALOG_AREA` in `find-commons-photos.mjs` and `AREA` in `find-pack-photos.mjs`). Otherwise the place is left for Google. **Reviewing every match by eye before applying is mandatory**: the matcher can't tell a photo of the place from a photo taken there (an owl in a park, a performer on a stage, a sign) or from another branch of a chain with the same name (the found file's `why` says when a match has no geotag), so mark those `"status": "rejected"` in the found file. After applying pack photos run `node scripts/rehash-packs.mjs` (renames changed packs to their new content hash and updates the manifest, so cached visitors get them). `docs/photos-missing.md` lists every place still without a stored photo; regenerate it after a run. Re-run all of this after any import.
2. **Google Places, runtime.** A place with no stored photo, or whose stored photos all fail to load, gets Google's photo (below), for everyone: signed in (300 lookups per account per 10 minutes) or signed out (120 per visitor IP per 10 minutes, `ANON_LIMIT` in `api/place-photo.js`).
3. **Never a street photo (owner, 2026-12-11).** Every photo must genuinely show the place it is attached to, and a wrong photo never stays in place. Until 2026-12-11 about 2,150 places with no photo of their own carried `fallbackImage`, a Commons photo of the street or neighborhood around them (University Metrorail Station for Neil Schiff Tennis Center, the Permuy House for two Coral Gables parks), shown as if it were the place. The field, its credits and the scripts that filled it (`find-fallback-photos.mjs`, `apply-fallback-photos.mjs`) are gone, and no tile or preload reads it. A place with no stored photo shimmers while Google is asked, shows Google's photo of the place (its known Google place ID, else the strict `namesMatch` within 250 m below, with no looser retry), else "No photo yet". The photo guard (below) fails if any place carries `fallbackImage` again.
4. **Never an icon.** While a photo is on its way the tile is a quiet grey shimmer; if no source has one it says "No photo yet" (`.photo-tile` in `src/styles/new-ui-live.css`). "No photo yet" means a definite none (the route's `none: true`) and nothing else (2026-12-15): while a lookup failed, is offline, or waits out a pause (a 401, the burst limit, a real cap), the tile keeps shimmering and asks again when it may; a photo found then swaps in. No category emoji is ever shown as a photo.
5. **Wikimedia retry (2026-12-08).** Wikimedia throttles hotlinked full-size originals on `upload.wikimedia.org` (HTTP 429), which left six Miami tiles grey. `LandmarkThumb` and `LandmarkPostcard` load a stored photo that is such an original through `https://commons.wikimedia.org/wiki/Special:FilePath/<File>?width=1200` (the same file, as a standard 1280px thumb), then the original once if that fails; a `/thumb/` URL loads as is, then once through FilePath, before the tile moves on to the next source (an error or a 12 s stall counts). `src/lib/commonsFilePath.js` derives the URL, `src/lib/usePhotoAttempts.js` tracks the tries. The stored URL stays the photo's name everywhere: credits (`imageCredits.js`, `imageCredits`), the lightbox and the order; only what the `<img>` loads changes. The list's preload uses the same URL.

Google's terms don't allow storing its photos, so a Google photo is fetched fresh per session (the place ID is stored, so the expensive lookup is paid once per place). Signed-out requests carry no sign-in header, so Vercel's edge can reuse each place's answer for 3 hours across visitors. The daily caps on the Places key (below) decide how many Google photos show each day.

## Blank tiles in Park City: root cause and fix (2026-12-14)

Production `/api/place-photo` served Handle, Firewood on Main and Miner's Park fine (200, a real Google photo, the image host 200), yet their tiles were blank. The cause was the client plus Google's Text Search cap:

- Google Cloud caps `SearchTextRequest` at 100 a day (Owner setup, below). Park City had 69 catalog places with no stored photo and no known Google place ID, so each needed a Text Search; once the cap was spent Google answered 429, the route answered 502 for every one of them, and every view searched (and failed) again.
- The client treated those failures like answers: a pause hit every place, places waiting through a long pause answered "no photo for now" and were never asked again unless a tile remounted, and small tiles (under 96 px) show an empty grey box for "no photo". So places whose place ID is known (Handle's `place_ids` doc has been `ok` since 2026-12-07) stayed blank beside the failing ones.

The fix:

1. **Only a definite "no photo" is cached.** The route marks one with `none: true` (no strict match, or a match with no photos); only that is kept on the device (`lh.placePhoto.v2`, 6 hours). Errors, timeouts, pauses, 429/502/503 are never kept. The store's key went from v1 to v2, so every device drops whatever v1 held.
2. **Failures say whose they are.** 502 `upstream`: this place's lookup failed this time; the client asks again after 1 s and 4 s (`RETRY_BACKOFF_MS`), then "no photo for now" for 5 minutes, and the tile asks once more after that. 503 `search-unavailable`: this place needs a Text Search and none can run now; it pauses nothing, so places with a stored or known ID keep loading. Only a 401 and a real daily cap (below) still pause every lookup. Lookups a long pause answered "not now" are asked again once it ends, at most twice per place (`MAX_REQUEUES`).
6. **A busy quota check is not a cap (2026-12-15).** The route's daily-quota check (`api/_lib/usageQuota.js`) ran a read-then-write Firestore transaction on the same caller doc for every photo; the app's 8 lookups at once aborted one another, hit the 1.5 s timeout and came back 429 `daily-limit` 'unavailable' (production: 0 of 10 failed one at a time, 4 of 24 at 8 at once, 7 of 40 at 40 at once), and the client then paused every photo until the next hour. Now the server counts with plain increments (no transaction; a burst shares one read and one write per doc) and serves the photo if Firestore is slow or down, and its 429 says whose limit it is (`reason`: 'user', 'global' or 'unavailable'). The client pauses every lookup for 'user' or 'global', for 10 minutes (`CAP_PAUSE_MS`), and for the server's burst limit (a 429 with no code), for 60 s (`BURST_PAUSE_MS`), so places don't each retry into the same limit. Any other 429/503 ('unavailable', a 503 with no code) is that request's own, asked again after 1, 2, 4 and 8 s, each jittered to between half and all of it (`RATE_BACKOFF_MS`). A place that still fails, is offline, or was answered "not now" by a pause is "not yet" (`placePhotoFailed`): its tile keeps loading (never "No photo yet", which is only for a definite `none: true`) and asks again when the pause ends, or after 30 s, then 1, 2, up to 5 minutes. A Google URL that fails to load is asked for once more before the tile gives up on it.
3. **A failed search isn't repeated on every view.** A Text Search failing with a Google 429/5xx leaves a mark in `place_ids` through the same helper the ratings use (`markSearchFailed` in `api/_lib/placeLookup.js`): a `{ status: 'search-failed', failedAt, origin: 'photo', ... }` doc where there was none, else only `failedAt` merged into the doc, so its status, ID and verdict stay. No search runs for that place before `failedAt` + 6 hours (`SEARCH_FAILED_RETRY_MS`), whichever writer marked it (the cap is shared); until then the route answers 503 `search-unavailable` without calling Google. A known place ID still serves its photo meanwhile. Warn lines carry Google's own status word (`search failed (Google status 429 RESOURCE_EXHAUSTED) for park-city__...`).
4. **The landmark page asks first.** Its hero photo's lookup goes to the front of the queue at once (`priority` in `usePlacePhoto`), ahead of the list's prefetch.
5. **A source for every catalog landmark** (photo guard rule below): a stored photo or a verified Google place ID, so no catalog place depends on the capped Text Search.

**Owner action recommended:** raise the `SearchTextRequest` daily cap (Cloud console, APIs & Services, Places API (New), Quotas) from 100 to at least 500. Each place costs one search once its ID is stored, so a higher cap is spent quickly and then stops being used; at 100 a day a new region's first visits keep running into it.

## Ski runs show their lift's photo (owner, 2026-12-14)

A ski run rarely has a photo of its own, so each run in `src/data/landmarks.parkcity.ski.js` carries `photoFrom: '<lift id>'`: its first listed lift (`skiRun.lifts[0]`), or, for a run with no lift (Mid-Mountain Meadows), the lift it starts from (McConkey's Express). With no stored photo of its own, the run's thumbnail (`LandmarkThumb`) and page photo (`LandmarkPostcard`) show the lift's stored photo, else the lift's Google photo, looked up as the lift (its region and id, so its place ID is used). The credit names the lift ("Photo: Saddleback Express lift, by <author> via Google Maps", or "Photo: First Time Lift, by <author>, <license>"; on small tiles the (c) badge's title), and the alt text says "<lift>, which serves <run>", so the photo never passes for the run. The viewer's own check-in photo of the run is shown as their own. `src/lib/photoFrom.js` resolves the lift (one hop: a lift never borrows). The list's prefetch looks up the lift, never the run. The photo guard counts a run as covered when its lift has a source, and checks that every run's `photoFrom` names a lift in its region; a borrowed photo isn't a shared photo (the run stores no image).

## Photo guard (2026-12-11)

`src/data/photoGuard.test.js` runs with `npm test` over every place the app ships: the catalog (`src/data/landmarks.*.js`) and every place pack (`public/places/`). Places are keyed `<source>:<city>:<id>` (`catalog:miami:vizcaya`, `pack:philly:osm-n123`). It fails when:

- **Two different places share a stored photo** (compared by Commons file name, whatever URL shape stores it, or by URL for anything else). One file can't be a photo of two places. Fix it by giving each place a photo of that exact place, or removing the photo from the wrong ones. `src/data/photoDupes.pending.json` (`{ "<file>": ["<key>", ...] }`) lists the shared photos that existed when the guard was added (94 groups, 236 places), tolerated until the per-city audit fixes them. It may only shrink: a shared photo not on it fails, and so does an entry that no longer matches the data, so a fix also deletes (or narrows) its entry.
- **A place has no stored photo and isn't in `src/data/photoless.json`** (`{ "<key>": "<reason>" }`). An entry records that no correct free photo of that place could be sourced, so the app uses its no-photo behavior (Google's runtime photo, else "No photo yet"). Add one only after looking. A listed place that gains a photo, or no longer exists, must come off the list. The initial list (2,146 places, every one that lost its street photo) says "Baseline 2026-12-11, not yet audited"; the per-city audit replaces those reasons or adds real photos.
- **Any place carries `fallbackImage`.**
- **A catalog landmark has neither a stored photo nor a verified Google place ID** in `src/data/ratingSourceIds.json` (2026-12-14). The Google photo of a known ID is an allowed source (above) and costs no Text Search; a place needing one goes blank once Google's daily Text Search cap is spent, so a `photoless.json` reason is no escape here. `src/data/photoGuard.pending.json` (a list of keys) holds the catalog places with neither: 95 as of 2026-12-14, listed below. Every region follows the same rule, Park City included: the list may only shrink. A new place with neither fails, and so do a listed place that has a source now and a place listed twice (the guard's own logic is also tested on made-up places).

The test's messages say what to change. `docs/photos-missing.md` lists the same places by city.

### Places still without a photo source (2026-12-14)

`src/data/photoGuard.pending.json`, 95 places. Each one shows Google's photo only if Text Search finds it (capped at 100 a day), else "No photo yet". The owner decided to ship with these listed; each comes off the list when it gets a Commons photo or a verified Google place ID.

**Park City (40), by reason:**

- No Google listing and no free Commons photo (32):
  - Lifts (8): Bonanza Express, McConkey's Express, Silverlode Express, Pioneer, Thaynes (its only Google match was the Thaynes mine, not the lift, so it was rejected), Tommyknocker Carpet, Hot Shot Carpet, Canyons Village Skyway.
  - Runs whose lift has no source yet (13; each shows its lift's photo once the lift has one, `photoFrom`): served by Bonanza Express: Homerun, Bonanza, Shortline, Flat Iron, Jonesy's, Muckers, Belmont; served by McConkey's Express: Powder Monkey, Mid-Mountain Meadows, McConkey's Bowl, Blueslip Bowl, Black Forest, Tycoon.
  - Places (9): Mountain Village Plaza & Eagle Statue, Canyons Village Forum, Ski Beach, Build-A-Bear Workshop (Canyons Village), A Pantheon of Muses, Snowglobe Stroll, Flying Eagle Zipline, Deer Valley East Village, Jordanelle State Park, Hailstone.
- Awaiting a new lookup with their Google name hints (8): Le Depot, Java Cow Café & Bakery, Glitretind Restaurant, Stein Eriksen Lodge, Guardsman Pass Overlook, The Farm, The Viking Yurt, Burns Cowboy Shop, Snowed Inn Sleigh Company.
- Google matched the building, not the place, so the ID was dropped (2): Royal Street Café, Silver Lake Lodge; Fireside Dining, Empire Canyon Lodge.

**Other regions (55):**

- Abacos (4): Green Turtle Club, Leonard M. Thompson International Airport, Manjack Cay, Sandy Cay reef.
- Aranjuez (3): Fresón de Aranjuez (Strawberries), Restaurante Rusiñol, Sala de Porcelana (Porcelain Room).
- Cape Town (2): Africa Café, Twelve Apostles.
- El Escorial (7): El Castañar, Fuente de la Reina, Palacio de los Borbones, Pastelería Pontón, Pinar de Abantos, Plaza de la Constitución, Torre-Fortaleza de Campillo.
- Lake Como (2): Ristorante Barchetta, Tremezzo Waterfront.
- Madrid (2): Casa Julio, Museo Arqueológico Nacional.
- Miami (2): Everglades Airboat Tour, Haitian Heritage Museum.
- Milan (3): Gelateria La Romana (Monza), Monza Banked Oval (Curva Sopraelevata), Naviglio Grande.
- Philly (2): Anthony Wayne Monument, Laurel Hill West Cemetery.
- San Francisco (4): Craigslist Origin Apartment, Odeo/Twitter Birthplace, Slack Original HQ, Waymo Depot.
- Silicon Valley (21): a16z Menlo Park Headquarters, a16z The Quad Expansion, Atari Former HQ, Moffett Park, Center of Santa Clara Valley Plaque, Cisco Original Site, Cromemco Origin, Dolby Labs Early Bay Area Lab, Electronic Arts First Base, GoPro Origin Cottage, IDEO David Kelley Design Origin, Logitech Early US Base, Former Loudcloud/Opsware Office, Nest Labs First Office, Netscape Communications Original HQ, Palo Alto Creamery, Silicon Graphics (SGI) Original Campus, Varian Associates, VM Labs Origin, X.com Early Address, YouTube Garage, Zilog Federico Faggin Origin.
- Switzerland (1): Pilatus Kulm.
- Villanova (2): Erin Pub, Rudolph Hall.

**Owner action:** raise the `SearchTextRequest` daily cap (Cloud console, APIs & Services, Places API (New), Quotas; 100 now, at least 500 recommended).


## Google Places photos (the backup)

Places with `images: []` fetch one from Google Places at runtime and show it with the credit Google requires. Places that already have an image never trigger any of this.

## Community photo (the first shared photo becomes the public picture)

Owner, 2026-10-28: when a place has no stored image and Google finds none, the first user who submits a photo of it is asked "Can we use your photo as the public picture?" Yes makes it the picture; No asks the next person who submits one.

- Firestore `community_photos/{region}__{landmarkId}` = `{ region, id, url, photoUid, createdAt }`. `url` is the user's own Firebase Storage URL (a `checkin_photos` or `review_photos` file named `<uid>_<digits>.jpg`). `firestore.rules`: readable by anyone, create-only (so it is never replaced and a "No" creates nothing), the URL and `photoUid` must be the caller's own, delete by the owner or the admin. Emulator tests are in `scripts/rules-test.mjs`.
- `src/lib/communityPhotos.js` reads and writes it. `loadPlacePhoto` (`src/lib/placePhoto.js`) checks it before the Google lookup, so a shared photo also saves the Google call. It is marked `community: true` and shown without a Google credit ("Photo shared by a Landmark Hunters user"). One read per place per session, only for places with no stored image that are about to look up a photo.
- The prompt (`PhotoOfferCard`) is on the landmark page, for a place with no stored image, no shared photo and no Google match, when the viewer has one of their own check-in or rating photos there. A photo added in the check-in popup is offered the next time the page opens.
- "No thanks" is remembered in localStorage (`lh.photoOffer.<uid>.<region>.<id>`), so it is per device.
- The photo goes away when its owner removes that photo or the rating it came from (`removeCommunityPhotoIfMine`) or deletes their account (`accountDeletion.js`). The admin can delete the doc to take a photo down. A photo whose file is gone is not shown; the tile says "No photo yet".

## How it works

1. A landmark with no image (and no personal check-in photo) renders a plain grey tile (a shimmer while it looks, "No photo yet" if nothing is found; never a category icon since 2026-11-16). Where it renders: `LandmarkThumb` (list rows, itinerary, map popups, trip/Mapr cards), `LandmarkPostcard` (the landmark page hero), `PickPhoto` (nearby picks), and `MaprPickImage` (Mapr picks and streak vote cards).
2. The Landmarks list hands the page you're on and the two after it (filtered and sorted, as shown, its first screen first; `photoLookupRows` in `src/lib/photoPageAhead.js`) to `prefetchPlacePhotos` (`src/lib/placePhoto.js`) as it loads, and again whenever you page or the list changes (2026-12-08; three pages since 2026-12-15, four before, because every Google lookup costs money and counts against the daily cap). A card beyond them still asks for its own photo when it renders. Each new list replaces the last, so lookups still queued for places it no longer shows are dropped. The list starts no Google lookups until it knows its city (2026-12-08): at once for a city (from the Map, Back, or picked by hand), otherwise once GPS picks one or 1.5 s pass without (`PHOTO_SCOPE_SETTLE_MS` in `LandmarkSelection.jsx`), and then only for places in that city (`lookup` option of `prefetchPlacePhotos`); stored photos are preloaded either way. Places with a stored photo cost no lookup. The page you're on and the next also have the photo each tile shows first (stored, else a Google photo already fetched) fetched and decoded at once, and the first screen of cards loads with `loading="eager"` and `fetchpriority="high"`. `src/lib/usePlacePhoto.js` reads the answer, or asks, as soon as a tile renders; a tile nearing the screen (within 400 px) only moves its lookup to the front of the queue. Imported (OpenStreetMap) places look up a photo in lists too since 2026-11-08 (owner: photos must show before you tap). Watch the daily caps below: Text Search (100/day) is spent once per place until its place ID is stored. `placePhoto.js` dedupes per page session in memory, runs at most 8 requests at once, and pauses every lookup after a 401 for 60 s (queued lookups wait and run when it ends), for 60 s after a 429 with no code (the burst limit), or for 10 minutes after a 429 `daily-limit` whose `reason` is 'user' or 'global' (queued lookups answer "not now" at once, tiles keep loading, and are asked again when the pause ends). Any other 429 or 503 retries that one request with a short jittered backoff (2026-12-15, item 6 above). A 503 `search-unavailable` or a 502 is that one place's failure and pauses nothing (2026-12-14, above). It reads a place's shared community photo a few lookups ahead, never for the whole list at once. It keeps only non-Google answers on the device (below).
3. `GET /api/place-photo?name=&lat=&lng=` (`api/place-photo.js`) works signed in (300 requests per account per 10 min) or signed out (120 per IP per 10 min), then:
   - Looks up `place_ids/{region}__{landmarkId}` (see "Place-ID cache" below). If a verified place ID is stored, it skips Text Search and calls **Place Details** with field mask `photos` only to get a fresh photo reference.
   - Otherwise, if the landmark has a known Google place ID in `src/data/ratingSourceIds.json` (`"region/id": { googlePlaceId }`, the same file the ratings use; bundled via `includeFiles` in `vercel.json`), it calls the same photos-only **Place Details** for that ID, stores the ID in `place_ids` and uses the photo. This runs even past a stored no-match. A 404/400 (obsolete) or a reply with no photo falls through to Text Search; a transient error (5xx/429) answers 502.
   - Otherwise (no doc, obsolete ID, or an expired no-match, and no usable known ID) Places API (New) **Text Search** with a 250 m circular location bias, up to 5 results, field mask `places.id,places.displayName,places.location,places.photos`, and stores the resulting ID.
   - Accepts a result only if it has a photo, is within 250 m of the landmark, and its name matches strictly (`namesMatch`: same words, or one name wholly inside the other with enough overlap). A weak match returns `{url: null}` and the tile says "No photo yet", so a wrong place's photo is never shown. There is no second, looser try (2026-12-11): the old one (`namesMatchLoose`, any place within 600 m sharing two words) gave places a different nearby place's photo and was removed from the route and the admin backfill.
   - Calls the **Place Photos** media endpoint (`maxWidthPx=800&skipHttpRedirect=true`) for the first photo and returns `{url, attributions: [{name, uri}]}`. `url` is Google's short-lived `photoUri`.
   - `Cache-Control: public, max-age=0, s-maxage=10800, stale-while-revalidate=3600`: the Vercel edge may reuse the JSON for 3 h, browsers never.
4. The UI shows "Photo: <author> via Google Maps" (author links to their Google Maps profile). Tiny thumbnails show a small (c) badge instead of the full text, with the full credit in its title and link. If the image fails to load or anything errors, the tile stays.

Google Maps Platform compliance: the image bytes are never downloaded or re-hosted, and photo names/URLs are never persisted (no database, no landmark data, no localStorage). The one persisted Google value is the **place ID**, which Google's Place IDs page explicitly exempts from the caching restrictions ("You can therefore store place ID values for later"). Everything else is in-memory for the session (2 h cap, `GOOGLE_PHOTO_TTL_MS`: Google documents the photoUri only as short-lived, and the edge can hand out a reply up to 4 h old) plus the 3 h CDN cache on the JSON. Keeping Google's photo URLs on the device between visits was asked for on 2026-12-15 and not done: these terms don't allow it (see open-work.md). What the client keeps in localStorage (`lh.placePhoto.v2` since 2026-12-14, v1 from 2026-12-08) is never Google content: a place's shared community photo (our own Firebase Storage URL, 7 days) and definite "this place has no photo" answers (the route's `none: true`, 6 hours; never a failure), so reopening the list doesn't ask again for those. A Google photo's URL and attributions are never written there; on a new visit a tile shows its stored photo, or shimmers, while Google's is fetched again. The attribution is displayed wherever the photo appears. Google's terms can change; re-read the Places "Policies" page if you extend this.

Note: signed-in requests carry an `Authorization` header, so the Vercel edge may not cache those; signed-out requests have none and can be served from the edge for 3 hours. In-memory client dedupe plus the per-account and per-IP limits are the real controls.

## Place-ID cache

Firestore collection `place_ids/{region}__{landmarkId}`, read and written only by the Admin SDK (needs `FIREBASE_SERVICE_ACCOUNT`), by three writers: `api/place-photo.js` (a tile's photo lookup), `api/_lib/photoBackfill.js` (the admin photo backfill, strict matches only) and `api/_lib/catalogRatingMatch.js` (the Google rating of a catalog landmark with no known ID). All three go through `api/_lib/placeLookup.js`. `firestore.rules` denies all client access (`allow read, write: if false`). It holds no user data, so account deletion is unaffected.

Doc: `{ placeId, matchedName, lat, lng, verifiedAt (server time), source: 'text-search', status: 'ok' | 'no-match' | 'search-failed', failedAt?, hinted?, v?, match?, origin?, photoMatch?, photoPlaceId?, photoCheckedName?, photoCheckedAt?, photoHinted? }`.
- `search-failed` / `failedAt` (2026-12-14): the last Text Search, by either writer, failed with a Google 429/5xx at `failedAt` (ms, or a Timestamp). Both writers mark it with `markSearchFailed`: a `search-failed` doc (no place ID yet) where there was none, else `failedAt` merged into the existing doc. Neither searches before `failedAt` + 6 hours (`SEARCH_FAILED_RETRY_MS`); the photo route answers 503 `search-unavailable` meanwhile (a stored or known ID still serves its photo). A `search-failed` doc that names the place searched only holds for that name and spot. An older `photoMatch: 'search-failed'` verdict is honored the same way. The admin backfill ignores the mark.

On a `no-match` doc, `matchedName` is the name that was searched, and the doc is only trusted for that same name (an old one without it is searched again once).
- `hinted`: found with the landmark's own Google name (`googleMatchHint.js`). `v`: a photo-route no-match's version (`NO_MATCH_VERSION`; only the photo route has ever written `v`).
- `match` (since 2026-12-11), how an `ok` ID was found: `strict` (Google's name passed `namesMatch` within 250 m; place-photo and the backfill), `hinted` (the landmark's own Google listing), `known` (`ratingSourceIds.json`) or `rating` (catalogRatingMatch, which accepts more than a photo may, an area a kilometer or more off).
- `origin` (since 2026-12-11), which writer made the doc: `photo` (place-photo and the backfill) or `rating` (catalogRatingMatch). Older docs have none.
- **Direct photo:** the photo route uses a stored `ok` ID for the photo as it is only when `match` is `strict`, `hinted` or `known` (`strictlyMatched`). Nothing else qualifies, not even an older doc holding Google's own name: catalogRatingMatch wrote those too, for areas up to a kilometer off.
- **Kept docs:** every other `ok` doc (no `match`, `rating`, or an unknown value) is kept exactly as it is, because the Google ratings use its ID. The photo route never changes its `placeId`, `status` or `match`, never deletes it and never writes a no-match over it. Its photo comes only through a verdict the route merges in beside it (`writePhotoVerdict`): `photoMatch: 'strict'` with `photoPlaceId` (the photo's own place ID, from a strict Text Search or the known place ID), or `photoMatch: 'none'`. `photoCheckedName` (the verdict only answers that name, and only within 250 m of the doc's spot), `photoCheckedAt` (ms) and `photoHinted` (the search used the landmark's own Google name; a `none` without it is checked again once the landmark has one) go with it. `none` serves no photo and isn't searched again for 30 days (`PLACE_ID_NO_MATCH_RETRY_MS`); `strict` is used for 365 days (`PLACE_ID_REFRESH_MS`). If `photoPlaceId` goes obsolete (404), only the verdict fields are cleared.
- **Direct IDs from another writer:** a `hinted` doc the rating matcher wrote is used directly, but kept: once a verdict sits beside it (say after its ID returned a 404), the verdict wins over its ID on every later view.
- **Own docs:** only a doc with `origin: 'photo'` (a no-match with `v` too) may be deleted by the photo route (its ID went obsolete), and the route writes a new `ok` or no-match doc only where there was no `ok` doc and no other writer's no-match. Its no-match docs carry `origin: 'photo'` and `v: 2` (the admin backfill's too), and catalogRatingMatch ignores any no-match with either, so a photo search that found nothing never hides a Google rating. catalogRatingMatch still honors its own no-match docs (and older ones without `v`) for 30 days.
- **No ping-pong:** neither writer replaces the other's no-match. The photo route puts its "no photo" beside a rating no-match as a `photoMatch: 'none'` verdict (merged). When catalogRatingMatch rewrites a doc it carries the photo route's answer along: an existing verdict as it is, or the photo route's own no-match as a `none` verdict for the name it searched, dated when it searched. So status and `placeId` belong to whoever wrote the doc, the `photo*` fields to the photo route, and an unmatched landmark costs at most one Text Search per writer per 30 days.
- One-time cost of the 2026-12-11 change: each older `ok` doc (no `match`) uses one Text Search the first time its place is viewed (counted against the daily `SearchTextRequest` quota, 100/day). Until that search has run (or while the quota is spent) such a place shows "No photo yet".
- Known limitations: (1) one verdict slot per doc, so a request under a different name (or more than 250 m off) replaces it and the real name is searched again once; (2) a kept doc's own `placeId` is never removed by the photo route even if Google reports it obsolete, so a stale rating ID stays until catalogRatingMatch (or a known place ID) replaces it.
- Nothing else is ever written: no photo bytes, photo names, photoUris or attributions (a test asserts the exact field list).

The client sends `region` and `id` along with name/lat/lng. The server only trusts a stored doc if the request's name still matches `matchedName` and the coordinates are within 250 m of the stored ones (the query string is client-supplied). Requests without a safe region/id skip the cache and behave as before.

Flow (order: trusted stored ID, then known place ID from `src/data/ratingSourceIds.json`, then Text Search): `ok` doc, Place Details (`photos` mask) returns the photo; no trusted `ok` doc but a known place ID, Place Details (`photos` mask) on it, store it as an `ok` doc under the request's name, then the photo (obsolete or photo-less, carry on below); Details 404/400 (obsolete ID), the doc is deleted and the lookup goes on to the known place ID if there is one, else one Text Search runs and the new ID is stored; no doc, Text Search, store the ID (or a `no-match` doc), then the photo; `no-match` doc younger than its retry window and no known place ID, answer `{url: null}` with no Google call. If Admin credentials are missing, Firestore errors, or it takes over 3 s, the route logs a `place-photo: ...` console line and does exactly what it did before the cache. A cache failure never fails a photo. Transient Place Details errors (5xx/429) answer 502 and keep the stored ID.

Constants in `api/_lib/placeIdConstants.js`: `PLACE_ID_REFRESH_MS` = 365 days (Google recommends refreshing IDs older than 12 months; the free Place Details call re-verifies it and bumps `verifiedAt`), `PLACE_ID_NO_MATCH_RETRY_MS` = 30 days, `PLACE_ID_FIRESTORE_TIMEOUT_MS` = 3 s.

## What it costs (Google Maps Platform list prices, checked 2 Oct 2026; Google's page says last updated 2026-09-28)

Sources: [pricing list](https://developers.google.com/maps/billing-and-pricing/pricing), [Place Data Fields](https://developers.google.com/maps/documentation/places/web-service/data-fields), [Place IDs](https://developers.google.com/maps/documentation/places/web-service/place-id). Re-check before relying on them.

| Call | SKU | Per 1,000 calls | Free per month |
| --- | --- | --- | --- |
| Text Search with `displayName`, `location`, `photos` | Text Search Pro | $32.00 | 5,000 |
| Text Search, IDs only | Text Search Essentials (IDs Only) | free | unlimited |
| Place Details, field mask `photos` only | Place Details Essentials (IDs Only) | free | unlimited |
| Place Details, `displayName` | Place Details Pro | $17.00 | 5,000 |
| Photo media request (`.../media`) | Place Details Photos | $7.00 | 1,000 |

The key fact: in Google's field table the `photos` field is **Text Search Pro** when requested from Text Search, but **Place Details Essentials (IDs Only)**, which is unlimited and free, when requested from Place Details. Google's Place IDs page also says a stored ID can be refreshed "at no charge" with a Place Details request for the ID field only. So with a stored ID the only billed call is the photo media request.

Per photo view (all prices are the first-tier list price, before free allowances):

| | Before (no cache) | After, ID cached | After, first view of a landmark |
| --- | --- | --- | --- |
| Lookup | Text Search Pro $0.032 | Place Details (IDs Only) $0 | Text Search Pro $0.032, once |
| Photo media | $0.007 | $0.007 | $0.007 |
| Total | $0.039 | $0.007 | $0.039, once ever |

So a repeat view costs about 18% of before, a saving of roughly 82% (the owner's "about a fifth" was right). It is not 35-40%: the photo reference does have to be fetched fresh each time, but that fetch (Place Details with `photos` only) is the free tier, not a billed Details call. The photo media request ($7 per 1,000, free allowance 1,000/month) stays the permanent per-view cost; only the 3 h edge cache and the client's in-session dedupe reduce it. A landmark Google cannot match used to cost $0.032 on every view; now it costs $0.032 once per 30 days.

Seeding all 463 photo-less landmarks once is roughly $15 in Text Search Pro before the free 5,000/month, which covers it entirely.

Unconfirmed: the SKU details page (`/billing-and-pricing/sku-details`) could not be machine-read, so the IDs Only classification of Place Details + `photos` rests on the field table and the Place IDs page above. Confirm with the first month's billing report (look for "Place Details Essentials (IDs Only)" on Place Details calls and no "Place Details Pro/Enterprise" lines). If Google bills Details with `photos` at a paid tier, each view would cost $0.017-0.020 + $0.007, about 40-50% cheaper than before rather than 82%.

## Admin photo backfill (one-time)

Admin dashboard, Tools page, "Landmark photos (one batch)", button **Run** (`POST /api/admin-jobs {action: 'photo-backfill'}` via the dashboard's server, code in `api/_lib/photoBackfill.js`).

- For every landmark with no stored photo it runs the same strict Text Search match as `api/place-photo.js` (shared code in `api/_lib/placeLookup.js`) and saves the result to `place_ids`: a place ID, or a "no match" marker (kept 30 days). It saves **place IDs only**. It never fetches or stores an image, photo name or photo link, and makes no Place Details calls.
- One batch (20 landmarks) per call. The page repeats the call every 2.5 minutes while the tab is open (8 searches a minute, under the 90 per 10 minutes limit), shows progress (checked, Google has a photo, no match, failed this run, searches today) and has a Stop button.
- At most 300 backfill searches per day, counted per Pacific-time day in `place_backfill_usage/{date}` (Google's quota is 400 and resets at midnight Pacific; the other 100 are for live views). When it reaches 300 the run stops and says to come back tomorrow.
- A failed search (Google error, timeout) is not saved, so the next press retries it. A Google 429 or 403, or 3 failures in a row, stops the run. Each failure writes one `place-photo: ... (backfill: ...)` line to the Vercel logs with the step and Google status (never the key).
- Safe to run again at any time: landmarks that already have a saved result are skipped.
- All numbers are in `src/lib/statsConstants.js` (`PHOTO_BACKFILL_*`).
- Rules: `place_backfill_usage` is server-only, like `place_ids` (`allow read, write: if false`), with an emulator test. It holds no user data, so account deletion has nothing to remove.
- Once place IDs are saved, each tile view makes one free Place Details lookup (the IDs-only photo reference). If you set a daily quota on `GetPlaceRequest`, keep it comfortably above expected views.

## Capping spend

- Google Cloud console, APIs & Services, Places API (New), Quotas: set a low **Requests per day** on Text Search (and on the Photos method). Once the cap is hit Google returns errors, the route answers 503 `search-unavailable` for each place that needs a search (and marks it for 6 hours), and places with a stored or known place ID keep their photos.
- Billing, Budgets & alerts: add a budget with alert thresholds on the project.
- The limits live in `api/place-photo.js` (300 per account, `ANON_LIMIT` 120 per signed-out IP, per 10 min). The client concurrency limit is `MAX_CONCURRENT` in `src/lib/placePhoto.js`.
- Kill switch: remove `GOOGLE_PLACES_API_KEY`, or remove the Places API (New) from the key's API restrictions; the route then fails and every tile stays a placeholder.

## Owner setup

State as of Oct 2 (recorded from the owner; no code depends on it):

- **Places API (New)** is enabled in the Google Cloud project "Landmark Hunters" (`landmark-hunters-284ab`), with billing enabled.
- **Two separate API keys.**
  - "Places key" (created Oct 2): allows Places API (New) only. It is the value of `GOOGLE_PLACES_API_KEY` in Vercel for Production and Preview.
  - "Routes key" (created Sep 25): allows Routes API only. It is `GOOGLE_ROUTES_API_KEY` (used by `api/directions.js`).
  - Server-side use means neither key has an HTTP-referrer restriction.
- **Daily Places API (New) caps** (Cloud console, APIs & Services, Quotas): SearchTextRequest 100, GetPlaceRequest 300, GetPhotoMediaRequest 1000, AutocompletePlacesRequest 500, SearchNearbyRequest 100. **If photos or search stop working, check these first.** Once a cap is hit Google returns errors and the route answers 502, or 503 `search-unavailable` for a Text Search (the failing step and Google status, e.g. `429 RESOURCE_EXHAUSTED`, show in Vercel Logs as `place-photo:` lines). SearchTextRequest at 100 is what blanked Park City (2026-12-14, above); raising it to at least 500 is recommended.
- **Budget:** $20 a month with email alerts at 50%, 90% and 100%.
- Other Vercel secrets: `ANTHROPIC_API_KEY` was rotated and the old key deleted. `CRON_SECRET` and `FIREBASE_SERVICE_ACCOUNT` are set in Production. The iOS app was rebuilt and tested in the simulator.
- Deploy; `api/place-photo.js` has `maxDuration: 30` in `vercel.json`.

## Why not Unsplash, Pexels or stock subscriptions

These cover generic scenery, not specific local businesses. Searching for "Joe's Pizza on Main St" returns unrelated pizza photos, which is worse than a placeholder (it is the wrong place, and misleading). Their licenses also typically forbid implying the pictured place is that business, and attribution/hotlinking rules vary by site. Stock subscriptions cost money per seat or per download and still would not have pictures of a small local cafe. Google Places is the one source that has photos tied to the specific place.

## Alternative: curated Wikimedia Commons images for famous landmarks

For well-known landmarks (a museum, monument, park) Wikimedia Commons has real photos under free licenses (CC BY, CC BY-SA, public domain) and costs nothing per view. Many catalog entries already use `commons.wikimedia.org/wiki/Special:FilePath/...`. To add more:

1. Find the file for the landmark on Commons (via the Wikipedia/Wikidata `image` property).
2. Check its license on the file page: CC0/public domain need no credit; CC BY needs author, license name and link; CC BY-SA needs the same plus the license link, and adaptations (crops are generally fine) must carry the same license.
3. Store the image URL plus `credit` (author, license, source link) in the landmark data, and show that credit near the photo, the same way `PlacePhotoCredit` does for Google.
4. This is a one-time curation (or script using the Commons API `imageinfo` / `extmetadata`), has no runtime cost, and is permitted to be stored, unlike Google photos. It only works for places famous enough to have good Commons coverage; use Google as the fallback for the rest.
