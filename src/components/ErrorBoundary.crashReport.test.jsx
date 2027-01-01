// @vitest-environment jsdom
// D7: every boundary catch goes to reportBoundaryError (which does nothing
// while CRASH_REPORTING_ON is off; lib/crashReporting.test.js covers that).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

const reported = [];
vi.mock('../lib/crashReporting', () => ({ reportBoundaryError: (e) => reported.push(e) }));

import ErrorBoundary from './ErrorBoundary';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.restoreAllMocks();
});

function Bomb() {
  throw new RangeError('typed by a user');
}

describe('ErrorBoundary crash reporting', () => {
  it.each([undefined, null])('hands the caught error to reportBoundaryError (fallback %s)', (fallback) => {
    reported.length = 0;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() =>
      root.render(
        <ErrorBoundary fallback={fallback}>
          <Bomb />
        </ErrorBoundary>
      )
    );
    expect(reported).toHaveLength(1);
    expect(reported[0]).toBeInstanceOf(RangeError);
  });
});
