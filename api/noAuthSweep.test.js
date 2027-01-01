// Security pass, attack 9 (2026-12-18): call EVERY api/*.js route with no
// Authorization header (GET and POST, empty body) and check that none that
// costs money (an AI model, Google) or grants points answers 2xx, and that
// none of them calls out (fetch) on the way. The one exception is the six
// Google-billed routes, which the website uses signed out on purpose; each
// names its signed-out flow next to its guard (api/billedRoutes.test.js) and
// is held to half the per-IP daily cap.
//
// Every route has to be in one of the lists below, so a new route fails
// here until someone decides which it is (docs/rate-limits.md has the table).
import { readdirSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

let db;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath, Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) } }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db, adminBucket: async () => ({}), adminMessaging: () => ({}), adminAuth: () => ({}) }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => null }));
// App Check passes and nothing is rate limited, so the sign-in check is what
// is being tested.
vi.mock('./_lib/appCheck.js', async (orig) => ({ ...(await orig()), pointsAppCheckGate: async () => true, appCheckGate: async () => true }));
vi.mock('./_lib/rateLimit.js', async (orig) => ({ ...(await orig()), isRateLimited: () => false, isBlocked: () => false }));
vi.mock('./_lib/usageQuota.js', async (orig) => ({ ...(await orig()), takeDailyQuota: async () => ({ ok: true }) }));
vi.mock('./_lib/placePacks.js', async (orig) => ({ ...(await orig()), ensureServerPlacePacks: async () => {} }));

// Model calls (Anthropic / OpenAI) and Google calls.
// mapr-health: the Test tab's live Muse Spark check.
const AI = ['classify-interest', 'guide-analyze', 'landmark-ratings', 'mapr-health', 'pick-reasons', 'plan-ai', 'smart-search', 'verify-landmark', 'why-go'];
// Pay or take points, streak days, payouts, or publish to the boards.
const POINTS = [
  'close-solo-streak-day',
  'close-streak-day',
  'community-photo-bonus',
  'complete-recovery-mission',
  'ensure-solo-streak',
  'first-itinerary-bonus',
  'itinerary-bonus',
  'landmark-bonus',
  'landing-arrival',
  'landmark-quiz',
  'mission-answer',
  'offline-checkin',
  'photo-bonus',
  'referral-claim',
  'release-guest-payouts',
  'reset-dual-streak',
  'review-verified-visit',
  'trivia-answer',
  'trivia-round-start',
  'use-solo-streak-freeze',
  'use-streak-freeze',
  'verify-checkin',
];
// Server-only secret (Vercel Cron, the admin dashboard); run model calls,
// push or Firestore-wide jobs.
const SECRET = ['admin-jobs', 'mapr-nightly', 'study-summary'];
// Signed-in reads and writes that cost neither money nor points.
const ACCOUNT = [
  'account',
  'account-export',
  'admin-test-push',
  'community',
  'feed',
  'follow',
  'friend-profile',
  // PDF DROPPER (owner, 2026-12-25): Test tab accounts only; they publish
  // to the app's Guides, but cost neither money nor points.
  'guide-publish',
  'guide-remove',
  // The preflight before a phone code text (it only counts; Firebase sends).
  'phone-send-check',
  'post-tip',
  'push-test',
  'regional-leaderboard',
  'reputation-board',
  // Reports, held replies and the hidden list (docs/moderation.md).
  'safety',
  'sign-out-everywhere',
  // App Store purchases (docs/storekit-server.md): grants Pro only for a
  // transaction Apple signed.
  'store-verify',
  // What Mapr learned reset (pre-launch, 2026-12-31): clears only the caller's own taste.
  'taste-reset',
  'test-access',
  'tips',
];
// Called by Apple, not the app: no sign-in, Apple's signature on the body
// is the proof, so an empty body is refused (400).
const APPLE_SIGNED = ['app-store-notifications'];
// Google-billed, signed out allowed on purpose (see the top of this file).
const BILLED_SIGNED_OUT = ['directions', 'place-photo', 'places-autocomplete', 'places-details', 'places-nearby', 'travel-distances'];

const MUST_REFUSE = [...AI, ...POINTS, ...SECRET, ...ACCOUNT, ...APPLE_SIGNED];
const routes = readdirSync(new URL('.', import.meta.url))
  .filter((f) => f.endsWith('.js') && !f.includes('.test.'))
  .map((f) => f.slice(0, -3));

const realFetch = globalThis.fetch;
let outCalls;
beforeEach(() => {
  db = fakeDb();
  outCalls = 0;
  globalThis.fetch = vi.fn(async () => {
    outCalls += 1;
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  process.env.GOOGLE_ROUTES_API_KEY = 'k';
  process.env.ANTHROPIC_API_KEY = 'k';
  process.env.CRON_SECRET = 'cron-secret';
  process.env.ADMIN_JOBS_SECRET = 'admin-secret';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

async function call(handler, method) {
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), send: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method, query: {}, body: {}, headers: { 'x-forwarded-for': '10.8.0.1' } }, res);
  return res.status.mock.calls[0]?.[0] ?? 200;
}

describe('no route that costs money or grants points answers without a sign-in', () => {
  it('every route is classified', () => {
    const known = new Set([...MUST_REFUSE, ...BILLED_SIGNED_OUT]);
    expect(routes.filter((r) => !known.has(r))).toEqual([]);
    expect([...known].filter((r) => !routes.includes(r))).toEqual([]);
  });

  it.each(MUST_REFUSE)('%s: no Authorization header, GET and POST, never 2xx and no outside call', async (route) => {
    const { default: handler } = await import(/* @vite-ignore */ new URL(`./${route}.js`, import.meta.url).href);
    for (const method of ['GET', 'POST']) {
      const code = await call(handler, method);
      expect(code, `${route} ${method}`).toBeGreaterThanOrEqual(400);
    }
    expect(outCalls).toBe(0);
  });
});
