import { useEffect, useState } from 'react';
import { forgetPlacePhoto, loadPlacePhoto, peekPlacePhoto, placePhotoFailed, placePhotoKey, placePhotoRetryInMs, promotePlacePhoto, releasePlacePhoto } from './placePhoto';

// How many times a tile asks again after lookups were paused (401/429/503),
// or after its own lookup failed (a 502, a timeout, a search that can't run
// now; 2026-12-14).
// Google can stay paused for good (daily cap hit, no API key, App Check
// failing): after this many retries a "no photo" while paused counts as
// final for now, and the tile says "No photo yet"; a Google photo found by a
// later retry still swaps in.
const MAX_PAUSE_RETRIES = 1;
// A failed lookup (a transient 429/503, a 502, a timeout; not a pause and
// not a definite none) is asked again whenever placePhoto.js says it may,
// with no limit (2026-12-15): the tile shows its loading state meanwhile,
// never "No photo yet", and placePhoto.js spaces the asks out (30 s, 1 min,
// 2 min... 5 min).
const MIN_FAILURE_WAIT_MS = 1000;

/**
 * Google (or shared community) photo for a landmark with no image of its
 * own. The answer is read from the cache, or asked for, as soon as the tile
 * renders (2026-12-08: before, nothing was asked or shown until the tile
 * scrolled into view, so a photo that had already arrived waited for a
 * scroll). Attach the returned `ref` to the tile: once it nears the screen,
 * its lookup moves to the front of the queue. `enabled` must be false
 * whenever the landmark already has a photo (so those never cost a request).
 *
 * lookup: false never starts a Google lookup (dense lists of imported
 * places); it still shows a photo already fetched this session.
 *
 * priority: the photo is the first thing on screen (the landmark page's
 * hero): its lookup goes to the front of the queue at once, ahead of the
 * list's prefetch, without waiting for the tile to be seen.
 *
 * Returns { ref, photo, missing, answered, onError }: photo is
 * {url, attributions} or null. `missing` is true once the lookup has finished
 * and found nothing (or its photo failed to load); it stays false while the
 * lookup is pending, a retry is due (at most MAX_PAUSE_RETRIES per landmark),
 * or it never runs. `answered` is true once the lookup has answered at all,
 * a retry still due included, so a tile can stop shimmering (2026-12-08).
 * Call onError from the <img>: a Google URL that won't load is asked for
 * once more (2026-12-15: it may have expired), then drops back to the
 * placeholder.
 */
export function usePlacePhoto(landmark, { enabled = true, lookup = true, priority = false } = {}) {
  const key = placePhotoKey(landmark);
  const active = enabled && lookup && !!key;
  const [node, setNode] = useState(null);
  const [state, setState] = useState({ key: null, photo: null, retry: false });
  // Keyed, so a tile reused for another landmark doesn't start out broken.
  const [broken, setBroken] = useState({ key: null, url: null });
  const brokenUrl = broken.key === key ? broken.url : null;
  // A Google URL that failed to load: asked for once more per landmark.
  const [refetch, setRefetch] = useState({ key: null, n: -1 });
  const refetchN = refetch.key === key ? refetch.n : -1;

  // On or near the screen: ask for this one first. A hint only; the answer
  // shows wherever the tile is.
  useEffect(() => {
    if (!active || !node || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          promotePlacePhoto(landmark);
          io.disconnect();
        }
      },
      { rootMargin: '400px' }
    );
    io.observe(node);
    return () => io.disconnect();
    // landmark identity is captured by `key` (name + coordinates)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, node, key]);

  // Bumped to ask again once paused lookups resume (owner, 2026-11-16).
  // Keyed, so a new landmark starts with its retries unused.
  const [attempt, setAttempt] = useState({ key: null, n: 0 });
  const retries = attempt.key === key ? attempt.n : 0;
  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    let retry = null;
    const settle = (photo) => {
      if (cancelled) return;
      const failed = !photo && placePhotoFailed(landmark);
      const wait = failed ? Math.max(MIN_FAILURE_WAIT_MS, placePhotoRetryInMs(landmark)) : !photo && retries < MAX_PAUSE_RETRIES && placePhotoRetryInMs(landmark);
      // A "no photo" while lookups are paused isn't final: it is asked again
      // once they resume. Once the retries are used up it is. A failed
      // lookup is always asked again.
      setState({ key, n: retries, photo, retry: !!wait });
      if (wait) retry = setTimeout(() => setAttempt({ key, n: retries + 1 }), wait + 600);
    };
    const known = peekPlacePhoto(landmark);
    if (known !== undefined) {
      Promise.resolve(known).then(settle);
      return () => {
        cancelled = true;
        clearTimeout(retry);
      };
    }
    loadPlacePhoto(landmark, { tile: true }).then(settle);
    if (priority) promotePlacePhoto(landmark);
    return () => {
      cancelled = true;
      clearTimeout(retry);
      releasePlacePhoto(landmark);
    };
    // landmark identity is captured by `key` (name + coordinates)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key, attempt]);

  const settled = active && state.key === key;
  // Waiting on the one fetch-again after a URL failed to load.
  const refetching = refetchN >= 0 && !(settled && state.n >= refetchN);
  // Already in the cache (an earlier tile, the list's prefetch): shown on the
  // first render, before the effect above settles.
  const cached = active && !settled ? peekPlacePhoto(landmark) : undefined;
  // lookup: false shows a photo this session already fetched, never a new one.
  const known = enabled && !lookup && key ? peekPlacePhoto(landmark) : null;
  const fetched = settled ? state.photo : cached || null;
  const photo = [fetched, known].find((p) => p && p.url !== brokenUrl) || null;
  const missing = active && !photo && !refetching && ((settled ? !state.retry : cached === null && !placePhotoFailed(landmark)) || brokenUrl !== null);
  const answered = active && (settled || cached !== undefined);
  const onError = () => {
    if (!photo) return;
    setBroken({ key, url: photo.url });
    // A shared photo that was taken down isn't kept for the next visit.
    if (photo.community) forgetPlacePhoto(landmark);
    else if (active && refetchN < 0 && photo === fetched) {
      // A Google URL may have expired: drop it and ask once more.
      forgetPlacePhoto(landmark);
      setRefetch({ key, n: retries + 1 });
      setAttempt({ key, n: retries + 1 });
    }
  };
  return { ref: setNode, photo, missing, answered, onError };
}
