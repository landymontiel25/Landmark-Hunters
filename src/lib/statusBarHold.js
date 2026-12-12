import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';

// The iPhone's own status bar (time, signal, Wi-Fi, battery) steps aside
// while the official onboarding shows (2026-12-11): the real flow
// (Onboarding.jsx) and the Test tab's Official Onboarding in Full screen
// (OfficialOnboardingLab.jsx). It's the real iOS bar, not drawn by the app,
// so it's hidden through @capacitor/status-bar and shown again when the
// flow ends or unmounts. Everywhere else the app keeps it. On the web there
// is no status bar to hide: nothing happens.
//
// A count, not a flag, as in whereAmIHold.js: the bar hides on the first
// hold and comes back when the last one lets go, so two screens never fight
// over it. The plugin calls run one after another, in order, so a quick
// hide then show (a remount) always ends on the right one.
let holds = 0;
let queue = Promise.resolve();

function setHidden(hidden) {
  if (!Capacitor.isNativePlatform()) return;
  queue = queue
    .then(async () => {
      const { StatusBar } = await import('@capacitor/status-bar');
      await (hidden ? StatusBar.hide() : StatusBar.show());
    })
    .catch(() => {});
}

// Keeps the status bar hidden while `active` (and mounted).
export function useHideStatusBar(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    holds += 1;
    if (holds === 1) setHidden(true);
    return () => {
      holds -= 1;
      if (holds === 0) setHidden(false);
    };
  }, [active]);
}

// Tests: wait for the queued plugin calls.
export const statusBarSettled = () => queue;
