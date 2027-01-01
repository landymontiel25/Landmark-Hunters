// The admin dashboard (admin-dashboard/, its own project) keeps its own copy
// of the owner list (admin-dashboard/lib/admins.ts DASHBOARD_OWNER_EMAILS),
// since it can't import the app's files. It has to be the same list as the
// app's ADMIN_EMAILS (src/lib/admins.js) and firestore.rules' isAdmin()
// (docs/admin-access.md).
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { ADMIN_EMAILS } from '../src/lib/admins.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const list = (src, re) => JSON.parse(src.match(re)[1].replace(/'/g, '"'));

describe('one admin list everywhere', () => {
  it('the dashboard owner list matches the app admin list', () => {
    expect(list(read('admin-dashboard/lib/admins.ts'), /DASHBOARD_OWNER_EMAILS = (\[[^\]]*\])/)).toEqual(ADMIN_EMAILS);
  });
  it("firestore.rules' isAdmin() matches the app admin list", () => {
    expect(list(read('firestore.rules'), /request\.auth\.token\.email in (\[[^\]]*\])/)).toEqual(ADMIN_EMAILS);
  });
  it('the dashboard has no shared-password login any more', () => {
    const route = read('admin-dashboard/app/api/auth/login/route.ts');
    expect(route).not.toMatch(/ADMIN_SECRET_TOKEN|passwordMatches/);
    expect(route).toMatch(/verifyFirebaseIdToken/);
    expect(route).toMatch(/dashboardAccess/);
  });
});
