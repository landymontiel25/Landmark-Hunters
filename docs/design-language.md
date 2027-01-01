# Landmark Hunters design language

Read this before building or restyling any screen. It sets the colors, type,
spacing, corners, motion and voice for every screen. The reference build is
the files `src/screens/NewUILab.jsx` and `src/screens/NewUILab.css` (the
old **New UI** build, no longer a Test tab sub-tab since 2026-12-07):
Landmarks, Itinerary and Profile redesigned.
The app's own header (logo, streak, points, @username) and its emoji tab bar
float over every tab, and Map and Mapr are the live tabs as they are
(owner, 2026-11-14). Copy its tokens and parts rather
than inventing new ones.

**In one line:** Quiet is the base (a travel planner), and Mapr is the
Character inside it. Pure white, Inter, and gold is the only accent. Mapr is a
personal guide who walks with you, not a pet and not a magic button.

---

## 1. Where this comes from (AppMonkey, 2026-11-14)

The top-earning travel planning apps on the US App Store, by AppMonkey's
estimated monthly store revenue (AppMonkey's own figures, not
publisher-reported), and what their first three store screenshots show.
These are the screenshots each company chose for its store page, not screens
captured inside the apps.

| App | Revenue / month | Downloads / month | Genre |
| --- | --- | --- | --- |
| Expedia | ~$12M | ~6.2M | **Loud** |
| Skyscanner | ~$7.5M | ~3.7M | **Data** (sold Loud) |
| TripIt | ~$900K | ~450K | **Data** |
| Polarsteps | ~$770K | ~360K | **Atmosphere** |
| Wanderlog | ~$750K | ~330K | **Quiet** (with a Character voice) |
| Airbnb (no store revenue; books on its own site) | n/a | ~2.5M | **Quiet** |

What each one does:

- **Expedia (Loud).** Warm off-white page, navy serif headlines, a yellow
  highlighter swipe behind the key words ("save up to 30%"), a blue Search
  button, green "45% less than typical" deal badges, prices in big bold
  numbers. Square-ish cards (about 12 pt corners), outlined form fields. Talks
  in deals: "Your one-stop travel shop", "Bundle & Save $277".
- **Skyscanner (Data, sold Loud).** One flat saturated blue covers everything,
  white rounded-sans headlines, a price under every date in the calendar,
  month tiles. Talks in superlatives about price: "Find the cheapest day to
  fly".
- **TripIt (Data).** Corporate blue, a vertical timeline of flights, cars and
  hotels with confirmation numbers and seat numbers, green "On Time" chips,
  press logos and "4.8 Stars". Talks in tasks: "Organize your trip".
- **Polarsteps (Atmosphere).** Satellite maps at night, glowing white route
  lines, photo bubbles on the route, a coral-red ribbon, dark glass controls,
  small spaced-uppercase kicker ("PLAN YOUR JOURNEY") over a heavy headline.
  Talks in feelings: "Plan, track, and relive your travels".
- **Wanderlog (Quiet, Character voice).** Full-bleed coral, red and indigo
  panels outside, but inside it is a white document: bold section headings,
  numbered pins, collapsible lists, a stack of round floating buttons
  (gradient magic wand for AI, map, plus). The copy is playful ("Fooood 🤤").
- **Airbnb (Quiet).** Warm off-white, black text, big photo cards with about
  20 pt corners, small white "Guest favorite" pills on the photo, a heart,
  `★ 4.92` under every listing, 3D illustrated icons for Homes, Experiences,
  Services. Talks short and warm: "Book great homes around the world".

### Rules the winners share

- **Colors.** One loud brand color does the heavy lifting (blue x3, coral,
  yellow). Green means a good deal or "on time". Pages behind the phone are
  either flooded with the brand color or a warm off-white.
- **Type.** One sans family inside the app (Expedia adds a serif only for
  marketing). Big, heavy headlines of 2 to 5 words; body text at 15 to 17 pt;
  dense metadata lines in gray ("2 beds · ★ 4.93").
- **Spacing.** A 16 pt side gutter everywhere. Sections are separated by
  space or a thin gray band, never boxes inside boxes. Lists are dense.
- **Corners.** Cards and photos 12 to 20 pt; buttons and filters are full
  pills; sheets have big top corners (20 pt+) over a map.
- **Motion** (seen in the layouts, not in motion). Bottom sheets over maps,
  horizontal photo rows, cards that lift out of a list with a shadow. Nothing
  moves for its own sake.
- **Voice.** Imperative and short: Find, Book, Organize, Plan, Discover. The
  app speaks as a store or a tool. Proof is borrowed: ratings, review counts,
  press logos, "App of the Day".

### The gap: what they all do the same that we do differently

1. **They flood the screen with brand color; we stay white.** Every winner
   leads with a saturated field (blue, coral, yellow). A pure white page with
   one thin line of gold is the thing nobody in the top tier looks like.
2. **They lead with a crowd score; we lead with a reason.** Every place card
   carries ★ 4.92, "9.4 Exceptional" or "Guest favorite". We show Google's
   rating only with its review count and labeled Google ("⭐ 4.6 (2,340
   reviews) Google Maps"), next to the separate Landmark Hunters average
   (owner, 2026-12-08), and never prices, hours or opinion words (best,
   famous, iconic). Each place still leads with one line on why it's for
   *you* ("Because you liked Vizcaya"), and every fact names its source.
3. **Their AI is a button; ours is a guide.** Wanderlog's AI is a gradient
   magic wand; Polarsteps sells an "AI-powered itinerary planner". Neither has
   a name or a voice. Mapr has a name, speaks in the first person, and shows
   up at the moment of a decision with one short line.
4. **Their trip ends at the booking; ours ends at the place.** Expedia,
   Skyscanner and TripIt stop at a confirmation number. Polarsteps tracks the
   route. Landmark Hunters is about getting there and checking in, so progress
   (found, checked in) is part of the plan, shown in gold.
5. **Their photos are covered in stickers; ours stay clean.** Hearts, badges
   and price pills sit on top of every photo. Our photos carry only the place
   name, in white on a dark gradient, and nothing else.

---

## 2. Genre

- **Base: Quiet.** White page, black text (secondary text too: no gray text), hairline
  dividers, generous space. The app gets out of the way of the places.
- **Inside it: Character (Mapr).** Mapr is the only thing on screen with a
  personality. It has a mark (the gold four-point spark), a voice, and the
  only idle motion in the app.
- **Not:** Loud (no deal badges, no exclamation marks, no highlighter), Data
  (no dense numbers; a rating is one quiet line, Google's with its review
  count and labeled Google, the Landmark Hunters average apart; owner,
  2026-12-08), Atmosphere (no night satellite maps, no glow). Photos give the places their atmosphere; the UI does not add any.

---

## 3. Color

Gold is the only accent. Everything else is white, black and neutral gray.
No cream, no beige, no warm off-white (owner, 2026-11-09). No blue, green,
coral or purple in new screens. Map pins and the existing Mapr tab are the
only places older colors remain.

**Owner exception, green for done (A16, 2026-12-31; 2027-01-01).** Landy
approved green for checked-in places: the "Checked in" pill (white words and
a check on solid green, under the name on the Itinerary and group trips,
beside where it is on the Landmarks tab), the itinerary's filled number
circle, and "Check in again" (solid green, white words) wherever it shows.
A checked-in place's photo and card are never green: no tint, border, ring,
fill or shadow, anywhere (owner, 2027-01-01). Tokens in
`src/styles/new-ui-live.css`: `--nl-done-fill` (the solid fill, `#176C3C`
light, `#1A7A44` dark) with `--nl-done-on` (white, 6.47:1 and 5.37:1 on
it), and `--nl-done` with `--nl-done-ink` (the number circle). Checked out
by `src/styles/nlDoneContrast.test.js` and
`src/styles/checkedInNotGreen.test.js`. Done is never green alone: the
words "Checked in" and the check go with it. Nowhere else in new screens.

### Light (the base)

| Token | Value | Use |
| --- | --- | --- |
| `--nui-bg` | `#FFFFFF` | Page. Pure white, always. |
| `--nui-surface` | `#F5F5F5` | Search field, segmented control, quiet chips. |
| `--nui-line` | `#EBEBEB` | Hairline dividers and card borders (1 px). |
| `--nui-text` | `#0A0A0A` | Titles and body. |
| `--nui-text-2` | `#0A0A0A` | Secondary lines, metadata. Black: no gray text (owner, 2026-11-14). |
| `--nui-text-3` | `#0A0A0A` | Labels, placeholders. Black, same rule. |
| `--nui-gold` | `#C9971A` | Fills, the Mapr mark, progress, icons, large text. |
| `--nui-gold-text` | `#8A6512` | Gold text under 18 pt (reads at 5:1 on white). |
| `--nui-gold-ink` | `#1A1300` | Text on a gold fill. |
| `--nui-gold-soft` | `rgba(201,151,26,0.12)` | Selected chip, Mapr line background. |
| `--nui-required` | `#D70015` | Only a required field left unfilled: its ring and its "Required" label. 5.38:1 on white, 4.94:1 on `--nui-surface`. |

### Dark

| Token | Value |
| --- | --- |
| `--nui-bg` | `#000000` |
| `--nui-surface` | `#141414` |
| `--nui-line` | `#242424` |
| `--nui-text` | `#F5F5F5` |
| `--nui-text-2` | `#F5F5F5` |
| `--nui-text-3` | `#F5F5F5` |
| `--nui-gold` | `#D4A42A` |
| `--nui-gold-text` | `#E0B649` |
| `--nui-gold-ink` | `#1A1300` |
| `--nui-gold-soft` | `rgba(212,164,42,0.16)` |
| `--nui-required` | `#FF6961` (7.45:1 on black, 6.53:1 on `--nui-surface`) |

### What gold means

Gold is spent on three things only, so that it always means something:

1. **Mapr.** The spark mark and the Mapr line.
2. **The one main action on a screen.** One gold button per screen, at most.
3. **Your progress.** Places found, checked in, the progress ring.

Everything else is black, gray or white. If a screen has gold in a fourth
place, take it out.

The one red, `--nui-required`, is not an accent: it marks a required field
left unfilled (a 2 px ring and a small "Required" beside its label) and
goes away the moment the field is filled. A color change only, never a
shake. First used on Your First Trip's start field (owner, 2026-12-18).

### Text on photos

White text on a dark gradient, in both light and dark mode:
`linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0) 60%)`. Never put
gold or black text on a photo.

---

## 4. Type

Inter only, weights 400, 500, 600, 700 and 800 (already loaded in
`index.html`). Numbers use `font-variant-numeric: tabular-nums` where they
line up (times, counts).

| Role | Size / line | Weight | Tracking |
| --- | --- | --- | --- |
| Large title (screen name) | 32 / 38 | 800 | -0.02em |
| Title on a photo | 28 / 32 | 800 | -0.02em |
| Section heading | 20 / 26 | 700 | -0.01em |
| Row / card title | 16 / 22 | 600 | -0.005em |
| Body | 15 / 22 | 400 | 0 |
| Mapr line | 15 / 22 | 500 | 0 |
| Meta (secondary) | 13 / 18 | 400 | 0 |
| Label (over a section) | 11 / 14 | 600, UPPERCASE | 0.08em |
| Button | 15 / 20 | 600 | 0 |

Rules: sentence case everywhere except the small uppercase label. No emoji in
titles. No serif. No all-caps headlines.

---

## 5. Spacing

A 4 pt grid.

- Side gutter: **16**.
- Between sections: **28**. Section heading to its content: **12**.
- Inside a card: **12** (row padding **14** top and bottom).
- Between cards in a row: **12**. Between chips: **8**.
- Tap targets at least **44 x 44** (Fitts's law, UI feel principle 8): every
  button, link, chip and handle, and the main action of a screen big.
  - Keep the look, grow the hit area: `position: relative` on the control and
    an empty `::after` with `position: absolute` and a negative `inset`. The
    overlay is a tap on the control, and nothing reflows. The rules live in
    `src/styles/motion-targets.css` (ux-3.css and MaprHome.css have older
    ones for `.btn-sm`, `.score-chip` and Mapr's chips).
  - The inset counts from the padding box: a control with a 1px border needs
    1px more (a 30 pt control: `inset: -8px`, not `-7px`).
  - Two controls side by side each take half the gap, never more, so neither
    steals the other's taps. Never cover a card, a photo or a scroll area
    that has its own tap or swipe; a drag handle's overlay keeps
    `touch-action: none`.
  - Where a parent clips (`overflow: hidden`, like a segmented control's
    track) or the control is a form field (`<select>` has no `::after`),
    grow the control itself to 44. Do that too for a primary action that
    looks too small (Check In, 36 -> 44).
- No boxes inside boxes: a section is a heading and content on the white
  page, divided by space or one hairline, not a card around a list of cards.

## 6. Corners

| Thing | Radius |
| --- | --- |
| Photo card, place card | 14 |
| Hero photo (full width, top of a screen) | 0 at the top, 20 at the bottom |
| Sheet (over the map) | 20 at the top |
| Button, chip, search field, segmented control | full pill (999) |
| Small thumbnail (in a row) | 10 |
| Mapr line | 14 |

## 7. Elevation

Flat. Cards sit on the white page with a 1 px `--nui-line` border, no shadow.
Only things that float over other things get a shadow: a sheet over a map, a
floating button. Shadow: `0 8px 24px rgba(0,0,0,0.08)` in light mode, none in
dark mode (use the border instead).

### Glass (short-lived surfaces only)

Frosted glass is for surfaces that open over the page and go away again:
the account menu (the @username pill's panel) and the modal sheets
(`.glass-surface`, with `.glass-sheet` on a sheet). The page behind stays
visible, blurred. Never on anything that is always on screen (the tab bar,
the header, map controls): blur costs the map its frame rate, so it stays
off everywhere else (`--glass-blur: none` in `theme.css`). Owner item 21,
2026-12-15.

- Tokens (`src/styles/new-ui-live.css`): `--nl-glass-bg` (light
  `rgba(255,255,255,0.72)`, dark `rgba(28,28,30,0.72)`), `--nl-glass-blur`
  (`blur(20px) saturate(180%)`), `--nl-glass-edge` (a light hairline),
  `--nl-glass-shadow`, and `--nl-glass-scrim` for the plain dim behind a
  sheet. The scrim is `--stage-dim` (`src/styles/motion-focus.css`), the
  same dim as every `.modal-backdrop` dialog: light `rgba(0,0,0,0.35)`,
  dark `rgba(0,0,0,0.55)`.
- One translucent layer: never glass on glass, and never a blurred
  full-screen layer (the scrim behind a sheet is a dim, not a blur).
- Text on glass is `--nl-text`, full contrast; no gray text on it.
- The blur radius never animates. The surface moves with transform and
  opacity only (section 8).
- Reduced transparency, increased contrast, or a browser without
  `backdrop-filter`: a solid `--nl-bg` surface, no blur. Increased contrast
  also darkens the edge.

## 8. Motion

Quiet means still. Mapr is the only thing that moves on its own. What does
move follows Apple's motion rules (WWDC 2018 "Designing Fluid Interfaces",
the apple-motion skill; owner, 2026-11-14): it answers on touch-down, it is
a spring that starts from wherever things are on screen, and it can be
grabbed and reversed mid-flight. Springs live in `src/lib/fluidSpring.js`
(damping ratio 1 = no overshoot, response in seconds; the old path
`src/screens/newUISpring.js` re-exports it).

- **Press:** on touch-down, scale to 0.96 in 90 ms; back in 220 ms. A list
  row highlights at once and fades out on release.
- **State change** (chip select): 200 ms `cubic-bezier(0.2, 0, 0, 1)` on
  color and background only.
- **Icon swap** (`src/components/IconSwap.jsx`, `motion-iconswap.css`): an
  icon that changes state never pops. Both icons sit stacked in one box, so
  nothing beside them moves; the old one fades to 0, scales to 0.8 and
  blurs 3 px while the new one comes in from there, 180 ms ease-out. Blur
  only on small icons. Nothing animates on first mount. Hidden icons are
  aria-hidden, so a button's name reads as before. Used on the save
  bookmark, the save sheet's Favorites tab and row marks, the Rate pill and
  the check-in button (pin to hourglass). Reduced motion: a 120 ms
  opacity-only crossfade (it overrides the global 0.01ms rule on purpose).
- **Selection pills** (tab bar, segmented control): the pill springs to the
  choice (damping 1, response 0.32). A second tap mid-slide retargets it.
  One shared hook, `src/lib/useSlidingPill.js`, for the lab and the live
  bottom tab bar.
- **Tab bar pill, stretch then snap (owner exception, 2026-12-15):** in the
  live bottom tab bar the active pill stretches toward the next tab while
  it travels (scaleX from its trailing edge, sized from the spring's speed,
  at most 35% wider) and snaps back to its own width as it lands. This is
  the one deliberate exception to "no overshoot"; the slide itself stays
  critically damped and the leading edge never passes the tab. The tap
  navigates at once; the pill never delays it. Reduced motion: it moves
  instantly, no stretch.
- **Tab bar press bend (owner exception, 2026-12-15):** pressing a tab
  makes the live bottom tab bar give under the finger. On touch-down its
  background surface (`.bottom-nav-surface`, which carries the bar's
  background, hairline and shadow) scales toward the touch point, at most
  1.5% wider and 3% shorter from the bottom edge (the top dips about
  2 px), with the origin at the finger; it follows the finger while held
  and springs back on release from wherever it is (in: damping 1,
  response 0.16; out: damping 0.8, response 0.32, the one other place a
  little give is allowed). Only that surface moves: the tabs, their hit
  areas and the nav (which carries the pinch-zoom fix) never do, so a tap
  lands and navigates exactly as before. The pressed tab's icon and label
  take the usual press (0.96, 90 ms in, 220 ms out). One hook,
  `src/lib/useBarBend.js`; passive listeners, transform only, will-change
  only while pressed. Reduced motion: no bend and no scale, the pressed
  tab dims instead.
- **First itinerary celebration (owner exception, 2026-12-16):** Quiet
  says still, but the owner asked for a BIG celebration when someone
  finishes planning their first itinerary in onboarding, like a level-up.
  `src/components/FirstItineraryCelebration.jsx` (CSS in
  `FirstItineraryCelebration.css`, words in `firstItineraryCopy.js`) covers
  the screen after "Start Your Visit": "Congratulations on making your
  first itinerary", "+100 points" in a gold-soft pill, Mapr's share push
  and "Share my trip" / "Not now". Numbered gold trip pins, gold dots and
  black bars burst out from the middle (1,000 ms, up to 150 ms staggered),
  the headline springs in (damping 0.72, response 0.5, sampled into
  `linear()`, at most 900 ms; the one other place with give) and the
  points pop (to 1.12 and back, 420 ms from 220 ms). Mapr's line and the
  buttons fade up by 520 ms; a tap on a button before 400 ms only skips
  to the end state, so nothing unseen is ever hit. It shows only once the
  server has paid (or held) the +100, at most 1.5 s after the tap. The
  headline takes focus for VoiceOver with no focus ring. CSS
  keyframes, transform and opacity only, no filter, no motion library;
  plays once, everything still by 1.15 s. A tap anywhere jumps to the end
  state (every piece's resting style is its end state). Only once per
  account, never on a restart; the Test tab's lab shows it and awards
  nothing. Reduced motion: no burst, the same end state fades in over
  150 ms (it overrides the global 0.01ms rule on purpose, like the icon
  swap).
- **Quiz points circle (owner request, 2026-12-25):** a quiz's results
  screen (the landmark quiz and the city quiz) leads with a big circle,
  176 px, holding the points this run earned ("+63", Inter 800, 56 px,
  tabular numbers, in the text color) and one line under it:
  "Congratulations, you scored an extra 63 points today."
  (`src/components/QuizPointsCircle.jsx`, `QuizPointsCircle.css`). Gold is
  progress here: a gold arc for that share of the 100 a run can pay, on a
  gray ring (the text color at half strength, 3:1 or more on the page in
  both themes, so an empty circle still reads) with a gold-soft fill.
  One point says "+1" and "1 point". The number is the server's,
  never the app's: while the run saves the circle is empty with "Saving
  your score...", and a run that paid nothing shows "0" plainly, no gold,
  no motion, no congratulations, with the reason. Only when points land:
  the circle springs from 0.9 to 1 as it fades in (damping 1, response
  0.45, sampled into `linear()`, at most 700 ms) and the arc draws once
  (stroke-dashoffset, 650 ms ease-out from 100 ms); transform, opacity and
  stroke only, plays once, still by about 750 ms, with one `success()`
  haptic. VoiceOver hears "Plus 63 points." then the line. Reduced motion:
  no scale and no draw, the end state fades in over 150 ms (it overrides
  the global 0.01ms rule on purpose, like the icon swap).
- **App open logo slam (owner exception, 2026-12-30):** the owner asked
  for the logo to arrive when the app opens. `src/components/LaunchIntro.jsx`
  (CSS in `LaunchIntro.css`) covers the screen above everything (z-index
  10200) while the app renders underneath it. Its colors follow the phone's
  light or dark setting, not the app's theme choice (owner, 2026-12-30):
  white (#ffffff) with black (#000000) words in light, black with white
  words under `prefers-color-scheme: dark`, on their own values
  (`--li-bg`, `--li-text`), not `--nl-*`. The cover is up from the first frame, but the
  timeline waits until the logo has loaded and decoded (preloaded in
  `index.html`), at most 250 ms, then plays anyway, so the words never show
  without the mark. The gold pin mark (`/logo.png`, 174 px tall, `--li-mark`;
  40% bigger than the first 96 px, then 30% bigger again so it fills the
  middle of the screen, owner 2026-12-30) falls from just above the top edge to the middle (380 ms, ease-in, like
  gravity) and lands hard: it squashes flat from its bottom edge
  (scale 1.18 x 0.8) and springs back to round with a little give
  (damping 0.5, response 0.32, sampled into `linear()`, at most 640 ms; the
  other place with give besides the first itinerary celebration). Then
  "Landmark Hunters" (Inter 800, 32 / 38, -0.02em, the text color, no gold)
  fades up 8 px under it from 560 ms (damping 1, response 0.4, at most
  560 ms). The mark's center sits on the screen's center line: the stack is
  moved down by (16 px gap + 38 px name line) / 2 = 27 px, which holds at
  any mark size. It holds (owner, 2026-12-31: on screen at least 2 s
  longer, and moving): once the squash and the name have settled, the mark
  takes one slow breath on its own wrapper (`.li-breathe`), scale 1 to
  1.04 and back from its bottom edge, 2,200 ms from 1,200 ms, ease-in-out
  (`cubic-bezier(0.37, 0, 0.63, 1)`, a sine), transform only, once (never
  loops), back at rest before the exit; a tap freezes it where it is like
  the rest. At 3,500 ms (1,500 ms before 2026-12-31) it leaves the way it came (owner,
  2026-12-30): the mark shoots straight back up off the top edge
  (translateY to -50vh - 100%) while the name drops straight down off the
  bottom (translateY to 50vh + 100%), both 380 ms ease-in
  (`cubic-bezier(0.55, 0, 1, 0.45)`, the fall in reverse), on wrappers of
  their own (`.li-exit-up`, `.li-exit-down`) so the slam keyframes are
  never touched. The cover stays opaque and keeps catching taps while they
  go, then fades in 180 ms (3,880 to 4,060 ms, `data-fading`), so the app
  is there by about 4.06 s (2.06 s before 2026-12-31); the fading cover takes no taps. The fade
  starts on both exits' `animationend`, and the cover is removed on the
  fade's, not on timers: on a busy cold launch the CSS runs late and timers
  pulled the cover mid-exit with no fade. Each wait has a fallback 250 ms
  past its nominal length (`END_GRACE_MS`) so it can never hang. A tap anywhere
  skips: every piece freezes where it is (no snap to the middle), the same
  exit plays in 220 ms, and the cover fades in 120 ms. The skip is on the click, not touch-down, and the click stops at
  the cover: skipping on touch-down dropped the cover's taps before the
  finger lifted, so iOS delivered the click to the app underneath. CSS keyframes, transform and opacity only. Once per cold launch
  (a module flag, `src/lib/launchIntro.js`, mounted by `LaunchIntroHost.jsx`
  in App.jsx inside its own error boundary): a tab switch, a navigation or
  a remount never replays it, and a crash just shows the app. It is
  `role="img"` named "Landmark Hunters", takes no focus and traps nothing.
  The native iOS launch screen before the web view is unchanged. The Test
  tab's Animation lab plays the same component with no overrides, so the
  preview matches app open exactly. Reduced motion: no fall,
  no squash, no breath and no shooting off, the end state fades in over 150 ms, holds
  until 2,850 ms (2 s longer than the old 850 ms, 2026-12-31; nothing moves,
  opacity only), and the cover fades out over 150 ms, gone by about 3 s
  (1 s before; a tap still skips it at once) (it overrides the global 0.01ms rule on purpose, like
  the icon swap).
- **Tab switch:** instant, as on iOS. Each tab keeps its own screen, scroll
  and stack.
- **Push and back:** the new screen springs in from the right (damping 1,
  response 0.38); the one below slides a third as far and dims. Back, or a
  swipe from the left edge that tracks the finger 1:1; on release the
  flick's projected landing point decides, and its speed carries into the
  spring. Tapping the current tab goes back to its top.
- **Expand the same element** (2026-12-15): the thing you tapped becomes
  the next view, never a hard cut. A landmark card's photo (the list, a map
  pin's card, an itinerary stop) grows into the landmark page's hero photo
  with the View Transitions API (`src/lib/viewTransition.js`:
  `navigateWithTransition(navigate, to, { el })` and `useHeroName()`;
  CSS in `src/styles/motion-expand.css`). Only one element carries the
  `lm-hero` name at a time: the tapped photo while the old screen is
  captured, the page's postcard while the new one is. The postcard renders
  with the name inline. HashRouter applies every navigation inside a React
  transition, so the new screen isn't drawn when the navigate returns; the
  update waits until the postcard is committed (its layout effect calls
  `heroMounted`), at most 200 ms (`HERO_WAIT_MS`), then the new screen is
  captured. A page with no hero just crossfades after the wait. The list, the map
  and the itinerary warm the landmark page's lazy screen on mount
  (`src/lib/screenWarm.js`) so even the first tap has a page to grow into. The photo's box moves
  on a critically damped spring sampled into `linear()` (about 320 ms); the
  rest of the page crossfades in 180 ms and its own page-in fade steps
  aside. Navigation is never delayed (the capture is one frame) and always
  happens exactly once: no support, Reduce Motion, or any error means a
  plain navigate, and a second tap while a transition runs (or the same
  place again within 400 ms) is ignored. Back is the usual fade (the list restores its scroll after
  the page is drawn, so a reverse morph would land on the wrong card). A
  photo opened full-screen (Lightbox) grows from its thumbnail by FLIP:
  the photo starts over the thumbnail (cover-sized, so its crop lines up,
  and clipped to the thumbnail's box, opening up as it flies), one spring (damping 1, response 0.34) carries it to the center and fades
  the black in behind it. Closing flies it back into the thumbnail if
  that's still on screen, else fades it; the page is usable at once and the
  photo on its way home takes no taps. A close or reopen mid-flight turns
  around from where it is; a touch while it grows lands it. The header and
  tab bar hide (`body.lightbox-covered`) only once the photo fully covers
  the page, and come back before the trip home is measured: hiding the
  sticky header reflows the page, which would send the photo home to the
  wrong place. Reduce Motion: a 150 ms opacity crossfade.
- **Sheets:** a grabber, a medium and a large detent, Cancel and swipe down
  to close. Drag 1:1, rubber-band past the top, land on the detent nearest
  the projected point. No overshoot (damping 1, response 0.34) unless the
  sheet was flicked (0.8 / 0.3).
- **Glass menu and sheets** (`src/lib/glassMotion.js`): the account menu
  grows out of its pill (transform-origin at the trigger) and shrinks back
  into it; a modal sheet slides up from the bottom edge and back down. Both
  leave along the path they came in, stay mounted until they are gone, and
  reverse mid-flight from where they are (damping 1, response 0.34). A tap
  outside (pointer or touch), Escape, or the sheet's close button dismisses
  them; a sheet also swipes down from its grabber or from the top of its
  content (`src/lib/useSheetDrag.js`): 1:1, rubber-band upward, and the
  projected point decides close (past half the sheet) or spring back.
  `will-change` only while moving. Reduced motion: a 150 ms opacity fade.
  An old modal sheet moves onto it by wrapping its content in
  `src/components/GlassSheet.jsx` (the save sheet, Quick Rate, Mapr's
  Explorer Profile); `locked` while it saves. Centered confirm dialogs and
  side panels stay as they are.
- **Nothing slams into a wall:** past an edge, things follow the finger less
  and less (`rubberband` in `src/lib/fluidSpring.js`, constant 0.55) and
  spring back: sheets pulled up, swipe rows past their last button, the
  photo viewer's pan and zoom. Every one goes through `edgeResist` (same
  file), never `rubberband` directly. Reduce Motion means no rubber bands:
  `edgeResist` returns 0, so the drag stops hard at the edge (a sheet pulled
  up stays put, a swipe row stops at its last button, the photo stops at
  1x, its max zoom and its pan bounds). In-range drags still follow the
  finger 1:1, and what a release does (close, full swipe, detent) is
  unchanged. Scrolling lists and scroll-snap carousels
  use the native iOS bounce, so no JS rubber band there; an inner scroller
  uses `overscroll-behavior: contain` (keeps its own bounce, stops the
  chain), never `none` (which kills the bounce).
- **Stage the focus** (`src/lib/focusStage.js`,
  `src/styles/motion-focus.css`): one loud thing at a time. While a sheet,
  dialog, the account menu or a celebration is up, the page behind steps
  back: one dim (`--stage-dim`) behind every overlay, and `.app-main`
  scales to 0.985 about the middle of the screen (transform only, 200 ms
  `cubic-bezier(0.2, 0.8, 0.2, 1)`, back the same way). The stage is
  ref-counted (`openStage()` returns its release; `useFocusStage(active,
  ref)`), so nested overlays keep it on until the last one goes, and
  `<body>` carries `stage-on`. `installFocusStage()` (App.jsx) follows
  every `.modal-backdrop`, `.checkin-blast` and `.mc-overlay` by itself,
  and a glass sheet hands the stage back as it starts to slide away. No
  scale when the overlay lives inside `.app-main` (it would scale too) or
  the screen has `position: fixed` pieces inside it (the map, a fixed
  action bar): a transform would re-anchor them, so those keep the dim
  alone. Never a full-screen filter or blur. The account menu adds a light
  dim (`--stage-dim-light`) under its panel that never takes a tap. A coach
  mark (the Itinerary tab and + rings) gets a still, soft dim with a clear
  circle around the ring (`--stage-coach-dim`, a radial gradient, no mask
  or blur), hidden while anything else holds the stage; it never animates.
  Reduced motion: the dim only, nothing scales.
- **Reveal with a mask** (`src/lib/maskReveal.js`, `src/styles/motion-reveal.css`;
  2026-12-15): a first appearance is an entrance, a top-to-bottom wipe and
  nothing else. Decoration, never a gate: the element is laid out and
  tappable everywhere from the first frame and nothing waits for it.
  - *Photos* (LandmarkThumb, the LandmarkPostcard hero, Mapr's pick
    photos): the first time a photo loads on screen, 260 ms ease-out
    (`cubic-bezier(0.2, 0, 0, 1)`), clip-path inset from the bottom (the
    moving edge square, the photo's corners back as it lands), opacity
    0.6 to 1. At most six at a time. Once per
    element and per photo URL; one that loads off screen just appears; a
    swap keeps its 200 ms crossfade. Where the photo sits in a wrapper the
    size of its box, the wrapper shows the loading tint while it wipes. A
    photo that is its own tap target (the postcard hero that opens the
    lightbox) only fades, 0.6 to 1 over 260 ms, so no part of it is ever
    untappable.
  - *List cards* (the Landmarks list, the Itineraries overview): the first
    six cards of a list's first appearance. The card is never clipped: a
    cover in the list's surface color (`::after`, pointer-events none)
    shrinks to the card's bottom edge, transform only, 200 ms, 30 ms
    apart. Each card keeps the cover until its own animation ends (so
    cards that paint late still play it whole), then never again; one
    whose animation never runs (off screen) drops it after 1.5 s. A fresh Mapr answer's cards sit in a chat bubble no cover can
    match, so they fade in instead (opacity, same timing). Once a session
    per list; never on Back to the list, a filter, a sort, a page or a
    re-render, and a list that takes longer than 1.5 s to fill just
    appears.
  - *Onboarding:* the closing photo wipes in over 260 ms instead of
    popping. The pitch card holds the live map on screen 3, so it only
    fades (opacity 0.6 to 1, 260 ms ease-out, no clip).
  - Reduced motion: photos fade from 0.6 to 1 over 150 ms; cards and
    onboarding pictures are simply there.
- **Optimistic actions** (principle 9, respond in under 400 ms): every tap
  answers in the same frame. A save the server only stores shows as done
  at once and reconciles. Favorites (`FavoritesContext`, so the bookmark,
  the Save sheet and the Favorites list agree) and the quick Rate pill's
  rating work this way since 2026-12-15; a group-trip toggle, Follow and
  the alert switches already did. While pending its icon sits at half
  opacity (`data-pending`, `src/styles/motion-respond.css`, 160 ms
  ease-out, no spinner, still tappable) and a screen reader hears that it's
  saving ("Saving X to your favorites…", "(saving)"), never "Saved". The
  server's yes makes it final; a refusal rolls it back to what the server
  has, with a toast whose Try again re-sends the same write (or reopens
  the sheet with the picks when only the person can fix it). Only the
  newest tap on a thing may settle or roll it back. A rating the server
  keeps refusing is retried for about 13 s and then kept on the phone
  (ratingQueue.js): the pill stays pending that whole time, then goes back
  to what's on file with the "saved on this phone" message, never Rated.
  A question the person must answer first (the "What happened?"
  re-rating prompt) is never skipped: the sheet stays and says "Saving…"
  until it's answered. Anything the server decides (check-in points,
  "Checked in!") is never shown before it answers: the button goes busy
  with words at once and, past 400 ms, says what it's waiting on
  (`src/lib/useStagedLabel.js`: "Posting…", then "Checking you're here…",
  "Almost there…"). Never a bare spinner over 400 ms. Offline queues
  behave as before. Reduced motion: the dim is near instant (global rule).
- **Mapr:** the spark turns a quarter and settles once when Mapr starts
  speaking (600 ms). It never loops forever. While Mapr is thinking, the spark
  pulses softly (opacity 0.5 to 1, 1.2 s) and stops the moment the answer
  lands.
- **Frequency of use (2026-12-15):** the more often something happens, the
  less it moves. Constant actions (tab switch, scroll, typing, chat sends,
  map pan, category and sort tabs) are instant or near-instant (0 to
  100 ms); daily actions are small and quick (200 ms or less); a big move
  is only for a rare moment (a check-in, a level-up, the first Select All
  zoom; since 2026-12-30 the Map opens on Select All, so the zoom never
  plays on a normal open, and clearing Select All does not start it
  either: it plays only the next time the bar mounts with nothing chosen,
  once per install, or on a map tap while a focused landmark waits for a
  pick), and even then nothing loops forever: a pulse runs two or three
  times and stops. The owner exceptions above (pill stretch, bar bend,
  the first itinerary celebration, the app open logo slam) stand.

  | What | Before | After |
  | --- | --- | --- |
  | Tab label and icon color | 200 ms (150 ms base) | instant |
  | Header streak flame | 1.6 s flicker, forever | still |
  | Category and sort tabs (`.tab-btn`) | 150 to 200 ms | 100 ms |
  | Chat bubble in | 220 ms | 100 ms |
  | Chat follows new message | smooth scroll | instant |
  | Picked-for-you sheet height | `height` 280 ms | lands at once; when it grows it slides up 200 ms (transform, `src/lib/sheetGrow.js`); shrinking is instant |
  | Radius menu above the sheet | `bottom` 280 ms | transform 200 ms |
  | Locate button above the sheet | `bottom` 280 ms (pinned from the top on the live Map anyway) | instant |
  | Itinerary stop "more" chevron and panel | 320 ms | 200 ms |
  | Focused map pin ring, Select All pulse (quiet and loud) | forever | 3 pulses, then still |
  | Select All zoom | 500 ms wait, 450 ms hold, every Map open until used (about 2.2 s) | no wait, 150 ms hold, once per install on its own (about 1.4 s); a tap on the map with nothing picked still replays it. Since 2026-12-30 the Map opens on Select All, so none of this fires on open; clearing Select All does not start it either, it plays only the next time the bar mounts with nothing chosen (once per install) or on a map tap while a focused landmark waits for a pick |
  | Map fly (locate, radius, search result) | Leaflet default, often over 1 s | 0.4 s (`src/lib/mapMotion.js`) |
  | List rows (`.card`) background and border | 180 ms | instant (the lift/press transform keeps 180 ms) |
  | Rating slider thumb | 120 ms glide behind the finger | none while dragging; 120 ms for arrow keys |
  | Check-in blast pin hop, title rainbow | forever | 1 hop up and down, 2 sweeps |
  | Celebration float, flame | forever | 2 floats, 1 flicker out and back |

- **Success pulse** (`src/lib/pulse.js`, 2026-12-15): the thing that just
  worked grows to 1.08 and settles back to 1, once, in 360 ms (up with an
  ease-out in the first 35%, then a soft settle; no overshoot below 1).
  Never a loop, and it never blocks the next tap. It animates the `scale`
  property through the Web Animations API, so it composes with a press's
  own transform; a second pulse on the same element cancels the first.
  Full-width things (a block button, a list row) use 1.03 to 1.04. Left-
  aligned text lines take `.pulse-from-start` (grow from their start) and
  inline text `.pulse-inline` (`src/styles/motion-pulse.css`). Paired with
  haptics `success()`, fired once per success and only after the save
  lands, never on an optimistic flip or a failure. Where it's used: the
  "Checked in!" line, the Rate pill turning to "Rated", the landmark
  page's "Rating submitted!" button, onboarding's "N of 10" count, the
  planner's check-in title after Start Your Visit, a shared trip's
  "Open my trip", Follow turning to "Following", a sent friend request's
  line, an accepted friend's row, a group trip's new Invited row, and a
  finished trip's recap count. `usePulseOnChange(ref, trigger)` pulses
  when `trigger` turns to a new truthy value, never on first mount unless
  asked. Reduced motion: no scale, a 150 ms opacity dip (1, 0.7, 1).
- `prefers-reduced-motion: reduce`: springs land at once and nothing slides
  or turns; color changes stay. The global rule also runs every CSS
  animation once (`animation-iteration-count: 1`) and turns CSS smooth
  scrolling off. JS that scrolls or flies asks first: `scrollBehavior()`
  (`src/lib/scrollMotion.js`) gives `'auto'`, and map flights and the
  follow-me recenter jump with `animate: false` (`src/lib/mapMotion.js`). Reduced transparency makes the floating tab
  bar solid; increased contrast darkens the hairlines.

## 9. Mapr, the Character

Mapr is a personal companion and guide. It knows your taste and walks the trip
with you. It is not a pet (no face, no moods, no feeding, no levels) and not a
tool (no magic wand, no "AI-powered" label).

**How Mapr looks**

- The mark is the gold four-point spark (the same shape as the Mapr tab
  icon). It is the only icon drawn in gold outside of progress.
- On any screen that is not the chat, Mapr speaks through the **Mapr line**:
  the spark, then one or two sentences, on `--nui-gold-soft` with 14 pt
  corners. One Mapr line per screen, at the top of what it is about.
- One exception, by owner decision (2026-12-07): the trip planner's pick
  banner shows the gold LH logo instead of the spark (`MaprLine mark="logo"`).
  It says what's on top in the order shown (2026-12-16): "I put the places
  closest to you at the top." (Near Me), "...with the most Google reviews
  ..." (Reviews), or "I put the places I'd start with at the top." (the
  recommended order).
- Mapr never takes over the screen, never pops up uninvited, and never covers
  a photo.

**How Mapr talks**

- First person, present tense, short: "I found three stops that fit your
  afternoon." Two sentences at most on a screen.
- Specific to you, with the reason: "Because you liked Vizcaya", "It's a
  12 minute walk from your last stop."
- Facts name their source. No prices, hours or rankings. A place's rating is
  Google's line on its card, with its review count and labeled Google, never
  a claim in Mapr's own words (owner, 2026-12-08). No opinion words: best,
  famous, iconic, must-see, hidden gem, amazing.
- No exclamation marks. No emoji. No "As an AI". No "Great choice".
  One exception (owner, 2026-12-29): in a Mapr chat reply, a list item can
  start with one emoji that fits it, and ski runs use their level marks
  (🟢 green, 🟦 blue, ◆ black diamond, ◆◆ double black). Never in a
  heading, a plain one-sentence answer or a Mapr line.
- Several options are a numbered list (order matters: a day plan, a route)
  or bullets; a comparison is one heading per thing with the same bullets
  in the same order, extras last under "Good to know" (owner, 2026-12-29).
- When unsure, says so plainly: "I don't know when it opens. Here's the
  source I'd check."

**How the app talks (everything that is not Mapr)**

- Plain nouns for labels: Plan, Places, Trip, Directions, Check in.
- Buttons say what happens: "Add to trip", not "Let's go".
- Counts are plain: "2 of 5 found", not "You're crushing it".

## 10. Parts

Use these before making a new one. Each has a class in `NewUILab.css`.

- **Large title** (`.nui-title`) with the date line above it in the label style.
- **Mapr line** (`.nui-mapr`): spark plus one or two sentences.
- **Primary button** (`.nui-btn-primary`): gold fill, gold-ink text, pill.
  One per screen.
- **Secondary button** (`.nui-btn`): white (black in dark) with a hairline
  border, pill.
- **Chip** (`.nui-chip`): surface pill; selected is gold-soft with gold-text.
- **Place card** (`.nui-card`): photo (14 pt corners), name below in 16/600,
  the "why you" line below in 13 black. Nothing drawn on the photo.
- **Hero** (`.nui-hero`): full-width photo, white title on the dark gradient.
- **Place link in a Mapr reply** (`.chat-place-link`, `MaprPlaceLink`):
  the place's name itself, underlined in the text color, never a link on a
  line below it. One tap target: it opens a glass sheet with Show on
  Landmark Hunters map (the one primary), Open in Google Maps, and the
  place's page or the page Mapr found it on. Chosen over a second map-pin
  glyph after the name, which would be a tap target under 44 pt squeezed
  into a sentence (owner, 2026-12-29).
- **Fact row** (`.nui-fact`): the fact in body text, its source as a small black
  link under it.
- **Stop** (`.nui-stop`): numbered gold circle (gold when found, outlined when
  not), time in tabular numbers, place name, walk time between stops.
- **Progress ring** (`.nui-ring`): gold arc on a hairline circle, "2 of 5".
- **Segmented control** (`.nui-seg`): surface pill, selected segment is the
  page color with a hairline.
- **Tab bar** (`.nui-tabbar`): the app's own emoji tabs (🌐 📍 🗺️ 🏆) with
  Mapr's gold pin logo in a squircle with a sparkle (`MaprTabIcon`), in a
  floating pill, 12 pt off the edges: a translucent material the content
  scrolls under, with a hairline and a soft shadow. Labels are black; the
  current tab sits on a gold-soft pill that springs between tabs, with gold
  text.
- **Header** (`.nui-apphead`): the app's real header, floating 12 pt from the
  top: logo, streak, points, check-ins, then your round profile picture
  (a gray person with no photo) with the notification count.
- **Trip card** (`.nui-trip`): three photos, name, when · places · time.
- **Stats** (`.nui-stats`): three numbers in one hairline card.

## 11. Checklist before shipping a screen

- [ ] White page (black in dark mode), no cream, no brand-color fields.
- [ ] Gold appears only for Mapr, the one main action, and progress.
- [ ] Inter only; sizes from the type table.
- [ ] 16 pt gutter, 4 pt grid, pills for every button.
- [ ] Every tap target hits at least 44 x 44 (an overlay if it looks
      smaller, §5), without overlapping its neighbours.
- [ ] Ratings only as Google's line (rating, review count, labeled Google)
      beside the separate Landmark Hunters average (owner, 2026-12-08); no
      prices, hours, opinion words; every fact has a source.
- [ ] At most one Mapr line; Mapr's words follow section 9.
- [ ] Text on photos is white on the dark gradient.
- [ ] Nothing moves on its own except the Mapr spark (and the owner's exceptions in Motion, like the first itinerary celebration); reduced motion respected.
- [ ] Screenshotted in light and dark mode.
