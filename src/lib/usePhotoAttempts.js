import { useState } from 'react';
import { photoAttempts } from './commonsFilePath';

/**
 * Which URL a tile loads for each of its stored (or street fallback) photos,
 * and when a photo counts as failed. A Wikimedia photo that errors or stalls
 * is tried once more through Special:FilePath (commonsFilePath.js) before
 * the tile moves on to the next source; anything else fails at once.
 * Photos are named by their stored URL throughout (credits, order), only
 * urlFor(src) is what the <img> loads.
 *
 * Returns { urlFor(src), isFailed(src), fail(src, url) }. fail takes the URL
 * that failed, so a late error from an earlier attempt can't skip the retry.
 */
export function usePhotoAttempts() {
  const [tries, setTries] = useState(() => new Map());
  const at = (src) => tries.get(src) || 0;
  const urlFor = (src) => {
    const urls = photoAttempts(src);
    return urls[Math.min(at(src), urls.length - 1)];
  };
  const isFailed = (src) => !!src && at(src) >= photoAttempts(src).length;
  const fail = (src, url) =>
    setTries((cur) => {
      const n = cur.get(src) || 0;
      const urls = photoAttempts(src);
      if (n >= urls.length || (url !== undefined && urls[n] !== url)) return cur;
      return new Map(cur).set(src, n + 1);
    });
  return { urlFor, isFailed, fail };
}
