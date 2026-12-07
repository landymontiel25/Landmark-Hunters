import { describe, it, expect } from 'vitest';
import { isDashboardPath } from './isDashboardPath';

describe('isDashboardPath', () => {
  it('matches /dashboard with or without the trailing slash', () => {
    expect(isDashboardPath('/dashboard')).toBe(true);
    expect(isDashboardPath('/dashboard/')).toBe(true);
  });
  it("doesn't match the public site or the iOS app's paths", () => {
    for (const p of ['/', '', '/index.html', '/dashboard/x', '/dashboards', '/Dashboard', '/x/dashboard', undefined, null]) {
      expect(isDashboardPath(p)).toBe(false);
    }
  });
});
