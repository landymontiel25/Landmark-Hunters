// D6 (2026-12-31): a scripted account (linked with an email nobody
// verified, so any made-up address) earns nothing on the point routes that
// don't hold points. Photo, community photo, mission (answer and photo),
// landmark quiz and a place's own bonus refuse it with 403 { code:
// 'unverified' } before any work or write. Trivia and streak days play and
// count but pay 0 (api/_lib/triviaGame.test.js, api/streakEndpoints.test.js);
// check-ins and itinerary bonuses hold their points (release-guest-payouts).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './_lib/fakeDb.testutil.js';

let db;
let caller;
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./_lib/verifyAuth.js', async (orig) => ({ ...(await orig()), verifyIdToken: async () => caller }));
vi.mock('./_lib/rateLimit.js', () => ({ isRateLimited: () => false, clientIp: () => 'ip' }));
vi.mock('./_lib/appCheck.js', async (orig) => ({ ...(await orig()), pointsAppCheckGate: async () => true, appCheckGate: async () => true }));
vi.mock('./_lib/firebaseAdmin.js', () => ({ adminDb: () => db, adminBucket: async () => ({}), adminMessaging: () => ({}), adminAuth: () => ({}) }));
vi.mock('./_lib/placePacks.js', () => ({ ensureServerPlacePacks: async () => {} }));

// A linked password account with a made-up email: what a script makes.
const BOT = { uid: 'bot', email: 'x1@made.up', emailVerified: false, signInProvider: 'password', isAnonymous: false, realAccount: false };
const REAL = { ...BOT, emailVerified: true, realAccount: true };
const GUEST = { uid: 'bot', email: '', emailVerified: false, signInProvider: 'anonymous', isAnonymous: true, realAccount: false };

const call = async (handler, body = {}) => {
  const res = { headersSent: false, status: vi.fn(() => res), json: vi.fn(() => res), setHeader() {}, end: vi.fn(() => res) };
  await handler({ method: 'POST', headers: {}, body }, res);
  return { code: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0]?.[0] };
};

const DAY = '2026-12-31';
const ROUTES = [
  ['photo-bonus', './photo-bonus.js', { landmarkId: 'bell', dayId: DAY }],
  ['community-photo-bonus', './community-photo-bonus.js', { regionId: 'philly', landmarkId: 'bell', photoUrl: 'https://example.org/x.jpg' }],
  ['landmark-bonus', './landmark-bonus.js', { regionId: 'philly', landmarkId: 'bell', dayId: DAY }],
  ['landmark-quiz', './landmark-quiz.js', { regionId: 'philly', landmarkId: 'bell', answers: Array(10).fill(0) }],
  ['mission-answer', './mission-answer.js', { regionId: 'philly', landmarkId: 'bell', answer: 0, dayId: DAY }],
  ['mission-answer (photo mission)', './mission-answer.js', { regionId: 'philly', landmarkId: 'bell', photoURL: 'https://example.org/x.jpg', dayId: DAY }],
];

beforeEach(() => {
  db = fakeDb();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('a scripted, unverified account earns 0 on every point route', () => {
  it.each(ROUTES)('%s: refused with code unverified and nothing written; a real account gets past; a guest is still a guest', async (_name, path, body) => {
    const { default: handler } = await import(path);
    caller = BOT;
    expect(await call(handler, body)).toEqual({ code: 403, body: { error: 'Verify your email to earn points.', code: 'unverified' } });
    expect(db.writes).toEqual([]);
    caller = REAL;
    expect((await call(handler, body)).body?.code).not.toBe('unverified');
    caller = GUEST;
    expect((await call(handler, body)).body?.code).toBe('guest');
  });

  it('paysPoints: a verified email, phone or Google/Apple account only (realAccount), never a guest', async () => {
    const { paysPoints, refuseUnverified } = await import('./_lib/verifyAuth.js');
    expect(paysPoints(REAL)).toBe(true);
    expect(paysPoints(BOT)).toBe(false);
    expect(paysPoints({ ...REAL, isAnonymous: true })).toBe(false);
    expect(paysPoints({ uid: 'old' })).toBe(false);
    expect(paysPoints(null)).toBe(false);
    const res = { status: vi.fn(() => res), json: vi.fn(() => res) };
    expect(refuseUnverified(REAL, res)).toBe(false);
    expect(res.status).not.toHaveBeenCalled();
    expect(refuseUnverified(BOT, res)).toBe(true);
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
