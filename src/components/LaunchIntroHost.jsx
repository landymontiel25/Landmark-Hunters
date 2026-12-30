import { useEffect, useState } from 'react';
import LaunchIntro from './LaunchIntro';
import { launchIntroPending, markLaunchIntroPlayed } from '../lib/launchIntro';

// Plays the app open animation (LaunchIntro.jsx; owner, 2026-12-30) once
// per cold launch (the flag is in lib/launchIntro.js). App.jsx mounts it
// beside the app, inside its own error boundary, so the app renders
// underneath from the first frame and a crash here just shows the app.

export default function LaunchIntroHost() {
  // Read once on mount; marked in an effect so a Strict Mode double render
  // still plays it.
  const [show, setShow] = useState(launchIntroPending);
  useEffect(() => {
    markLaunchIntroPlayed();
  }, []);
  if (!show) return null;
  return <LaunchIntro onDone={() => setShow(false)} />;
}
