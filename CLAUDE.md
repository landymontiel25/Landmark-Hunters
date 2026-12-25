# Working on this repo

This project is shared between two people working from separate machines/sessions
(local Mac + Claude Code on the web). GitHub is the single source of truth — not
iCloud, not any local folder.

- A `SessionStart` hook (`.claude/hooks/session-start.sh`) auto-pulls the latest
  commit from `origin` at the start of every session, as long as the branch has
  an upstream and there are no uncommitted local changes in the way. If it warns
  about diverged history or uncommitted changes, run `git status` and resolve
  that before making edits.
- After finishing a change: commit and `git push -u origin <branch-name>`. Don't
  leave work uncommitted/unpushed at the end of a session — the other person's
  session can't see it otherwise.
- Don't both work directly on `main` at the same time. Whoever starts second
  should branch off (`git checkout -b <name>`) and open a PR to merge back in,
  the same way PR #1 (Firebase security rules) was done.
- Whenever a change adds, renames, or removes a user-facing feature or flow,
  update `APP_HELP` in `api/_lib/appHelp.js` in the same PR. That string is
  the only thing Mapr (the app's one AI assistant, `api/plan-ai.js`) knows
  about how the app works — it goes stale fast if this is skipped, and Mapr
  then confidently tells users a shipped feature doesn't exist.
- Mapr changes apply to EVERY Mapr surface, never just one. Mapr is every
  place the app recommends or ranks places for a user: the Map tab's
  "Picked for you" sheet and its rows (Because you liked, Found by people
  like you, moods, meal, nearby interest), Mapr chat (`api/plan-ai.js`),
  the trip planner
  ("The usual" / "Something new"),
  the landmark list's ordering, and any surface added later. When a change
  touches how Mapr scores, ranks, learns or logs, wire it into all of them
  in the same PR through the shared pipeline in `src/lib/maprRank/`, and
  list each surface in the PR description. Don't ask whether to include the
  others; the answer is always yes.
- Permanent rule from the owner: for EVERY change they ask for, always open a
  PR and then merge and deploy it yourself, without asking. Commit, push the
  branch, open the PR, and merge it into `main` once tests, lint and build
  pass (Vercel deploys `main`). Never leave finished work on a branch waiting
  for the owner to merge it.
- Read `docs/design-language.md` before building or restyling any screen
  (owner, 2026-11-14). It is the design language for every screen: Quiet base
  (pure white, Inter, gold the only accent) with Mapr as the Character inside
  it. Its reference build is `src/screens/NewUILab.jsx` (with `NewUILab.css`),
  no longer a Test tab sub-tab. Run the checklist at its end before shipping.
- Check every UI change in both light AND dark mode (owner, 2026-11-04).
  Screenshot it both ways before shipping. Text on a photo stays white with
  a dark gradient behind it in both themes.
- Owner stats never go in the app. They live in the separate admin
  dashboard (`admin-dashboard/`, its own Vercel project, README there). New
  admin metrics: write them from the nightly job (`api/_lib/dashboardDocs.js`),
  add a read rule using `isDashboard()` in `firestore.rules`, and show them on
  a dashboard page. Admin actions go through `api/admin-jobs.js`.
- Anything the owner has you turn off (a feature hidden behind a switch)
  goes on the Test tab's "Planner launch" list in the same PR: add an entry to
  `src/screens/plannerList.js` (what it hides, what still runs, the date,
  the PR, and the switch). Take it off the list when it comes back.
  `plannerList.test.js` fails if a listed switch isn't off anymore.
- Read `docs/open-work.md` at the start of a session. It lists unfinished work
  and the decisions behind it. Update it in the same PR when you finish an
  item or leave one half done.

## Optimizer (owner, 2026-12-24)

Every job in this repo runs lean. These rules sit beside the ones above and
replace none of them.

- Every multi-agent job names one optimizer specialist. It does no feature
  work. Its only job is waste: duplicate file reads, agents redoing each
  other's work, oversized context, full test runs where a narrow test would
  prove it, polling loops, and work that goes on after the answer is known.
- Before a big job starts, the manager states the plan in pieces, which
  pieces run in parallel, and the proof that closes each piece. No piece
  starts without a done condition.
- Agents read only the files their piece needs. Nobody loads the whole repo
  to answer a narrow question. Big data files (place packs, quiz JSON, logs)
  get counted or sampled with a script, never read into context whole.
- One agent owns each file or area per job. Two agents never edit or
  investigate the same thing at the same time unless the manager says why.
- When a result is proven, that piece stops. No re-verifying proven work, no
  polishing past the done condition.
- An agent that is stuck or looping reports what it tried and stops instead
  of burning more usage. The manager decides the next move.
- Every job report ends with a short optimizer note: what was wasted, what
  got cut, and what to do cheaper next time. If nothing was wasted, say so in
  one line.

# Importing places (Miami, Philly, Villanova, SF, Silicon Valley)

Each region's process is written up: `docs/sf-import/README.md` (SF and
Silicon Valley, research first) and `scripts/osm-import/research/README.md`
(Miami, Philly, Villanova, OpenStreetMap first). Read the one you need before
touching `public/places/` or `scripts/osm-import/`. The owner's standing rules:

- Every fact cites the URL that states it. A fact without a source stays out.
  No prices, hours, ratings, rankings or opinion words (best, famous, iconic).
- A place counts as acclaimed only with a 2025 or 2026 award or list, and the
  fact names the year.
- No coordinate is typed by hand. A place goes on the map only when
  OpenStreetMap (Nominatim) returns it at the researched address.
- A new region's import must leave every other region's pack files unchanged.
  Check `git diff` on `public/places/` and `src/data/placePacks.manifest.js`.
- Long research runs go in their own cloud session with a dollar budget the
  owner sets ($180 for SF + Silicon Valley, which used $96). Commit each
  finished batch so a usage limit or crash loses nothing, and stop at a
  clean, merged point if the run heads well past the budget.
- Report times to the owner in Eastern Time.
- Airports are always landmarks (owner, 2026-10-29). A region cut or filter
  never drops them; Miami's top 100 does not count Miami International
  Airport.
- Every mall comes with its stores (owner, 2026-10-10). A place the import
  maps as a mall (topic 'mall') or a hand-picked one marked `mall: true` needs
  its store list researched in the same run: add it to
  `scripts/osm-import/research/malls/` (store names a result places at that
  mall, the directory URL, 1-2 tags each) and run
  `node scripts/build-mall-stores.mjs`. `src/data/mallStores.test.js` fails
  while any mall has none.
