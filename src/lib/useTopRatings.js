import { useEffect, useMemo, useRef, useState } from 'react';
import { loadLandmarkRatings, LOOKUP_DELAY_MS } from './landmarkRatings';

// Top Landmarks (owner, 2026-11-06) ranks by Google's stars and review count
// (topRated.js topLandmarksOrder), and the Map sheet's Highest rated sort by
// Google's weighted stars. Google's terms forbid storing ratings, so they
// live in memory only (this module, for as long as the app stays open;
// never localStorage or Firestore), and the rows reuse them (no second call
// per place). Keeping them for the session makes a second visit to the
// Landmarks tab instant and saves the per-account lookup limit.
//
// The list shows right away (owner, 2026-11-08: "it needs to happen right
// when users open the landmarks tab") in its fallback order, then takes the
// Google order once, when every answer is in or TOP_WAIT_MS has passed.
//
// The top 50 of the sort's order are sorted by review count, in each category
// you pick (a category filters the list first; owner, 2026-11-11).
export const TOP_RANK_MAX = 50;
// Nothing shows until the answers are in or this long has passed, so the
// order is fixed once and never reshuffles under your thumb.
export const TOP_WAIT_MS = 6000;

// landmarkId -> sources, for this app session (memory only, see above).
const sessionAnswers = new Map();
const fromSession = (cands) => {
  const out = {};
  for (const l of cands) if (sessionAnswers.has(l.id)) out[l.id] = sessionAnswers.get(l.id);
  return out;
};
// Tests only.
export function _resetTopRatings() {
  sessionAnswers.clear();
  prefetching.clear();
}

const isImported = (l) => l?.source === 'osm' || String(l?.id || '').startsWith('osm-');

export function topCandidates(list, max = TOP_RANK_MAX) {
  const places = list.filter((l) => l && l.id && (l.regionId || l.region));
  if (places.length <= max) return places;
  return [...places.filter((l) => !isImported(l)), ...places.filter(isImported)].slice(0, max);
}

// The trip planner's pick list (PlanBuilder.jsx, Reviews) ranks every option,
// not the first TOP_RANK_MAX (owner, 2026-12-16: the most-reviewed place sat
// on page 4), up to this many. A city's category runs to 130 or so (Park
// City, every category); each place is one Place Details call per app
// session (no cache: Google's terms), so a cap still guards the per-account
// limits (api/landmark-ratings.js RATINGS_LIMIT, 300 in 10 minutes;
// docs/rate-limits.md ai-ratings, 800 a day).
export const PICKER_RANK_MAX = 200;
// How long the planner's Reviews waits for every answer before it orders
// with what it has: 200 lookups, 6 at a time (landmarkRatings.js), take
// longer than TOP_WAIT_MS.
export const PICKER_WAIT_MS = 20000;

// Returns { google, ready }: google is { [landmarkId]: sources } frozen at the
// moment it became ready; ready is true once every candidate answered (or
// waitMs passed), or straight away when disabled. max: how many of the list
// are looked up (TOP_RANK_MAX unless a screen says otherwise).
export function useTopRatings(list, enabled, { max = TOP_RANK_MAX, waitMs = TOP_WAIT_MS } = {}) {
  const cands = useMemo(() => (enabled ? topCandidates(list, max) : []), [list, enabled, max]);
  const sig = cands.map((l) => `${l.regionId || l.region}/${l.id}`).join('|');
  const [answers, setAnswers] = useState(() => fromSession(cands));
  const [timedOut, setTimedOut] = useState(null);
  const asked = useRef(new Set());

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const known = fromSession(cands);
    if (Object.keys(known).length) setAnswers((cur) => ({ ...known, ...cur }));
    // Looks up nothing until the list has stayed put for LOOKUP_DELAY_MS
    // (owner, 2026-11-10): a quick change of sort, city or mood costs no calls.
    // The page on screen and the next one ask at once (usePageRatings) and
    // ahead of these in the queue (RATING_PRIORITY), so ranking never holds
    // up the ratings you can see (owner, 2026-12-08); a place both want is
    // one shared call.
    // The places this run asked that haven't answered it yet.
    const waiting = new Set();
    const askedIds = asked.current;
    // Dropped when this run ends (the list changed or unmounted), so a place
    // still being retried (landmarkRatings.js) stops unless another screen
    // wants it.
    const ctrl = new AbortController();
    const start = setTimeout(() => {
      for (const l of cands) {
        if (askedIds.has(l.id) || sessionAnswers.has(l.id)) continue;
        askedIds.add(l.id);
        waiting.add(l.id);
        loadLandmarkRatings(l, { signal: ctrl.signal }).then((sources) => {
          // A failed lookup (no Google answer at all) is asked again next time.
          if (sources?.google || sources?.googleNoRating) sessionAnswers.set(l.id, sources);
          if (cancelled) return;
          waiting.delete(l.id);
          setAnswers((cur) => ({ ...cur, [l.id]: sources }));
        });
      }
    }, LOOKUP_DELAY_MS);
    const t = setTimeout(() => !cancelled && setTimedOut(sig), waitMs);
    return () => {
      cancelled = true;
      clearTimeout(start);
      clearTimeout(t);
      ctrl.abort();
      // This run drops the answers still on their way, so the next list asks
      // those places again (the same call while it's still running, no
      // second one). Otherwise a list that changes mid-lookup (the Map
      // sheet expanding, a new mood) would wait on them forever: a signed
      // out or failed answer isn't kept in session memory.
      for (const id of waiting) askedIds.delete(id);
    };
    // cands is captured by sig.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, sig, waitMs]);

  const answered = cands.every((l) => answers[l.id] !== undefined || sessionAnswers.has(l.id));
  const ready = !enabled || answered || timedOut === sig;
  // Freeze the order's data once ready for this list.
  const snap = useRef({ sig: null, google: {} });
  // Session answers a fresh list already has count too (they reach `answers`
  // only after the effect runs).
  if (enabled && ready && snap.current.sig !== sig) snap.current = { sig, google: { ...fromSession(cands), ...answers } };
  return { google: enabled ? snap.current.google : {}, live: enabled ? { ...fromSession(cands), ...answers } : answers, ready };
}

// Looks up Google's ratings for a list ahead of time (the Map tab does this
// for the city the Landmarks tab will open on), so tapping Popular there
// sorts at once. Answers land in this module's session memory only.
// Resolves when every lookup settled. `signal` drops the lookups still
// waiting or being retried (LandmarkRatingsPrefetch aborts it when it
// unmounts or its window ends).
export function prefetchTopRatings(list, max = TOP_RANK_MAX, { signal } = {}) {
  const jobs = [];
  for (const l of topCandidates(list, max)) {
    if (sessionAnswers.has(l.id) || prefetching.has(l.id)) continue;
    prefetching.add(l.id);
    jobs.push(
      loadLandmarkRatings(l, { signal }).then((sources) => {
        prefetching.delete(l.id);
        if (sources?.google || sources?.googleNoRating) sessionAnswers.set(l.id, sources);
      })
    );
  }
  return Promise.all(jobs);
}
const prefetching = new Set();
