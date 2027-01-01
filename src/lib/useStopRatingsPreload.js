import { useEffect } from 'react';
import { loadLandmarkRatingsBatch } from './landmarkRatings';

// Google's lines on an itinerary's stop cards (StopCard's
// LandmarkGoogleRatingLine), asked for in ONE batch request as the list
// opens (loadLandmarkRatingsBatch) instead of one lookup per card. Kept
// when the itinerary's "By reviews" sort went (owner, 2027-01-01): the
// cards still show reviews, and a card asking while the batch runs shares
// it (landmarkRatings.js batchPending), so there's never a second call for
// the same place. Answers live in that module's session memory only
// (Google's terms); places already answered this session cost nothing. A
// stop the batch had no answer for falls to its card's own lookup, as before.
//
// stops: the itinerary's landmarks. Web places (external) have no Google
// lookup, as on their cards.
export function useStopRatingsPreload(stops, enabled = true) {
  const list = (stops || []).filter((l) => l && !l.external && l.id && (l.regionId || l.region));
  const sig = list.map((l) => `${l.regionId || l.region}/${l.id}`).join('|');
  useEffect(() => {
    if (!enabled || !list.length) return;
    loadLandmarkRatingsBatch(list).catch(() => {});
    // list is captured by sig.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, sig]);
}
