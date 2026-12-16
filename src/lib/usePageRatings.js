import { useEffect, useMemo, useRef, useState } from 'react';
import { loadLandmarkRatings, RATING_PRIORITY } from './landmarkRatings';

// Google ratings for a page of the Landmarks list,
// loaded up front instead of row by row as you scroll (owner, 2026-11-05: the
// ratings were still loading in at the bottom of the list). The current page
// loads first, then the NEXT page loads behind it, so by the time you tap
// Next its ratings are already there.
//
// Google's and Tripadvisor's terms forbid caching their ratings, so nothing
// is stored anywhere: the answers live in this hook's memory for this visit,
// only for the current and next page, and are dropped as soon as the pages
// move on. Going back a page asks again.
//
// Both pages ask at once, the moment the page shows (owner, 2026-12-08:
// ratings must already be there when the tab opens; they took ~15 s when
// the pages waited for Popular's order and went out 12 at a time). The page
// you're on goes to the front of loadLandmarkRatings's queue, the next page
// right behind it, and Popular's ranking after both, so the page on screen
// never waits on other work. loadLandmarkRatings shares a request already in
// flight (a place Popular asked about costs no second call), keeps at most
// 6 running, and asks again after a transient failure until a real answer
// comes (2026-12-15; only a genuine cap pauses everything). When the page changes,
// lookups for the old pages that haven't started are dropped (owner,
// 2026-11-10: tapping Next, Next, Next paid for pages nobody read).
// Still one call per place on the two pages.

const NONE = {};

export const ratingKey = (l) => `${l.regionId ?? l.region}/${l.id}`;

// current / next: the landmarks on this page and on the next one (items that
// are not places, like a divider, are skipped). Returns { [region/id]: sources }.
// Every answer is kept, a failed one too (`failed: true`, only for a lookup
// refused for good), so each card settles on a rating or on nothing; one
// still being retried keeps its placeholder (2026-12-15; nothing, not an
// empty or error line, since 2026-12-14). Rows never look themselves up, so nothing is lost:
// leaving the page and coming back asks again. delayMs: wait this long
// first, and ask nothing if the page changes inside it (a search passes
// LOOKUP_DELAY_MS, so only the results you stop typing on are looked up).
export function usePageRatings(current, next, enabled = true, { delayMs = 0 } = {}) {
  const places = (list) => list.filter((l) => l && l.id && (l.regionId ?? l.region));
  const currentSig = places(current).map(ratingKey).join('|');
  const nextSig = places(next).map(ratingKey).join('|');
  const [data, setData] = useState(NONE);
  const store = useRef(NONE);

  useEffect(() => {
    if (!enabled) return undefined;
    const ctrl = new AbortController();
    const groups = [
      [places(current), RATING_PRIORITY.page],
      [places(next), RATING_PRIORITY.nextPage],
    ];
    const wanted = new Set(groups.flatMap(([g]) => g).map(ratingKey));
    // Drop the answers of pages we have moved past.
    store.current = Object.fromEntries(Object.entries(store.current).filter(([k]) => wanted.has(k)));
    const ask = () => {
      for (const [group, priority] of groups) {
        for (const l of group) {
          if (store.current[ratingKey(l)]) continue;
          loadLandmarkRatings(l, { priority, signal: ctrl.signal }).then((sources) => {
            if (ctrl.signal.aborted || !sources) return;
            store.current = { ...store.current, [ratingKey(l)]: sources };
            setData(store.current);
          });
        }
      }
    };
    const timer = delayMs > 0 ? setTimeout(ask, delayMs) : null;
    if (!timer) ask();
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
    // The page contents are captured by the signatures.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, currentSig, nextSig, delayMs]);

  // Only what this page and the next one need, even if an answer for a page
  // we left is still in `data`.
  return useMemo(() => {
    if (!enabled) return NONE;
    const keys = new Set([...currentSig.split('|'), ...nextSig.split('|')]);
    return Object.fromEntries(Object.entries(data).filter(([k]) => keys.has(k)));
  }, [enabled, data, currentSig, nextSig]);
}
