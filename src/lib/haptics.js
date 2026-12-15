import { useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';

// Haptics (2026-12-15): a light tap when you press a button, tab, list row
// or switch, and a success buzz when a check-in or a rating saves. Subtle on
// purpose and only ever on a press: never on a scroll, drag or move. Only the
// iOS app can vibrate, so on the web every call does nothing. Settings has a
// "Haptics" switch (iOS app only) that turns them all off at once, stored on
// this phone as 'lh.haptics' ('0' is off; anything else, or nothing, is on).
//
// Every call is fire and forget: the plugin loads on first use, and a
// missing plugin or a refused call never throws into the screen.

export const HAPTICS_KEY = 'lh.haptics';
// At most one tap per this many ms: a label tap also clicks its switch, and
// a quick double tap shouldn't rattle.
export const TAP_THROTTLE_MS = 60;

const subs = new Set();
const subscribe = (cb) => {
  subs.add(cb);
  return () => subs.delete(cb);
};

export function hapticsOn() {
  try {
    return localStorage.getItem(HAPTICS_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setHapticsOn(on) {
  try {
    localStorage.setItem(HAPTICS_KEY, on ? '1' : '0');
  } catch {
    // Storage full or blocked: the switch still flips for this session below.
  }
  subs.forEach((f) => f());
}

// [on, setOn] for the Settings switch; every reader updates at once.
export function useHapticsSetting() {
  const on = useSyncExternalStore(subscribe, hapticsOn, () => true);
  return [on, setHapticsOn];
}

const canBuzz = () => {
  try {
    return Capacitor.isNativePlatform() && hapticsOn();
  } catch {
    return false;
  }
};

function run(call) {
  return import('@capacitor/haptics')
    .then((mod) => call(mod))
    .then(() => true)
    .catch(() => false);
}

let lastTap = -Infinity;

// Light impact: buttons, tabs, rows, links.
export function tap() {
  if (!canBuzz()) return Promise.resolve(false);
  const now = Date.now();
  if (now - lastTap < TAP_THROTTLE_MS) return Promise.resolve(false);
  lastTap = now;
  return run(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light }));
}

// The tick iOS gives a picker or a switch. Shares tap()'s throttle.
export function selection() {
  if (!canBuzz()) return Promise.resolve(false);
  const now = Date.now();
  if (now - lastTap < TAP_THROTTLE_MS) return Promise.resolve(false);
  lastTap = now;
  return run(({ Haptics }) => Haptics.selectionChanged());
}

// Success notification: a check-in or a rating saved. Once per success.
export function success() {
  if (!canBuzz()) return Promise.resolve(false);
  return run(({ Haptics, NotificationType }) => Haptics.notification({ type: NotificationType.Success }));
}

// What counts as something you press. A list row that's a plain div with
// an onClick (a landmark row, a friend, a city) needs data-haptic to count.
// A [data-haptic="off"] anywhere above the target opts it (or a whole
// area) out.
const PRESSABLE = [
  'button',
  'a[href]',
  '[role="button"]',
  '[role="tab"]',
  '[role="switch"]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  '.bottom-nav a',
  '[data-haptic]',
].join(', ');

function pressedElement(target) {
  if (!target || typeof target.closest !== 'function') return null;
  if (target.closest('[data-haptic="off"]')) return null;
  let el = target.closest(PRESSABLE);
  // A tap on a switch row's label (Settings) lands on the label, and the
  // browser then clicks the switch for it: count the label tap.
  if (!el) {
    const label = target.closest('label');
    const control = label?.control;
    if (control && control.matches(PRESSABLE) && !control.closest('[data-haptic="off"]')) el = control;
  }
  if (!el) return null;
  if (el.matches(':disabled, [aria-disabled="true"]')) return null;
  return el;
}

// A real press: trusted by the browser, or carrying a click count. A
// script's own el.click() is neither, so it stays quiet.
const fromUser = (e) => e.isTrusted || e.detail > 0;

export function onHapticClick(e) {
  if (!fromUser(e)) return;
  if (!pressedElement(e.target)) return;
  tap();
}

let installed = null;

// One listener for the whole app, installed once from main.jsx, so no
// button needs its own call. 'click' only: a scroll, drag or long move never
// ends in a click, so it can never buzz. Does nothing on the web.
export function installHapticTaps(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || installed) return () => {};
  try {
    if (!Capacitor.isNativePlatform()) return () => {};
  } catch {
    return () => {};
  }
  doc.addEventListener('click', onHapticClick, true);
  installed = doc;
  return () => {
    doc.removeEventListener('click', onHapticClick, true);
    installed = null;
  };
}
