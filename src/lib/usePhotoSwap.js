import { useEffect, useState } from 'react';

// How long a better photo takes to fade in over the one on screen (design
// language, Motion: a state change is 200 ms). Reduced motion swaps at once
// (theme.css).
export const PHOTO_FADE_MS = 200;

/**
 * Swaps a tile's photo without an empty frame (2026-12-08). The tile shows
 * the best photo it has now; when a better one arrives (say the viewer's own
 * check-in photo), the one on screen stays while the new one loads hidden
 * over it (`incoming`), then the new one fades in (`entering`) and takes
 * over. A photo that never loaded on screen is simply replaced.
 *
 * tile: what the tile is showing (a new landmark starts fresh).
 * target: the photo the tile should show now, or null.
 * usable(src): whether a photo is still one the tile may show (not failed).
 *
 * Returns { shown, incoming, entering, onShownLoad, onIncomingLoad }: render
 * `shown` as usual, calling onShownLoad(src) when it loads, and `incoming`
 * (if any) hidden on top, calling onIncomingLoad when it loads.
 */
export function usePhotoSwap(tile, target, usable) {
  const [settled, setSettled] = useState({ tile: null, src: null });
  const [arrived, setArrived] = useState({ tile: null, src: null });
  const prev = target && settled.tile === tile && settled.src && settled.src !== target && usable(settled.src) ? settled.src : null;
  const entering = !!prev && arrived.tile === tile && arrived.src === target;

  useEffect(() => {
    if (!entering) return undefined;
    const t = setTimeout(() => setSettled({ tile, src: target }), PHOTO_FADE_MS + 20);
    return () => clearTimeout(t);
  }, [entering, tile, target]);

  return {
    shown: prev || target,
    incoming: prev ? target : null,
    entering,
    onShownLoad: (src) => setSettled((cur) => (cur.tile === tile && cur.src === src ? cur : { tile, src })),
    onIncomingLoad: () => setArrived({ tile, src: target }),
  };
}
