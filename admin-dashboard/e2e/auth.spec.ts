import { test, expect } from '@playwright/test';
import { SignJWT } from 'jose';

// The same JWT_SECRET as playwright.config.ts's server, so the test can stand
// in for a finished Firebase sign-in (app/api/auth/login) without Firebase.
const JWT_SECRET = 'e2e-jwt-secret-0123456789abcdef0123456789';
const session = () =>
  new SignJWT({ admin: true, email: 'owner@example.com' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('landmark-hunters-admin')
    .setSubject('e2e-owner')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(JWT_SECRET));

test('the dashboard is closed until you sign in', async ({ page, request }) => {
  await page.goto('/dashboard/growth');
  await expect(page).toHaveURL(/\/login$/);
  const api = await request.post('/api/firestore-read');
  expect(api.status()).toBe(401);
  const jobs = await request.post('/api/jobs', { data: { action: 'mapr-run' } });
  expect(jobs.status()).toBe(401);
});

test('the sign-in page asks for an email, never a password', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByLabel('Password')).toHaveCount(0);
  // Not on the list: the same answer, and no link is sent.
  await page.getByLabel('Email').fill('someone@example.com');
  await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
  await expect(page.getByText(/If that address can open the dashboard/)).toBeVisible();
  // A link with no code says so.
  await page.goto('/login/finish');
  await expect(page.getByText(/missing its code/)).toBeVisible();
});

test('signed in: navigate, offline fallback, logout', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'lh_admin_session', value: await session(), url: baseURL!, httpOnly: true, sameSite: 'Strict' }]);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  // No service-account key in this run: the page says so instead of breaking.
  await expect(page.getByText(/Can't connect to Firestore/)).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Dashboard' });
  for (const name of ['Mapr Phase 1', 'Growth', 'Retention', 'Engagement', 'Accuracy', 'Taste', 'App metrics', 'Tools']) {
    await nav.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  }

  await nav.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});
