import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';

// The app follows the phone's Light / Dark appearance, live (owner,
// 2026-12-16): switch the iPhone to Dark with the app open and the app goes
// dark at once, no restart. Settings > Appearance can pin Light or Dark
// instead; Match Phone is the default.
//
// A new key on purpose: the old 'lh-theme-v2' held 'dark' or 'light' from
// the old Dark Mode switch, and a stale 'dark' there kept the app dark on a
// light phone. Everyone starts on Match Phone; the old key is left alone.
const STORAGE_KEY = 'lh-theme-pref';
const PREFS = ['system', 'light', 'dark'];
const DARK_QUERY = '(prefers-color-scheme: dark)';
// The page color behind the status bar and the browser chrome
// (--nui-bg, docs/design-language.md section 3).
const PAGE_BG = { light: '#FFFFFF', dark: '#000000' };

function readPref() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return PREFS.includes(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
}

function darkQuery() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;
  } catch {
    return null;
  }
}

function phoneTheme() {
  return darkQuery()?.matches ? 'dark' : 'light';
}

const resolve = (pref) => (pref === 'system' ? phoneTheme() : pref);

let pref = readPref();
let snapshot = { pref, theme: resolve(pref) };
const listeners = new Set();
// Set once the store has written <html data-theme> (startup or a Settings
// pick). Until then it leaves the page alone, so a screen that sets the
// attribute itself (the New UI lab, tests) keeps what it set.
let applied = false;
// A screen that previews its own theme (the New UI lab's Light / Dark)
// holds the page on that theme while it's open; the newest hold wins, and a
// phone switch made meanwhile shows once the last one lets go.
const holds = [];
let unlisten = null;

function writePage(theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.style.colorScheme = theme;
  // index.html carries one theme-color per phone appearance so the chrome is
  // right before this runs; both get the showing color, so a picked Light or
  // Dark wins over the phone.
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute('content', PAGE_BG[theme]));
  setStatusBar(theme);
}

let statusQueue = Promise.resolve();
// The iPhone's own status bar: light text on dark, dark text on light. Queued
// so a quick switch always ends on the last one. Hide / show
// (statusBarHold.js) is a separate call and isn't touched. No-op on the web.
function setStatusBar(theme) {
  try {
    if (!Capacitor.isNativePlatform()) return;
  } catch {
    return;
  }
  statusQueue = statusQueue
    .then(async () => {
      const { StatusBar, Style } = await import('@capacitor/status-bar');
      await StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light });
    })
    .catch(() => {});
}

const showing = () => (holds.length ? holds[holds.length - 1].theme : resolve(pref));

function refresh() {
  const theme = showing();
  if (snapshot.pref !== pref || snapshot.theme !== theme) snapshot = { pref, theme };
  if (applied) writePage(theme);
  listeners.forEach((l) => l());
}

function onPhoneChange() {
  if (pref === 'system') refresh();
}

// The theme showing ('light' or 'dark') right now.
export function getInitialTheme() {
  return snapshot.theme;
}

// Called once at startup (main.jsx): applies the theme and starts following
// the phone's appearance. Safe to call again.
export function applyStoredTheme() {
  pref = readPref();
  applied = true;
  if (!unlisten) {
    const mq = darkQuery();
    if (mq) {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onPhoneChange);
        unlisten = () => mq.removeEventListener('change', onPhoneChange);
      } else if (typeof mq.addListener === 'function') {
        // Older WebKit (iOS 13 and earlier).
        mq.addListener(onPhoneChange);
        unlisten = () => mq.removeListener(onPhoneChange);
      }
    }
  }
  refresh();
}

// 'system' (Match Phone), 'light' or 'dark'.
export function setThemePref(next) {
  if (!PREFS.includes(next)) return;
  pref = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage blocked (private window) -- the choice just won't persist.
  }
  applied = true;
  refresh();
}

// Shows `theme` ('light' / 'dark') while a preview owns the page, whatever
// the phone does. Returns the release; letting go puts the app's own theme
// back (once the store has applied one), phone switches included.
export function holdTheme(theme) {
  const hold = { theme: theme === 'dark' ? 'dark' : 'light' };
  holds.push(hold);
  refresh();
  return () => {
    const i = holds.indexOf(hold);
    if (i < 0) return;
    holds.splice(i, 1);
    refresh();
  };
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => snapshot;

// { pref, theme, setPref }: `theme` is what's showing ('light' / 'dark'),
// `pref` the Settings choice. Re-renders when either changes, phone included.
export function useTheme() {
  const { pref: current, theme } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return { pref: current, theme, setPref: setThemePref };
}

