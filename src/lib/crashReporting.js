import { Capacitor } from '@capacitor/core';
import { CRASH_REPORTING_ON } from './featureFlags';

// Crash reporting through Firebase Crashlytics (D7, 2026-12-31;
// docs/crash-reporting.md). iPhone app only: the plugin has no web side.
// CRASH_REPORTING_ON (featureFlags.js) is off, so today the only calls ever
// made are setEnabled(false) and deleteUnsentReports() at startup, which keep
// collection off even on a phone where an earlier build had turned it on
// (Crashlytics remembers that setting across launches) and drop any report
// still waiting to upload. Nothing else loads the plugin while the switch
// is off.
//
// What a report holds, when on: the error's type (TypeError, RangeError,
// ...) and its code locations (file, line, column, function). Never the
// error's message text (it can quote what someone typed or a place they
// saved), never a user ID, never custom keys or logs.

// The plugin comes back wrapped ({ c }): a Capacitor plugin is a proxy that
// answers every property, .then included, so resolving a promise with it
// (or awaiting it) calls its .then, which rejects ("not implemented").
let pluginPromise = null;
function plugin() {
  if (!pluginPromise) pluginPromise = import('@capacitor-firebase/crashlytics').then((m) => ({ c: m.FirebaseCrashlytics }));
  return pluginPromise;
}

// For tests: forget the loaded plugin.
export function resetCrashReportingForTests() {
  pluginPromise = null;
}

const isNative = () => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

// Is crash reporting live on this device right now?
export function crashReportingActive({ flag = CRASH_REPORTING_ON, native = isNative() } = {}) {
  return flag === true && native === true;
}

// Called once at startup (main.jsx). Off: collection off. On: collection on.
// No user ID is ever set.
export async function initCrashReporting({ flag = CRASH_REPORTING_ON, native = isNative() } = {}) {
  if (!native) return;
  try {
    const { c } = await plugin();
    await c.setEnabled({ enabled: flag === true });
    // Off: drop anything Crashlytics kept from an earlier on period, so a
    // crash from while it was off never uploads later.
    if (flag !== true) await c.deleteUnsentReports();
  } catch {
    // A build without the native plugin: nothing to turn on or off.
  }
}

// Built-in error types only; anything else is reported as plain "Error" so
// a custom name can't carry text.
const ERROR_NAME = /^[A-Za-z]{1,40}Error$|^Error$/;

// File, line, column and function of each frame of a JS stack, from
// WebKit ("fn@file:1:2") or V8 ("at fn (file:1:2)") format. The file loses
// any query or hash. The column goes on the function name, since Crashlytics
// frames have no column and a minified bundle is one long line.
export function stackFrames(stack, max = 30) {
  if (typeof stack !== 'string') return [];
  const out = [];
  for (const raw of stack.split('\n')) {
    const line = raw.trim();
    const m = line.match(/^(?:at\s+)?(?:(.*?)\s*[@(])?((?:[a-z][a-z0-9+.-]*:\/\/|\/)[^\s()]*?):(\d+):(\d+)\)?$/i);
    if (!m) continue;
    const fn = (m[1] || '').replace(/^at\s+/, '').replace(/[^\w$.<>]/g, '').slice(0, 80) || '(anonymous)';
    out.push({
      fileName: m[2].split(/[?#]/)[0],
      lineNumber: Number(m[3]),
      functionName: `${fn}:${m[4]}`,
    });
    if (out.length >= max) break;
  }
  return out;
}

// The report for an error caught by an error boundary: its type and code
// locations, nothing else.
export function boundaryReport(error) {
  const name = typeof error?.name === 'string' && ERROR_NAME.test(error.name) ? error.name : 'Error';
  const frames = stackFrames(error?.stack);
  return frames.length ? { message: `${name} in a screen`, stacktrace: frames } : { message: `${name} in a screen` };
}

// From ErrorBoundary.componentDidCatch. Does nothing while the switch is off
// or outside the iPhone app.
export async function reportBoundaryError(error, opts) {
  if (!crashReportingActive(opts)) return;
  try {
    const { c } = await plugin();
    await c.recordException(boundaryReport(error));
  } catch {
    // Reporting must never break the recovery screen.
  }
}

// The Test tab's buttons (CrashTestCard.jsx). Both refuse while the switch
// is off or outside the iPhone app, and say so.
export async function sendTestError(opts) {
  if (!crashReportingActive(opts)) return { ok: false, reason: 'off' };
  const { c } = await plugin();
  await c.recordException({ message: 'Test error from the Test tab' });
  return { ok: true };
}

export async function sendTestCrash(opts) {
  if (!crashReportingActive(opts)) return { ok: false, reason: 'off' };
  const { c } = await plugin();
  // The app closes here; the report goes up on the next launch.
  await c.crash({ message: 'Test crash from the Test tab' });
  return { ok: true };
}
