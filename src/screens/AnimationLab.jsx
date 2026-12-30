import { useState } from 'react';
import LaunchIntro from '../components/LaunchIntro';

// Test tab "Animation" (owner, 2026-12-30): the app open animation, played
// on demand. It is the same component with the same props and CSS the app
// plays on a cold launch (LaunchIntro.jsx via LaunchIntroHost.jsx), full
// screen, so what plays here is exactly what plays on app open. A tap skips
// it, like on launch. Nothing is saved.

export default function AnimationLab() {
  const [playing, setPlaying] = useState(false);
  // A new key remounts the animation, so Replay starts it from the top.
  const [run, setRun] = useState(0);
  const play = () => {
    setRun((n) => n + 1);
    setPlaying(true);
  };

  return (
    <div>
      <div className="card section lab-controls">
        <div className="lab-controls-head">
          <strong>{'\u{1F9EA}'} App open animation</strong>
          <span className="tag">Plays exactly as it does when the app opens</span>
        </div>
        <p className="tut-small">
          The logo drops from the top and slams into the middle, then "Landmark Hunters" appears below it. Tap anywhere to skip.
        </p>
        <div className="lab-actions">
          <button type="button" className="btn btn-primary btn-block" onClick={play}>
            Play app open animation
          </button>
          {run > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={play}>
              {'\u{21BA}'} Replay
            </button>
          )}
        </div>
      </div>
      {playing && <LaunchIntro key={run} onDone={() => setPlaying(false)} />}
    </div>
  );
}
