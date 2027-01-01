import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

// Crash reporting (D7): off means no collection calls, and a report never
// carries the error's text or a user ID.
const calls = [];
const record = (name) => (arg) => {
  calls.push([name, arg]);
  return Promise.resolve();
};
// Like a real Capacitor plugin proxy: every property exists, and .then
// throws the way Capacitor's web fallback does ("not implemented on web").
// Resolving a promise with it, or awaiting it, would call that .then.
const methods = {
  setEnabled: record('setEnabled'),
  deleteUnsentReports: record('deleteUnsentReports'),
  recordException: record('recordException'),
  crash: record('crash'),
  setUserId: record('setUserId'),
  setCustomKey: record('setCustomKey'),
  log: record('log'),
};
vi.mock('@capacitor-firebase/crashlytics', () => ({
  FirebaseCrashlytics: new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'then') {
          return () => {
            throw new Error('"FirebaseCrashlytics.then()" is not implemented on web');
          };
        }
        return methods[prop] || (() => Promise.reject(new Error(`${String(prop)} not mocked`)));
      },
    }
  ),
}));

import { CRASH_REPORTING_ON } from './featureFlags';
import {
  boundaryReport,
  crashReportingActive,
  initCrashReporting,
  reportBoundaryError,
  resetCrashReportingForTests,
  sendTestCrash,
  sendTestError,
  stackFrames,
} from './crashReporting';

beforeEach(() => {
  calls.length = 0;
  resetCrashReportingForTests();
});

const webkitStack = [
  'render@capacitor://localhost/assets/Itinerary-AbC123.js?v=1:1:48213',
  'Sa@capacitor://localhost/assets/index-Xy9.js:8:1022',
  'capacitor://localhost/assets/index-Xy9.js:2:77',
].join('\n');

describe('crash reporting switch', () => {
  it('ships off', () => {
    const manifest = readFileSync('ios/App/App/PrivacyInfo.xcprivacy', 'utf8');
    expect(manifest).toContain('NSPrivacyCollectedDataTypeCrashData');
    expect(manifest).toContain('NSPrivacyCollectedDataTypeOtherDiagnosticData');
    expect(CRASH_REPORTING_ON).toBe(false);
    expect(crashReportingActive({ native: true })).toBe(false);
    expect(readFileSync('ios/App/App/Info.plist', 'utf8')).toMatch(/<key>FirebaseCrashlyticsCollectionEnabled<\/key>\s*<false\/>/);
  });

  it('off in the iPhone app: startup turns collection off and drops unsent reports, and nothing else is ever called', async () => {
    await initCrashReporting({ flag: false, native: true });
    const err = new TypeError('Cannot read "my secret note"');
    err.stack = webkitStack;
    await reportBoundaryError(err, { flag: false, native: true });
    expect(await sendTestError({ flag: false, native: true })).toEqual({ ok: false, reason: 'off' });
    expect(await sendTestCrash({ flag: false, native: true })).toEqual({ ok: false, reason: 'off' });
    expect(calls).toEqual([['setEnabled', { enabled: false }], ['deleteUnsentReports', undefined]]);
  });

  it('off with the real defaults (website): no call at all', async () => {
    await initCrashReporting();
    await reportBoundaryError(new Error('x'));
    expect(calls).toEqual([]);
  });

  it('on but on the website: no call at all', async () => {
    await initCrashReporting({ flag: true, native: false });
    await reportBoundaryError(new Error('x'), { flag: true, native: false });
    expect(calls).toEqual([]);
  });

  it('on in the iPhone app: collection on, never a user ID', async () => {
    await initCrashReporting({ flag: true, native: true });
    expect(calls).toEqual([['setEnabled', { enabled: true }]]);
    expect(calls.some(([n]) => n === 'setUserId' || n === 'setCustomKey' || n === 'log')).toBe(false);
  });
});

describe('boundary reports carry no user content', () => {
  it('records the error type and code locations, never the message', async () => {
    const err = new TypeError('Cannot read properties of "Dinner at Joe\'s with Ana" (ana@example.com)');
    err.stack = `TypeError: ${err.message}\n${webkitStack}`;
    await reportBoundaryError(err, { flag: true, native: true });
    expect(calls).toHaveLength(1);
    const [name, report] = calls[0];
    expect(name).toBe('recordException');
    expect(report.message).toBe('TypeError in a screen');
    expect(Object.keys(report).sort()).toEqual(['message', 'stacktrace']);
    const sent = JSON.stringify(report);
    expect(sent).not.toMatch(/Dinner|Ana|example\.com|Cannot read/);
    expect(report.stacktrace[0]).toEqual({
      fileName: 'capacitor://localhost/assets/Itinerary-AbC123.js',
      lineNumber: 1,
      functionName: 'render:48213',
    });
  });

  it('a custom error name becomes plain Error', () => {
    const err = new Error('x');
    err.name = 'Ana typed this';
    err.stack = '';
    expect(boundaryReport(err)).toEqual({ message: 'Error in a screen' });
  });

  it('reads V8 stacks too, and skips the message line', () => {
    const frames = stackFrames('Error: hello "there"\n    at Foo (https://landmarkhunters.com/assets/a.js:3:9)\n    at https://landmarkhunters.com/assets/b.js#x:4:5');
    expect(frames).toEqual([
      { fileName: 'https://landmarkhunters.com/assets/a.js', lineNumber: 3, functionName: 'Foo:9' },
      { fileName: 'https://landmarkhunters.com/assets/b.js', lineNumber: 4, functionName: '(anonymous):5' },
    ]);
  });

  it('a non-Error throw still reports only a type', () => {
    expect(boundaryReport('my private text')).toEqual({ message: 'Error in a screen' });
  });
});
