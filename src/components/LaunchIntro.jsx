import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '../lib/fluidSpring';
import { springEasing, supportsLinearEasing } from '../lib/spring';
import './LaunchIntro.css';

// The app open animation (owner, 2026-12-30; docs/design-language.md,
// Motion: "App open logo slam"). The Landmark Hunters mark falls from above
// the top edge and slams into the middle of the screen (a quick squash on
// landing that springs back with a little give), "Landmark Hunters" fades
// up under it, a hold in which the mark takes one slow breath (owner,
// 2026-12-31: on screen 2 s longer, and moving), then the exit (owner,
// 2026-12-30): the mark
// shoots straight back up off the top edge while the name drops straight
// down off the bottom, and once they are gone the cover fades away and the
// app, which has been rendering underneath the whole time, is there.
//
// Timeline (from the moment the logo has loaded, at most 250 ms after the
// cover goes up): fall 0 to 380 ms, squash 380 to about 1,000 ms (spring), words
// 560 to about 1,100 ms (spring), hold with one breath (the mark swells
// to 1.04 and settles back, 1,200 to 3,400 ms, ease-in-out, plays once),
// mark up and name down 3,500 to 3,880 ms (ease-in, the fall in reverse),
// cover fade 3,880 to 4,060 ms (nominal: the fade starts on both exits'
// animationend and onDone fires on the fade's, each with a timer
// fallback, END_GRACE_MS). Before 2026-12-31 the exit was at 1,500 ms and
// it was all over by 2,060 ms. A tap anywhere skips: every piece freezes
// where it is and the same exit plays fast (220 ms), then the cover fades
// in 120 ms. Reduce Motion: no fall, no squash, no breath and no
// shooting, the end state fades in over 150 ms, holds until 2,850 ms (2 s
// longer than before, opacity only), and the cover fades out over 150 ms,
// gone by about 3 s.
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
// The exit starts here (2026-12-31: was 1,500, now 2 s later, so the
// splash is on screen at least 2 s longer).
export const OUT_AT_MS = 3500;
// The exit: mark up and name down (EXIT_MS), then the cover fades (FADE_MS).
// OUT_MS is the whole of it, from OUT_AT_MS to onDone.
export const EXIT_MS = 380;
export const FADE_MS = 180;
export const OUT_MS = EXIT_MS + FADE_MS;
// A tap plays the same exit, fast.
export const SKIP_EXIT_MS = 220;
export const SKIP_FADE_MS = 120;
export const SKIP_OUT_MS = SKIP_EXIT_MS + SKIP_FADE_MS;
// The fade waits for both exit animations to end, and onDone for the fade
// to end (animationend), not for timers: on a busy cold launch the CSS runs
// late and a timer would pull the cover mid-exit. Each wait falls back to a
// timer this much past its nominal length, so it can never hang.
export const END_GRACE_MS = 250;
// Reduce Motion: fade in, hold, fade out (2026-12-31: the hold is 2 s
// longer than the old 850 ms, nothing moves).
export const CALM_OUT_AT_MS = 2850;
export const CALM_OUT_MS = 150;
// The timeline waits for the logo to load and decode (index.html preloads
// it), at most this long; then it plays anyway. The cover is up from the
// first frame either way, so the app never flashes.
export const LOAD_CAP_MS = 250;

export default function LaunchIntro({ onDone, reduceMotion }) {
  const calm = reduceMotion ?? prefersReducedMotion();
  // 'in' while it plays, 'out' from the exit on. The cover fades (and
  // stops taking taps) once fading is set, after the pieces are gone.
  const [phase, setPhase] = useState('in');
  const [fading, setFading] = useState(false);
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
  const rootRef = useRef(null);
  // Which exit animations have ended, whether the fade has started, and
  // how long it runs (for its fallback).
  const exitEnded = useRef({ up: false, down: false });
  const fadeStarted = useRef(false);
  const fadeMsRef = useRef(0);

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
  // The cover fades; onDone on its animationend, or at the fallback.
  const startFade = () => {
    if (fadeStarted.current || finished.current) return;
    fadeStarted.current = true;
    setFading(true);
    later(finish, fadeMsRef.current + END_GRACE_MS);
  };
  // The exit, then the fade once both pieces are gone (both animationends,
  // or the fallback). No exit (Reduce Motion): the fade starts at once.
  const leave = (exitMs, fadeMs) => {
    leaving.current = true;
    fadeMsRef.current = fadeMs;
    setPhase('out');
    if (exitMs > 0) later(startFade, exitMs + END_GRACE_MS);
    else startFade();
  };

  // Native listener on the cover: animationend bubbles up from the exit
  // wrappers; each is matched by its animation name and its element, so the
  // fall, squash and words ending never count. startFade and finish touch
  // only refs and a state setter, so the first render's copies are safe.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const onEnd = (e) => {
      if (!leaving.current || finished.current) return;
      const t = e.target;
      if (e.animationName === 'li-shoot-up' && t?.classList?.contains('li-exit-up')) exitEnded.current.up = true;
      else if (e.animationName === 'li-shoot-down' && t?.classList?.contains('li-exit-down')) exitEnded.current.down = true;
      else if (e.animationName === 'li-out' && t === el && fadeStarted.current) {
        finish();
        return;
      }
      if (exitEnded.current.up && exitEnded.current.down) startFade();
    };
    el.addEventListener('animationend', onEnd);
    return () => el.removeEventListener('animationend', onEnd);
  }, []);

  useEffect(() => {
    // One run per effect, so a Strict Mode rerun starts clean and a late
    // decode from a cleaned-up run does nothing.
    let alive = true;
    let started = false;
    const start = () => {
      if (!alive || started || leaving.current || finished.current) return;
      started = true;
      setReady(true);
      if (calm) later(() => leave(0, CALM_OUT_MS), CALM_OUT_AT_MS);
      else later(() => leave(EXIT_MS, FADE_MS), OUT_AT_MS);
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

  // Tap anywhere: every piece freezes where it is and the exit plays fast.
  // On click, not touch-down: the fading cover stops taking taps, and on
  // iOS a skip on touch-down let the lift land as a click on whatever was
  // underneath. The click stops here, so it never bubbles to anything in
  // the app; the cover keeps taking taps until it starts to fade.
  const skip = (e) => {
    e?.stopPropagation?.();
    if (leaving.current || finished.current) return;
    clear();
    setSkipped(true);
    if (calm) leave(0, CALM_OUT_MS);
    else leave(SKIP_EXIT_MS, SKIP_FADE_MS);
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
      ref={rootRef}
      className="li"
      role="img"
      aria-label="Landmark Hunters"
      data-testid="launch-intro"
      data-phase={phase}
      data-calm={calm ? '' : undefined}
      data-skipped={skipped ? '' : undefined}
      data-fading={fading ? '' : undefined}
      data-ready={ready ? '' : undefined}
      style={springStyle}
      onClick={skip}
    >
      <div className="li-stage">
        {/* The exit wrappers carry only the exit's transform, so the fall,
            squash, breath and words keyframes inside them never fight it. */}
        <div className="li-exit-up">
          <div className="li-drop">
            {/* The hold's breath, on a wrapper of its own so the squash
                on the mark is never touched. */}
            <div className="li-breathe">
              <img ref={imgRef} className="li-mark" src="/logo.png" alt="" aria-hidden="true" draggable="false" onLoad={onLogoLoad} onError={() => startRef.current?.()} />
            </div>
          </div>
        </div>
        <div className="li-exit-down">
          <p className="li-name" aria-hidden="true">
            Landmark Hunters
          </p>
        </div>
      </div>
    </div>
  );

  // On <body>, so no screen's transform or zoom ever moves it.
  return typeof document !== 'undefined' && document.body ? createPortal(node, document.body) : node;
}
