// Whether this launch has played the app open animation yet (owner,
// 2026-12-30; LaunchIntroHost.jsx). A module flag, so a tab switch, a
// HashRouter navigation or a remount of App never replays it; only a new
// launch (a fresh page load) does.

let played = false;

export const launchIntroPending = () => !played;

export function markLaunchIntroPlayed() {
  played = true;
}

// Tests only: as if the app had just launched.
export function resetLaunchIntroForTests() {
  played = false;
}
