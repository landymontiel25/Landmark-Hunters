import { useEffect, useState } from 'react';
import { loadLandmarkRatings, loadLandmarkRatingsBatch } from './landmarkRatings';

// The itinerary's "By reviews" sort (owner, 2026-12-24): the review counts
// load the moment the itinerary opens, before anyone asks, so pressing By
// reviews reorders at once from what's already here. The counts are the
// ones the stop cards show (StopCard's LandmarkGoogleRatingLine, through
// landmarkRatings.js): one batch request for every stop
// (loadLandmarkRatingsBatch), answers kept in that module's session memory
// only (Google's terms), and a card asking while the batch runs shares it
// (batchPending) instead of a second call. Places already answered this
// session cost nothing. A stop the batch had no answer for rides the card's
// own lookup (the same shared call, never a second one) and fills in when
// it lands.
//
// stops: the itinerary's landmarks. Web places (external) have no Google
// lookup, as on their cards. Returns { [landmarkId]: { google, ... } } for
// every stop answered so far; it grows as answers land.
export function useStopReviewCounts(stops, enabled = true) {
  const list = (stops || []).filter((l) => l && !l.external && l.id && (l.regionId || l.region));
  const sig = list.map((l) => `${l.regionId || l.region}/${l.id}`).join('|');
  const [answers, setAnswers] = useState({});

  useEffect(() => {
    if (!enabled || !list.length) return undefined;
    let cancelled = false;
    const ctrl = new AbortController();
    const keep = (id, sources) => {
      if (!cancelled && sources?.google) setAnswers((cur) => (cur[id] === sources ? cur : { ...cur, [id]: sources }));
    };
    loadLandmarkRatingsBatch(list).then(({ answers: got, signedOut }) => {
      for (const [id, sources] of Object.entries(got)) keep(id, sources);
      if (cancelled || signedOut) return;
      for (const l of list) if (!got[l.id]) loadLandmarkRatings(l, { signal: ctrl.signal }).then((sources) => keep(l.id, sources));
    });
    return () => {
      cancelled = true;
      ctrl.abort();
    };
    // list is captured by sig.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, sig]);

  return answers;
}
