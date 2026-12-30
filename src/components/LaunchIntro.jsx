import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '../lib/fluidSpring';
import { springEasing, supportsLinearEasing } from '../lib/spring';
import './LaunchIntro.css';

// The app open animation (owner, 2026-12-30; docs/design-language.md,
// Motion: "App open logo slam"). The Landmark Hunters mark falls from above
// the top edge and slams into the middle of the screen (a quick squash on
// landing that springs back with a little give), "Landmark Hunters" fades
// up under it, a short hold, then the cover fades away and the app, which
// has been rendering underneath the whole time, is there.
//
// Timeline (from the moment the logo has loaded, at most 250 ms after the
// cover goes up): fall 0 to 380 ms, squash 380 to about 1,000 ms (spring), words
// 560 to about 1,100 ms (spring), hold, fade out 1,500 to 1,750 ms. A tap
// anywhere skips: everything lands on its end state and the cover fades
// out in 200 ms. Reduce Motion: no fall and no squash, the end state fades
// in over 150 ms, holds, and fades out.
//
// The same component plays on a cold launch (LaunchIntroHost.jsx, App.jsx)
// and in the Test tab's Animation lab (AnimationLab.jsx). It is decoration,
// never a gate: role="img" with the app's name, no focus taken, and the
// host wraps it in an error boundary so a crash just shows the app.

// Spring for the squash: underdamped, so the mark overshoots a little past
// round and settles (the one give, like the first itinerary celebration).
const SQUASH_SPRING = { damping: 0.5, response: 0.32 };
const SQUASH_MAX_MS = 640;
// Spring for the words: critically damped, no overshoot.
const WORDS_SPRING = { damping: 1, response: 0.4 };
const WORDS_MAX_MS = 560;

export const FALL_MS = 380;
export const WORDS_DELAY_MS = 560;
export const OUT_AT_MS = 1500;
export const OUT_MS = 250;
export const SKIP_OUT_MS = 200;
// Reduce Motion: fade in, hold, fade out.
export const CALM_OUT_AT_MS = 850;
export const CALM_OUT_MS = 150;
// The timeline waits for the logo to load and decode (index.html preloads
// it), at most this long; then it plays anyway. The cover is up from the
// first frame either way, so the app never flashes.
export const LOAD_CAP_MS = 250;

export default function LaunchIntro({ onDone, reduceMotion }) {
  const calm = reduceMotion ?? prefersReducedMotion();
  // 'in' while it plays, 'out' while the cover fades away.
  const [phase, setPhase] = useState('in');
  const [skipped, setSkipped] = useState(false);
  // False while the logo loads: the cover is up, the pieces wait off stage.
  const [ready, setReady] = useState(false);
  const imgRef = useRef(null);
  const startRef = useRef(null);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  const timers = useRef([]);
  const finished = useRef(false);
  const leaving = useRef(false);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    clear();
    doneRef.current?.();
  };
  const leave = (outMs) => {
    leaving.current = true;
    setPhase('out');
    later(finish, outMs);
  };

  useEffect(() => {
    // One run per effect, so a Strict Mode rerun starts clean and a late
    // decode from a cleaned-up run does nothing.
    let alive = true;
    let started = false;
    const start = () => {
      if (!alive || started || leaving.current || finished.current) return;
      started = true;
      setReady(true);
      if (calm) later(() => leave(CALM_OUT_MS), CALM_OUT_AT_MS);
      else later(() => leave(OUT_MS), OUT_AT_MS);
    };
    startRef.current = start;
    // Start on the logo's load and decode, or at the cap. A decode that
    // fails (or a missing logo) starts it anyway: it never holds the app.
    later(start, LOAD_CAP_MS);
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') img.decode().then(start, start);
      else start();
    }
    // Plays once per mount; a replay remounts it (a new key).
    return () => {
      alive = false;
      clear();
    };
  }, [calm]);

  const onLogoLoad = () => {
    const img = imgRef.current;
    if (img && typeof img.decode === 'function') img.decode().then(() => startRef.current?.(), () => startRef.current?.());
    else startRef.current?.();
  };

  // Tap anywhere: jump to the end state and fade out now. On click, not
  // touch-down: the fading cover stops taking taps, and on iOS a skip on
  // touch-down let the lift land as a click on whatever was underneath.
  // The click stops here, so it never bubbles to anything in the app.
  const skip = (e) => {
    e?.stopPropagation?.();
    if (leaving.current || finished.current) return;
    clear();
    setSkipped(true);
    leave(calm ? CALM_OUT_MS : SKIP_OUT_MS);
  };

  // The springs as CSS linear() easings where the browser has them; else
  // the stylesheet's cubic-beziers stand in.
  const springStyle = useMemo(() => {
    if (calm || !supportsLinearEasing()) return {};
    const squash = springEasing(SQUASH_SPRING);
    const words = springEasing(WORDS_SPRING);
    return {
      '--li-squash': squash.easing,
      '--li-squash-ms': `${Math.min(squash.ms, SQUASH_MAX_MS)}ms`,
      '--li-words': words.easing,
      '--li-words-ms': `${Math.min(words.ms, WORDS_MAX_MS)}ms`,
    };
  }, [calm]);

  const node = (
    <div
      className="li"
      role="img"
      aria-label="Landmark Hunters"
      data-testid="launch-intro"
      data-phase={phase}
      data-calm={calm ? '' : undefined}
      data-skipped={skipped ? '' : undefined}
      data-ready={ready ? '' : undefined}
      style={springStyle}
      onClick={skip}
    >
      <div className="li-stage">
        <div className="li-drop">
          <img ref={imgRef} className="li-mark" src="/logo.png" alt="" aria-hidden="true" draggable="false" onLoad={onLogoLoad} onError={() => startRef.current?.()} />
        </div>
        <p className="li-name" aria-hidden="true">
          Landmark Hunters
        </p>
      </div>
    </div>
  );

  // On <body>, so no screen's transform or zoom ever moves it.
  return typeof document !== 'undefined' && document.body ? createPortal(node, document.body) : node;
}
