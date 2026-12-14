import { useTopRatings } from './useTopRatings';
import { RATINGS_FLAGS, googleAnswerProps } from './ratingSources';

// Google's line for every place in a list (the Map sheet's picks, the
// planner's picks and plan), looked up for the whole list at once through
// useTopRatings (memory only, shared with Top Landmarks and Highest rated, so
// a place it already knows costs no second call). The lines stay
// placeholders until the list's answers are in (or TOP_WAIT_MS passed), then
// arrive together, not tile by tile (owner, 2026-12-08).
//
// Returns lineFor(place): { status, google } for GoogleRatingLine. status
// 'off' when the cards' ratings switch is off (RATINGS_FLAGS.cardLine) or
// the place can't be looked up; 'signedOut' when nothing was asked because
// you're signed out; 'failed' (the line shows nothing) when the lookup
// failed, or had no answer by the end of the wait (a placeholder never stays
// forever; an answer that lands later still replaces it).
export function useListGoogleRatings(list, { enabled = true, flags = RATINGS_FLAGS } = {}) {
  const on = enabled && flags.cardLine;
  const { google, live, ready } = useTopRatings(list || [], on);
  return (place) => {
    if (!on || !place?.id || !(place.regionId || place.region)) return { status: 'off', google: null };
    // An answer that lands after the wait (TOP_WAIT_MS) still shows.
    const sources = ready ? (google[place.id] ?? live[place.id]) : undefined;
    if (sources === undefined) return { status: ready ? 'failed' : 'loading', google: null };
    return googleAnswerProps(sources);
  };
}
