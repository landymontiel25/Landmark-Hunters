// The iPhone's Text Size setting (Dynamic Type) for the app's own text
// (item 11, 2026-12-15). WKWebView ignores Dynamic Type on its own, so in
// the iOS app we read the preferred size with @capacitor/text-zoom (iOS
// body text size / 17 pt: about 0.82 at the smallest setting, 1.0 at the
// default, 1.35 at the largest standard size, 1.65 to 3.1 at the
// Accessibility sizes) and apply it, at startup and again every time the
// app comes back to the front, since the setting can change while it is in
// the background. On the web this does nothing: the browser's own zoom
// works now that the viewport no longer sets maximum-scale.
//
// The zoom is clamped to MIN_ZOOM..MAX_ZOOM. 0.8 keeps every smaller
// setting as Apple sizes it. 1.6 covers every standard size and the first
// Accessibility size (AX1, 1.65) almost in full; past that, text in the
// map header, tab bar and sheets would grow wider than the phone and leave
// no room for the controls, so the larger Accessibility sizes stop at 1.6.
import { Capacitor } from '@capacitor/core';

export const MIN_ZOOM = 0.8;
export const MAX_ZOOM = 1.6;

export function clampZoom(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, n));
}

// On <html> while the app's text is set larger than the default.
export const TEXT_ZOOMED_CLASS = 'text-zoomed';

let applied = null;

// Reads the iPhone's text size and applies it. Resolves to the zoom it set,
// or null on the web or if the plugin fails (the app keeps its default size).
export async function applyPreferredTextZoom() {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const { TextZoom } = await import('@capacitor/text-zoom');
    const { value } = await TextZoom.getPreferred();
    const zoom = clampZoom(value);
    await TextZoom.set({ value: zoom });
    // Text larger than the default: the few places that cut text at the
    // default size to keep a layout even (the planner's pick cards,
    // PlanBuilder.css) let it wrap in full instead.
    document.documentElement.classList.toggle(TEXT_ZOOMED_CLASS, zoom > 1);
    // A new size moves things without resizing the window: the map and the
    // onboarding's fit-to-screen re-measure on resize, so send one.
    if (applied !== null && zoom !== applied) window.dispatchEvent(new Event('resize'));
    applied = zoom;
    return zoom;
  } catch {
    return null;
  }
}

let started = false;

// Called once from main.jsx. Applies the size now and on every resume.
// Returns a function that stops listening (used by tests).
export function startTextZoom() {
  if (!Capacitor.isNativePlatform() || started) return () => {};
  started = true;
  applyPreferredTextZoom();
  const onVisible = () => {
    if (document.visibilityState === 'visible') applyPreferredTextZoom();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    started = false;
    applied = null;
  };
}
